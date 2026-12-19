import {parseShareUrl} from './share-url.mjs';
import {REQUEST_KEY,REQUEST_TTL,SOURCE_TTL,shareKey,officialSource,validRequest,createRequest,sealSource,openSource} from './authorized-handoff.mjs';
import {attachAuthorizedHls,supportsRedirectGuard} from './authorized-hls.mjs';

const el = (tag,text) => {const n=document.createElement(tag);if(text)n.textContent=text;if(tag==='button')n.type='button';return n;};
const responseKey = id => 'goat.authorized.response.'+id;
const css = `
  section{font:13px/1.4 system-ui,sans-serif;color:#f1f3f5;background:#262b35;border:1px solid #535b68;border-radius:9px;padding:10px;box-sizing:border-box;text-align:left}
  header,.row{display:flex;align-items:center;gap:7px;flex-wrap:wrap} header{justify-content:space-between} p{margin:8px 0;overflow-wrap:anywhere}
  button{font:inherit;color:inherit;background:#3b495c;border:1px solid #67788e;border-radius:6px;padding:6px 10px;cursor:pointer}
  button:disabled{opacity:.5;cursor:default} video{width:100%;max-height:65vh;object-fit:contain;background:#000;display:block;border-radius:6px} [hidden]{display:none!important}
`;
function makePanel(mount,fixed=false){
  const host=el('div');host.style.cssText=fixed?'position:fixed;bottom:16px;right:16px;z-index:2147483647;width:min(360px,calc(100vw - 32px))':'display:block;width:100%;min-width:0;margin:6px 0;box-sizing:border-box';
  const root=host.attachShadow({mode:'closed'}),style=el('style',css),panel=el('section');
  root.append(style,panel);mount.append(host);
  for(const event of ['click','dblclick','pointerdown','keydown','keyup'])
    panel.addEventListener(event,e=>e.stopPropagation());
  return {host,panel};
}

let active=null;
const sourceCache=new Map();
function inlinePlayer(anchor,link,config){
  const key=shareKey(link.url,config);
  const mount=anchor.closest('.bubble-content-wrapper')||anchor.closest('.message-content-wrapper')||
    anchor.closest('.translatable-message')||anchor.closest('.bubble');
  if(!mount||!key)return;
  if(active?.key===key&&active.host.isConnected){active.host.scrollIntoView({block:'nearest'});return;}
  active?.close();
  const {host,panel}=makePanel(mount);
  const header=el('header'),close=el('button','Close'),authorize=el('button','Authorize on TeraBox');
  header.append(el('strong','G.O.A.T'),close);
  const status=el('p','Save this video to TeraBox if required, then send its authorized stream here.');status.setAttribute('role','status');
  const video=el('video');video.playsInline=true;video.hidden=true;video.preload='metadata';
  panel.append(header,status,authorize,video);
  let closed=false,loading=false,request=null,listener=null,timer=null,detach=null,observer;
  const clearPending=()=>{
    if(listener!==null){GM_removeValueChangeListener(listener);listener=null;}
    if(timer)clearTimeout(timer);timer=null;
    if(request){
      if(GM_getValue(REQUEST_KEY,null)?.id===request.id)GM_deleteValue(REQUEST_KEY);
      GM_deleteValue(responseKey(request.id));request=null;
    }
  };
  const cleanup=()=>{
    if(closed)return;closed=true;clearPending();detach?.();observer?.disconnect();
    window.removeEventListener('pagehide',cleanup);host.remove();
    if(active?.host===host)active=null;
  };
  active={key,host,close:cleanup};close.onclick=cleanup;
  observer=new MutationObserver(()=>{if(!host.isConnected)cleanup();});
  observer.observe(document.body,{childList:true,subtree:true});window.addEventListener('pagehide',cleanup);
  const play=source=>{
    if(closed)return;
    detach?.();authorize.hidden=true;status.textContent='Loading video…';
    try{
      detach=attachAuthorizedHls(video,typeof Hls==='undefined'?null:Hls,source,GM_xmlhttpRequest,(message,ok)=>{
        if(closed)return;
        status.textContent=message;authorize.hidden=ok;authorize.disabled=false;
        if(!ok){sourceCache.delete(key);video.hidden=true;video.controls=false;authorize.textContent='Authorize again';}
      });
    }catch{sourceCache.delete(key);authorize.hidden=false;authorize.disabled=false;video.hidden=true;status.textContent='HLS player could not start.';}
  };
  const cached=sourceCache.get(key);
  if(cached&&Date.now()-cached.created<SOURCE_TTL)play(cached);
  else sourceCache.delete(key);
  authorize.onclick=async()=>{
    if(closed||loading)return;loading=true;authorize.disabled=true;
    clearPending();detach?.();video.hidden=true;
    let tab;
    try{
      // Launch the official share directly in the original user gesture.
      tab=GM_openInTab(link.url,{active:true,insert:true,setParent:true});
      const generated=await createRequest(key);
      if(closed)return;
      request=generated.request;
      const id=request.id;
      listener=GM_addValueChangeListener(responseKey(id),async(_,old,envelope,remote)=>{
        if(!remote||!envelope||closed||request?.id!==id)return;
        const current=request;
        try{
          const source=await openSource(envelope,generated.privateKey,current);
          if(closed||request?.id!==id)return;
          if(!source){status.textContent='Invalid or expired authorization. Try again.';clearPending();authorize.disabled=false;return;}
          clearPending();sourceCache.set(key,source);
          // Keep only the latest authorized source in memory, no persistent media URLs.
          for(const other of sourceCache.keys())if(other!==key)sourceCache.delete(other);
          setTimeout(()=>{if(sourceCache.get(key)===source)sourceCache.delete(key);},SOURCE_TTL);
          play(source);
        }catch{if(!closed){clearPending();status.textContent='Authorization could not be received.';authorize.disabled=false;}}
      });
      GM_setValue(REQUEST_KEY,request);
      status.textContent='On TeraBox: save if needed, play normally past the preview, then select Play in Telegram.';
      timer=setTimeout(()=>{clearPending();authorize.disabled=false;status.textContent='Authorization expired. Try again.';},REQUEST_TTL);
    }catch{clearPending();authorize.disabled=false;status.textContent='Could not start authorization.';tab?.close?.();}
    finally{loading=false;}
  };
}
function installOfficial(config){
  let current=null;let sending=false;
  const refresh=()=>{
    const req=GM_getValue(REQUEST_KEY,null),key=shareKey(location.href,config);
    if(!validRequest(req,key)){
      current?.host.remove();current=null;return;
    }
    if(current?.id===req.id&&current.host.isConnected)return;
    current?.host.remove();
    const {host,panel}=makePanel(document.body,true);current={host,id:req.id};
    const status=el('p','Save the video if required and play normally past the preview. Then send the actual authorized stream to your Telegram player.');
    status.setAttribute('role','status');
    const send=el('button','Play in Telegram');panel.append(el('strong','G.O.A.T'),status,send);
    send.onclick=async()=>{
      if(sending)return;
      const latest=GM_getValue(REQUEST_KEY,null);
      if(!validRequest(latest,shareKey(location.href,config))||latest.id!==req.id){status.textContent='Request expired.';return;}
      const selected=[...document.querySelectorAll('video')].map(v=>officialSource(v,location.origin)).filter(Boolean);
      if(selected.length!==1){status.textContent='Play your authorized video past 30 seconds first. A single supported official HLS player must be active.';return;}
      if(!window.confirm('Confirm you have saved or own this video and TeraBox grants you full playback. Send its authorized media source to your G.O.A.T player?'))return;
      sending=true;send.disabled=true;
      try{
        const sealed=await sealSource(selected[0],latest);
        if(GM_getValue(REQUEST_KEY,null)?.id!==latest.id){status.textContent='Request cancelled.';return;}
        GM_setValue(responseKey(latest.id),sealed);
        // Ciphertext only is stored. Recipient removes it immediately upon acceptance.
        setTimeout(()=>GM_deleteValue(responseKey(latest.id)),30000);
        status.textContent='Source sent. Return to Telegram.';
      }catch{status.textContent='Unable to send the source.';}
      finally{sending=false;send.disabled=false;}
    };
  };
  refresh();
  const listener=GM_addValueChangeListener(REQUEST_KEY,refresh);
  const interval=setInterval(refresh,1500);
  window.addEventListener('pagehide',()=>{clearInterval(interval);GM_removeValueChangeListener(listener);current?.host.remove();},{once:true});
}
export function startAuthorizedInline(){
  let config;
  const manager=typeof GM_info==='undefined'?null:GM_info;
  if(!supportsRedirectGuard(manager)){console.warn('[G.O.A.T] Tampermonkey 4.19+ required for safe redirect control. Detected:',manager?.scriptHandler||'unknown',manager?.version||'unknown');return;}
  try{config=JSON.parse(GM_getResourceText('goatDomains'));}catch{return;}
  if(location.hostname!=='web.telegram.org'){installOfficial(config);return;}
  window.addEventListener('click',event=>{
    if(!event.isTrusted||event.button!==0||!event.altKey||!event.shiftKey||event.ctrlKey||event.metaKey||event.defaultPrevented)return;
    const anchor=event.composedPath().find(n=>n?.tagName==='A');
    const link=parseShareUrl(anchor?.href,config);
    if(!link||!anchor.closest('.bubble-content-wrapper,.message-content-wrapper,.translatable-message,.bubble'))return;
    event.preventDefault();event.stopImmediatePropagation();inlinePlayer(anchor,link,config);
  },true);
  console.info('[G.O.A.T] Authorized inline 0.9.1 ready. Shift+Alt-click a supported link.');
}

import {parseShareUrl} from './share-url.mjs';
import {REQUEST_KEY,REQUEST_TTL,SOURCE_TTL,shareKey,officialSource,validRequest,createRequest,sealSource,openSource} from './authorized-handoff.mjs';
import {attachAuthorizedHls,supportsRedirectGuard} from './authorized-hls.mjs';
import {autoTabUrl,tabMatches,detectSaveControl,existingSavedNotices,hasSavedConfirmation,blockingDialog,autoSource,chooseAutoAction} from './auto-authorize.mjs';

const el = (tag,text) => {const n=document.createElement(tag);if(text)n.textContent=text;if(tag==='button')n.type='button';return n;};
const responseKey = id => 'goat.authorized.response.'+id;
const progressKey = id => 'goat.authorized.progress.'+id;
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
const progressMessages={
  saving:'Saving the video in your TeraBox account…',
  confirmed:'Save confirmed. Preparing the authorized stream…',
  manual:'TeraBox needs attention. Switch to its open tab, complete the save and use Play in Telegram.',
  source:'Authorized stream received. Loading…'
};
function inlinePlayer(anchor,link,config){
  const key=shareKey(link.url,config);
  const mount=anchor.closest('.bubble-content-wrapper')||anchor.closest('.message-content-wrapper')||
    anchor.closest('.translatable-message')||anchor.closest('.bubble');
  if(!mount||!key)return;
  if(active?.key===key&&active.host.isConnected){active.host.scrollIntoView({block:'nearest'});return;}
  active?.close();
  const {host,panel}=makePanel(mount);
  const header=el('header'),close=el('button','Close'),authorize=el('button','Retry authorization');
  header.append(el('strong','G.O.A.T'),close);
  const status=el('p','Preparing video…');status.setAttribute('role','status');
  const video=el('video');video.playsInline=true;video.hidden=true;video.preload='metadata';
  authorize.hidden=true;panel.append(header,status,authorize,video);
  let closed=false,loading=false,request=null,listener=null,progressListener=null,timer=null,detach=null,observer,tab=null;
  const closeTab=()=>{const old=tab;tab=null;if(old&&!old.closed)old.close?.();};
  const clearPending=()=>{
    if(listener!==null){GM_removeValueChangeListener(listener);listener=null;}
    if(progressListener!==null){GM_removeValueChangeListener(progressListener);progressListener=null;}
    if(timer)clearTimeout(timer);timer=null;
    if(request){
      if(GM_getValue(REQUEST_KEY,null)?.id===request.id)GM_deleteValue(REQUEST_KEY);
      GM_deleteValue(responseKey(request.id));GM_deleteValue(progressKey(request.id));request=null;
    }
  };
  const cleanup=()=>{
    if(closed)return;closed=true;clearPending();detach?.();observer?.disconnect();closeTab();
    window.removeEventListener('pagehide',cleanup);host.remove();
    if(active?.host===host)active=null;
  };
  active={key,host,close:cleanup};close.onclick=cleanup;
  observer=new MutationObserver(()=>{if(!host.isConnected)cleanup();});
  observer.observe(document.body,{childList:true,subtree:true});window.addEventListener('pagehide',cleanup);
  // Close only the tab opened by this script, once real playback advances.
  video.addEventListener('timeupdate',()=>{if(!video.paused&&video.currentTime>.1&&!video.seeking)closeTab();});
  const play=source=>{
    if(closed)return;
    detach?.();authorize.hidden=true;status.textContent='Loading video…';
    let attemptedPlay=false;
    try{
      detach=attachAuthorizedHls(video,typeof Hls==='undefined'?null:Hls,source,GM_xmlhttpRequest,(message,ok)=>{
        if(closed)return;
        status.textContent=message;authorize.hidden=ok;authorize.disabled=false;
        if(ok&&!attemptedPlay){attemptedPlay=true;video.play().catch(()=>{});}
        if(!ok){sourceCache.delete(key);video.hidden=true;video.controls=false;authorize.textContent='Authorize again';}
      });
    }catch{sourceCache.delete(key);authorize.hidden=false;authorize.disabled=false;video.hidden=true;status.textContent='HLS player could not start.';}
  };
  const begin=async()=>{
    if(closed||loading||request)return;loading=true;authorize.disabled=true;authorize.hidden=true;
    clearPending();closeTab();detach?.();video.hidden=true;
    status.textContent='Opening TeraBox in the background…';
    try{
      const generated=await createRequest(key);
      if(closed)return;
      request={...generated.request,mode:'auto-save'};
      const id=request.id;
      listener=GM_addValueChangeListener(responseKey(id),async(_,old,envelope,remote)=>{
        if(!remote||!envelope||closed||request?.id!==id)return;
        const current=request;
        try{
          const source=await openSource(envelope,generated.privateKey,current);
          if(closed||request?.id!==id)return;
          if(!source){status.textContent='Invalid or expired authorization. Try again.';clearPending();authorize.hidden=false;authorize.disabled=false;return;}
          clearPending();sourceCache.set(key,source);
          for(const other of sourceCache.keys())if(other!==key)sourceCache.delete(other);
          setTimeout(()=>{if(sourceCache.get(key)===source)sourceCache.delete(key);},SOURCE_TTL);
          play(source);
        }catch{if(!closed){clearPending();status.textContent='Authorization could not be received.';authorize.hidden=false;authorize.disabled=false;}}
      });
      progressListener=GM_addValueChangeListener(progressKey(id),(_,old,state,remote)=>{
        if(remote&&!closed&&request?.id===id&&Object.hasOwn(progressMessages,state))status.textContent=progressMessages[state];
      });
      GM_setValue(REQUEST_KEY,request);
      tab=GM_openInTab(autoTabUrl(link.url,id),{active:false,insert:true,setParent:true});
      if(tab)tab.onclose=()=>{if(request?.id===id&&!closed){clearPending();status.textContent='TeraBox tab was closed. Try again.';authorize.hidden=false;authorize.disabled=false;}};
      timer=setTimeout(()=>{clearPending();authorize.hidden=false;authorize.disabled=false;status.textContent='Authorization expired. Try again.';},REQUEST_TTL);
      // If the link redirects without preserving its marker, explain the manual fallback.
      setTimeout(()=>{if(request?.id===id&&status.textContent==='Opening TeraBox in the background…')status.textContent=progressMessages.manual;},30000);
    }catch{clearPending();closeTab();authorize.hidden=false;authorize.disabled=false;status.textContent='Could not start authorization.';}
    finally{loading=false;}
  };
  authorize.onclick=begin;
  const cached=sourceCache.get(key);
  if(cached&&Date.now()-cached.created<SOURCE_TTL)play(cached);
  else {sourceCache.delete(key);begin();}
}

function installOfficial(config){
  let current=null,sending=false,ownedTabId=null,auto=null;
  const readTab=()=>{
    const req=GM_getValue(REQUEST_KEY,null);
    if(req?.mode==='auto-save'&&validRequest(req,shareKey(location.href,config))&&tabMatches(location.hash,req.id)){
      ownedTabId=req.id;
      GM_getTab(data=>{GM_saveTab({...data,goatAutoId:req.id});});
    }else GM_getTab(data=>{ownedTabId=data?.goatAutoId||null;});
  };
  readTab();
  const progress=(req,state)=>{if(GM_getValue(REQUEST_KEY,null)?.id===req.id)GM_setValue(progressKey(req.id),state);};
  const reportManual=(req,message)=>{
    if(auto){auto.done=true;if(auto.timer)clearInterval(auto.timer);auto.timer=null;if(auto.video)auto.video.muted=auto.wasMuted;}
    if(current?.id===req.id)current.status.textContent=message;
    progress(req,'manual');
  };
  const sendSource=async(req,source)=>{
    if(sending||!source||!validRequest(req,shareKey(location.href,config)))return false;
    sending=true;
    try{
      const sealed=await sealSource(source,req);
      if(GM_getValue(REQUEST_KEY,null)?.id!==req.id)return false;
      GM_setValue(responseKey(req.id),sealed);
      setTimeout(()=>GM_deleteValue(responseKey(req.id)),30000);
      progress(req,'source');
      if(current?.id===req.id)current.status.textContent='Source sent. Return to Telegram.';
      return true;
    }catch{return false;}finally{sending=false;}
  };
  const startAuto=(req)=>{
    if(auto?.id===req.id||ownedTabId!==req.id||req.mode!=='auto-save')return;
    const prior=GM_getValue(progressKey(req.id),null);
    if(prior==='manual'||prior==='source')return;
    auto={id:req.id,started:Date.now(),clicked:prior==='saving'||prior==='confirmed',confirmed:prior==='confirmed',done:false,playAttempted:false,timer:null,video:null,wasMuted:false,previousNotices:new Set()};
    const state=auto;
    const tick=async()=>{
      if(state.done||state.busy)return;
      if(!validRequest(GM_getValue(REQUEST_KEY,null),shareKey(location.href,config))||GM_getValue(REQUEST_KEY,null)?.id!==req.id){state.done=true;clearInterval(state.timer);return;}
      state.busy=true;
      try{
        const videos=[...document.querySelectorAll('video')];
        const video=videos.length===1?videos[0]:null;
        const save=video?detectSaveControl(document):null;
        state.confirmed ||= hasSavedConfirmation(document,state.clicked,state.previousNotices);
        const source=video?autoSource(video,location.origin,state.confirmed):null;
        const action=chooseAutoAction({confirmed:state.confirmed,clicked:state.clicked,saveButton:!!save,dialog:blockingDialog(document),source,elapsed:Date.now()-state.started});
        if(action==='manual'){reportManual(req,'Complete the official save if needed, then use Play in Telegram.');return;}
        if(action==='save'){
          // This runs only in the tab opened for the user's explicit Shift+Alt-click.
          const prior=GM_getValue(progressKey(req.id),null);
          state.previousNotices=existingSavedNotices(document);state.clicked=true;
          if(prior==='saving'||prior==='confirmed')return;
          progress(req,'saving');save.click();return;
        }
        if(state.confirmed){
          progress(req,'confirmed');
          if(action==='send'){
            state.done=true;clearInterval(state.timer);
            if(!await sendSource(req,source))reportManual(req,'Could not hand off the stream. Use Play in Telegram.');return;
          }
          if(video&&!state.playAttempted){
            state.playAttempted=true;state.video=video;state.wasMuted=video.muted;video.muted=true;
            video.play().catch(()=>{});
          }
        }
      }catch{reportManual(req,'Automatic save could not be verified. Continue manually.');}
      finally{state.busy=false;}
    };
    state.timer=setInterval(tick,350);tick();
  };
  const refresh=()=>{
    const req=GM_getValue(REQUEST_KEY,null),key=shareKey(location.href,config);
    if(!validRequest(req,key)){
      current?.host.remove();current=null;if(auto?.timer)clearInterval(auto.timer);
      if(auto?.video)auto.video.muted=auto.wasMuted;
      if(auto)auto.done=true;return;
    }
    if(current?.id===req.id&&current.host.isConnected){startAuto(req);return;}
    if(auto?.timer)clearInterval(auto.timer);
    current?.host.remove();
    const {host,panel}=makePanel(document.body,true);
    const status=el('p','Preparing authorization. If automatic save cannot be confirmed, use the official save controls and play beyond the preview.');
    current={host,id:req.id,status};status.setAttribute('role','status');
    const send=el('button','Play in Telegram');panel.append(el('strong','G.O.A.T'),status,send);
    send.onclick=async()=>{
      if(sending)return;
      const latest=GM_getValue(REQUEST_KEY,null);
      if(!validRequest(latest,shareKey(location.href,config))||latest.id!==req.id){status.textContent='Request expired.';return;}
      const selected=[...document.querySelectorAll('video')].map(v=>officialSource(v,location.origin)).filter(Boolean);
      if(selected.length!==1){status.textContent='Play your authorized video past 30 seconds first. A single supported official HLS player must be active.';return;}
      if(!window.confirm('Confirm you have saved or own this video and TeraBox grants you full playback. Send its authorized media source to your G.O.A.T player?'))return;
      if(auto?.timer)clearInterval(auto.timer);if(auto)auto.done=true;
      send.disabled=true;
      if(!await sendSource(latest,selected[0]))status.textContent='Unable to send the source.';
      send.disabled=false;
    };
    startAuto(req);
  };
  refresh();
  const listener=GM_addValueChangeListener(REQUEST_KEY,refresh);
  const interval=setInterval(refresh,750);
  window.addEventListener('pagehide',()=>{clearInterval(interval);if(auto?.timer)clearInterval(auto.timer);GM_removeValueChangeListener(listener);current?.host.remove();},{once:true});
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
  console.info('[G.O.A.T] Authorized inline 0.10.0 ready. Shift+Alt-click to authorize and play.');
}

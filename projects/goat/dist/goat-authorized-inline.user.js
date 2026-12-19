// ==UserScript==
// @name         G.O.A.T - Authorized Inline HLS
// @namespace    https://github.com/DeadShot472/Universal-Embed-Player
// @version      0.9.1
// @description  Play an already authorized TeraBox HLS stream directly in Telegram.
// @match        https://web.telegram.org/*
// @match        https://www.terabox.com/*
// @match        https://terabox.com/*
// @match        https://www.terabox.app/*
// @match        https://terabox.app/*
// @match        https://www.1024tera.com/*
// @match        https://1024tera.com/*
// @match        https://dm.1024tera.com/*
// @match        https://www.1024terabox.com/*
// @match        https://1024terabox.com/*
// @match        https://www.teraboxapp.com/*
// @match        https://teraboxapp.com/*
// @match        https://www.teraboxlink.com/*
// @match        https://teraboxlink.com/*
// @connect      terabox.com
// @connect      terabox.app
// @connect      teraboxapp.com
// @connect      1024tera.com
// @connect      1024terabox.com
// @connect      freeterabox.com
// @connect      teraboxlink.com
// @require      https://cdn.jsdelivr.net/npm/hls.js@1.7.4/dist/hls.min.js
// @resource     goatDomains https://raw.githubusercontent.com/DeadShot472/Universal-Embed-Player/refs/heads/main/config/allowed-domains.json
// @grant        GM_info
// @grant        GM_getResourceText
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_addValueChangeListener
// @grant        GM_removeValueChangeListener
// @grant        GM_openInTab
// @grant        GM_xmlhttpRequest
// @run-at       document-idle
// @noframes
// ==/UserScript==
(()=>{
"use strict";
// Pure browser-compatible URL recognition; does not contact any service.
const SHARE_CODE = /^[A-Za-z0-9_-]{1,256}$/;
const normalizeHostname = hostname => hostname.toLowerCase().replace(/^www\./, '');
// Exact observed share host; enabled only when its parent is allowed.
const SHARE_HOST_ALIASES = new Map([['dm.1024tera.com', '1024tera.com']]);

function validateShareOrigin(input, config) {
  if (typeof input !== 'string' || !Array.isArray(config?.domains)) return null;
  let url;
  try { url = new URL(input); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const hostname = normalizeHostname(url.hostname);
  const approvedHost = SHARE_HOST_ALIASES.get(hostname) || hostname;
  if (!config.domains.some(domain => typeof domain === 'string' &&
    normalizeHostname(domain.trim()) === approvedHost)) return null;

  return url;
}

function parseShareUrl(input, config) {
  const url = validateShareOrigin(input, config);
  if (!url) return null;
  const hostname = normalizeHostname(url.hostname);
  const shortPath = /^\/s\/([^/]+)\/?$/.exec(url.pathname);
  const queryCodes = url.searchParams.getAll('surl');
  const supportedPath = ['/share/init', '/share/link', '/sharing/link'].includes(url.pathname);
  const code = shortPath && queryCodes.length === 0
    ? shortPath[1]
    : supportedPath && queryCodes.length === 1 ? queryCodes[0] : null;
  if (!code || !SHARE_CODE.test(code)) return null;
  url.hash = '';
  return Object.freeze({ url: url.href, hostname, shareCode: code });
}



const REQUEST_KEY = 'goat.authorized.pending.v1';
const REQUEST_TTL = 10 * 60 * 1000;
const SOURCE_TTL = 5 * 60 * 1000;
const MEDIA_HOSTS = ['terabox.com','terabox.app','teraboxapp.com','1024tera.com','1024terabox.com','freeterabox.com','teraboxlink.com'];
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));

function shareKey(url, config) {
  const link = parseShareUrl(url, config);
  if (!link) return null;
  return new URL(link.url).pathname.startsWith('/s/') && link.shareCode.startsWith('1')
    ? link.shareCode.slice(1) || null : link.shareCode;
}

function mediaUrl(input) {
  try {
    const u = new URL(input);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port && !u.hash &&
      MEDIA_HOSTS.some(h => u.hostname === h || u.hostname.endsWith('.'+h)) ? u : null;
  } catch { return null; }
}
function officialSource(video, origin) {
  const u = mediaUrl(video?.currentSrc);
  if (!u || u.origin !== origin || u.pathname !== '/share/streaming' || video.srcObject ||
      video.error || video.readyState < 2 || video.seeking || !Number.isFinite(video.duration) ||
      !Number.isFinite(video.currentTime) || video.duration <= 0 ||
      video.currentTime <= (video.duration > 30 ? 30 : Math.min(1,video.duration*.5)) || video.currentTime >= video.duration) return null;
  return {url:u.href,duration:video.duration};
}
function validRequest(req, key, now = Date.now()) {
  return !!(req && key && req.share === key && /^[a-f0-9-]{36}$/.test(req.id) &&
    typeof req.publicKey === 'string' && req.publicKey.length < 200 &&
    Number.isFinite(req.created) && req.created <= now && now-req.created < REQUEST_TTL);
}
function validSource(payload, req, now = Date.now()) {
  const u = mediaUrl(payload?.url);
  return !!(u && u.pathname === '/share/streaming' && payload.id === req.id &&
    payload.share === req.share && Number.isFinite(payload.duration) && payload.duration > 0 &&
    Number.isFinite(payload.created) && payload.created <= now && now-payload.created < SOURCE_TTL);
}

const algorithm = {name:'ECDH',namedCurve:'P-256'};
async function createRequest(share, now = Date.now(), cryptoImpl = crypto) {
  const keys = await cryptoImpl.subtle.generateKey(algorithm,true,['deriveKey']);
  const raw = await cryptoImpl.subtle.exportKey('raw',keys.publicKey);
  return {privateKey:keys.privateKey, request:{id:cryptoImpl.randomUUID(),share,created:now,publicKey:b64(raw)}};
}
async function deriveKey(privateKey, publicRaw, cryptoImpl) {
  const publicKey = await cryptoImpl.subtle.importKey('raw',unb64(publicRaw),algorithm,false,[]);
  return cryptoImpl.subtle.deriveKey({name:'ECDH',public:publicKey},privateKey,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function sealSource(source, request, cryptoImpl = crypto) {
  const keys = await cryptoImpl.subtle.generateKey(algorithm,true,['deriveKey']);
  const key = await deriveKey(keys.privateKey, request.publicKey, cryptoImpl);
  const iv = cryptoImpl.getRandomValues(new Uint8Array(12));
  const body = new TextEncoder().encode(JSON.stringify({...source,id:request.id,share:request.share,created:Date.now()}));
  const encrypted = await cryptoImpl.subtle.encrypt({name:'AES-GCM',iv},key,body);
  return {publicKey:b64(await cryptoImpl.subtle.exportKey('raw',keys.publicKey)),iv:b64(iv),ciphertext:b64(encrypted)};
}
async function openSource(envelope, privateKey, request, cryptoImpl = crypto) {
  if (!envelope || typeof envelope.ciphertext !== 'string' || envelope.ciphertext.length > 20000) return null;
  const key = await deriveKey(privateKey,envelope.publicKey,cryptoImpl);
  const bytes = await cryptoImpl.subtle.decrypt({name:'AES-GCM',iv:unb64(envelope.iv)},key,unb64(envelope.ciphertext));
  const payload = JSON.parse(new TextDecoder().decode(bytes));
  return validSource(payload,request) ? payload : null;
}
function matchesDuration(expected, actual) {
  return Number.isFinite(actual) && Number.isFinite(expected) && expected > 0 &&
    Math.abs(expected-actual) <= Math.max(2,expected*.02);
}


const MAX_RESPONSE = 32 * 1024 * 1024;
function supportsRedirectGuard(info) {
  if(!/^Tampermonkey(?: Beta)?$/i.test(info?.scriptHandler||''))return false;
  const match=/^(\d+)\.(\d+)(?:\.(\d+))?$/.exec(String(info.version||''));
  if(!match)return false;
  const major=Number(match[1]),minor=Number(match[2]),patch=Number(match[3]||0);
  // Stable releases use ordinary semantic versions; beta builds use a large build suffix.
  // Redirect control first appeared in 4.19.6180; stable 4.19.0 followed it.
  if(major<4 || (major===4 && minor<19))return false;
  if(patch>=1000 && patch<6180)return false;
  return true;
}
function statsObject() {
  return {aborted:false,loaded:0,total:0,retry:0,chunkCount:0,bwEstimate:0,
    loading:{start:0,first:0,end:0},parsing:{start:0,end:0},buffering:{start:0,first:0,end:0}};
}
function readHeader(raw, name) {
  const prefix = name.toLowerCase()+':';
  return String(raw||'').split(/\r?\n/).find(x=>x.toLowerCase().startsWith(prefix))?.slice(prefix.length).trim() || null;
}
function validMediaRange(context,response) {
  if (!Number.isSafeInteger(context.rangeEnd) || context.rangeEnd <= 0) return response.status === 200;
  const m = /^bytes (\d+)-(\d+)\/(?:\d+|\*)$/i.exec(readHeader(response.responseHeaders,'content-range')||'');
  return response.status === 206 && !!m && Number(m[1]) === (context.rangeStart||0) &&
    Number(m[2]) === context.rangeEnd-1;
}
function createAuthorizedLoader(gmRequest, blocked, now = ()=>performance.now()) {
  return class AuthorizedLoader {
    constructor() {this.stats=statsObject();this.context=null;this.request=null;this.finished=false;this.headers='';}
    getResponseHeader(name){return readHeader(this.headers,name);}
    abort(){this.stats.aborted=true;this.finished=true;this.request?.abort();}
    destroy(){this.abort();this.context=null;this.request=null;}
    load(context,config,callbacks) {
      this.context=context;this.stats=statsObject();this.stats.loading.start=now();this.finished=false;
      const stats=this.stats;
      const fail=(code,message)=>{
        if(this.finished)return;
        this.finished=true;stats.loading.end=now();
        blocked(message);callbacks.onError({code,text:message},context,null,stats);
      };
      if (!mediaUrl(context.url)) {fail(0,'Media host not approved.');return;}
      const headers={};
      if (Number.isSafeInteger(context.rangeEnd) && context.rangeEnd > 0) {
        const start=context.rangeStart||0;
        if(!Number.isSafeInteger(start)||start<0||start>=context.rangeEnd){fail(0,'Invalid media range.');return;}
        headers.Range='bytes='+start+'-'+(context.rangeEnd-1);
      }
      const binary=context.responseType==='arraybuffer';
      const maxLoadingTime = config.loadPolicy?.maxLoadTimeMs || config.timeout || 25000;
      const args={method:'GET',url:context.url,headers,anonymous:false,redirect:'error',
        responseType:binary?'arraybuffer':'text',timeout:Math.min(maxLoadingTime,30000),
        onprogress:r=>{
          if(this.finished)return;
          if(!stats.loading.first)stats.loading.first=now();
          if(r.loaded>MAX_RESPONSE || r.total>MAX_RESPONSE){fail(0,'Media response exceeded the buffer limit.');this.request?.abort();}
        },
        onload:r=>{
          if(this.finished)return;
          this.headers=r.responseHeaders||'';
          if(!mediaUrl(r.finalUrl||context.url) || !validMediaRange(context,r)){
            fail(r.status||0,'TeraBox did not permit the requested media response.');return;
          }
          const data=binary?r.response:r.responseText;
          const size=binary?data?.byteLength:typeof data==='string'?data.length:0;
          if(binary && headers.Range && size!==context.rangeEnd-(context.rangeStart||0)){fail(0,'Media range body length did not match.');return;}
          if(!size||size>MAX_RESPONSE){fail(0,'Invalid or oversized media response.');return;}
          if(!binary && !data.trimStart().startsWith('#EXTM3U')){fail(0,'No authorized HLS playlist returned.');return;}
          stats.loading.first ||= now();stats.loading.end=now();stats.loaded=size;stats.total=size;
          stats.chunkCount=1;this.finished=true;
          callbacks.onSuccess({url:r.finalUrl||context.url,data,code:r.status},stats,context,null);
        },
        onerror:()=>fail(0,'Media network request failed.'),
        ontimeout:()=>fail(0,'Media request timed out.'),
        onabort:()=>fail(0,'Media request aborted.')
      };
      try{this.request=gmRequest(args);}catch{fail(0,'Media transport unavailable.');}
    }
  };
}

function attachAuthorizedHls(video,HlsClass,source,gmRequest,status=()=>{}) {
  if (!HlsClass?.isSupported()) throw new Error('HLS playback is unsupported in this browser.');
  let engine,disposed=false,verified=false;
  const cleanup=()=>{
    if(disposed)return;disposed=true;engine?.destroy();video.pause();video.removeAttribute('src');video.load();
  };
  const fail=message=>{if(!disposed){status(message,false);cleanup();}};
  const Loader=createAuthorizedLoader(gmRequest,message=>queueMicrotask(()=>fail(message)));
  engine=new HlsClass({loader:Loader,enableWorker:false,debug:false,maxBufferLength:25,maxMaxBufferLength:50,
    manifestLoadPolicy:{default:{maxTimeToFirstByteMs:10000,maxLoadTimeMs:30000,timeoutRetry:null,errorRetry:null}},
    playlistLoadPolicy:{default:{maxTimeToFirstByteMs:10000,maxLoadTimeMs:30000,timeoutRetry:null,errorRetry:null}},
    fragLoadPolicy:{default:{maxTimeToFirstByteMs:10000,maxLoadTimeMs:30000,timeoutRetry:null,errorRetry:null}}});
  video.controls=false;video.hidden=true;
  engine.on(HlsClass.Events.LEVEL_LOADED,(_,data)=>{
    const details=data.details;
    if(details?.live || !matchesDuration(source.duration,details?.totalduration)){
      fail('The returned playlist does not match the authorized full video.');return;
    }
    verified=true;video.hidden=false;video.controls=true;status('Authorized playlist loaded. Play or seek below.',true);
  });
  engine.on(HlsClass.Events.ERROR,(_,data)=>{if(data.fatal)fail('HLS playback was refused or failed.');});
  const error=()=>fail('Browser media playback failed.');
  video.addEventListener('error',error);
  video.addEventListener('playing',()=>{if(!verified)video.pause();});
  engine.attachMedia(video);engine.loadSource(source.url);
  return ()=>{video.removeEventListener('error',error);cleanup();};
}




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
function startAuthorizedInline(){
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

startAuthorizedInline();
})();

// ==UserScript==
// @name         G.O.A.T - Local Inline Player
// @namespace    https://github.com/DeadShot472/Universal-Embed-Player
// @version      0.7.0
// @description  Play authorized local videos in Telegram message bubbles.
// @match        https://web.telegram.org/*
// @resource     goatDomains https://raw.githubusercontent.com/DeadShot472/Universal-Embed-Player/refs/heads/main/config/allowed-domains.json
// @grant        GM_getResourceText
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



const LOCAL_ORIGIN='http://127.0.0.1:43127';
function localMediaUrl(input){
  try{
    const u=new URL(input);
    if(u.origin!==LOCAL_ORIGIN || u.username || u.password || u.search || u.hash ||
      !/^\/media\/[a-f0-9]{48}$/.test(u.pathname))return null;
    return u.href;
  }catch{return null;}
}
function bubbleMount(anchor){
  const wrapper=anchor.closest('.message-content-wrapper');
  const bubble=anchor.closest('.bubble');
  const media=wrapper?.querySelector('.media-inner')||bubble?.querySelector('.media-container');
  // Do not replace Telegram-owned children; attach to a message-level wrapper.
  return media?.closest('.message-content-wrapper')||anchor.closest('.bubble-content-wrapper')||
    wrapper||anchor.closest('.translatable-message')||bubble||null;
}
const mounted=new WeakMap();
function openInline(anchor,link,doc=document){
  const mount=bubbleMount(anchor);
  if(!mount){doc.defaultView.open(link.url,'_blank','noopener,noreferrer');return;}
  const existing=mounted.get(mount);
  if(existing){existing.scrollIntoView({block:'nearest'});return;}
  const el=(tag,label)=>{const e=doc.createElement(tag);if(label)e.textContent=label;return e;};
  const host=el('div');host.style.cssText='display:block;width:100%;min-width:0;margin:8px 0;box-sizing:border-box';
  const root=host.attachShadow({mode:'closed'});
  const style=el('style',`
    section{background:#202936;color:#f1f5f9;border:1px solid #526479;border-radius:9px;padding:10px;font:13px/1.45 system-ui;box-sizing:border-box;max-width:100%}
    .row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:7px 0} h3{font-size:14px;margin:0}
    button,a{font:inherit;color:inherit;background:#34475c;border:1px solid #64758a;border-radius:6px;padding:6px 8px;text-decoration:none;cursor:pointer} input[type=url]{font:inherit;width:100%;min-width:0;box-sizing:border-box;background:#131c29;color:#fff;border:1px solid #64758a;padding:7px;border-radius:5px}
    video{width:100%;max-height:60vh;display:block;border-radius:6px;background:#000;object-fit:contain} p{margin:7px 0;overflow-wrap:anywhere} [hidden]{display:none!important}
  `);
  const panel=el('section'),top=el('div');top.className='row';top.append(el('h3','G.O.A.T • Local video'));
  const close=el('button','Close');top.append(close);
  const row=el('div');row.className='row';
  const official=el('a','Download on TeraBox');official.href=link.url;official.target='_blank';official.rel='noopener noreferrer';
  const catalog=el('a','Local media catalog');catalog.href=LOCAL_ORIGIN+'/';catalog.target='_blank';catalog.rel='noopener noreferrer';
  const fileButton=el('button','Choose video file');
  row.append(official,catalog,fileButton);
  const urlInput=el('input');urlInput.type='url';urlInput.placeholder='Paste local media URL';urlInput.setAttribute('aria-label','Local media URL');urlInput.autocomplete='off';
  const load=el('button','Play local stream');
  const file=el('input');file.type='file';file.accept='video/*';file.hidden=true;
  const status=el('p','Download the authorized file on TeraBox, then select it or paste its G.O.A.T local URL.');status.setAttribute('role','status');
  const video=el('video');video.controls=true;video.playsInline=true;video.preload='metadata';video.hidden=true;
  panel.append(top,row,urlInput,load,file,status,video);root.append(style,panel);
  mount.append(host);mounted.set(mount,host);
  let objectUrl=null,closed=false,observer;
  const clear=()=>{
    video.pause();video.removeAttribute('src');video.load();
    if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl=null;}
  };
  const show=(src,local)=>{
    clear();video.hidden=false;
    if(local)video.removeAttribute('crossorigin');else video.crossOrigin='anonymous';
    video.src=src;status.textContent='Loading video…';
  };
  load.onclick=()=>{
    const url=localMediaUrl(urlInput.value.trim());
    if(!url){status.textContent='Only a G.O.A.T URL from the local catalog is accepted.';return;}
    urlInput.value='';show(url,false);
  };
  fileButton.onclick=()=>file.click();
  file.onchange=()=>{
    const selected=file.files?.[0];if(!selected)return;
    clear();
    const src=URL.createObjectURL(selected);show(src,true);objectUrl=src;file.value='';
  };
  video.addEventListener('loadedmetadata',()=>{status.textContent='Loaded. Press play or seek using the native controls.';});
  video.addEventListener('playing',()=>{status.textContent='Playing locally.';});
  video.addEventListener('error',()=>{status.textContent='Unable to play. Check the local server and browser permissions, or choose the downloaded file directly.';});
  const cleanup=()=>{if(closed)return;closed=true;observer?.disconnect();clear();host.remove();mounted.delete(mount);};
  close.onclick=cleanup;
  observer=new MutationObserver(()=>{if(!host.isConnected)cleanup();});
  observer.observe(doc.body,{childList:true,subtree:true});
  // Keep media controls from triggering Telegram's bubble click handlers.
  for(const name of ['click','dblclick','pointerdown'])panel.addEventListener(name,e=>e.stopPropagation());
}
function startInline(){
  let config;
  try{config=JSON.parse(GM_getResourceText('goatDomains'));}catch{console.warn('[G.O.A.T Inline] Domain list unavailable.');return;}
  window.addEventListener('click',event=>{
    if(!event.isTrusted||event.button!==0||!event.altKey||!event.shiftKey||event.ctrlKey||event.metaKey||event.defaultPrevented)return;
    const anchor=event.composedPath().find(n=>n?.tagName==='A');
    const link=parseShareUrl(anchor?.href,config);if(!link)return;
    event.preventDefault();event.stopImmediatePropagation();openInline(anchor,link);
  },true);
  console.info('[G.O.A.T Inline] 0.7.0 ready. Shift+Alt-click a supported share link.');
}

startInline();
})();

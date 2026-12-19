// ==UserScript==
// @name         G.O.A.T - Official Frame Lab
// @namespace    https://github.com/DeadShot472/Universal-Embed-Player
// @version      0.6.3
// @description  Test first-party TeraBox playback in Telegram, respecting browser framing rules.
// @match        https://web.telegram.org/*
// @match        https://terabox.com/*
// @match        https://www.terabox.com/*
// @match        https://terabox.app/*
// @match        https://www.terabox.app/*
// @match        https://1024tera.com/*
// @match        https://www.1024tera.com/*
// @match        https://dm.1024tera.com/*
// @match        https://1024terabox.com/*
// @match        https://www.1024terabox.com/*
// @match        https://teraboxapp.com/*
// @match        https://www.teraboxapp.com/*
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// ==/UserScript==
(()=>{
"use strict";
// First-party frame experiment: no privileged requests, cookies, or media URLs.
const TELEGRAM_ORIGIN = 'https://web.telegram.org';
const FRAME_HOSTS = ['terabox.com','www.terabox.com','terabox.app','www.terabox.app','1024tera.com','www.1024tera.com','dm.1024tera.com','1024terabox.com','www.1024terabox.com','teraboxapp.com','www.teraboxapp.com'];
const FRAME_ORIGINS = FRAME_HOSTS.map(host => 'https://' + host);
const PROTOCOL = 'goat-official-frame-v1';
function frameShareUrl(input) {
  try {
    const url = new URL(input);
    if (!FRAME_ORIGINS.includes(url.origin) || url.username || url.password) return null;
    const path = /^\/s\/([\w-]{1,256})\/?$/.exec(url.pathname);
    const query = url.searchParams.getAll('surl');
    if (path && !query.length) return url.origin + '/s/' + path[1];
    if (!['/share/init','/share/link','/sharing/link'].includes(url.pathname) ||
        query.length !== 1 || !/^[\w-]{1,256}$/.test(query[0])) return null;
    return url.origin + url.pathname + '?surl=' + encodeURIComponent(query[0]);
  } catch { return null; }
}
function frameResult(before,after) {
  if (!before || !after) return {result:'no-video'};
  const num = n => Number.isFinite(n) ? Math.round(n*100)/100 : null;
  const advancing = !before.paused && !after.paused && !before.seeking && !after.seeking &&
    Number.isFinite(before.position) && Number.isFinite(after.position) &&
    before.position > 30 && after.position - before.position >= 0.5 && after.position - before.position <= 4 &&
    before.duration === after.duration && after.errorCode === null;
  return {result:advancing?'official-frame-playback':'official-frame-not-verified',
    duration:num(after.duration),position:num(after.position),errorCode:Number.isInteger(after.errorCode)?after.errorCode:null};
}
function snapshot(v) {
  if (!v) return null;
  return {position:v.currentTime,duration:v.duration,paused:v.paused,seeking:v.seeking,errorCode:v.error?.code??null};
}
function installFrameReporter(win=window, doc=document) {
  if (win.parent === win || !FRAME_ORIGINS.includes(win.location.origin)) return;
  let busy=false;
  win.addEventListener('message',event=>{
    const q=event.data;
    if (event.origin!==TELEGRAM_ORIGIN || event.source!==win.parent ||
        q?.protocol!==PROTOCOL || q.kind!=='probe' ||
        typeof q.nonce!=='string' || !/^[a-f0-9-]{36}$/.test(q.nonce) || busy) return;
    busy=true;
    const v=doc.querySelector('video#videoplayer_html5_api') ||
      [...doc.querySelectorAll('video')].find(v=>!v.paused && v.readyState>=2);
    const before=snapshot(v);
    win.setTimeout(()=>{
      busy=false;
      const result=frameResult(before,v?.isConnected?snapshot(v):null);
      win.parent.postMessage({protocol:PROTOCOL,kind:'result',nonce:q.nonce,...result},TELEGRAM_ORIGIN);
    },1500);
  });
  win.parent.postMessage({protocol:PROTOCOL,kind:'ready'},TELEGRAM_ORIGIN);
}
let activeDialog=null;
function openOfficialFrame(input,doc=document,win=window) {
  const url=frameShareUrl(input);
  if (!url) { win.alert('Unsupported share URL. Only tested TeraBox hosts are accepted.'); return; }
  activeDialog?.close();
  const host=doc.createElement('div'), shadow=host.attachShadow({mode:'closed'});
  const style=doc.createElement('style');
  style.textContent=`
    dialog{width:min(900px,94vw);max-height:94vh;overflow:auto;background:#202936;color:#f1f5f9;border:1px solid #526479;border-radius:12px;padding:14px;font:14px/1.5 system-ui}
    dialog::backdrop{background:#0009} header{display:flex;justify-content:space-between;align-items:center;gap:8px} h2{font-size:17px;margin:0} .actions{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}
    button,a{font:inherit;background:#34475c;color:#fff;border:1px solid #65758a;padding:8px 11px;border-radius:6px;cursor:pointer;text-decoration:none}
    iframe{width:100%;height:min(60vh,630px);border:1px solid #65758a;border-radius:6px;background:white} pre{white-space:pre-wrap;font-size:12px} p{margin:8px 0}
  `;
  const el=(tag,label)=>{const n=doc.createElement(tag);if(label)n.textContent=label;return n;};
  const dialog=el('dialog');dialog.setAttribute('aria-label','G.O.A.T official frame');
  const header=el('header'),close=el('button','Close');header.append(el('h2','G.O.A.T • Official frame test 0.6.3'),close);
  const note=el('p','This loads the official share, not an external resolver. Use your saved or owned video. If the site blocks framing or requires login, open the official tab instead; do not change browser security settings.');
  const actions=el('div');actions.className='actions';
  const open=el('a','Open official share');open.href=url;open.target='_blank';open.rel='noopener noreferrer';
  const check=el('button','Verify playback');const copy=el('button','Copy result');
  actions.append(open,check,copy);
  const status=el('p','Loading official page…');status.setAttribute('role','status');
  const frame=el('iframe');frame.title='Official TeraBox share';frame.referrerPolicy='origin';
  frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-forms');
  frame.setAttribute('allow','fullscreen; picture-in-picture');frame.allowFullscreen=true;
  const output=el('pre');
  let result={result:'not-verified'},timer=null,pending=null,closed=false,reporterOrigin=null;
  const show=(message,report)=>{status.textContent=message;result=report;output.textContent=JSON.stringify(result,null,2);};
  const finish=(message,report)=>{clearTimeout(timer);pending=null;check.disabled=false;show(message,report);};
  const onMessage=event=>{
    const d=event.data;
    if(closed || event.source!==frame.contentWindow || !FRAME_ORIGINS.includes(event.origin) || d?.protocol!==PROTOCOL) return;
    if(d.kind==='ready') { reporterOrigin=event.origin; if(pending) frame.contentWindow?.postMessage({protocol:PROTOCOL,kind:'probe',nonce:pending},reporterOrigin); return; }
    if(!pending || d.kind!=='result' || d.nonce!==pending) return;
    if(!['no-video','official-frame-not-verified','official-frame-playback'].includes(d.result)) return;
    const safe={result:d.result,duration:Number.isFinite(d.duration)?d.duration:null,
      position:Number.isFinite(d.position)?d.position:null,errorCode:Number.isInteger(d.errorCode)?d.errorCode:null};
    finish(d.result==='official-frame-playback'?'Confirmed: official media advanced inside Telegram.':'Frame responded, but full playback was not verified.',safe);
  };
  win.addEventListener('message',onMessage);
  frame.addEventListener('load',()=>{if(!pending)show('Frame navigation completed. This alone does not prove framing or playback worked.',{result:'frame-navigation-only'});});
  check.onclick=()=>{
    if(pending)return;
    pending=win.crypto.randomUUID();check.disabled=true;
    show('Checking official video for 1.5 seconds…',{result:'checking'});
    if(reporterOrigin) frame.contentWindow?.postMessage({protocol:PROTOCOL,kind:'probe',nonce:pending},reporterOrigin);
    timer=win.setTimeout(()=>finish('No verified response. The site may block embedding, the script may not be running in the frame, or the page may require login. Use the official tab instead.',{result:'no-response'}),6000);
  };
  copy.onclick=async()=>{try{await win.navigator.clipboard.writeText(JSON.stringify(result,null,2));copy.textContent='Copied';}catch{copy.textContent='Copy shown result';}};
  close.onclick=()=>dialog.close();
  const cleanup=()=>{if(closed)return;closed=true;clearTimeout(timer);win.removeEventListener('message',onMessage);frame.remove();host.remove();if(activeDialog===dialog)activeDialog=null;};
  dialog.addEventListener('close',cleanup,{once:true});
  dialog.append(header,note,actions,status,frame,output);shadow.append(style,dialog);doc.body.append(host);
  try{dialog.showModal();activeDialog=dialog;frame.src=url;}catch{cleanup();}
}
function startOfficialFrameLab(win=window,doc=document) {
  if(win.location.origin===TELEGRAM_ORIGIN && win.top===win) {
    GM_registerMenuCommand('G.O.A.T: Test official frame',()=>{
      const input=win.prompt('Enter the TeraBox share URL:');if(input)openOfficialFrame(input,doc,win);
    });
    win.addEventListener('click',event=>{
      if(!event.isTrusted || event.button!==0 || !event.altKey || !event.shiftKey ||
         event.ctrlKey || event.metaKey || event.defaultPrevented)return;
      const anchor=event.composedPath().find(n=>n?.tagName==='A');
      if(!frameShareUrl(anchor?.href))return;
      event.preventDefault();event.stopImmediatePropagation();openOfficialFrame(anchor.href,doc,win);
    },true);
  }else installFrameReporter(win,doc);
}

startOfficialFrameLab();
})();

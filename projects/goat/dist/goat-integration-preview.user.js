// ==UserScript==
// @name         G.O.A.T for Telegram - Integration Preview
// @namespace    https://github.com/DeadShot472
// @version      0.5.0
// @description  Opt-in Telegram share actions and permitted local playback
// @author       DeadShot472
// @match        https://web.telegram.org/*
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @connect      raw.githubusercontent.com
// @connect      terabox.com
// @connect      teraboxapp.com
// @connect      terabox.app
// @connect      1024tera.com
// @connect      dm.1024tera.com
// @connect      1024terabox.com
// @connect      teraboxlink.com
// @run-at       document-idle
// ==/UserScript==

(function(){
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



// Proposed boundary for a metadata provider. No network calls or URL resolution.
function normalizeMetadata(payload) {
  if (!payload || (payload.errno !== 0 && payload.errno !== '0')) {
    throw new Error('Metadata request did not succeed');
  }
  if (!Array.isArray(payload.list)) throw new TypeError('Invalid metadata list');
  return payload.list.map(file => {
    const name = file?.server_filename;
    const directory = file?.isdir;
    if (typeof name !== 'string' || !name.trim() || ![0, 1, '0', '1'].includes(directory)) {
      throw new TypeError('Invalid file metadata');
    }
    const rawSize = file.size;
    const size = typeof rawSize === 'number' || (typeof rawSize === 'string' && /^\d+$/.test(rawSize))
      ? Number(rawSize) : NaN;
    const rawId = file.fs_id;
    const id = typeof rawId === 'string' && /^\d+$/.test(rawId)
      ? rawId : Number.isSafeInteger(rawId) && rawId >= 0 ? String(rawId) : null;
    return Object.freeze({
      name,
      id,
      sizeBytes: Number.isSafeInteger(size) && size >= 0 ? size : null,
      isDirectory: directory === 1 || directory === '1',
      mediaStatus: 'unresolved'
    });
  });
}





// Adapted from DeadShot472's Extraction Lab v0.1.1. Only the file list is requested.
function metadataShareId(link) {
  if (!link) return null;
  const path = new URL(link.url).pathname;
  return path.startsWith('/s/') && link.shareCode.startsWith('1')
    ? link.shareCode.slice(1) || null : path.startsWith('/s/') ? null : link.shareCode;
}

function extractPageToken(html) {
  if (typeof html !== 'string') return null;
  const patterns = [
    /window\.jsToken\s*=\s*["']([^"']+)["']/,
    /["']jsToken["']\s*:\s*["']([^"']+)["']/,
    /fn%28%22([a-zA-Z0-9_-]+)%22%29/i
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) return match[1];
  }
  return null;
}

// Report response shape only; a flag value or URL format is not authorization.
function describeMediaMetadata(file, index) {
  const value = file?.dlink;
  let directLink = value == null ? 'missing' : 'empty';
  if (typeof value === 'string' && value.trim()) {
    directLink = 'other';
    try {
      const u = new URL(value);
      if (u.protocol === 'https:' && !u.username && !u.password) directLink = 'https-url';
    } catch { /* Non-URL value. */ }
  } else if (value != null && typeof value !== 'string') directLink = 'other';
  const flag = file?.play_forbid;
  const playForbidRaw = flag == null ? 'missing' :
    flag === '0' || flag === 0 ? '0' : flag === '1' || flag === 1 ? '1' : 'other';
  const number = x => typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : null;
  return { item: index + 1, directLink, playForbidRaw,
    durationRaw: number(file?.duration), width: number(file?.width), height: number(file?.height),
    mediaAuthorization: 'unverified' };
}

async function readShareMetadata(input, config, request, onStatus = () => {}) {
  const original = parseShareUrl(input, config);
  if (!metadataShareId(original)) throw new Error('Unsupported share URL.');
  onStatus('Requesting TeraBox sharing page...');
  const page = await request(original.url);
  const finalUrl = page.finalUrl || original.url;
  const originUrl = validateShareOrigin(finalUrl, config);
  if (!originUrl) throw new Error('Unsupported redirect destination.');
  const finalLink = parseShareUrl(finalUrl, config);
  const shareId = metadataShareId(finalLink) || metadataShareId(original);
  const token = extractPageToken(page.responseText);
  if (!token) throw new Error('Session token unavailable. Open the official share page; login or verification may be required.');
  onStatus('Sharing page received; metadata session detected.');
  const endpoint = new URL('/share/list', originUrl.origin);
  endpoint.search = new URLSearchParams({
    app_id: '250528', web: '1', channel: '0', jsToken: token,
    shorturl: shareId, root: '1', page: '1', num: '100', by: 'name', order: 'asc'
  }).toString();
  onStatus('Requesting file metadata...');
  const response = await request(endpoint.href);
  const responseUrl = validateShareOrigin(response.finalUrl || endpoint.href, config);
  if (!responseUrl || responseUrl.origin !== endpoint.origin) throw new Error('Unexpected metadata response origin.');
  let payload;
  try { payload = JSON.parse(response.responseText); }
  catch { throw new Error('Metadata response was not JSON.'); }
  if (payload?.errno !== 0 && payload?.errno !== '0') {
    const code = String(payload?.errno ?? '');
    throw new Error(/^[-]?\d{1,12}$/.test(code) ? 'TeraBox metadata error: ' + code : 'TeraBox metadata request did not succeed.');
  }
  const files = normalizeMetadata(payload);
  return {
    files,
    // Only property presence; never log raw responses or URL/token values.
    diagnostics: {
      errno: 0,
      fileCount: files.length,
      directUrlPresent: payload.list.filter(f => typeof f?.dlink === 'string' && Boolean(f.dlink)).length,
      firstPageOnly: true,
      mediaFields: payload.list.map(describeMediaMetadata)
    }
  };
}



// Local file playback only. Never accepts a remote URL or fetches media.
function isLocalVideo(file) {
  return Boolean(file && typeof file.name === 'string' && file.size > 0 &&
    (typeof file.type === 'string' && file.type.startsWith('video/') ||
     (!file.type || file.type === 'application/octet-stream') && /\.(mp4|m4v|webm|ogv|mov|mkv)$/i.test(file.name)));
}

function localPlaybackSnapshot(video) {
  return {
    durationSeconds: Number.isFinite(video.duration) ? Math.round(video.duration * 100) / 100 : null,
    currentTimeSeconds: Number.isFinite(video.currentTime) ? Math.round(video.currentTime * 100) / 100 : null,
    width: video.videoWidth || null,
    height: video.videoHeight || null,
    seekableRanges: video.seekable?.length ?? 0,
    ended: Boolean(video.ended)
  };
}

let activeLocalPlayer = null;
function openLocalPlayer() {
  if (activeLocalPlayer) { activeLocalPlayer.focus(); return; }
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none';
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = `
    dialog {color-scheme:dark;pointer-events:auto;box-sizing:border-box;max-width:min(720px,92vw);width:100%;max-height:92vh;overflow:auto;padding:18px;border:1px solid #475569;border-radius:12px;color:#f1f5f9;background:#18212d;font:14px system-ui,sans-serif}
    dialog::backdrop {background:rgba(0,0,0,.65)}
    header {display:flex;align-items:center;justify-content:space-between;gap:16px}
    h2 {font-size:18px;margin:0}
    button {cursor:pointer;border:1px solid #64748b;background:#263648;color:inherit;border-radius:6px;padding:7px 12px;font:inherit}
    input {max-width:100%;margin:12px 0;color:inherit;font:inherit}
    video {display:block;width:100%;max-height:55vh;background:#000;border-radius:6px}
    p {line-height:1.5;margin:12px 0 0;overflow-wrap:anywhere}
    [role=status] {color:#b8c8dc}
  `;
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', 'G.O.A.T local playback test');
  const header = document.createElement('header');
  const title = document.createElement('h2');
  title.textContent = 'G.O.A.T • Local playback test';
  const close = document.createElement('button');
  close.type = 'button'; close.textContent = 'Close';
  header.append(title, close);
  const help = document.createElement('p');
  help.textContent = 'Choose a video you own or downloaded through an authorized channel. It stays on this device.';
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'video/*,.mp4,.m4v,.webm,.ogv,.mov,.mkv';
  input.setAttribute('aria-label', 'Select local video');
  const video = document.createElement('video');
  video.controls = true; video.playsInline = true; video.preload = 'metadata';
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.textContent = 'Waiting for a local video.';
  dialog.append(header, help, input, video, status);
  shadow.append(style, dialog);
  document.body.append(host);
  let objectUrl = null;
  let past30Reported = false;
  let completed = false;
  function release() {
    video.pause();
    video.removeAttribute('src');
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
    video.load();
  }
  function cleanup() {
    if (completed) return;
    completed = true;
    release();
    host.remove();
    activeLocalPlayer = null;
  }
  function report(event) {
    if (!objectUrl || completed) return;
    const snapshot = localPlaybackSnapshot(video);
    console.info('[G.O.A.T] Local playback ' + event + ':', snapshot);
    status.textContent = event + ' • Duration: ' + (snapshot.durationSeconds ?? 'unknown') +
      ' s • Position: ' + (snapshot.currentTimeSeconds ?? 'unknown') + ' s';
  }
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    release(); past30Reported = false;
    if (!isLocalVideo(file)) { status.textContent = 'Select a non-empty video file.'; return; }
    objectUrl = URL.createObjectURL(file);
    video.src = objectUrl;
    status.textContent = 'Loading local video…';
  });
  video.addEventListener('loadedmetadata', () => report('metadata loaded'));
  video.addEventListener('playing', () => report('playing'));
  video.addEventListener('seeked', () => report('seek completed'));
  video.addEventListener('ended', () => report('ended'));
  video.addEventListener('timeupdate', () => {
    if (!past30Reported && video.currentTime > 30 && !video.seeking && !video.paused) {
      past30Reported = true; report('position passed 30 seconds');
    }
  });
  video.addEventListener('error', () => {
    if (!objectUrl || completed) return;
    status.textContent = 'Browser could not play this local file. Media error: ' + (video.error?.code ?? 'unknown');
    console.info('[G.O.A.T] Local playback error code:', video.error?.code ?? null);
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', cleanup, { once:true });
  try { dialog.showModal(); activeLocalPlayer = dialog; }
  catch { cleanup(); throw new Error('Could not open local playback test.'); }
}




const CONFIG_URL = 'https://raw.githubusercontent.com/DeadShot472/Universal-Embed-Player/refs/heads/main/config/allowed-domains.json';
// Restrict requests to the six TeraBox domains granted by the original lab.
const LAB_DOMAINS = ['terabox.com', 'teraboxapp.com', 'terabox.app', '1024tera.com', '1024terabox.com', 'teraboxlink.com'];

function gmGet(url, anonymous) {
  return new Promise((resolve, reject) => {
    GM_xmlhttpRequest({
      method: 'GET', url, timeout: 15000, anonymous,
      onload(response) {
        if (response.status >= 200 && response.status < 300) resolve(response);
        else reject(new Error('HTTP ' + response.status));
      },
      onerror: () => reject(new Error('Network request failed.')),
      ontimeout: () => reject(new Error('Request timed out.')),
      onabort: () => reject(new Error('Request aborted.'))
    });
  });
}
async function loadLabConfig() {
  const response = await gmGet(CONFIG_URL, true);
  if (response.finalUrl && new URL(response.finalUrl).href !== CONFIG_URL) throw new Error('Unexpected domain-list redirect.');
  let parsed;
  try { parsed = JSON.parse(response.responseText); } catch { throw new Error('Invalid domain-list JSON.'); }
  if (!Array.isArray(parsed?.domains)) throw new Error('Invalid domain list.');
  return { domains: LAB_DOMAINS.filter(d => parsed.domains.includes(d)) };
}

// Metadata requests are restricted to the configured origins and use the browser session.
function createMetadataRequest(config) {
  return async url => {
    if (!validateShareOrigin(url, config)) throw new Error('Unsupported request origin.');
    const response = await gmGet(url, false);
    if (!validateShareOrigin(response.finalUrl || url, config)) throw new Error('Unsupported response origin.');
    return response;
  };
}







// Only an explicit Alt + primary-click on a recognized share triggers G.O.A.T.
function selectShareGesture(event, href, config) {
  if (!event?.isTrusted || event.button !== 0 || !event.altKey || event.ctrlKey ||
    event.metaKey || event.shiftKey || event.defaultPrevented) return null;
  return parseShareUrl(href, config);
}
let currentShareDialog = null;
function openShareActions(link, config) {
  if (currentShareDialog) currentShareDialog.close();
  const host = document.createElement('div');
  const shadow = host.attachShadow({mode:'closed'});
  const style = document.createElement('style');
  style.textContent = `
    dialog{color-scheme:dark;background:#18212d;color:#f1f5f9;border:1px solid #475569;border-radius:12px;box-sizing:border-box;padding:18px;width:min(480px,92vw);max-height:88vh;overflow:auto;font:14px system-ui,sans-serif}dialog::backdrop{background:#0009}
    header{display:flex;align-items:center;justify-content:space-between;gap:12px}h2{font-size:18px;margin:0}
    button,a.action{box-sizing:border-box;cursor:pointer;display:inline-block;text-align:center;text-decoration:none;color:inherit;font:inherit;padding:8px 12px;border:1px solid #64748b;border-radius:7px;background:#263648}
    button:disabled{opacity:.6;cursor:default}a.primary{background:#28659b;border-color:#528dc1}p{line-height:1.5}section{display:flex;flex-wrap:wrap;gap:8px}ul{max-height:25vh;overflow:auto;padding-left:20px;overflow-wrap:anywhere}li{padding:4px 0}button:focus-visible,a:focus-visible{outline:2px solid #93c5fd;outline-offset:2px}
  `;
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label','G.O.A.T share actions');
  const header = document.createElement('header'), title = document.createElement('h2');
  title.textContent='G.O.A.T for Telegram';
  const close=document.createElement('button');close.type='button';close.textContent='Close';header.append(title,close);
  const info=document.createElement('p');info.textContent='Open the official share to save or download the file with your account. Remote playback in G.O.A.T is not available yet.';
  const actions=document.createElement('section');
  const official=document.createElement('a'); official.href=link.url;official.target='_blank';official.rel='noopener noreferrer';official.className='action primary';official.textContent='Open official share';
  const inspect=document.createElement('button');inspect.type='button';inspect.textContent='Inspect metadata';
  const local=document.createElement('button');local.type='button';local.textContent='Play local video';
  actions.append(official,inspect,local);
  const status=document.createElement('p');status.setAttribute('role','status');status.textContent='Metadata is requested only when you choose Inspect.';
  const list=document.createElement('ul');
  dialog.append(header,info,actions,status,list);shadow.append(style,dialog);document.body.append(host);
  let closed=false;
  const cleanup=()=>{if(closed)return;closed=true;host.remove();if(currentShareDialog===dialog)currentShareDialog=null;};
  close.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',cleanup,{once:true});
  local.addEventListener('click',()=>{dialog.close();cleanup();openLocalPlayer();});
  inspect.addEventListener('click',async()=>{
    inspect.disabled=true;list.replaceChildren();status.textContent='Requesting metadata…';
    try {
      const response=await readShareMetadata(link.url,config,createMetadataRequest(config));
      if(closed)return;
      status.textContent=response.files.length+' item(s), first page only. Media access remains unverified.';
      for(const file of response.files){
        const row=document.createElement('li');row.textContent=file.name+' • '+(file.isDirectory?'Folder':file.sizeBytes===null?'Size unknown':(file.sizeBytes/1048576).toFixed(2)+' MiB');list.append(row);
      }
    } catch { if(!closed)status.textContent='Metadata unavailable. Use the official site or try again.'; }
    finally { if(!closed)inspect.disabled=false; }
  });
  try{dialog.showModal();currentShareDialog=dialog;}catch{cleanup();}
}

async function startTelegramIntegration() {
  let config;
  try { config=await loadLabConfig(); } catch { console.warn('[G.O.A.T Integration] Domain list unavailable; links untouched.'); return; }
  window.addEventListener('click',event=>{
    const anchor=event.composedPath().find(node=>node?.tagName==='A' && typeof node.href==='string');
    const link=selectShareGesture(event,anchor?.href,config);
    if(!link)return;
    event.preventDefault();event.stopImmediatePropagation();openShareActions(link,config);
  },true);
  GM_registerMenuCommand('G.O.A.T: Open share actions',()=>{
    const input=window.prompt('Enter an authorized TeraBox share URL:');
    if(!input)return;
    const link=parseShareUrl(input,config);
    if(!link){alert('Unsupported share URL.');return;}
    openShareActions(link,config);
  });
  console.info('[G.O.A.T Integration] v0.5.0 ready. Alt-click a supported share link.');
}


startTelegramIntegration();
})();

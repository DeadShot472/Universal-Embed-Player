// ==UserScript==
// @name         G.O.A.T - Session Bridge
// @namespace    https://github.com/DeadShot472/Universal-Embed-Player
// @version      0.8.0
// @description  Display a user-selected authorized browser tab in Telegram, without recording or a resolver.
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



function stopTracks(stream) {
  for (const track of stream?.getTracks() || []) track.stop();
}

async function requestTabCapture(mediaDevices) {
  if (typeof mediaDevices?.getDisplayMedia !== 'function')
    throw new Error('Tab sharing is unavailable in this browser.');
  const stream = await mediaDevices.getDisplayMedia({
    video: {displaySurface: 'browser'},
    audio: true,
    preferCurrentTab: false,
    selfBrowserSurface: 'exclude',
    systemAudio: 'exclude',
    surfaceSwitching: 'exclude'
  });
  const tracks = stream.getVideoTracks();
  if (tracks.length !== 1 || tracks[0].getSettings().displaySurface !== 'browser' ||
      tracks[0].readyState !== 'live') {
    stopTracks(stream);
    throw new Error('Choose a browser tab, not a window or screen. No capture was kept.');
  }
  return stream;
}

function findMount(anchor) {
  return anchor.closest('.bubble-content-wrapper') ||
    anchor.closest('.message-content-wrapper') ||
    anchor.closest('.translatable-message') || anchor.closest('.bubble');
}

const mounted = new WeakMap();
let captureOwner = null;

function openSessionBridge(anchor, link, doc = document) {
  const mount = findMount(anchor);
  if (!mount) return;
  const old = mounted.get(mount);
  if (old?.isConnected) {old.scrollIntoView({block:'nearest'}); return;}
  const el = (tag, label) => {
    const node = doc.createElement(tag);
    if (label) node.textContent = label;
    if (tag === 'button') node.type = 'button';
    return node;
  };
  const host = el('div');
  host.style.cssText = 'display:block;width:100%;min-width:0;box-sizing:border-box;margin:8px 0';
  const shadow = host.attachShadow({mode:'closed'});
  const style = el('style', `
    section{font:13px/1.45 system-ui,sans-serif;color:#e8edf4;background:#232c37;border:1px solid #536477;border-radius:10px;padding:12px;box-sizing:border-box}
    header,.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
    header{justify-content:space-between} strong{font-size:14px}
    .row{margin:8px 0} p{margin:8px 0;overflow-wrap:anywhere}
    button,a{font:inherit;color:inherit;background:#38485b;border:1px solid #657589;border-radius:6px;padding:7px 10px;cursor:pointer;text-decoration:none}
    button:disabled{opacity:.5;cursor:default} button:focus-visible,a:focus-visible{outline:2px solid #93c5fd;outline-offset:2px}
    video{width:100%;max-height:60vh;object-fit:contain;background:#000;display:block;border-radius:7px}
    [hidden]{display:none!important}
  `);
  const panel = el('section'), header = el('header'), row = el('div');
  row.className = 'row';
  const close = el('button','Close');
  header.append(el('strong','G.O.A.T • Live tab'),close);
  const instructions = el('p','Open the official share, sign in and save if required. Start authorized playback there. Return here and select only that TeraBox tab in the browser picker.');
  const official = el('a','Open TeraBox');
  official.href = link.url; official.target = '_blank'; official.rel = 'noopener noreferrer';
  const start = el('button','Share TeraBox tab');
  const stop = el('button','Stop sharing');
  const audio = el('button','Unmute mirror');
  stop.disabled = true; audio.hidden = true;
  row.append(official,start,stop,audio);
  const status = el('p','Not sharing. Nothing is recorded or sent anywhere.');
  status.setAttribute('role','status');
  const video = el('video');
  video.autoplay = true; video.muted = true; video.playsInline = true; video.hidden = true;
  panel.append(header,instructions,row,status,video);
  shadow.append(style,panel);
  mount.append(host); mounted.set(mount,host);
  let stream = null, pending = false, closed = false, observer;
  const owner = {};
  const reset = (message) => {
    const previous = stream; stream = null;
    stopTracks(previous);
    video.pause(); video.srcObject = null; video.hidden = true; video.muted = true;
    audio.hidden = true; audio.textContent = 'Unmute mirror';
    start.disabled = pending; stop.disabled = true;
    if (!pending && captureOwner === owner) captureOwner = null;
    status.textContent = message;
  };
  const cleanup = () => {
    if (closed) return; closed = true;
    observer?.disconnect();
    doc.defaultView.removeEventListener('pagehide',cleanup);
    reset('Closed.'); host.remove();
    if (mounted.get(mount) === host) mounted.delete(mount);
  };
  close.onclick = cleanup;
  stop.onclick = () => reset('Sharing stopped.');
  audio.onclick = () => {
    video.muted = !video.muted;
    audio.textContent = video.muted ? 'Unmute mirror' : 'Mute mirror';
  };
  start.onclick = async () => {
    if (closed || pending || stream) return;
    if (captureOwner) {status.textContent = 'Stop the other G.O.A.T sharing session first.';return;}
    captureOwner = owner; pending = true; start.disabled = true;
    status.textContent = 'Choose only the official TeraBox browser tab. Cancel if unavailable.';
    try {
      const selected = await requestTabCapture(doc.defaultView.navigator.mediaDevices);
      if (closed || !host.isConnected) {stopTracks(selected);return;}
      stream = selected;
      const track = selected.getVideoTracks()[0];
      track.addEventListener('ended',()=>{if(stream === selected) reset('Browser stopped sharing.');},{once:true});
      video.hidden = false; video.srcObject = selected;
      stop.disabled = false; audio.hidden = selected.getAudioTracks().length === 0;
      status.textContent = 'Live mirror connected. Use the official tab to play, pause or seek.';
      try { await video.play(); } catch {
        if (stream === selected) reset('Unable to display the shared tab. Start again.');
      }
    } catch (error) {
      if (!closed) status.textContent = error.name === 'NotAllowedError'
        ? 'Sharing was denied, cancelled, or blocked by browser policy.'
        : error.message || 'Unable to share the browser tab.';
    } finally {
      pending = false;
      if (!stream && captureOwner === owner) captureOwner = null;
      start.disabled = !!stream;
    }
  };
  video.addEventListener('error',()=>{if(stream)reset('Playback unavailable. Sharing stopped.');});
  observer = new doc.defaultView.MutationObserver(()=>{if(!host.isConnected)cleanup();});
  observer.observe(doc.body,{childList:true,subtree:true});
  doc.defaultView.addEventListener('pagehide',cleanup);
  for (const name of ['click','dblclick','pointerdown','keydown','keyup'])
    panel.addEventListener(name,e=>e.stopPropagation());
}

function startBridge() {
  let config;
  try {config = JSON.parse(GM_getResourceText('goatDomains'));} catch {
    console.warn('[G.O.A.T Bridge] Domain list unavailable.'); return;
  }
  window.addEventListener('click',event=>{
    if (!event.isTrusted || event.button !== 0 || !event.altKey || !event.shiftKey ||
        event.ctrlKey || event.metaKey || event.defaultPrevented) return;
    const anchor = event.composedPath().find(node=>node?.tagName === 'A');
    const link = parseShareUrl(anchor?.href,config);
    if (!link || !findMount(anchor)) return;
    event.preventDefault(); event.stopImmediatePropagation();
    openSessionBridge(anchor,link);
  },true);
  console.info('[G.O.A.T Bridge] 0.8.0 ready. Shift+Alt-click a supported share link.');
}

startBridge();
})();

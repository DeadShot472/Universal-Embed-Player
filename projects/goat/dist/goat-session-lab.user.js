// ==UserScript==
// @name         G.O.A.T - Browser Session Lab
// @namespace    https://github.com/DeadShot472/Universal-Embed-Player
// @version      0.6.0
// @description  Verify authorized media on its existing TeraBox origin; no external resolver.
// @match        https://www.terabox.com/*
// @match        https://terabox.com/*
// @match        https://www.terabox.app/*
// @match        https://terabox.app/*
// @match        https://www.1024tera.com/*
// @match        https://1024tera.com/*
// @match        https://dm.1024tera.com/*
// @match        https://www.teraboxapp.com/*
// @match        https://teraboxapp.com/*
// @grant        none
// @run-at       document-idle
// @noframes
// ==/UserScript==
(() => {
"use strict";
// The official document remains responsible for the user's login and playback authorization.
function sessionSource(video, pageOrigin) {
  if (!video || video.srcObject || !video.currentSrc) return null;
  try {
    const url = new URL(video.currentSrc);
    if (url.protocol !== 'https:' || url.origin !== pageOrigin ||
        url.username || url.password || url.hash) return null;
    return url.href;
  } catch { return null; }
}

function canTestSession(video, pageOrigin, confirmed) {
  return !!(confirmed && sessionSource(video, pageOrigin) &&
    !video.error && video.readyState >= 2 &&
    Number.isFinite(video.duration) && video.duration > 30 &&
    Number.isFinite(video.currentTime) && video.currentTime > 30 &&
    video.currentTime < video.duration && !video.seeking);
}

function mediaSummary(video, pageOrigin) {
  const safeNumber = n => Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
  let source = 'unavailable';
  if (video.srcObject) source = 'media-object';
  else if (video.currentSrc?.startsWith('blob:')) source = 'blob';
  else if (sessionSource(video, pageOrigin)) source = 'same-origin-https';
  else if (video.currentSrc?.startsWith('https:')) source = 'cross-origin-https';
  else if (video.currentSrc) source = 'other';
  return {
    source, duration: safeNumber(video.duration), position: safeNumber(video.currentTime),
    resolution: [video.videoWidth || 0, video.videoHeight || 0].join('x'),
    seekableRanges: video.seekable?.length || 0,
    errorCode: video.error?.code ?? null
  };
}

function installSessionLab(doc = document) {
  if (doc.getElementById('goat-session-lab')) return;
  const origin = doc.location.origin;
  const el = (tag, label) => {
    const node = doc.createElement(tag);
    if (label != null) node.textContent = label;
    return node;
  };
  const host = el('div');
  host.id = 'goat-session-lab';
  host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647';
  const root = host.attachShadow({mode:'closed'});
  const style = el('style', `
    *{box-sizing:border-box} button{font:inherit;cursor:pointer;background:#344b62;border:1px solid #597088;color:#fff;border-radius:7px;padding:8px 11px} button:disabled{opacity:.5;cursor:default}
    section{font:14px/1.5 system-ui;color:#f5f7fb;background:#202936;border:1px solid #536276;border-radius:12px;padding:14px;width:min(390px,calc(100vw - 32px));box-shadow:0 8px 28px #0005}
    .row{display:flex;gap:7px;flex-wrap:wrap;margin:10px 0} h2{font-size:16px;margin:0 0 8px} p{margin:8px 0} video{width:100%;max-height:38vh;background:black;border-radius:6px} pre{font-size:11px;white-space:pre-wrap;overflow-wrap:anywhere;max-height:140px;overflow:auto} label{display:flex;align-items:start;gap:8px} [hidden]{display:none!important}
  `);
  root.append(style);
  const launch = el('button','G.O.A.T Session Lab');
  const panel = el('section');
  panel.hidden = true;
  const heading = el('h2','G.O.A.T • Session Lab 0.6.0');
  const note = el('p','Use your saved or owned video. Play it normally past 30 seconds, then verify the same source here.');
  const label = el('label');
  const consent = el('input'); consent.type = 'checkbox';
  label.append(consent,el('span','I have authorized full playback of this file through TeraBox.'));
  const row = el('div'); row.className = 'row';
  const test = el('button','Verify native playback');
  const pip = el('button','Picture-in-picture');
  const close = el('button','Close');
  const stop = el('button','Stop test'); stop.disabled = true;
  const copy = el('button','Copy result');
  row.append(test,pip,stop,copy,close);
  const status = el('p','Ready. No media requests made.');
  status.setAttribute('role','status');
  const output = el('pre');
  const slot = el('div');
  panel.append(heading,note,label,row,status,slot,output);
  root.append(launch,panel);
  doc.body.append(host);
  let probe = null, timer = null, original = null, report = { result:'not-tested' };
  const officialVideo = () => {
    const candidates = [...doc.querySelectorAll('video')].filter(v => v.isConnected && v.readyState >= 1);
    return candidates.find(v => !v.paused && !v.ended) ||
      candidates.find(v => v.id === 'videoplayer_html5_api') ||
      (candidates.length === 1 ? candidates[0] : null);
  };
  const show = (message, summary = {}) => {
    status.textContent = message;
    report = summary;
    output.textContent = JSON.stringify(report,null,2);
  };
  function release() {
    clearTimeout(timer); timer = null;
    if (probe) {
      const old = probe; probe = null;
      old.pause(); old.removeAttribute('src'); old.load(); old.remove();
    }
    original = null; test.disabled = false; stop.disabled = true;
  }
  function fail(result, message, element) {
    const snapshot = element ? mediaSummary(element, origin) : {};
    release(); show(message,{result, ...snapshot});
  }
  launch.onclick = () => { panel.hidden = false; launch.hidden = true; };
  close.onclick = () => { release(); panel.hidden = true; launch.hidden = false; consent.checked = false; };
  stop.onclick = () => { release(); show('Test stopped.',{result:'stopped'}); };
  copy.onclick = async () => {
    try { await doc.defaultView.navigator.clipboard.writeText(JSON.stringify(report,null,2)); status.textContent = 'Redacted result copied.'; }
    catch { status.textContent = 'Copy the redacted result shown below.'; }
  };
  test.onclick = () => {
    release();
    const v = officialVideo();
    if (!canTestSession(v,origin,consent.checked)) {
      show('Need confirmed full playback beyond 30 seconds and a loaded same-origin HTTPS source.',{result:'not-eligible', ...(v ? mediaSummary(v,origin) : {})});
      return;
    }
    // Reuse exactly the media URL already selected by the official player.
    // No secrets leave this document, no extra headers, no privileged request.
    const src = sessionSource(v,origin);
    const position = v.currentTime;
    original = v;
    const p = el('video');
    probe = p; p.controls = true; p.muted = true; p.playsInline = true; p.preload = 'metadata';
    p.crossOrigin = 'anonymous';
    test.disabled = true; stop.disabled = false;
    slot.append(p);
    let firstTime = null, advanced = false;
    const active = () => probe === p;
    p.addEventListener('loadedmetadata', () => {
      if (!active()) return;
      if (!Number.isFinite(p.duration) || p.duration < position ||
          Math.abs(p.duration - v.duration) > 2) {
        fail('duration-mismatch','Source duration differs from official playback. Stopped.',p); return;
      }
      p.currentTime = position;
      show('Native metadata received. Press play on the test player.',{result:'metadata-loaded',...mediaSummary(p,origin)});
    });
    p.addEventListener('playing', () => {
      if (!active()) return;
      clearTimeout(timer);
      firstTime = p.currentTime;
      show('Test player running. Wait for advancing playback.',{result:'playing',...mediaSummary(p,origin)});
    });
    p.addEventListener('timeupdate', () => {
      if (!active() || advanced || firstTime == null || p.seeking || p.paused) return;
      if (p.currentTime > 30 && p.currentTime - firstTime >= 1) {
        advanced = true;
        show('Verified: separate native player advanced in your TeraBox session.',{result:'same-origin-native-playback',...mediaSummary(p,origin)});
      }
    });
    p.addEventListener('seeking', () => { firstTime = null; });
    p.addEventListener('seeked', () => { if(active() && !p.paused) firstTime = p.currentTime; });
    p.addEventListener('error', () => { if(active()) fail('native-media-error','Native playback failed. No retry or access override.',p); });
    // Pause the already authorized official player to avoid two simultaneous streams.
    v.pause();
    timer = setTimeout(() => {
      if (active() && p.readyState < 1) fail('metadata-timeout','Native metadata timed out. No retry.',p);
    },20000);
    p.src = src;
    show('Loading the existing media source on its original TeraBox origin.',{result:'loading'});
  };
  pip.onclick = async () => {
    const v = original || officialVideo();
    if (!consent.checked || !v || v.currentTime <= 30 || v.error || v.readyState < 2) {
      show('Confirm the authorized video and play beyond 30 seconds first.',{result:'pip-not-eligible'}); return;
    }
    if (!doc.pictureInPictureEnabled || v.disablePictureInPicture || typeof v.requestPictureInPicture !== 'function') {
      show('Browser/site does not expose this PiP API. Use its built-in video PiP control if available.',{result:'pip-unavailable'}); return;
    }
    try {
      await v.requestPictureInPicture();
      show('Official player is floating. Switch back to Telegram.',{result:'official-picture-in-picture',...mediaSummary(v,origin)});
    } catch { show('Browser declined picture-in-picture.',{result:'pip-declined'}); }
  };
}

installSessionLab();
})();

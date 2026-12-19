// ==UserScript==
// @name         G.O.A.T - Browser Session Lab
// @namespace    https://github.com/DeadShot472/Universal-Embed-Player
// @version      0.6.1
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

// Playback must actually advance from the authorized target, not merely load metadata.
function reachedTarget(current, target) {
  return Number.isFinite(current) && Number.isFinite(target) &&
    current > 30 && Math.abs(current - target) <= 2;
}
function verifiedAdvance(current, baseline, target) {
  return reachedTarget(baseline, target) && Number.isFinite(current) && current - baseline >= 1;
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
  const heading = el('h2','G.O.A.T • Session Lab 0.6.1');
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
  const play = el('button','Play test video'); play.hidden = true;
  row.append(test,play,pip,stop,copy,close);
  const status = el('p','Ready. No media requests made.');
  status.setAttribute('role','status');
  const pipStatus = el('p','PiP: not tested.');
  pipStatus.setAttribute('role','status');
  const output = el('pre');
  const slot = el('div');
  panel.append(heading,note,label,row,status,pipStatus,slot,output);
  root.append(launch,panel);
  doc.body.append(host);
  let probe = null, timer = null, original = null, generation = 0;
  let report = { native:{result:'not-tested'}, pip:{result:'not-tested'} };
  const officialVideo = () => {
    const candidates = [...doc.querySelectorAll('video')].filter(v => v.isConnected && v.readyState >= 1);
    return candidates.find(v => v.id === 'videoplayer_html5_api') ||
      (candidates.length === 1 ? candidates[0] : null);
  };
  const render = () => { output.textContent = JSON.stringify(report,null,2); };
  const show = (kind, message, summary) => {
    (kind === 'native' ? status : pipStatus).textContent = message;
    report = {...report,[kind]:summary}; render();
  };
  function release() {
    generation++;
    clearTimeout(timer); timer = null;
    if (probe) {
      const old = probe; probe = null;
      old.pause(); old.removeAttribute('src'); old.load(); old.remove();
    }
    original = null; test.disabled = false; stop.disabled = true; play.hidden = true;
  }
  function stopNative() {
    const result = report.native;
    if (probe && !['same-origin-native-playback','native-media-error'].includes(result.result)) {
      show('native','Native test stopped before verification.',{...result,result:'stopped'});
    }
    release();
  }
  launch.onclick = () => { panel.hidden = false; launch.hidden = true; };
  close.onclick = () => { stopNative(); panel.hidden = true; launch.hidden = false; consent.checked = false; };
  stop.onclick = stopNative;
  copy.onclick = async () => {
    try { await doc.defaultView.navigator.clipboard.writeText(JSON.stringify(report,null,2)); copy.textContent = 'Copied'; }
    catch { copy.textContent = 'Copy shown result'; }
  };
  test.onclick = () => {
    release();
    copy.textContent = 'Copy result';
    const v = officialVideo();
    if (!canTestSession(v,origin,consent.checked)) {
      show('native','Need confirmed full playback beyond 30 seconds and a loaded same-origin HTTPS source.',{result:'not-eligible', ...(v ? mediaSummary(v,origin) : {})});
      return;
    }
    if (v.duration - v.currentTime < 3) {
      show('native','Play at least 3 seconds before the end to verify advancement.',{result:'too-close-to-end'});
      return;
    }
    // Keep the original source within its own document, with normal browser credentials and CORS.
    const src = sessionSource(v,origin);
    const position = v.currentTime;
    const duration = v.duration;
    original = v;
    const p = el('video');
    probe = p; p.controls = false; p.muted = true; p.playsInline = true; p.preload = 'auto';
    p.crossOrigin = 'anonymous';
    test.disabled = true; stop.disabled = false;
    slot.append(p);
    const began = performance.now();
    const elapsed = () => Math.round(performance.now() - began);
    const times = {metadataMs:null, seekMs:null, playingMs:null, verifiedMs:null};
    let baseline = null, phase = 'loading', seekStarted = null;
    let playRequested = false;
    const active = () => probe === p;
    const snapshot = (result) => ({result, targetPosition:Math.round(position*100)/100,
      ...times, elapsedMs:elapsed(), ...mediaSummary(p,origin)});
    const fail = (result,message) => {
      const summary = snapshot(result); release(); show('native',message,summary);
    };
    const startPlay = async () => {
      if (!active() || phase !== 'ready' || playRequested) return;
      playRequested = true;
      try { await p.play(); }
      catch {
        if (!active()) return;
        playRequested = false; play.hidden = false;
        show('native','Position restored. Press Play test video.',snapshot('ready-for-play'));
      }
    };
    play.onclick = startPlay;
    p.addEventListener('loadedmetadata', () => {
      if (!active() || phase !== 'loading') return;
      times.metadataMs = elapsed();
      if (!Number.isFinite(p.duration) || p.duration < position ||
          Math.abs(p.duration - duration) > 2) {
        fail('duration-mismatch','Source duration differs from official playback. Stopped.'); return;
      }
      phase = 'seeking'; seekStarted = performance.now();
      show('native','Metadata loaded. Restoring authorized playback position…',snapshot('restoring-position'));
      try { p.currentTime = position; }
      catch { fail('seek-failed','Native player could not restore position. Stopped.'); }
    });
    const seekReady = () => {
      if (!active() || phase !== 'seeking' || p.seeking || !reachedTarget(p.currentTime,position)) return;
      times.seekMs = Math.round(performance.now() - seekStarted);
      phase = 'ready'; play.hidden = false;
      show('native','Position restored. Starting muted test…',snapshot('ready-for-play'));
      void startPlay();
    };
    p.addEventListener('seeked',seekReady);
    p.addEventListener('canplay',seekReady);
    p.addEventListener('playing', () => {
      if (!active() || phase !== 'ready') return;
      if (!reachedTarget(p.currentTime,position)) {
        fail('position-mismatch','Native player started at an unexpected position. Stopped.'); return;
      }
      times.playingMs = elapsed(); baseline = p.currentTime; phase = 'playing';
      play.hidden = true;
      show('native','Native player running. Verifying advancement…',snapshot('playing'));
    });
    p.addEventListener('timeupdate', () => {
      if (!active() || phase !== 'playing' || p.seeking || p.paused) return;
      if (verifiedAdvance(p.currentTime,baseline,position)) {
        phase = 'verified'; times.verifiedMs = elapsed(); clearTimeout(timer); timer = null;
        p.controls = true;
        show('native','Verified: separate native player advanced in your TeraBox session.',snapshot('same-origin-native-playback'));
      }
    });
    p.addEventListener('seeking', () => {
      if(active() && phase === 'playing') fail('unexpected-seek','Native playback moved before verification. Stopped.');
    });
    p.addEventListener('error', () => {
      if (!active()) return;
      if (phase === 'verified') {
        p.pause(); show('native','Verified earlier, but media later stopped with an error.',{...report.native,subsequentErrorCode:p.error?.code ?? null});
        release(); return;
      }
      fail('native-media-error','Native playback failed. No retry or access override.');
    });
    // Pause the official player only during this explicitly requested test.
    v.pause();
    timer = setTimeout(() => {
      if (active() && phase !== 'verified') fail(phase+'-timeout','Native test timed out after 60 seconds. No retry.');
    },60000);
    show('native','Loading the existing media source on its original TeraBox origin.',snapshot('loading'));
    p.src = src;
  };
  pip.onclick = async () => {
    const v = original || officialVideo();
    if (!consent.checked || !v || v.currentTime <= 30 || v.error || v.readyState < 2) {
      show('pip','Confirm the authorized video and play beyond 30 seconds first.',{result:'pip-not-eligible'}); return;
    }
    if (!doc.pictureInPictureEnabled || v.disablePictureInPicture || typeof v.requestPictureInPicture !== 'function') {
      show('pip','Browser/site does not expose this PiP API. Use its built-in video PiP control if available.',{result:'pip-unavailable'}); return;
    }
    // Keep native result intact. Stop the probe before floating the official player.
    stopNative();
    const attempt = generation;
    try {
      await v.requestPictureInPicture();
      if (generation !== attempt) return;
      show('pip','Official player is floating. Switch back to Telegram.',{result:'official-picture-in-picture',...mediaSummary(v,origin)});
    } catch { if(generation === attempt) show('pip','Browser declined picture-in-picture.',{result:'pip-declined'}); }
  };
  render();
}

installSessionLab();
})();

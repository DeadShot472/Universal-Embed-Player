// ==UserScript==
// @name         G.O.A.T - HLS Lab
// @namespace    https://github.com/DeadShot472
// @version      0.4.0
// @description  Public HLS sample playback diagnostic; no TeraBox resolution
// @author       DeadShot472
// @match        https://web.telegram.org/*
// @grant        GM_registerMenuCommand
// @require      https://cdn.jsdelivr.net/npm/hls.js@1.7.4/dist/hls.min.js
// @run-at       document-idle
// ==/UserScript==

(function(){
"use strict";
// Isolated public-demo diagnostic; never accepts TeraBox URLs, tokens or headers.
const HLS_DEMO = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
function attachPublicHlsDemo(video, HlsClass, report = () => {}) {
  let engine = null;
  let disposed = false;
  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    engine?.destroy();
    video.pause();
    video.removeAttribute('src');
    video.load();
  };
  try {
    if (HlsClass?.isSupported()) {
      engine = new HlsClass({ enableWorker: false, debug: false });
      engine.on(HlsClass.Events.MANIFEST_PARSED, () => { if (!disposed) report('manifest parsed'); });
      engine.on(HlsClass.Events.ERROR, (_, data) => {
        if (!disposed && data.fatal) {
          // Do not expose URLs or attempt a proxy/retry against a refused source.
          report('fatal HLS playback error');
          cleanup();
        }
      });
      engine.attachMedia(video);
      engine.loadSource(HLS_DEMO);
      report('HLS.js attached');
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = HLS_DEMO;
      report('native HLS attached');
    } else {
      throw new Error('HLS not supported in this browser.');
    }
    return cleanup;
  } catch (error) { cleanup(); throw error; }
}

let hlsDemoDialog = null;
function openHlsDemo(HlsClass) {
  if (hlsDemoDialog) { hlsDemoDialog.focus(); return; }
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = `
    dialog{color-scheme:dark;box-sizing:border-box;width:min(740px,92vw);max-height:90vh;padding:18px;border:1px solid #475569;border-radius:12px;color:#f1f5f9;background:#18212d;font:14px system-ui,sans-serif}
    dialog::backdrop{background:#000a} header{display:flex;justify-content:space-between;align-items:center;gap:12px}
    h2{font-size:18px;margin:0} button{cursor:pointer;border:1px solid #64748b;background:#263648;color:inherit;border-radius:6px;padding:7px 12px;font:inherit}
    video{width:100%;max-height:55vh;background:#000;border-radius:6px;display:block} p{line-height:1.5} [role=status]{color:#b8c8dc}
  `;
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label','G.O.A.T HLS diagnostic');
  const header = document.createElement('header');
  const title = document.createElement('h2'); title.textContent = 'G.O.A.T • Public HLS test';
  const close = document.createElement('button'); close.textContent = 'Close'; close.type = 'button'; header.append(title, close);
  const description = document.createElement('p'); description.textContent = 'Loads the public HLS.js example stream (not a TeraBox file). Use play and seek to test compatibility.';
  const video = document.createElement('video'); video.controls = true; video.playsInline = true; video.preload = 'metadata';
  const status = document.createElement('p'); status.setAttribute('role','status'); status.textContent = 'Preparing HLS…';
  dialog.append(header, description, video, status); shadow.append(style, dialog); document.body.append(host);
  let detach = () => {};
  const report = message => {
    status.textContent = message;
    console.info('[G.O.A.T HLS]', message);
  };
  const log = event => {
    const seconds = x => Number.isFinite(x) ? Math.round(x * 100) / 100 : null;
    console.info('[G.O.A.T HLS]', event, {durationSeconds:seconds(video.duration), currentTimeSeconds:seconds(video.currentTime), width:video.videoWidth, height:video.videoHeight, seekableRanges:video.seekable.length});
  };
  for (const event of ['loadedmetadata','playing','seeked','ended']) video.addEventListener(event, () => log(event));
  video.addEventListener('error', () => report('Browser media error'));
  const cleanup = () => { detach(); host.remove(); hlsDemoDialog = null; };
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', cleanup, {once:true});
  try { dialog.showModal(); hlsDemoDialog = dialog; detach = attachPublicHlsDemo(video, HlsClass, report); }
  catch { report('Unable to start HLS demo. Browser or network may block the demo.'); }
}


GM_registerMenuCommand("Test Public HLS Playback", () => openHlsDemo(typeof Hls === "undefined" ? null : Hls));
})();

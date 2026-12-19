// Local file playback only. Never accepts a remote URL or fetches media.
export function isLocalVideo(file) {
  return Boolean(file && typeof file.name === 'string' && file.size > 0 &&
    (typeof file.type === 'string' && file.type.startsWith('video/') ||
     (!file.type || file.type === 'application/octet-stream') && /\.(mp4|m4v|webm|ogv|mov|mkv)$/i.test(file.name)));
}

export function localPlaybackSnapshot(video) {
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
export function openLocalPlayer() {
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

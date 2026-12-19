# G.O.A.T 0.7.0 — authorized local delivery

## What works

The normal Download button on TeraBox is the acquisition step: sign in, save if
required, and download a file you are permitted to store. This release does not
automate TeraBox API calls, copy session cookies, replay signed URLs, or bypass
a preview limit. It does not provide download-free streaming.

## Quick start (no server)

1. Disable G.O.A.T Official Frame Lab (it uses the same Shift+Alt gesture).
2. Install dist/goat-local-inline.user.js and refresh Telegram Web.
3. Shift+Alt-click a supported share. A native inline panel appears inside its
   message without deleting the original media preview.
4. Click Download on TeraBox, download through the official website, and use
   Choose video file to open that completed file. Nothing uploads it.

## Loopback Range server

1. Install Node.js (a current LTS release) if it is not installed.
2. Download the repository branch ZIP and extract it. Open projects/goat/backend.
3. Create a media folder there and put a **completed authorized** video in it.
4. Double-click start-windows.cmd. It indexes immediate supported files in media
   (MP4, M4V, WebM, OGV, MOV; actual playback depends on browser codecs).
   Alternatively drag a single completed video onto the launcher, or run
   node server.mjs "C:\\path\\to\\video.mp4" from this folder.
5. Open http://127.0.0.1:43127/ in the same PC browser. Copy the local media URL.
6. Shift+Alt-click the share in Telegram, paste the local URL, and click Play local
   stream. Seek using normal native controls. Restart the server to index new files.

Default binding is 127.0.0.1 only, not LAN. Media links contain per-run random
capabilities; do not share/paste them into chat. Only selected local files are
served. Requests accept GET/HEAD and a single range, with 206/416 support and
exact Telegram-origin CORS. No directory traversal, external proxy, credentials,
account API or remote acquisition. Other website origins are rejected. The web
catalog is not a cross-origin API and cannot be framed. Local user access and
Telegram page access to the selected media are intentional; this is not a DRM
system. Browser mixed-content/local-network/CSP policy may still deny a loopback
request, in which case use the built-in file picker without changing security
settings. Do not expose the server via port forwarding. Keep the console open;
Ctrl+C stops it. Existing sessions/iframe labs remain untouched in source control.

## Build and tests

node build-inline.mjs
node --test tests/local-backend.test.mjs tests/local-inline.test.mjs

Range tests use synthetic bytes and real loopback HTTP requests, not an actual
video decoder. The live Telegram DOM layout and browser media playback are
not verified here. This is the first usable local-delivery path; authorized
download-free remote retrieval remains a distinct future provider.

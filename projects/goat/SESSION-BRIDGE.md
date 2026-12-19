# G.O.A.T Session Bridge 0.8.0 (experimental)

This is a browser-only live tab mirror, not an independent TeraBox stream resolver.
No credentials, signed media URLs, file downloads, backend, recording, or media upload.
The original TeraBox tab remains open and enforces all its normal access rules.
Use this only for media you are authorized to view and share locally.
The capture includes the selected tab's visible contents, not just the video;
choose only the intended TeraBox tab and avoid exposing private information.
The browser's capture permission and capture protection remain intact.

## Test
1. Disable earlier G.O.A.T test/inline scripts to avoid conflicting shortcuts.
2. Install dist/goat-session-bridge.user.js; reload Telegram in a desktop browser.
3. Shift+Alt-click a supported share. Select Open TeraBox.
4. Sign in, save if required, and play an authorized video normally.
5. Return to Telegram and click Share TeraBox tab. In the browser's permission
   picker choose the official tab (not a screen or window). Enable tab audio if offered.
6. The mirror should appear in the message bubble. Controls are on the official
   TeraBox tab; audio is muted in the mirror unless explicitly enabled.
7. Stop sharing or close the panel to release the stream. Only one active or pending
   mirror is allowed; ordinary links still work normally.

Use a desktop Chromium browser with browser-tab sharing (Edge or Chrome are
reasonable initial candidates). Other browsers may not support tab capture or may
not report the displaySurface; the script rejects unknown surfaces. If denied,
use the official tab or its native picture-in-picture instead. No browser security
settings need changing. Protected video may be unavailable in capture.

This version does not provide direct CDN/HLS playback, independent seeking,
or a fully automatic click-to-play experience. The earlier download-oriented
experiments are preserved separately and are not required here.

## Build/test
`node build-bridge.mjs` and `node --test tests/session-bridge.test.mjs`.
The tests use mock media tracks; live integration requires a browser permission test.

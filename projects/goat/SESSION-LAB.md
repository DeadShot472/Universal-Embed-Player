# Browser Session Lab 0.6.1

Install dist/goat-session-lab.user.js in Tampermonkey alongside Integration Preview 0.5.0.

1. Open a shared video on an official supported TeraBox host using your normal login.
2. Save it to your account if required and play it normally beyond 30 seconds.
3. Open G.O.A.T Session Lab at bottom right, confirm authorized full playback, and click Verify native playback.
4. The test restores the original position and attempts muted playback automatically; press Play test video if prompted. A successful result requires its playback time to advance at least one second beyond the existing authorized position. Copy the redacted result.
5. Stop/close to release the test player. The original video is paused during the test and is not auto-resumed.

The lab reuses the exact already-selected same-origin HTTPS source only within its original document, using native CORS and same-origin cookie handling. It does not export the source URL, extract tokens, change query parameters, spoof permission, contact another service, or retry denied requests. The explicit authorization checkbox is user confirmation, not an entitlement oracle. The existing site's permission enforcement remains authoritative. Browser-native HLS support may differ across browsers.

The optional Picture-in-picture action uses the original official video and respects browser/site policy; switch to Telegram after it opens. In Firefox, the built-in PiP control may be available independently of the JS API. PiP is not inline playback.

Result meanings:
- same-origin-native-playback: second native player advanced on original TeraBox origin.
- restoring-position / ready-for-play / playing: partial evidence only.
- not-eligible / duration-mismatch / native-media-error / phase-timeout: stop; no URL export or retries.
- official-picture-in-picture: original player floating, not independent extraction.

This tests whether the selected source can be used by independent native controls **within the authorized origin**. It does not establish cross-origin Telegram playback, authorization to use signed URLs outside that origin, or API access. No remote resolver has been added to Telegram. The current screenshot confirms Video.js with a first-party HLS source containing signed/session query parameters; do not publish these parameters. No account-specific screenshot or credential is included in the repo.

Build: node build-session.mjs
Tests: node --test tests/browser-session.test.mjs

## 0.6.1

Separates native and PiP results so floating the original player cannot overwrite the native verification status. Uses a 60-second bounded test, records metadata/seek/play/verification timing, and verifies playback starts near the original position before advancing. PiP stops an unfinished probe; verified native results are retained. The first 0.6.0 user report confirmed original PiP but not native verification; ~30 seconds was observed informally and not attributed to any specific network stage.

# G.O.A.T 0.10.0 — Automatic authorized inline HLS (integration candidate)

This is an inline HLS player in Telegram, not a mirror or downloader.
The user previously reported manual authorization/playback worked. The
new automation is not yet tested against the live official save interface.

## Install and try
1. Use Tampermonkey stable 4.19+ or beta build 6180+ supporting redirect control.
   Disable earlier G.O.A.T experiments and install dist/goat-authorized-inline.user.js.
2. Refresh Telegram and TeraBox. Be signed into the official TeraBox account.
3. Shift+Alt-click a supported Telegram share. That explicit action authorizes
   G.O.A.T to use the site's **Save to TeraBox** control (cloud save, not local file).
4. A dedicated inactive browser tab opens. When the script identifies one video
   and a unique, enabled official Save to TeraBox control it tries it once, with
   the site's default destination. Already-saved markers skip this step. Automatic
   saving changes your TeraBox cloud storage; ordinary clicks are not intercepted.
5. After an explicit recognized saved marker or new official save-success
   notification, the script attempts to load the authorized source without
   requiring a seek past 30 seconds. No preview is unlocked by the script:
   TeraBox must grant access, and automatic mode requires a source duration over
   30 seconds and the HLS playlist must match the official player duration.
6. Return/ remain on Telegram. The inline player attempts autoplay; if the browser
   requires a gesture, press play. Only after playback time advances does it close
   the tab opened by this request.

If the tab needs attention, switch to the already-open TeraBox tab, handle the
official dialog or save and seek beyond the preview, then use Play in Telegram.
No automatic clicks on unknown confirmation or folder selection dialogs. Short
videos, ambiguities, redirect marker loss, login prompts, untranslated UI and
different site versions can require this existing manual fallback. The selectors
are conservative candidates, not empirically verified against current TeraBox UI.
One explicit save attempt per request even after reload, no bulk save or server
endpoint simulation. Use single-video shares; the official save button's scope
and destination remain controlled by TeraBox.

The latest received source is cached in volatile memory for up to five minutes.
Only one pending/inline player is supported. Ordinary clicks remain unchanged.
No additional backend, local downloads or external resolver services.

## Design and privacy
A request carries a random ID, share identity and ephemeral ECDH public key.
The official userscript binds automation to the newly opened tab via a nonsecret
URL fragment / userscript tab state. It encrypts the already-authorized media URL
with AES-GCM for the Telegram userscript. Matching request ID/share and timestamp
are checked. Only encrypted response is briefly stored by the extension
(deleted on receipt, cancel, timeout or sender timer). No cookie or standalone
session token is read, stored or transmitted. Media requests use extension-granted
normal browser cookie handling, unmodified official media URLs, an approved
TeraBox domain list, redirect control, no forged headers, and native HLS Range
requests as required. Refusal or mismatched duration terminates playback.
HLS.js is the same public library dependency used in the prior HLS lab.

## Build and verification
node build-authorized.mjs
node --test tests/*.test.mjs

Automated tests use synthetic DOM, mock HLS transport and Web Crypto. The user's
previous manual playback worked according to their report, but the new background
save workflow requires real browser testing. No authenticated real-world save
was performed by the developer.

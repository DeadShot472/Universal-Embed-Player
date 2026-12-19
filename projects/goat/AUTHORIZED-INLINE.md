# G.O.A.T 0.9.1 — Authorized inline HLS (integration candidate)

This is an actual HLS player placed in Telegram's message bubble, not a mirror,
iframe, screen capture, file-download flow or third-party resolver. The only
upstream source is the official player's unmodified HTTPS HLS URL after the user
has confirmed their account is allowed to view that file in full.

## Install and try
1. Use Tampermonkey stable 4.19+ or beta build 6180+ supporting redirect control. Disable
   earlier G.O.A.T test scripts and install dist/goat-authorized-inline.user.js.
2. Reload Telegram; Shift+Alt-click a supported share link.
3. Click Authorize on TeraBox. On that official page sign in if needed, save
   the file to your account through the site's own controls, then play normally
   beyond 30 seconds (short videos: play normally at least a second).
4. Select Play in Telegram and confirm the file is saved/owned and full
   playback permitted. Return to Telegram and play the inline player if it loads.
5. The intended result is a native video player with seek controls and the expected
   duration. If the service rejects the request or returns a shorter preview,
   the script stops rather than modifying request parameters or retrying alternate
   entitlement, client, host or authentication methods. No browser security setting
   changes are necessary. Only supported observed official source paths are accepted.

The first handoff is per file. The latest received source is cached in volatile
memory for at most five minutes for reuse; it may expire earlier at the provider.
Even a previously saved video may need the first handoff again after a page reload.
Only one pending/inline player is supported in this candidate.
The official tab is not a streaming dependency once the source is delivered, but
keep it open on the first test until the result is known.

## Design and privacy
A request carries a random ID, share identity and ephemeral ECDH public key;
the official userscript encrypts the already-authorized media URL with AES-GCM for
the Telegram userscript, with matching request ID/share and timestamp checked.
Only the encrypted response is briefly stored by the userscript manager (deleted
on receipt, close, timeout or sender timer). The media URL may contain signed
parameters; it is not logged, pasted, placed in the page's media src, or sent to
a third party. No account cookie or standalone session token is read or stored.
The HLS engine uses extension-granted requests with ordinary browser cookie
handling and the unmodified media URL. Requests are restricted to permitted
TeraBox media domains, with redirects disabled, no forged client/origin/referrer
headers, and only HLS Range requests when required. Origin-specific cookies,
network restrictions, redirects or unsupported CDN domains may prevent playback;
this version stops rather than evading refusal. The duration gate compares the
authorized official player duration to a VOD playlist's reported duration
(with small rounding tolerance). It does not prove account rights by itself.
HLS.js is the same public library dependency as the prior HLS lab.

## Build and verification
node build-authorized.mjs
node --test tests/authorized-inline.test.mjs
All current local tests and generated userscript syntax are checked.
Unit tests use mock HLS transport, real Web Crypto and synthetic media.
The actual user-authenticated TeraBox source has not been tested in Telegram,
so this is an integration candidate, not a verified working TeraBox resolver.

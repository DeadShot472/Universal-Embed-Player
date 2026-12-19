# Official Frame Lab 0.6.3

Session Lab 0.6.1 user validation: separate native same-origin playback succeeded.
585 s duration, 854x480, target 30.16 s, verified 31.41 s, metadata 1894 ms,
seek 1052 ms, playing 2947 ms, verification 4272 ms. Earlier position 4.09 s
was rejected by the lab's conservative >30 s eligibility guard (not a server error).
This does not authorize transfer of signed media URLs to Telegram.

The next experiment is a first-party official page frame in Telegram. It is not the independent native inline player. The browser and TeraBox retain control of login, framing, storage/cookies and playback. No signed media source, credentials, or media bytes are transferred by userscript messaging. The only data passed into the frame are the canonical public share URL and a verification nonce; the response is a redacted playback summary. No commercial resolver or privileged network calls.

Install dist/goat-official-frame-lab.user.js alongside existing scripts.
On Telegram, Shift+Alt+click a recognized link or use the Tampermonkey menu
G.O.A.T: Test official frame. If the official site appears, play your already
authorized file beyond 30 seconds and click Verify playback. Result
official-frame-playback indicates progress inside the frame. No response
is inconclusive (could be embedding restrictions, failed reporter injection,
or login/navigation). An iframe load event alone is not success.
If denied, open the official tab instead; do not override CSP, cookie rules,
sandbox restrictions or browser security settings.

Uses a separate exact-host list limited to the existing session lab hosts plus 1024terabox.com and www.1024terabox.com;
central metadata domain list and existing 0.5.0 and 0.6.1 distributions are unchanged.
Build node build-frame.mjs; tests node --test tests/official-frame.test.mjs.

0.6.3 fixes an omitted 1024terabox.com host: the previous list included 1024tera.com but not 1024terabox.com, so both the menu and modified click rejected these links. The regression test uses a dummy share ID.

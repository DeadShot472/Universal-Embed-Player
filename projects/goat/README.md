# G.O.A.T for Telegram — browser-native development

This workspace preserves the existing iframe-based script and root domain configuration.

## Status

- Extraction Lab 0.3.0 integrates the supplied 0.1.1 metadata workflow into separate modules.
- The lab requests the public share page and lists the first 100 root entries; no folder recursion or pagination yet.
- The centralized domain JSON is loaded anonymously at each test; its entries are intersected with the original lab's six explicitly granted TeraBox domains.
- The browser uses its existing TeraBox session for permitted metadata requests. Redirect destinations and response origins are checked after requests; intermediate redirects are handled by the userscript manager, not individually validated.
- The exact observed share alias dm.1024tera.com is accepted only when 1024tera.com is in the configured domain list; arbitrary subdomains remain rejected.
- Missing tokens and rejected metadata requests stop the workflow; there is no third-party resolver or fallback.
- Direct-link presence and URL shape are diagnostics only. Version 0.3.0 reports the raw 0/1 play_forbid flag (without assuming its meaning), numeric duration as returned (units unverified), width and height. It does not open or probe download URLs. URLs and session tokens are not printed or persisted. File names are displayed locally in the console.
- No remote playback, HLS or HTTP Range seeking is implemented. Synthetic unit tests do not prove current service compatibility.

## Install the diagnostic lab

Open dist/goat-extraction-lab.user.js with Tampermonkey. Disable the older Extraction Lab first; the original Telegram player may remain installed. Refresh Telegram Web, open the Tampermonkey menu, and select Test TeraBox Extraction v0.3.0. Enter a share you have permission to access. Open F12 > Console and check the metadata summary; do not share private filenames, links, cookies or tokens.

## Local development

Node.js 18+ is required only for the development build and unit tests. Browser runtime has no package dependencies.

From the repository root:

```sh
node --test projects/goat/tests/*.test.mjs
node projects/goat/build.mjs
node --check projects/goat/dist/goat-extraction-lab.user.js
```

Next: validate the lab on a permitted share, ideally testing a file you own longer than 30 seconds. Compare the official site's playback and download options; then investigate authorized original-file delivery through the official workflow. Do not use external resolver services or circumvent access restrictions.

## Local playback diagnostic (v0.3.0)

Download a video you own or are authorized to download using the provider's official download option. On Telegram Web, use Tampermonkey's **Test Local Video Playback v0.3.0**, select the local video, and use native controls to play and seek. The test records duration, playback position, dimensions, seek events and end state locally. The video is not uploaded; an object URL is released on replacement or close. The local player does not consume extracted download links or establish remote streaming permission. Telegram Web CSP or browser codec compatibility may affect live playback; synthetic tests do not establish UI/browser compatibility.


### Reported live validation (Lab v0.3.0)

An anonymized user-supplied Telegram Web test reported:

- Metadata API: errno 0, one file, nonempty HTTPS-formatted direct-link field; 3140 ms total.
- File size: 3.50 MiB (rounded); dimensions reported as 608 x 1080.
- Metadata duration value: 77; native local player duration: 77.02 seconds.
- Local player: metadata loaded, one seekable range, successful seeks to 17.08, 21.81, 23.65, 32.33 and 52.31 seconds. Screenshot showed a rendered frame at the last seek.
- No remote media request was made by the player. Playback source was a manually selected local file. Continuous playback to the end and remote HTTP Range support were not tested.
- Direct-link presence and raw restriction flags are not proof of permission for external streaming.

Next milestone: confirm how the local file was obtained and what the official share offers for the same item; establish a supported, authorized external media-delivery path before adding remote playback. Do not publish private share URLs, credentials, file names or screenshots.


### Saved-file access findings

The tester confirmed the same video was downloaded using the official TeraBox site after login. The official share offered a limited preview, and choosing Save to TeraBox enabled full playback immediately on the official site. This is a user-reported observed access workflow, not evidence that the share's raw dlink can be used for external streaming.

The supported architecture should preserve the official save step and user authorization. TeraBox's developer portal (https://www.terabox.com/integrations) publishes an Open Platform authorization and download API; its localized documentation (https://www.terabox.com/integrations/docs/taiwan and https://www.terabox.com/integrations/docs/hindi) describes application approval, issued credentials, and server-side token exchange. The documented file-download operation supports authorized file IDs; external full-video streaming and browser-only client support remain unverified. Never embed application secrets, account credentials, or temporary URLs in the userscript or repository.

Decision: no automatic use of the share's dlink or preview-restriction changes. Keep the tested local-download playback route as the available option. Investigate access to an approved integration and remote file delivery for files saved in the user's account; a confidential token exchange may require a small personal backend even if playback stays in the browser. The app registration and provider-authorized delivery terms must be established first.


### Official player transition (tester confirmation)

The tester reports that saving the video enables full playback on the same official sharing page, not a redirect to the personal cloud page. The observed transition does not establish which media transport the official player uses or whether its media URLs are authorized for external streaming.

Next diagnostic: with an authorized saved video playing in the official site, inspect the browser Network panel while playing and seeking. Record only media type (MP4, HLS, DASH, or unknown), HTTP status, response Content-Type, and whether Accept-Ranges or Content-Range is present; do not copy signed URLs, cookies, authorization headers, request bodies, or HAR files. Do not modify or replay the requests. A 206 response to a Range request indicates partial content for that request, not permission for external playback. Approved Open Platform integration remains a separate path.


### Passive official playback observation and public HLS Lab (v0.4.0)

A user-supplied Network panel showed an HLS playlist response (HTTP 200, application/x-mpegURL) and several media responses with HTTP 206. The returned CORS origin was not Telegram Web. This confirms HLS and partial-content responses in the observed official playback, not the permission to replay session-bound URLs externally. The source screenshots contained sensitive signed parameters and are not committed.

A separate HLS diagnostic tests browser compatibility using the fixed public sample URL from the HLS.js basic usage example (https://github.com/video-dev/hls.js/blob/master/demo/basic-usage.html). It deliberately accepts no user-entered URLs, TeraBox data, authentication headers, or media tokens. HLS.js v1.7.4 is pinned from jsDelivr via @require; Apache-2.0 upstream license: https://github.com/video-dev/hls.js/blob/v1.7.4/LICENSE. The CDN supplies player code, not a resolver. The public sample is loaded only when the user opens the HLS demo; it is not TeraBox media. No CORS proxy or credential forwarding is implemented. The library is not vendored or integrity-pinned yet.

Install dist/goat-hls-lab.user.js separately from the working Extraction Lab. Open Telegram Web, choose Test Public HLS Playback in Tampermonkey, play and seek through the public example. Build: node projects/goat/build-hls.mjs. Real HLS.js loading, network, and UI must still be tested in browser; local tests use a mock HLS implementation. If Telegram CSP/CORS blocks public playback, stop and report the error rather than circumventing the restriction.


### Public HLS test confirmed; offline network report

The tester reported public HLS playback inside Telegram Web: manifest parsed, 634.58-second duration, video dimensions changed from 1280 x 720 to 1920 x 1080, playback resumed after seeking to 70.55, 275.65 and seeking completed at 448.37 seconds. This confirms public HLS playback, not authorized remote TeraBox delivery.

Optional diagnostic: in Chrome/Edge Network, use the desired filter and export a sanitized HAR. Even a sanitized HAR may contain signed URL query parameters or response bodies. Do not share it. Download tools/har-summary.html, save it locally as HTML and open it offline. Choose the HAR; the report groups media format, status, Range presence and CORS class, and excludes arbitrary header values, raw URLs, bodies, credentials and timestamps. Copy only the resulting JSON after reviewing it. The summary classifies media from MIME or path extension (not inspection of response bodies); it is intended for transport compatibility analysis, not reconstructing requests. No network calls or resolver services are used by the page.


### Redacted HAR result — end of passive transport research

The tester's offline summary contained 239 total requests, 16 media entries: four HLS playlist responses with status 200 and twelve octet-stream media responses with status 206. All twelve media partial responses had a Range request and Content-Range response; no Accept-Ranges header was reported. All sixteen reported a specific/other CORS origin and Access-Control-Allow-Credentials true. The latter indicates support for credentialed cross-origin requests where allowed, not proof that credentials were sent or necessary. The observed CORS settings do not establish access from Telegram Web.

The public HLS lab has already succeeded in Telegram Web. No additional traffic capture or reproduction of private URLs is needed for this stage.

The official Open Platform documentation also describes authorized shared-file and account-file download operations, with application registration and access tokens: https://www.terabox.com/integrations/docs/taiwan and https://www.terabox.com/integrations/docs/hindi . These document downloads, not necessarily externally embeddable HLS playback. Before implementing remote media resolution, establish provider-approved application access and permitted external delivery; keep confidential credentials off the browser and out of GitHub. Do not replay private web-player requests or work around share preview restrictions. Optional official-page handoff and local player remain compatible with a serverless approach.


### Telegram integration preview (v0.5.0)

The separate integration preview adds a user-initiated share-actions dialog. Alt-click a supported Telegram Web share link (ordinary clicks are unchanged), or select G.O.A.T: Open share actions in Tampermonkey. The dialog offers Open official share, Inspect metadata, and Play local video. It does not request media from extracted links, automatically save files, or bypass preview limits. Existing scripts remain unchanged; disable the original link-intercepting player during the integration test to prevent conflicting click handlers.

Domain list is fetched once at startup; fail closed if unavailable. Metadata requests occur only when Inspect is clicked, and local media stays on-device. The official share opens in a new tab with no opener/referrer. The /sharing/link form observed on the official site is now recognized by the common parser. Build: node projects/goat/build-integration.mjs. The integration preview does not include the public HLS sample (separate lab) or a working remote resolver. DOM behavior needs live Telegram testing.

Official developer access: the published Open Platform application process describes provider approval, application credentials and confidential token exchange. Ask TeraBox for the current application procedure and permitted browser media-delivery capabilities. Do not supply personal cookies or any application secrets to chat or GitHub; the application registration is not yet completed.

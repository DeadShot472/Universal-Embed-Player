# Direct-session provider feasibility — 2026-12-19

Goal: G.O.A.T should use the user's authorized TeraBox files without external resolvers, commercial API quotas, or exporting account cookies. Existing 0.5.0 integration remains available. This is a static source review, not a successful authenticated streaming test.

## Official integration documentation

The supplied offline copy of [TeraBox Open Platform Integration Documentation](https://www.terabox.com/integrations/docs?lang=en) describes approved application credentials and user authorization. Sections 1.0 and 1.4 require application approval and a server-side token exchange; access tokens last two days and refresh tokens 30 days. Normal website cookies are not a substitute for these credentials.

The document explicitly includes:
- 2.4.8: /openapi/api/download — account-file download.
- 2.4.9: /openapi/api/streaming — account-file streaming, HLS video profiles through 1080p.
- 2.5.5: /openapi/share/streaming — shared-file streaming.
- 2.5.6: /openapi/share/mediameta — shared-video metadata.
- 2.5.7: /openapi/share/download — shared-file download.

All require the applicable approved Open Platform authorization credential. No credentials or account-specific HTML from the offline document are reproduced here. Eligibility for personal use remains unavailable per the user's report.

## Source audit (pinned snapshots)

### terabox-gateway — reject as independent provider
MIT; Python with Flask and aiohttp.
- [config.py](https://github.com/saahiyo/terabox-gateway/blob/063f61fc61bb173fb936fc487f4a18e40436caab/src/terabox_gateway/config.py#L38-L47): configures an external Cloudflare Worker.
- [terabox_client.py](https://github.com/saahiyo/terabox-gateway/blob/063f61fc61bb173fb936fc487f4a18e40436caab/src/terabox_gateway/terabox_client.py#L56-L79): delegates resolution to that Worker and initializes the request session with configured cookies. This creates a credential-disclosure risk.
- [api.py](https://github.com/saahiyo/terabox-gateway/blob/063f61fc61bb173fb936fc487f4a18e40436caab/src/terabox_gateway/api.py#L130-L206): delegates streaming/segment proxy modes to the Worker.
The reviewed deployment is not an independent extraction engine; the Worker implementation is not present in this tree. HLS support is advertised but its end-to-end behavior and Range forwarding are unverified. Do not supply account credentials.

### seiya-npm/terabox-api — direct but unofficial client
MIT, Node.js, dependencies undici, tough-cookie, crc-32, filesize.
- [api.js](https://github.com/seiya-npm/terabox-api/blob/d4919f691bddd0d4ca958ce91323839538b37826/api.js): direct web/PCS-style operations, including account download and streaming methods. The examined methods send requests to TeraBox rather than a commercial resolver, but they hardcode VIP-related parameters; the streaming method also parses its response as JSON despite describing playlists. Do not adopt these requests as-is, claim premium access, or assume full playback works.
- [package.json](https://github.com/seiya-npm/terabox-api/blob/d4919f691bddd0d4ca958ce91323839538b37826/package.json): Node runtime libraries; cannot simply be imported into Tampermonkey.
HLS method exists; successful playback, seeking and byte-range behavior not established.

### TeraBox-SIN — fork/wrapper, not a third independent engine
MIT and Node.js.
- [client.js](https://github.com/OpenSIN-Code/TeraBox-SIN/blob/cbe508554439ca37ad66e6a16be828deaafd35cc/src/sin/client.js): imports inherited TeraBoxApp, adds CLI/MCP and disk materialization.
- [TERABOX_API.md](https://github.com/OpenSIN-Code/TeraBox-SIN/blob/cbe508554439ca37ad66e6a16be828deaafd35cc/docs/TERABOX_API.md): explicitly distinguishes its unofficial session client from approved Open Platform OAuth.
- [start-browser.mjs](https://github.com/OpenSIN-Code/TeraBox-SIN/blob/cbe508554439ca37ad66e6a16be828deaafd35cc/browser-automation/scripts/start-browser.mjs): separate persistent Chrome-profile automation path; this is the useful pattern for keeping authentication in the browser.
No confirmed independent media streaming or Range implementation beyond the inherited client.

## Proposed browser-first next step

Keep the existing metadata and playback layers separate from authentication. Let the official TeraBox tab maintain login, save, download and playback permissions. Do not export cookies, scrape signed media URLs, replay credentials in Telegram, spoof entitlement or retry denied access. CORS and storage-origin boundaries remain in force.

Inspect only the official player's active source category (HTTP(S), blob, srcObject or absent) and playback duration/current position in an already authorized session. A blob is not a portable CDN media URL. This may establish the integration boundary, not permission to transfer the source.

If a provider-supported portable media source can be established, add it as a separate adapter to the existing native player, respecting its origin/expiry and the authorized playback scope. Otherwise keep the official page playback or authorized download/local playback. Native browser picture-in-picture is a possible separate UX fallback, not an inline remote player.

Acceptance criteria: no external resolver traffic, no exported secrets, no automatic cloud writes, no attempts to alter access tier; demonstrate authorized test video playback and seeking and honor denial/expiry. Do not label the remote provider implemented before a supported source passes these checks.

No code copied from the reviewed repositories, no authenticated requests were made, and this audit is not a security certification.

# G.O.A.T for Telegram — browser-native development

This is the development workspace for a future replacement of the existing iframe-based G.O.A.T userscript. The existing scripts and config/allowed-domains.json at the repository root remain unchanged.

## Status

- Phase 1: URL recognition and metadata contract (implemented with synthetic fixture tests).
- Phase 2: Integrate and verify the earlier metadata extractor on a share owned by the tester.
- Phase 3: Investigate authorized file access; use the official download or streaming workflow only where permitted. No external resolver, account sharing, CAPTCHA bypass, or access-restriction circumvention.
- Phase 4: Verify direct MP4/HLS playback, seeking and browser compatibility.
- Phase 5: Integrate with Telegram Web and build a single installable userscript.

No live media resolver or installable userscript is included yet.

## Development

Requires Node.js 18+ for local tests only. The core modules are plain browser-compatible JavaScript with no Node dependencies.

From the repository root:

```sh
node --test projects/goat/tests/*.test.mjs
```

The domain list is supplied by the caller from the existing centralized configuration. An automatic network loader is not included yet. Do not log or commit real share URLs, cookies, access tokens, private API responses or signed media URLs.

The earlier metadata-test userscript itself has not yet been supplied; the normalizer is a proposed contract, not a confirmed live API implementation.

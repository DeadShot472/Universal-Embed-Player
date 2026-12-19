# G.O.A.T for Telegram — browser-native development

This workspace preserves the existing iframe-based script and root domain configuration.

## Status

- Extraction Lab 0.2.2 integrates the supplied 0.1.1 metadata workflow into separate modules.
- The lab requests the public share page and lists the first 100 root entries; no folder recursion or pagination yet.
- The centralized domain JSON is loaded anonymously at each test; its entries are intersected with the original lab's six explicitly granted TeraBox domains.
- The browser uses its existing TeraBox session for permitted metadata requests. Redirect destinations and response origins are checked after requests; intermediate redirects are handled by the userscript manager, not individually validated.
- The exact observed share alias dm.1024tera.com is accepted only when 1024tera.com is in the configured domain list; arbitrary subdomains remain rejected.
- Missing tokens and rejected metadata requests stop the workflow; there is no third-party resolver or fallback.
- Direct-link presence and URL shape are diagnostics only. Version 0.2.2 reports the raw 0/1 play_forbid flag (without assuming its meaning), numeric duration as returned (units unverified), width and height. It does not open or probe download URLs. URLs and session tokens are not printed or persisted. File names are displayed locally in the console.
- No live playback, HLS or Range seeking is implemented. Synthetic unit tests do not prove current service compatibility.

## Install the diagnostic lab

Open dist/goat-extraction-lab.user.js with Tampermonkey. Disable the older Extraction Lab first; the original Telegram player may remain installed. Refresh Telegram Web, open the Tampermonkey menu, and select Test TeraBox Extraction v0.2.2. Enter a share you have permission to access. Open F12 > Console and check the metadata summary; do not share private filenames, links, cookies or tokens.

## Local development

Node.js 18+ is required only for the development build and unit tests. Browser runtime has no package dependencies.

From the repository root:

```sh
node --test projects/goat/tests/*.test.mjs
node projects/goat/build.mjs
node --check projects/goat/dist/goat-extraction-lab.user.js
```

Next: validate the lab on a permitted share, ideally testing a file you own longer than 30 seconds. Compare the official site's playback and download options; then investigate authorized original-file delivery through the official workflow. Do not use external resolver services or circumvent access restrictions.

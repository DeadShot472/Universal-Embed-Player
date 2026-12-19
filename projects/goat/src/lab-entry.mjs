import { openLocalPlayer } from './local-player.mjs';
import { readShareMetadata } from './metadata-provider.mjs';
import { validateShareOrigin } from './share-url.mjs';

const CONFIG_URL = 'https://raw.githubusercontent.com/DeadShot472/Universal-Embed-Player/refs/heads/main/config/allowed-domains.json';
// Restrict requests to the six TeraBox domains granted by the original lab.
const LAB_DOMAINS = ['terabox.com', 'teraboxapp.com', 'terabox.app', '1024tera.com', '1024terabox.com', 'teraboxlink.com'];
const label = '[G.O.A.T]';

function gmGet(url, anonymous) {
  return new Promise((resolve, reject) => {
    GM_xmlhttpRequest({
      method: 'GET', url, timeout: 15000, anonymous,
      onload(response) {
        if (response.status >= 200 && response.status < 300) resolve(response);
        else reject(new Error('HTTP ' + response.status));
      },
      onerror: () => reject(new Error('Network request failed.')),
      ontimeout: () => reject(new Error('Request timed out.')),
      onabort: () => reject(new Error('Request aborted.'))
    });
  });
}
async function loadLabConfig() {
  const response = await gmGet(CONFIG_URL, true);
  if (response.finalUrl && new URL(response.finalUrl).href !== CONFIG_URL) throw new Error('Unexpected domain-list redirect.');
  let parsed;
  try { parsed = JSON.parse(response.responseText); } catch { throw new Error('Invalid domain-list JSON.'); }
  if (!Array.isArray(parsed?.domains)) throw new Error('Invalid domain list.');
  return { domains: LAB_DOMAINS.filter(d => parsed.domains.includes(d)) };
}
async function runLab() {
  const input = window.prompt('Enter a TeraBox share URL that you have permission to access:');
  if (!input) return;
  console.group('G.O.A.T - Extraction Lab 0.3.0');
  try {
    const started = performance.now();
    const config = await loadLabConfig();
    const request = async url => {
      if (!validateShareOrigin(url, config)) throw new Error('Unsupported request origin.');
      const response = await gmGet(url, false);
      if (!validateShareOrigin(response.finalUrl || url, config)) throw new Error('Unsupported response origin.');
      return response;
    };
    const result = await readShareMetadata(input, config, request, message => console.info(label, message));
    console.table(result.files.map(f => ({
      Filename: f.name, SizeMiB: f.sizeBytes === null ? 'Unknown' : (f.sizeBytes / 1048576).toFixed(2),
      Directory: f.isDirectory, Media: f.mediaStatus
    })));
    console.info(label, 'Metadata diagnostics:', { errno: result.diagnostics.errno, fileCount: result.diagnostics.fileCount, directUrlPresent: result.diagnostics.directUrlPresent, firstPageOnly: result.diagnostics.firstPageOnly });
    console.table(result.diagnostics.mediaFields);
    console.info(label, 'Completed in ' + Math.round(performance.now() - started) + ' ms');
    alert('Metadata received: ' + result.files.length + ' item(s). See console. Remote playback is not implemented.');
  } catch (error) {
    // Do not print request URLs, raw server messages, tokens, or stack traces.
    const message = error instanceof Error ? error.message : 'Unknown error.';
    const clean = /^(HTTP \d+|Unsupported|Unexpected|Invalid|Network request failed|Request timed out|Request aborted|Session token unavailable|Metadata response|TeraBox metadata|Metadata request did not succeed)/.test(message)
      ? message : 'Metadata test failed.';
    console.error(label, clean);
    alert(clean);
  } finally { console.groupEnd(); }
}
GM_registerMenuCommand('Test TeraBox Extraction v0.3.0', runLab);
GM_registerMenuCommand('Test Local Video Playback v0.3.0', openLocalPlayer);
console.info(label, 'Extraction Lab v0.3.0 initialized (metadata + local playback).');

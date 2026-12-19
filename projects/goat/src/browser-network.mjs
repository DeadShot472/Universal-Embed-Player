import { validateShareOrigin } from './share-url.mjs';
const CONFIG_URL = 'https://raw.githubusercontent.com/DeadShot472/Universal-Embed-Player/refs/heads/main/config/allowed-domains.json';
// Restrict requests to the six TeraBox domains granted by the original lab.
const LAB_DOMAINS = ['terabox.com', 'teraboxapp.com', 'terabox.app', '1024tera.com', '1024terabox.com', 'teraboxlink.com'];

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
export async function loadLabConfig() {
  const response = await gmGet(CONFIG_URL, true);
  if (response.finalUrl && new URL(response.finalUrl).href !== CONFIG_URL) throw new Error('Unexpected domain-list redirect.');
  let parsed;
  try { parsed = JSON.parse(response.responseText); } catch { throw new Error('Invalid domain-list JSON.'); }
  if (!Array.isArray(parsed?.domains)) throw new Error('Invalid domain list.');
  return { domains: LAB_DOMAINS.filter(d => parsed.domains.includes(d)) };
}

// Metadata requests are restricted to the configured origins and use the browser session.
export function createMetadataRequest(config) {
  return async url => {
    if (!validateShareOrigin(url, config)) throw new Error('Unsupported request origin.');
    const response = await gmGet(url, false);
    if (!validateShareOrigin(response.finalUrl || url, config)) throw new Error('Unsupported response origin.');
    return response;
  };
}

import { parseShareUrl, validateShareOrigin } from './share-url.mjs';
import { normalizeMetadata } from './metadata.mjs';

// Adapted from DeadShot472's Extraction Lab v0.1.1. Only the file list is requested.
export function metadataShareId(link) {
  if (!link) return null;
  const path = new URL(link.url).pathname;
  return path.startsWith('/s/') && link.shareCode.startsWith('1')
    ? link.shareCode.slice(1) || null : path.startsWith('/s/') ? null : link.shareCode;
}

export function extractPageToken(html) {
  if (typeof html !== 'string') return null;
  const patterns = [
    /window\.jsToken\s*=\s*["']([^"']+)["']/,
    /["']jsToken["']\s*:\s*["']([^"']+)["']/,
    /fn%28%22([a-zA-Z0-9_-]+)%22%29/i
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) return match[1];
  }
  return null;
}

export async function readShareMetadata(input, config, request, onStatus = () => {}) {
  const original = parseShareUrl(input, config);
  if (!metadataShareId(original)) throw new Error('Unsupported share URL.');
  onStatus('Requesting TeraBox sharing page...');
  const page = await request(original.url);
  const finalUrl = page.finalUrl || original.url;
  const originUrl = validateShareOrigin(finalUrl, config);
  if (!originUrl) throw new Error('Unsupported redirect destination.');
  const finalLink = parseShareUrl(finalUrl, config);
  const shareId = metadataShareId(finalLink) || metadataShareId(original);
  const token = extractPageToken(page.responseText);
  if (!token) throw new Error('Session token unavailable. Open the official share page; login or verification may be required.');
  onStatus('Sharing page received; metadata session detected.');
  const endpoint = new URL('/share/list', originUrl.origin);
  endpoint.search = new URLSearchParams({
    app_id: '250528', web: '1', channel: '0', jsToken: token,
    shorturl: shareId, root: '1', page: '1', num: '100', by: 'name', order: 'asc'
  }).toString();
  onStatus('Requesting file metadata...');
  const response = await request(endpoint.href);
  const responseUrl = validateShareOrigin(response.finalUrl || endpoint.href, config);
  if (!responseUrl || responseUrl.origin !== endpoint.origin) throw new Error('Unexpected metadata response origin.');
  let payload;
  try { payload = JSON.parse(response.responseText); }
  catch { throw new Error('Metadata response was not JSON.'); }
  if (payload?.errno !== 0 && payload?.errno !== '0') {
    const code = String(payload?.errno ?? '');
    throw new Error(/^[-]?\d{1,12}$/.test(code) ? 'TeraBox metadata error: ' + code : 'TeraBox metadata request did not succeed.');
  }
  const files = normalizeMetadata(payload);
  return {
    files,
    // Only property presence; never log raw responses or URL/token values.
    diagnostics: {
      errno: 0,
      fileCount: files.length,
      directUrlPresent: payload.list.filter(f => typeof f?.dlink === 'string' && Boolean(f.dlink)).length,
      firstPageOnly: true
    }
  };
}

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

// Report response shape only; a flag value or URL format is not authorization.
export function describeMediaMetadata(file, index) {
  const value = file?.dlink;
  let directLink = value == null ? 'missing' : 'empty';
  if (typeof value === 'string' && value.trim()) {
    directLink = 'other';
    try {
      const u = new URL(value);
      if (u.protocol === 'https:' && !u.username && !u.password) directLink = 'https-url';
    } catch { /* Non-URL value. */ }
  } else if (value != null && typeof value !== 'string') directLink = 'other';
  const flag = file?.play_forbid;
  const playForbidRaw = flag == null ? 'missing' :
    flag === '0' || flag === 0 ? '0' : flag === '1' || flag === 1 ? '1' : 'other';
  const number = x => typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : null;
  return { item: index + 1, directLink, playForbidRaw,
    durationRaw: number(file?.duration), width: number(file?.width), height: number(file?.height),
    mediaAuthorization: 'unverified' };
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
      firstPageOnly: true,
      mediaFields: payload.list.map(describeMediaMetadata)
    }
  };
}

// Pure browser-compatible URL recognition; does not contact any service.
const SHARE_CODE = /^[A-Za-z0-9_-]{1,256}$/;
const normalizeHostname = hostname => hostname.toLowerCase().replace(/^www\./, '');
// Exact observed share host; enabled only when its parent is allowed.
const SHARE_HOST_ALIASES = new Map([['dm.1024tera.com', '1024tera.com']]);

export function validateShareOrigin(input, config) {
  if (typeof input !== 'string' || !Array.isArray(config?.domains)) return null;
  let url;
  try { url = new URL(input); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const hostname = normalizeHostname(url.hostname);
  const approvedHost = SHARE_HOST_ALIASES.get(hostname) || hostname;
  if (!config.domains.some(domain => typeof domain === 'string' &&
    normalizeHostname(domain.trim()) === approvedHost)) return null;

  return url;
}

export function parseShareUrl(input, config) {
  const url = validateShareOrigin(input, config);
  if (!url) return null;
  const hostname = normalizeHostname(url.hostname);
  const shortPath = /^\/s\/([^/]+)\/?$/.exec(url.pathname);
  const queryCodes = url.searchParams.getAll('surl');
  const supportedPath = ['/share/init', '/share/link', '/sharing/link'].includes(url.pathname);
  const code = shortPath && queryCodes.length === 0
    ? shortPath[1]
    : supportedPath && queryCodes.length === 1 ? queryCodes[0] : null;
  if (!code || !SHARE_CODE.test(code)) return null;
  url.hash = '';
  return Object.freeze({ url: url.href, hostname, shareCode: code });
}

import {parseShareUrl} from './share-url.mjs';

export const REQUEST_KEY = 'goat.authorized.pending.v1';
export const REQUEST_TTL = 10 * 60 * 1000;
export const SOURCE_TTL = 5 * 60 * 1000;
const MEDIA_HOSTS = ['terabox.com','terabox.app','teraboxapp.com','1024tera.com','1024terabox.com','freeterabox.com','teraboxlink.com'];
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));

export function shareKey(url, config) {
  const link = parseShareUrl(url, config);
  if (!link) return null;
  return new URL(link.url).pathname.startsWith('/s/') && link.shareCode.startsWith('1')
    ? link.shareCode.slice(1) || null : link.shareCode;
}

export function mediaUrl(input) {
  try {
    const u = new URL(input);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port && !u.hash &&
      MEDIA_HOSTS.some(h => u.hostname === h || u.hostname.endsWith('.'+h)) ? u : null;
  } catch { return null; }
}
export function officialSource(video, origin, options = {}) {
  const u = mediaUrl(video?.currentSrc);
  if (!u || u.origin !== origin || u.pathname !== '/share/streaming' || video.srcObject ||
      video.error || video.readyState < 2 || video.seeking || !Number.isFinite(video.duration) ||
      !Number.isFinite(video.currentTime) || video.duration <= 0 ||
      (!options.savedConfirmed && (video.currentTime <= (video.duration > 30 ? 30 : Math.min(1,video.duration*.5)) || video.currentTime >= video.duration))) return null;
  return {url:u.href,duration:video.duration};
}
export function validRequest(req, key, now = Date.now()) {
  return !!(req && key && req.share === key && /^[a-f0-9-]{36}$/.test(req.id) &&
    typeof req.publicKey === 'string' && req.publicKey.length < 200 &&
    Number.isFinite(req.created) && req.created <= now && now-req.created < REQUEST_TTL);
}
export function validSource(payload, req, now = Date.now()) {
  const u = mediaUrl(payload?.url);
  return !!(u && u.pathname === '/share/streaming' && payload.id === req.id &&
    payload.share === req.share && Number.isFinite(payload.duration) && payload.duration > 0 &&
    Number.isFinite(payload.created) && payload.created <= now && now-payload.created < SOURCE_TTL);
}

const algorithm = {name:'ECDH',namedCurve:'P-256'};
export async function createRequest(share, now = Date.now(), cryptoImpl = crypto) {
  const keys = await cryptoImpl.subtle.generateKey(algorithm,true,['deriveKey']);
  const raw = await cryptoImpl.subtle.exportKey('raw',keys.publicKey);
  return {privateKey:keys.privateKey, request:{id:cryptoImpl.randomUUID(),share,created:now,publicKey:b64(raw)}};
}
async function deriveKey(privateKey, publicRaw, cryptoImpl) {
  const publicKey = await cryptoImpl.subtle.importKey('raw',unb64(publicRaw),algorithm,false,[]);
  return cryptoImpl.subtle.deriveKey({name:'ECDH',public:publicKey},privateKey,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function sealSource(source, request, cryptoImpl = crypto) {
  const keys = await cryptoImpl.subtle.generateKey(algorithm,true,['deriveKey']);
  const key = await deriveKey(keys.privateKey, request.publicKey, cryptoImpl);
  const iv = cryptoImpl.getRandomValues(new Uint8Array(12));
  const body = new TextEncoder().encode(JSON.stringify({...source,id:request.id,share:request.share,created:Date.now()}));
  const encrypted = await cryptoImpl.subtle.encrypt({name:'AES-GCM',iv},key,body);
  return {publicKey:b64(await cryptoImpl.subtle.exportKey('raw',keys.publicKey)),iv:b64(iv),ciphertext:b64(encrypted)};
}
export async function openSource(envelope, privateKey, request, cryptoImpl = crypto) {
  if (!envelope || typeof envelope.ciphertext !== 'string' || envelope.ciphertext.length > 20000) return null;
  const key = await deriveKey(privateKey,envelope.publicKey,cryptoImpl);
  const bytes = await cryptoImpl.subtle.decrypt({name:'AES-GCM',iv:unb64(envelope.iv)},key,unb64(envelope.ciphertext));
  const payload = JSON.parse(new TextDecoder().decode(bytes));
  return validSource(payload,request) ? payload : null;
}
export function matchesDuration(expected, actual) {
  return Number.isFinite(actual) && Number.isFinite(expected) && expected > 0 &&
    Math.abs(expected-actual) <= Math.max(2,expected*.02);
}

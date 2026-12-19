import test from 'node:test';
import assert from 'node:assert/strict';
import { parseShareUrl } from '../src/share-url.mjs';
import { normalizeMetadata } from '../src/metadata.mjs';

const config = { domains: ['terabox.com', '1024tera.com'] };
test('recognizes allowed share URLs without rewriting host or code', () => {
  assert.deepEqual(parseShareUrl('https://www.terabox.com/s/1test#fragment', config), {
    hostname: 'terabox.com', shareCode: '1test', url: 'https://www.terabox.com/s/1test'
  });
  assert.equal(parseShareUrl('https://1024tera.com/share/init?surl=abc', config).shareCode, 'abc');
});
test('rejects unsupported URLs and domains', () => {
  for (const url of [
    'https://terabox.com.evil.example/s/test', 'https://evil.example/s/test',
    'https://terabox.com@evil.example/s/test', 'https://user@terabox.com/s/test',
    'http://terabox.com/s/test', 'https://terabox.com:444/s/test',
    'https://terabox.com/', 'https://terabox.com/share/init?surl=a&surl=b',
    'https://terabox.com/s/a?surl=b', 'javascript:alert(1)', 'not a URL'
  ]) assert.equal(parseShareUrl(url, config), null, url);
  assert.equal(parseShareUrl('https://terabox.com/s/test', null), null);
});
test('normalizes metadata without claiming media is available', () => {
  const files = normalizeMetadata({ errno: 0, list: [
    { server_filename: 'example.mp4', size: '640000000', isdir: 0, fs_id: '123456789012345678901' },
    { server_filename: 'folder', size: 0, isdir: 1 }
  ] });
  assert.deepEqual(files[0], { name: 'example.mp4', sizeBytes: 640000000,
    isDirectory: false, id: '123456789012345678901', mediaStatus: 'unresolved' });
  assert.equal(files[1].isDirectory, true);
});
test('rejects errors and malformed payloads; handles unsafe numbers', () => {
  assert.throws(() => normalizeMetadata({ errno: 1, list: [] }));
  assert.throws(() => normalizeMetadata({ errno: 0 }));
  assert.throws(() => normalizeMetadata({ errno: 0, list: [null] }));
  const [file] = normalizeMetadata({ errno: '0', list: [
    { server_filename: 'example.mp4', size: '', isdir: '0', fs_id: 9007199254740992 }
  ] });
  assert.equal(file.sizeBytes, null);
  assert.equal(file.id, null);
});

test('allows the observed dm share alias only with its configured parent', () => {
  const input = 'https://dm.1024tera.com/s/1fixture';
  assert.equal(parseShareUrl(input, config)?.hostname, 'dm.1024tera.com');
  assert.equal(parseShareUrl(input, { domains: ['terabox.com'] }), null);
  assert.equal(parseShareUrl('https://arbitrary.1024tera.com/s/1fixture', config), null);
  assert.equal(parseShareUrl('https://dm.1024tera.com.evil.example/s/1fixture', config), null);
});

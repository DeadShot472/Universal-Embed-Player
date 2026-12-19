import test from 'node:test';
import assert from 'node:assert/strict';
import { readShareMetadata, metadataShareId, extractPageToken, describeMediaMetadata } from '../src/metadata-provider.mjs';
import { parseShareUrl } from '../src/share-url.mjs';

const config = { domains: ['terabox.com', '1024tera.com'] };
test('preserves original Lab short ID semantics', () => {
  assert.equal(metadataShareId(parseShareUrl('https://terabox.com/s/1abc', config)), 'abc');
  assert.equal(metadataShareId(parseShareUrl('https://terabox.com/share/init?surl=1abc', config)), '1abc');
  assert.equal(metadataShareId(parseShareUrl('https://terabox.com/s/1', config)), null);
});
test('extracts a token from synthetic HTML, not executable script', () => {
  assert.equal(extractPageToken('window.jsToken = "fixture";'), 'fixture');
  assert.equal(extractPageToken('{"jsToken":"fixture"}'), 'fixture');
  assert.equal(extractPageToken('fn%28%22fixture%22%29'), 'fixture');
  assert.equal(extractPageToken('verification required'), null);
});
test('reads metadata using validated redirect; reports only link presence', async () => {
  let calls = 0;
  const result = await readShareMetadata('https://terabox.com/s/1abc', config, async url => {
    calls++;
    if (calls === 1) return { finalUrl: 'https://www.1024tera.com/s/1abc', responseText: 'window.jsToken="fixture"' };
    const u = new URL(url);
    assert.equal(u.origin, 'https://www.1024tera.com');
    assert.equal(u.pathname, '/share/list');
    assert.equal(u.searchParams.get('shorturl'), 'abc');
    return { finalUrl: url, responseText: JSON.stringify({ errno: 0, list: [
      { server_filename: 'fixture.mp4', size: 1024, isdir: 0, dlink: 'https://example.invalid/private' }
    ] }) };
  });
  assert.equal(calls, 2);
  assert.equal(result.files[0].mediaStatus, 'unresolved');
  assert.equal(result.diagnostics.directUrlPresent, 1);
  assert.ok(!JSON.stringify(result).includes('example.invalid'));
});
test('stops at missing token or disallowed redirect', async () => {
  for (const page of [
    { finalUrl: 'https://terabox.com/s/1abc', responseText: 'login required' },
    { finalUrl: 'https://example.invalid/s/1abc', responseText: 'window.jsToken="fixture"' }
  ]) {
    let calls = 0;
    await assert.rejects(readShareMetadata('https://terabox.com/s/1abc', config, async () => { calls++; return page; }));
    assert.equal(calls, 1);
  }
});
test('reports API refusal and does not attempt alternate paths', async () => {
  let calls = 0;
  await assert.rejects(readShareMetadata('https://terabox.com/s/1abc', config, async url => {
    calls++;
    return calls === 1 ? { finalUrl: url, responseText: 'window.jsToken="fixture"' }
      : { finalUrl: url, responseText: '{"errno":123,"errmsg":"private details"}' };
  }), /TeraBox metadata error: 123/);
  assert.equal(calls, 2);
});

test('reports media field shapes without exposing the URL or presuming permission', () => {
  const d = describeMediaMetadata({ dlink: 'https://example.invalid/secret?token=private', play_forbid: '1',
    duration: 90, width: 1920, height: 1080 }, 0);
  assert.deepEqual(d, { item: 1, directLink: 'https-url', playForbidRaw: '1', durationRaw: 90,
    width: 1920, height: 1080, mediaAuthorization: 'unverified' });
  assert.equal(describeMediaMetadata({}, 1).directLink, 'missing');
  assert.equal(describeMediaMetadata({ dlink: '', play_forbid: 'secret' }, 2).playForbidRaw, 'other');
  assert.equal(describeMediaMetadata({ dlink: 'javascript:alert(1)' }, 3).directLink, 'other');
  assert.ok(!JSON.stringify(d).includes('private'));
});

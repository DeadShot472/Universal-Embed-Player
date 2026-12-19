import assert from 'node:assert/strict';
import {test} from 'node:test';
import {requestTabCapture,stopTracks,findMount} from '../src/session-bridge.mjs';
function fixture(surface, readyState='live') {
  const calls=[];
  const video={readyState,getSettings:()=>({displaySurface:surface}),stop:()=>calls.push('video')};
  const audio={stop:()=>calls.push('audio')};
  return {calls,stream:{getTracks:()=>[video,audio],getVideoTracks:()=>[video]}};
}
test('requests consent with browser-tab hints and returns a live browser tab',async()=>{
  const {stream,calls}=fixture('browser');
  let options;
  assert.equal(await requestTabCapture({getDisplayMedia:async o=>{options=o;return stream;}}),stream);
  assert.equal(options.video.displaySurface,'browser');
  assert.equal(options.selfBrowserSurface,'exclude');
  assert.equal(options.systemAudio,'exclude');
  assert.equal(options.surfaceSwitching,'exclude');
  assert.equal(options.audio,true);
  assert.deepEqual(calls,[]);
  stopTracks(stream); assert.deepEqual(calls,['video','audio']);
});
for (const surface of ['monitor','window',undefined]) test('rejects and stops '+surface,async()=>{
  const {stream,calls}=fixture(surface);
  await assert.rejects(requestTabCapture({getDisplayMedia:async()=>stream}),/Choose a browser tab/);
  assert.deepEqual(calls,['video','audio']);
});
test('rejects an ended video track',async()=>{
  const {stream,calls}=fixture('browser','ended');
  await assert.rejects(requestTabCapture({getDisplayMedia:async()=>stream}),/Choose a browser tab/);
  assert.deepEqual(calls,['video','audio']);
});
test('missing browser API and permission denial propagate',async()=>{
  await assert.rejects(requestTabCapture({}),/unavailable/);
  await assert.rejects(requestTabCapture({getDisplayMedia:async()=>{throw new Error('denied');}}),/denied/);
});
test('uses a message wrapper without replacing native media',()=>{
  const wrapper={};
  assert.equal(findMount({closest:s=>s==='.message-content-wrapper'?wrapper:null}),wrapper);
  assert.equal(findMount({closest:()=>null}),null);
});

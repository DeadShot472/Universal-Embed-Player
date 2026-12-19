import test from 'node:test';
import assert from 'node:assert/strict';
import { isLocalVideo, localPlaybackSnapshot } from '../src/local-player.mjs';
test('local player accepts selected video files and rejects empty or nonvideo files', () => {
  assert.equal(isLocalVideo({name:'file.mp4',size:10,type:'video/mp4'}),true);
  assert.equal(isLocalVideo({name:'file.MP4',size:10,type:''}),true);
  assert.equal(isLocalVideo({name:'file.mp4',size:10,type:'text/html'}),false);
  assert.equal(isLocalVideo({name:'file.mp4',size:0,type:'video/mp4'}),false);
  assert.equal(isLocalVideo('https://example.invalid/file.mp4'),false);
  assert.equal(isLocalVideo(null),false);
});
test('playback snapshot excludes local names, URLs and private data', () => {
  assert.deepEqual(localPlaybackSnapshot({duration:77.12,currentTime:40.01,videoWidth:608,videoHeight:1080,seekable:{length:1},ended:false,src:'blob:secret'}),{
    durationSeconds:77.12,currentTimeSeconds:40.01,width:608,height:1080,seekableRanges:1,ended:false
  });
  assert.equal(localPlaybackSnapshot({duration:NaN,currentTime:0}).durationSeconds,null);
});

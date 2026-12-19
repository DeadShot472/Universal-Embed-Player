import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sessionSource,canTestSession,mediaSummary,reachedTarget,verifiedAdvance} from '../src/browser-session.mjs';
const origin='https://example.test';
const sample = {currentSrc:origin+'/media?secret=fixture',duration:585,currentTime:172,readyState:4,videoWidth:854,videoHeight:480,seekable:{length:1}};
test('same origin only',()=>{
 assert.equal(sessionSource(sample,origin),sample.currentSrc);
 for(const currentSrc of ['https://other.test/media','http://example.test/media','blob:https://example.test/id','https://user@example.test/media','https://example.test/media#fragment','']) assert.equal(sessionSource({...sample,currentSrc},origin),null);
 assert.equal(sessionSource({...sample,srcObject:{}},origin),null);
});
test('requires consent and already authorized playback beyond preview',()=>{
 assert.equal(canTestSession(sample,origin,true),true);
 assert.equal(canTestSession(sample,origin,false),false);
 for(const override of [{currentTime:30},{duration:30},{seeking:true},{readyState:1},{error:{}},{currentTime:585},{currentTime:NaN}]) assert.equal(canTestSession({...sample,...override},origin,true),false);
});
test('reports never contain URL, query, or credential',()=>{
 const output=JSON.stringify(mediaSummary(sample,origin));
 assert.ok(output.includes('same-origin-https'));
 assert.ok(!output.includes('fixture'));
 assert.ok(!output.includes('example.test'));
 assert.equal(mediaSummary({...sample,currentSrc:'https://other.test/media'},origin).source,'cross-origin-https');
});

test('native verification requires position restore and advancement',()=>{
 assert.equal(reachedTarget(0,222.88),false);
 assert.equal(reachedTarget(222.9,222.88),true);
 assert.equal(verifiedAdvance(1.5,0,222.88),false);
 assert.equal(verifiedAdvance(223.2,222.9,222.88),false);
 assert.equal(verifiedAdvance(224.1,222.9,222.88),true);
 assert.equal(verifiedAdvance(Infinity,222.9,222.88),false);
});

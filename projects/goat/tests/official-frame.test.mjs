import {test} from 'node:test';import assert from 'node:assert/strict';
import {frameShareUrl,frameResult,installFrameReporter} from '../src/official-frame.mjs';
test('accept only explicit share paths on known hosts and strip unrelated parameters',()=>{
 assert.equal(frameShareUrl('https://dm.1024tera.com/sharing/link?surl=abc&token=fixture'),'https://dm.1024tera.com/sharing/link?surl=abc');
 assert.equal(frameShareUrl('https://terabox.com/s/1abc?x=1#y'),'https://terabox.com/s/1abc');
 for(const u of ['https://terabox.com.evil.test/s/1abc','https://terabox.com/share/streaming?sign=fixture','https://user@terabox.com/s/a','http://terabox.com/s/a','https://terabox.com/sharing/link?surl=a&surl=b','https://terabox.com:1234/s/a'])assert.equal(frameShareUrl(u),null);
});
test('requires actual progress beyond preview; result contains no source',()=>{
 const v={duration:585,position:172,paused:false,seeking:false,errorCode:null,source:'secret'};
 assert.equal(frameResult(v,{...v,position:173}).result,'official-frame-playback');
 for(const p of [{position:172},{position:200},{paused:true},{seeking:true},{errorCode:2}])assert.equal(frameResult(v,{...v,...p}).result,'official-frame-not-verified');
 assert.equal(frameResult({...v,position:29},{...v,position:31}).result,'official-frame-not-verified');
 assert.ok(!JSON.stringify(frameResult(v,v)).includes('secret'));
});
test('reporter rejects unsolicited origins and replies only to validated parent',()=>{
 const messages=[];const parent={postMessage:(d,o)=>messages.push([d,o])};
 const win={parent,location:{origin:'https://terabox.com'},addEventListener:(_,fn)=>{win.handler=fn;},setTimeout:fn=>fn()};
 const doc={querySelector:()=>null,querySelectorAll:()=>[]};
 installFrameReporter(win,doc);
 assert.equal(messages.shift()[0].kind,'ready');
 const data={protocol:'goat-official-frame-v1',kind:'probe',nonce:'12345678-1234-1234-1234-123456789abc'};
 win.handler({origin:'https://evil.test',source:parent,data});assert.equal(messages.length,0);
 win.handler({origin:'https://web.telegram.org',source:{},data});assert.equal(messages.length,0);
 win.handler({origin:'https://web.telegram.org',source:parent,data});assert.equal(messages.length,1);assert.equal(messages[0][1],'https://web.telegram.org');
});

test('1024terabox.com short links are accepted on bare and www hosts',()=>{
 for(const host of ['1024terabox.com','www.1024terabox.com']){
  const url='https://'+host+'/s/1fixture_A-b';
  assert.equal(frameShareUrl(url),url);
  assert.equal(frameShareUrl('https://'+host+'/sharing/link?surl=abc'),'https://'+host+'/sharing/link?surl=abc');
 }
 assert.equal(frameShareUrl('https://1024terabox.com.evil.test/s/1fixture'),null);
 assert.equal(frameShareUrl('https://not1024terabox.com/s/1fixture'),null);
});

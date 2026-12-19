import test from 'node:test';
import assert from 'node:assert/strict';
import { attachPublicHlsDemo, HLS_DEMO } from '../src/hls-demo.mjs';
const video = () => ({src:'',pause(){},removeAttribute(name){if(name==='src')this.src=''},load(){},canPlayType(){return ''}});
test('only fixed public demo is loaded by HLS engine and cleanup is idempotent', () => {
  const v=video(); let instance;
  class FakeHls {
    static Events={MANIFEST_PARSED:'manifest',ERROR:'error'};
    static isSupported(){return true}
    constructor(options){instance=this;this.options=options;this.calls={};this.destroyed=0}
    on(event, handler){this.calls[event]=handler}
    attachMedia(target){this.target=target}
    loadSource(source){this.source=source}
    destroy(){this.destroyed++}
  }
  const messages=[];
  const dispose=attachPublicHlsDemo(v,FakeHls,x=>messages.push(x));
  assert.equal(instance.source,HLS_DEMO);
  assert.equal(instance.target,v);
  instance.calls.manifest(); assert.ok(messages.includes('manifest parsed'));
  instance.calls.error(null,{fatal:true,url:'secret'});
  assert.ok(messages.includes('fatal HLS playback error'));
  assert.ok(!JSON.stringify(messages).includes('secret'));
  dispose(); assert.equal(instance.destroyed,1);
});
test('supports native HLS and unloads the source',()=>{
  const v=video(); v.canPlayType=()=> 'maybe';
  const dispose=attachPublicHlsDemo(v,null);
  assert.equal(v.src,HLS_DEMO); dispose(); assert.equal(v.src,'');
});
test('unsupported browsers fail without loading a URL',()=>{
  const v=video(); assert.throws(()=>attachPublicHlsDemo(v,null),/not supported/); assert.equal(v.src,'');
});

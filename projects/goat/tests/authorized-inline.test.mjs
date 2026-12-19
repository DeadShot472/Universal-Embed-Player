import test from 'node:test';
import assert from 'node:assert/strict';
import {shareKey,mediaUrl,officialSource,createRequest,validRequest,validSource,sealSource,openSource,matchesDuration} from '../src/authorized-handoff.mjs';
import {createAuthorizedLoader,validMediaRange,attachAuthorizedHls,supportsRedirectGuard} from '../src/authorized-hls.mjs';

const origin='https://dm.1024tera.com',source=origin+'/share/streaming?test=fixture';
const config={domains:['1024tera.com','1024terabox.com']};
const video={currentSrc:source,srcObject:null,readyState:4,currentTime:42,duration:77,error:null,seeking:false};
test('share identity survives usual official redirect format',()=>{
  assert.equal(shareKey('https://1024terabox.com/s/1abcdef',config),'abcdef');
  assert.equal(shareKey(origin+'/sharing/link?surl=abcdef',config),'abcdef');
  assert.equal(shareKey('https://evil.invalid/s/1abcdef',config),null);
});
test('only supported official source after full playback is offered',()=>{
  assert.deepEqual(officialSource(video,origin),{url:source,duration:77});
  for(const patch of [{currentTime:15},{currentTime:25,duration:40},{currentTime:30},{seeking:true},{currentSrc:'https://evil.invalid/share/streaming'},{currentSrc:origin+'/share/list'}])
    assert.equal(officialSource({...video,...patch},origin),null);
  assert.ok(officialSource({...video,duration:12,currentTime:2},origin));
  assert.equal(mediaUrl('https://terabox.com.evil.invalid/file'),null);
  assert.equal(mediaUrl('http://terabox.com/file'),null);
  assert.ok(mediaUrl('https://v4.freeterabox.com/fixture'));
});
test('handoff encrypts media URL and binds it to one nonexpired request',async()=>{
  const {request,privateKey}=await createRequest('abcdef');
  assert.ok(validRequest(request,'abcdef'));
  assert.equal(validRequest(request,'another'),false);
  assert.equal(validRequest(request,'abcdef',request.created+600001),false);
  const envelope=await sealSource({url:source,duration:77},request);
  assert.ok(!JSON.stringify(envelope).includes(source));
  const opened=await openSource(envelope,privateKey,request);
  assert.equal(opened.url,source);
  assert.equal(validSource(opened,request,opened.created+300001),false);
  assert.equal(await openSource(envelope,privateKey,{...request,share:'different'}),null);
  const other=await createRequest('abcdef');
  await assert.rejects(openSource(envelope,other.privateKey,other.request));
});
test('reject 30 second preview, accept full duration within tolerance',()=>{
  assert.equal(matchesDuration(77,30),false);
  assert.equal(matchesDuration(77,77.02),true);
  assert.equal(matchesDuration(585,584),true);
  assert.equal(matchesDuration(585,NaN),false);
});
test('Range is forwarded unchanged and exact partial content required',()=>{
  const context={url:source,responseType:'arraybuffer',rangeStart:0,rangeEnd:5};
  let args,success;
  const Loader=createAuthorizedLoader(a=>{args=a;return{abort(){}};},()=>assert.fail('unexpected fail'));
  const loader=new Loader();
  loader.load(context,{timeout:1000},{onSuccess:r=>{success=r;},onError:()=>assert.fail('unexpected error')});
  assert.equal(args.headers.Range,'bytes=0-4');assert.equal(args.redirect,'error');assert.equal(args.anonymous,false);
  assert.deepEqual(Object.keys(args.headers),['Range']);
  args.onload({status:206,finalUrl:source,responseHeaders:'Content-Range: bytes 0-4/100',response:new Uint8Array(5).buffer});
  assert.equal(success.data.byteLength,5);
  assert.equal(validMediaRange(context,{status:200}),false);
  assert.equal(validMediaRange(context,{status:206,responseHeaders:'content-range: bytes 1-5/100'}),false);
});
test('denial is terminal and never retries by modifying request',()=>{
  let args,calls=0,blocked=0,error=0;
  const Loader=createAuthorizedLoader(a=>{calls++;args=a;return{abort(){}};},()=>blocked++);
  const loader=new Loader();
  loader.load({url:source,responseType:'text'},{},{onSuccess:()=>assert.fail('unexpected success'),onError:()=>error++});
  args.onload({status:403,finalUrl:source,responseText:'forbidden'});
  assert.equal(calls,1);assert.equal(blocked,1);assert.equal(error,1);
});
test('reject non-HLS response and external hosts',()=>{
  let args,blocked=0,calls=0;
  const Loader=createAuthorizedLoader(a=>{calls++;args=a;return{abort(){}};},()=>blocked++);
  const callbacks={onSuccess:()=>assert.fail('unexpected success'),onError:()=>{}};
  new Loader().load({url:'https://example.com/file',responseType:'text'},{},callbacks);
  assert.equal(calls,0);assert.equal(blocked,1);
  new Loader().load({url:source,responseType:'text'},{},callbacks);
  args.onload({status:200,finalUrl:source,responseText:'<html>login required</html>'});
  assert.equal(blocked,2);
});
test('native HLS inline player stays hidden until matching VOD playlist',()=>{
  class HlsMock{
    static Events={LEVEL_LOADED:'level',ERROR:'error'};
    static isSupported(){return true;}
    constructor(){HlsMock.instance=this;this.events={};}
    on(k,fn){this.events[k]=fn;}
    attachMedia(v){this.video=v;}
    loadSource(s){this.source=s;}
    destroy(){this.destroyed=true;}
  }
  const v={pause(){},removeAttribute(){},load(){},addEventListener(){},removeEventListener(){}};
  const statuses=[];
  const cleanup=attachAuthorizedHls(v,HlsMock,{url:source,duration:77},()=>{},(m,ok)=>statuses.push(ok));
  assert.equal(v.hidden,true);assert.equal(v.controls,false);
  HlsMock.instance.events.level(null,{details:{live:false,totalduration:77}});
  assert.equal(v.hidden,false);assert.equal(v.controls,true);
  HlsMock.instance.events.level(null,{details:{live:false,totalduration:30}});
  assert.equal(HlsMock.instance.destroyed,true);assert.deepEqual(statuses,[true,false]);
  cleanup();
});

test('requires a Tampermonkey release with redirect control',()=>{
  assert.ok(supportsRedirectGuard({scriptHandler:'Tampermonkey',version:'5.6.6239'}));
  for(const version of ['4.19.0','4.19.6180','5.0.0','5.3.3','5.4.1','5.5','6.0.0'])
    assert.ok(supportsRedirectGuard({scriptHandler:'Tampermonkey',version}),version);
  assert.ok(supportsRedirectGuard({scriptHandler:'Tampermonkey Beta',version:'5.6.6239'}));
  assert.equal(supportsRedirectGuard({scriptHandler:'Tampermonkey',version:'4.19.6177'}),false);
  assert.equal(supportsRedirectGuard({scriptHandler:'Tampermonkey',version:'4.18.1'}),false);
  assert.equal(supportsRedirectGuard({scriptHandler:'Tampermonkey',version:'unknown'}),false);
  assert.equal(supportsRedirectGuard({scriptHandler:'Tampermonkey',version:'5.1.6194'}),true);
  assert.equal(supportsRedirectGuard({scriptHandler:'Tampermonkey',version:'5.1.6100'}),false);
  assert.equal(supportsRedirectGuard({scriptHandler:'Violentmonkey',version:'9.0.0'}),false);
});

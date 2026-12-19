import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {remoteDownloadUrl,publicIPv4,registerRemote,openRemoteRange} from '../backend/remote.mjs';
import {createMediaServer} from '../backend/server.mjs';
const source='https://d.terabox.com/file/fixture?fn=clip.mp4&signature=private-fixture';
function response(status,headers,body='x'){return Object.assign(Readable.from([Buffer.from(body)]),{statusCode:status,headers});}
test('only supported HTTPS download hosts and paths, no internal streaming/API routes',()=>{
 assert.ok(remoteDownloadUrl(source));
 for(const u of ['https://d.terabox.com.evil.test/file/a','http://d.terabox.com/file/a','https://d.terabox.com/share/streaming?x=1','https://127.0.0.1/file/a','https://u@d.terabox.com/file/a'])assert.equal(remoteDownloadUrl(u),null);
 for(const a of ['127.0.0.1','10.0.0.1','169.254.169.254','100.64.1.1','192.168.0.1','172.16.0.1'])assert.equal(publicIPv4(a),false);
 assert.equal(publicIPv4('8.8.8.8'),true);
});
test('probe requires exact single-byte 206; denial and ignored range stop',async()=>{
 const good=await registerRemote(source,async(u,r)=>{assert.equal(r,'bytes=0-0');return response(206,{'content-range':'bytes 0-0/10','content-length':'1','content-type':'video/mp4'});});
 assert.equal(good.size,10);
 for(const code of [200,302,401,403,404,429])await assert.rejects(registerRemote(source,async()=>response(code,{},'no')));
 await assert.rejects(openRemoteRange(good,2,4,async()=>response(206,{'content-range':'bytes 0-2/10','content-length':'3'},'abc')));
});
test('registration and relay serve only requested bytes without exposing source in catalog',async()=>{
 const data='0123456789';
 const requests=[];
 const fake=async(u,range)=>{
  requests.push(range);assert.equal(u.href,source);
  const [,a,b]=/^bytes=(\d+)-(\d+)$/.exec(range);const part=data.slice(+a,+b+1);
  return response(206,{'content-range':'bytes '+a+'-'+b+'/'+data.length,'content-length':String(part.length),'content-type':'video/mp4'},part);
 };
 const files=new Map(),server=createMediaServer(files,fake);
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const base='http://127.0.0.1:'+server.address().port;
  let r=await fetch(base+'/register',{method:'POST',headers:{Origin:'https://web.telegram.org','Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({download:source})});assert.equal(r.status,403);
  r=await fetch(base+'/register',{method:'POST',redirect:'manual',headers:{Origin:base,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({download:source})});
  assert.equal(r.status,303);const id=[...files.keys()][0];
  r=await fetch(base+'/');const page=await r.text();assert.ok(!page.includes('private-fixture'));assert.ok(!page.includes('d.terabox.com'));
  r=await fetch(base+'/media/'+id,{headers:{Origin:'https://web.telegram.org',Range:'bytes=4-6'}});assert.equal(r.status,206);assert.equal(await r.text(),'456');
  r=await fetch(base+'/media/'+id);assert.equal(r.status,416);
  assert.deepEqual(requests,['bytes=0-0','bytes=4-6']);
 }finally{await new Promise(r=>server.close(r));}
});

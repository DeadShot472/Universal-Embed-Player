import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parseRange,collectFiles,createMediaServer} from '../backend/server.mjs';
test('range parser supports explicit, open and suffix ranges',()=>{
 assert.deepEqual(parseRange('bytes=2-5',10),{start:2,end:5});
 assert.deepEqual(parseRange('bytes=7-',10),{start:7,end:9});
 assert.deepEqual(parseRange('bytes=-4',10),{start:6,end:9});
 assert.deepEqual(parseRange('bytes=8-999',10),{start:8,end:9});
 for(const bad of ['bytes=10-','bytes=-0','bytes=4-2','bytes=1-2,4-5','bad','bytes=-','bytes=9007199254740992-'])assert.equal(parseRange(bad,10),false);
 assert.equal(parseRange(undefined,10),null);
});
test('actual loopback requests, range, boundaries and local-only catalog',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'goat-test-'));let server;
 try{
  await writeFile(join(dir,'clip.mp4'),'0123456789');await writeFile(join(dir,'private.txt'),'not media');
  await symlink(join(dir,'clip.mp4'),join(dir,'alias.mp4'));
  const files=await collectFiles([dir]);assert.equal(files.size,1);
  const [id]=files.keys();server=createMediaServer(files);await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port, url=base+'/media/'+id;
  let r=await fetch(url,{headers:{Origin:'https://web.telegram.org',Range:'bytes=2-4'}});
  assert.equal(r.status,206);assert.equal(r.headers.get('content-range'),'bytes 2-4/10');assert.equal(r.headers.get('access-control-allow-origin'),'https://web.telegram.org');assert.equal(await r.text(),'234');
  r=await fetch(url,{method:'HEAD'});assert.equal(r.status,200);assert.equal(r.headers.get('content-length'),'10');
  r=await fetch(url,{headers:{Range:'bytes=10-'}});assert.equal(r.status,416);
  r=await fetch(url,{headers:{Origin:'https://evil.test'}});assert.equal(r.status,403);
  r=await fetch(base+'/',{headers:{Origin:'https://web.telegram.org'}});assert.equal(r.status,403);
  r=await fetch(base+'/');assert.equal(r.status,200);assert.ok((await r.text()).includes('clip.mp4'));
  r=await fetch(base+'/media/'+'0'.repeat(48));assert.equal(r.status,404);
  r=await fetch(url,{method:'OPTIONS',headers:{Origin:'https://web.telegram.org','Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'range'}});assert.equal(r.status,204);
  r=await fetch(url,{method:'POST'});assert.equal(r.status,405);
  r=await fetch(url);assert.equal(await r.text(),'0123456789');
  await writeFile(join(dir,'clip.mp4'),'changed');r=await fetch(url);assert.equal(r.status,409);
 }finally{if(server)await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});}
});

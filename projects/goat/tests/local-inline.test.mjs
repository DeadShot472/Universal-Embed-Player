import {test} from 'node:test';import assert from 'node:assert/strict';
import {localMediaUrl,bubbleMount} from '../src/local-inline.mjs';
test('only a capability URL on the specified loopback server is accepted',()=>{
 const path='/media/'+'a'.repeat(48),url='http://127.0.0.1:43127'+path;
 assert.equal(localMediaUrl(url),url);
 for(const invalid of ['https://127.0.0.1:43127'+path,'http://localhost:43127'+path,'http://127.0.0.1:1234'+path,'http://evil.test'+path,url+'?secret=1',url+'#x','http://user@127.0.0.1:43127'+path,'https://terabox.com/video'])assert.equal(localMediaUrl(invalid),null);
});
test('old Telegram wrapper selection avoids deleting media children',()=>{
 const wrapper={querySelector:()=>({closest:()=>wrapper})};
 const anchor={closest:s=>s==='.message-content-wrapper'?wrapper:null};
 assert.equal(bubbleMount(anchor),wrapper);
});

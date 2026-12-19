import test from 'node:test';
import assert from 'node:assert/strict';
import { selectShareGesture } from '../src/telegram-integration.mjs';
const config={domains:['terabox.com','1024tera.com']};
const gesture={isTrusted:true,button:0,altKey:true};
test('recognizes only explicitly modified user clicks on known shares',()=>{
  const link=selectShareGesture(gesture,'https://dm.1024tera.com/sharing/link?surl=fixture',config);
  assert.equal(link?.shareCode,'fixture');
  for(const changed of [{altKey:false},{button:1},{isTrusted:false},{ctrlKey:true},{shiftKey:true},{metaKey:true},{defaultPrevented:true}])
    assert.equal(selectShareGesture({...gesture,...changed},'https://terabox.com/s/1fixture',config),null);
  for(const url of ['https://terabox.com.evil.example/s/1fixture','https://terabox.com/','javascript:alert(1)'])
    assert.equal(selectShareGesture(gesture,url,config),null);
});
test('supports sharing/link without accepting extra query IDs or invalid origins',()=>{
  assert.equal(selectShareGesture(gesture,'https://terabox.com/sharing/link?surl=a&surl=b',config),null);
  assert.equal(selectShareGesture(gesture,'http://terabox.com/sharing/link?surl=a',config),null);
  assert.equal(selectShareGesture(gesture,'https://terabox.com/sharing/link?surl=a',config)?.shareCode,'a');
});

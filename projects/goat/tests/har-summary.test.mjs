import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const html=await readFile(new URL('../tools/har-summary.html',import.meta.url),'utf8');
const core=html.split('// SUMMARY_CORE_START\n')[1].split('// SUMMARY_CORE_END')[0];
const sandbox=vm.createContext({URL});
vm.runInContext(core,sandbox);
const summarize=har=>JSON.parse(JSON.stringify(sandbox.summarizeHar(har)));
test('groups media and discards arbitrary sensitive values',()=>{
  const media={_resourceType:'media',request:{url:'https://secret.example/private.ts?token=VERY_SECRET',headers:[{name:'Range',value:'bytes=0-12'},{name:'Authorization',value:'SECRET_AUTH'}]},response:{status:206,headers:[{name:'Content-Type',value:'video/mp2t; secret=VERY_SECRET'},{name:'Content-Range',value:'bytes 0-12/99'},{name:'Accept-Ranges',value:'bytes'},{name:'Access-Control-Allow-Origin',value:'https://secret.example/?id=SECRET_ORIGIN'}],content:{text:'SECRET_BODY'}}};
  const report=summarize({log:{entries:[media,media,{request:{url:'https://secret.example/private'},response:{status:200,content:{mimeType:'application/json'}}}]}});
  assert.equal(report.totalEntries,3);assert.equal(report.mediaEntries,2);assert.equal(report.groups[0].count,2);
  assert.equal(report.groups[0].format,'MPEG-TS');assert.equal(report.groups[0].requestRangePresent,true);assert.equal(report.groups[0].corsOrigin,'specific/other');
  assert.ok(!/secret/i.test(JSON.stringify(report)));
});
test('recognizes playlist MIME and handles invalid input',()=>{
  const report=summarize({log:{entries:[{response:{status:200,content:{mimeType:'application/x-mpegURL'}}}]}});
  assert.equal(report.groups[0].format,'HLS playlist');assert.throws(()=>summarize({}));
});

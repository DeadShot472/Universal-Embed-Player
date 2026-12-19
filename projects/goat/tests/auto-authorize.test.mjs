import test from 'node:test';
import assert from 'node:assert/strict';
import {autoTabUrl,tabMatches,detectSaveControl,existingSavedNotices,hasSavedConfirmation,blockingDialog,autoSource,chooseAutoAction} from '../src/auto-authorize.mjs';
const id='a'.repeat(36);
function node(text,options={}){
  return {isConnected:true,disabled:false,innerText:text, getAttribute:()=>null,
    closest:()=>null,getClientRects:()=>[{}],...options};
}
function doc(buttons=[],notices=[],dialogs=[]){
  return {defaultView:{getComputedStyle:()=>({visibility:'visible',display:'block'})},
    querySelectorAll:sel=>sel.startsWith('button')?buttons:sel.startsWith('[role="dialog"]')?dialogs:notices};
}
test('binds auto save to the dedicated tab request marker',()=>{
  const url=autoTabUrl('https://terabox.com/s/1abc',id);
  assert.equal(tabMatches(new URL(url).hash,id),true);
  assert.equal(tabMatches('#other',id),false);
});
test('only one exact enabled Save to TeraBox control is eligible',()=>{
  const save=node('Save to TeraBox');
  assert.equal(detectSaveControl(doc([node('Download'),save])),save);
  assert.equal(detectSaveControl(doc([save,node('Save to TeraBox')])),null);
  assert.equal(detectSaveControl(doc([node('Save') ])),null);
  assert.equal(detectSaveControl(doc([node('Save to TeraBox',{disabled:true})])),null);
});
test('ignore old save notices; require fresh confirmation or explicit saved button',()=>{
  const old=node('Saved successfully');
  const previous=existingSavedNotices(doc([], [old]));
  assert.equal(hasSavedConfirmation(doc([], [old]),true,previous),false);
  assert.equal(hasSavedConfirmation(doc([], [node('Saved successfully')]),false,previous),false);
  assert.equal(hasSavedConfirmation(doc([], [node('Saved successfully')]),true,previous),true);
  assert.equal(hasSavedConfirmation(doc([node('Already saved')]),false),true);
  assert.equal(hasSavedConfirmation(doc([node('Save to TeraBox')]),false),false);
});
test('never seeks or removes playback restriction; automatic source requires saved confirmation and >30s duration',()=>{
  const origin='https://dm.1024tera.com';
  const video={duration:77,currentTime:0,readyState:2,currentSrc:origin+'/share/streaming?fixture=1'};
  assert.equal(autoSource(video,origin,false),null);
  assert.ok(autoSource(video,origin,true));
  assert.equal(autoSource({...video,duration:30},origin,true),null);
});
test('save once; do not click unknown dialogs; fallback after deadline',()=>{
  const base={confirmed:false,clicked:false,saveButton:true,dialog:false,source:null,elapsed:10};
  assert.equal(chooseAutoAction(base),'save');
  assert.equal(chooseAutoAction({...base,clicked:true}),'wait');
  assert.equal(chooseAutoAction({...base,dialog:true}),'manual');
  assert.equal(chooseAutoAction({...base,elapsed:25000}),'manual');
  assert.equal(chooseAutoAction({...base,confirmed:true,source:{url:'fixture'}}),'send');
  assert.equal(blockingDialog(doc([],[],[node('Select folder')])),true);
});

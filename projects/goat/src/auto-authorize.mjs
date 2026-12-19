import {officialSource} from './authorized-handoff.mjs';

const normalize = text => String(text||'').replace(/\s+/g,' ').trim().toLowerCase().replace(/[.!。]+$/,'');
const saveLabels=new Set(['save to terabox','save to tera box']);
const savedLabels=new Set(['saved to terabox','saved to my terabox','already saved','already saved to terabox',
  'saved successfully','save successfully','successfully saved','file saved successfully','files saved successfully','save successful']);
const savedButtonLabels=new Set(['saved to terabox','saved to my terabox','already saved','already saved to terabox']);
export function autoTabUrl(url,id){
  const u=new URL(url);u.hash='goat-auto='+id;return u.href;
}
export function tabMatches(hash,id){
  return typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id)&&hash==='#goat-auto='+id;
}
export function visibleControl(node,view=window){
  if(!node?.isConnected || node.disabled || node.getAttribute?.('aria-disabled')==='true')return false;
  if(node.closest?.('[hidden],[inert],[aria-hidden="true"]'))return false;
  const style=view.getComputedStyle(node);
  return style.visibility!=='hidden'&&style.display!=='none'&&node.getClientRects().length>0;
}
function label(node){return normalize(node.getAttribute('aria-label')||node.innerText||node.textContent);}
const controls=doc=>[...doc.querySelectorAll('button,[role="button"],a')].filter(n=>visibleControl(n,doc.defaultView));
export function detectSaveControl(doc){
  const candidates=controls(doc).filter(n=>saveLabels.has(label(n)));
  return candidates.length===1?candidates[0]:null;
}
const noticeSelector='[role="alert"],[role="status"],[aria-live="polite"],[aria-live="assertive"],.el-message__content,.van-toast__text,.ant-message-notice-content';
export function existingSavedNotices(doc){
  return new Set([...doc.querySelectorAll(noticeSelector)].filter(n=>visibleControl(n,doc.defaultView)&&savedLabels.has(label(n))));
}
export function hasSavedConfirmation(doc,afterSaveClick=false,previousNotices=new Set()){
  if(controls(doc).some(n=>savedButtonLabels.has(label(n))))return true;
  if(!afterSaveClick)return false;
  // A notification must appear after the requested save, never infer save from generic page text.
  return [...existingSavedNotices(doc)].some(n=>!previousNotices.has(n));
}
export function blockingDialog(doc){
  return [...doc.querySelectorAll('[role="dialog"],dialog[open],[aria-modal="true"]')].some(n=>visibleControl(n,doc.defaultView));
}
export function autoSource(video,origin,confirmed){
  if(!confirmed||!(video?.duration>30))return null;
  return officialSource(video,origin,{savedConfirmed:true});
}
export function chooseAutoAction({confirmed,clicked,saveButton,dialog,source,elapsed}){
  if(dialog)return 'manual';
  if(confirmed&&source)return 'send';
  if(elapsed>=25000)return 'manual';
  if(!confirmed&&!clicked&&saveButton)return 'save';
  return 'wait';
}

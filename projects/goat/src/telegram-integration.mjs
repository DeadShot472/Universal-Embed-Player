import { parseShareUrl } from './share-url.mjs';
import { readShareMetadata } from './metadata-provider.mjs';
import { openLocalPlayer } from './local-player.mjs';
import { loadLabConfig, createMetadataRequest } from './browser-network.mjs';

// Only an explicit Alt + primary-click on a recognized share triggers G.O.A.T.
export function selectShareGesture(event, href, config) {
  if (!event?.isTrusted || event.button !== 0 || !event.altKey || event.ctrlKey ||
    event.metaKey || event.shiftKey || event.defaultPrevented) return null;
  return parseShareUrl(href, config);
}
let currentShareDialog = null;
export function openShareActions(link, config) {
  if (currentShareDialog) currentShareDialog.close();
  const host = document.createElement('div');
  const shadow = host.attachShadow({mode:'closed'});
  const style = document.createElement('style');
  style.textContent = `
    dialog{color-scheme:dark;background:#18212d;color:#f1f5f9;border:1px solid #475569;border-radius:12px;box-sizing:border-box;padding:18px;width:min(480px,92vw);max-height:88vh;overflow:auto;font:14px system-ui,sans-serif}dialog::backdrop{background:#0009}
    header{display:flex;align-items:center;justify-content:space-between;gap:12px}h2{font-size:18px;margin:0}
    button,a.action{box-sizing:border-box;cursor:pointer;display:inline-block;text-align:center;text-decoration:none;color:inherit;font:inherit;padding:8px 12px;border:1px solid #64748b;border-radius:7px;background:#263648}
    button:disabled{opacity:.6;cursor:default}a.primary{background:#28659b;border-color:#528dc1}p{line-height:1.5}section{display:flex;flex-wrap:wrap;gap:8px}ul{max-height:25vh;overflow:auto;padding-left:20px;overflow-wrap:anywhere}li{padding:4px 0}button:focus-visible,a:focus-visible{outline:2px solid #93c5fd;outline-offset:2px}
  `;
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label','G.O.A.T share actions');
  const header = document.createElement('header'), title = document.createElement('h2');
  title.textContent='G.O.A.T for Telegram';
  const close=document.createElement('button');close.type='button';close.textContent='Close';header.append(title,close);
  const info=document.createElement('p');info.textContent='Open the official share to save or download the file with your account. Remote playback in G.O.A.T is not available yet.';
  const actions=document.createElement('section');
  const official=document.createElement('a'); official.href=link.url;official.target='_blank';official.rel='noopener noreferrer';official.className='action primary';official.textContent='Open official share';
  const inspect=document.createElement('button');inspect.type='button';inspect.textContent='Inspect metadata';
  const local=document.createElement('button');local.type='button';local.textContent='Play local video';
  actions.append(official,inspect,local);
  const status=document.createElement('p');status.setAttribute('role','status');status.textContent='Metadata is requested only when you choose Inspect.';
  const list=document.createElement('ul');
  dialog.append(header,info,actions,status,list);shadow.append(style,dialog);document.body.append(host);
  let closed=false;
  const cleanup=()=>{if(closed)return;closed=true;host.remove();if(currentShareDialog===dialog)currentShareDialog=null;};
  close.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',cleanup,{once:true});
  local.addEventListener('click',()=>{dialog.close();cleanup();openLocalPlayer();});
  inspect.addEventListener('click',async()=>{
    inspect.disabled=true;list.replaceChildren();status.textContent='Requesting metadata…';
    try {
      const response=await readShareMetadata(link.url,config,createMetadataRequest(config));
      if(closed)return;
      status.textContent=response.files.length+' item(s), first page only. Media access remains unverified.';
      for(const file of response.files){
        const row=document.createElement('li');row.textContent=file.name+' • '+(file.isDirectory?'Folder':file.sizeBytes===null?'Size unknown':(file.sizeBytes/1048576).toFixed(2)+' MiB');list.append(row);
      }
    } catch { if(!closed)status.textContent='Metadata unavailable. Use the official site or try again.'; }
    finally { if(!closed)inspect.disabled=false; }
  });
  try{dialog.showModal();currentShareDialog=dialog;}catch{cleanup();}
}

export async function startTelegramIntegration() {
  let config;
  try { config=await loadLabConfig(); } catch { console.warn('[G.O.A.T Integration] Domain list unavailable; links untouched.'); return; }
  window.addEventListener('click',event=>{
    const anchor=event.composedPath().find(node=>node?.tagName==='A' && typeof node.href==='string');
    const link=selectShareGesture(event,anchor?.href,config);
    if(!link)return;
    event.preventDefault();event.stopImmediatePropagation();openShareActions(link,config);
  },true);
  GM_registerMenuCommand('G.O.A.T: Open share actions',()=>{
    const input=window.prompt('Enter an authorized TeraBox share URL:');
    if(!input)return;
    const link=parseShareUrl(input,config);
    if(!link){alert('Unsupported share URL.');return;}
    openShareActions(link,config);
  });
  console.info('[G.O.A.T Integration] v0.5.0 ready. Alt-click a supported share link.');
}

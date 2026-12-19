import http from 'node:http';
import {registerRemote,openRemoteRange} from './remote.mjs';
import {randomBytes} from 'node:crypto';
import {lstat, realpath, open, readdir, mkdir} from 'node:fs/promises';
import {basename, extname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const HOST='127.0.0.1';
export const PORT=43127;
const ORIGIN='https://web.telegram.org';
const MIME=new Map([['.mp4','video/mp4'],['.m4v','video/mp4'],['.webm','video/webm'],['.ogv','video/ogg'],['.mov','video/quicktime']]);
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function parseRange(value,size) {
  if(value==null)return null;
  if(typeof value!=='string' || !Number.isSafeInteger(size) || size<=0)return false;
  const match=/^bytes=(\d*)-(\d*)$/.exec(value);
  if(!match || (!match[1]&&!match[2]))return false;
  const a=match[1]===''?null:Number(match[1]), b=match[2]===''?null:Number(match[2]);
  if((a!==null&&!Number.isSafeInteger(a)) || (b!==null&&!Number.isSafeInteger(b)))return false;
  if(a===null){if(b<=0)return false;return {start:Math.max(0,size-b),end:size-1};}
  if(a>=size || (b!==null&&b<a))return false;
  return {start:a,end:b===null?size-1:Math.min(b,size-1)};
}

// Only explicitly selected files, or immediate video files in the dedicated directory.
export async function collectFiles(inputs) {
  const files=new Map();
  async function add(path) {
    const st=await lstat(path);
    if(!st.isFile() || st.isSymbolicLink() || !MIME.has(extname(path).toLowerCase()) || st.size<=0 || !Number.isSafeInteger(st.size))return;
    const canonical=await realpath(path);
    if([...files.values()].some(f=>f.path===canonical))return;
    const id=randomBytes(24).toString('hex');
    files.set(id,{path:canonical,name:basename(path),size:st.size,mtime:st.mtimeMs,ino:st.ino,dev:st.dev,mime:MIME.get(extname(path).toLowerCase())});
  }
  for(const input of inputs) {
    const path=resolve(input);
    const st=await lstat(path);
    if(st.isSymbolicLink())continue;
    if(st.isDirectory()){
      for(const entry of await readdir(path,{withFileTypes:true}))if(entry.isFile()&&MIME.has(extname(entry.name).toLowerCase()))await add(join(path,entry.name));
    }else await add(path);
  }
  return files;
}

export function createMediaServer(files, remoteRequest) {
  return http.createServer(async(req,res)=>{
    const port=res.socket.localPort, local='http://'+HOST+':'+port;
    const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
    const reply=(status,message,extra={})=>{res.writeHead(status,{...headers,'Content-Type':'text/plain; charset=utf-8',...extra});res.end(req.method==='HEAD'?undefined:message);};
    if(req.headers.host!==HOST+':'+port)return reply(403,'Invalid host');
    const origin=req.headers.origin;
    if(origin && origin!==ORIGIN && origin!==local)return reply(403,'Origin not accepted');
    if(!origin && ['cross-site','same-site'].includes(req.headers['sec-fetch-site']) &&
       !(req.url==='/' && req.method==='GET' && req.headers['sec-fetch-mode']==='navigate' && req.headers['sec-fetch-dest']==='document'))return reply(403,'Explicit media origin required');
    if(req.url==='/register' && req.method==='POST'){
      if(origin!==local || req.headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded')return reply(403,'Local form only');
      let body='';
      try{
        for await(const chunk of req){body+=chunk.toString();if(body.length>10000){return reply(413,'Input too large');}}
        const raw=new URLSearchParams(body).get('download')||'';
        const remote=await registerRemote(raw,remoteRequest);
        // Keep the signed download URL exclusively in local server memory.
        files.set(remote.id,remote);
        res.writeHead(303,{...headers,Location:'/'});return res.end();
      }catch{ return reply(422,'Could not verify an authorized direct-video byte range. Check the official download URL, host, format, or expiry. No full download or retry.');}
    }
    if(!['GET','HEAD','OPTIONS'].includes(req.method))return reply(405,'Method not allowed',{Allow:'GET, HEAD, OPTIONS'});
    const match=/^\/media\/([a-f0-9]{48})$/.exec(req.url||'');
    if(req.url==='/'){
      if(origin===ORIGIN || req.method==='OPTIONS')return reply(403,'Local catalog only');
      const rows=[...files].map(([id,f])=>'<article><strong>'+escape(f.name)+'</strong><p>'+Math.round(f.size/1048576)+' MiB</p><input readonly value="'+local+'/media/'+id+'" aria-label="Media URL" /><p><a href="/media/'+id+'">Open local video</a></p></article>').join('');
      const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>G.O.A.T Local Media</title><style>body{font:16px system-ui;background:#171e29;color:#e9eff6;margin:40px auto;max-width:780px;padding:0 16px}article{background:#253143;padding:16px;margin:12px 0;border-radius:10px}input{width:95%;padding:8px;background:#0e1620;color:#e9eff6;border:1px solid #64748b}a{color:#9acaff}p{margin:8px 0}</style><h1>G.O.A.T Media</h1><h2>Stream an authorized download without saving</h2><p>Paste the official download address here, not into Telegram. The server verifies a single byte range without cookies. Links stay in memory until restart.</p><form method="post" action="/register"><input name="download" type="url" required autocomplete="off" placeholder="Official direct download URL" aria-label="Official download URL"><button type="submit">Verify and register</button></form><p>Copy the local URL for the authorized video into your Telegram bubble. URLs expire when the server stops. Keep them on this device.</p>'+(rows||'<p>No supported videos. Add a completed download to the media directory and restart.</p>')+'</html>';
      res.writeHead(200,{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",'X-Frame-Options':'DENY'});return res.end(req.method==='HEAD'?undefined:html);
    }
    if(!match || !files.has(match[1]))return reply(404,'Unknown media');
    const cors=origin===ORIGIN?{'Access-Control-Allow-Origin':ORIGIN,'Vary':'Origin','Access-Control-Expose-Headers':'Accept-Ranges, Content-Range, Content-Length'}:{};
    if(req.method==='OPTIONS'){
      if(origin!==ORIGIN || !['GET','HEAD'].includes(req.headers['access-control-request-method']))return reply(403,'Preflight denied');
      const requested=(req.headers['access-control-request-headers']||'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
      if(requested.some(s=>s!=='range'))return reply(403,'Header not accepted');
      res.writeHead(204,{...headers,...cors,'Access-Control-Allow-Methods':'GET, HEAD','Access-Control-Allow-Headers':'Range'});return res.end();
    }
    const file=files.get(match[1]);
    if(file.remote){
      const range=parseRange(req.headers.range,file.size);
      if(range===false || (!range&&req.method==='GET'))return reply(416,'Remote mode requires a single byte range',{...cors,'Content-Range':'bytes */'+file.size,'Accept-Ranges':'bytes'});
      const start=range?.start??0,end=range?Math.min(range.end,range.start+4*1024*1024-1):file.size-1;
      const h={...headers,...cors,'Content-Type':file.mime,'Content-Length':end-start+1,'Accept-Ranges':'bytes','Cross-Origin-Resource-Policy':'cross-origin'};
      if(range)h['Content-Range']='bytes '+start+'-'+end+'/'+file.size;
      if(req.method==='HEAD'){res.writeHead(range?206:200,h);return res.end();}
      try{
        const upstream=await openRemoteRange(file,start,end,remoteRequest);
        if(res.destroyed){upstream.destroy();return;}
        res.writeHead(206,h);
        upstream.on('error',()=>res.destroy());
        res.on('close',()=>upstream.destroy());
        upstream.pipe(res);
      }catch{if(!res.headersSent)reply(502,'Remote range unavailable; register a fresh authorized link.',cors);else res.destroy();}
      return;
    }
    let handle;
    try{
      handle=await open(file.path,'r');
      const st=await handle.stat();
      if(!st.isFile()||st.size!==file.size||st.mtimeMs!==file.mtime||st.ino!==file.ino||st.dev!==file.dev){
        await handle.close();return reply(409,'File changed; restart server',cors);
      }
      const range=parseRange(req.headers.range,file.size);
      if(range===false){await handle.close();return reply(416,'Range not satisfiable',{...cors,'Content-Range':'bytes */'+file.size,'Accept-Ranges':'bytes'});}
      const start=range?.start??0,end=range?.end??file.size-1;
      const h={...headers,...cors,'Content-Type':file.mime,'Content-Length':end-start+1,'Accept-Ranges':'bytes','Cross-Origin-Resource-Policy':'cross-origin'};
      if(range)h['Content-Range']='bytes '+start+'-'+end+'/'+file.size;
      res.writeHead(range?206:200,h);
      if(req.method==='HEAD'){await handle.close();return res.end();}
      const stream=handle.createReadStream({start,end,autoClose:true});
      stream.on('error',()=>res.destroy());
      res.on('close',()=>stream.destroy());
      stream.pipe(res);
    }catch{
      if(handle)await handle.close().catch(()=>{});
      if(!res.headersSent)reply(404,'File unavailable',cors);else res.destroy();
    }
  });
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const args=process.argv.slice(2);
  const defaultDir=fileURLToPath(new URL('./media/',import.meta.url));
  if(!args.length)await mkdir(defaultDir,{recursive:true});
  const files=await collectFiles(args.length?args:[defaultDir]);
  const server=createMediaServer(files);
  server.on('error',err=>{console.error('G.O.A.T server:',err.code||'startup error');process.exitCode=1;});
  server.listen(PORT,HOST,()=>{
    console.log('G.O.A.T Local Media — http://'+HOST+':'+PORT+'/');
    console.log(files.size+' authorized local video(s) indexed. Keep this window open. Ctrl+C to stop.');
    if(!files.size)console.log('Add a completed MP4/WebM to the media directory, then restart.');
  });
}

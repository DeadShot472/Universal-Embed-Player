// An authorized official download URL supplied explicitly by the user, not an extractor.
import https from 'node:https';
import {lookup} from 'node:dns/promises';
import {randomBytes} from 'node:crypto';
const BASES=['terabox.com','terabox.app','teraboxapp.com','1024tera.com','1024terabox.com','freeterabox.com'];
export function remoteDownloadUrl(raw){
  try{
    const url=new URL(raw);
    if(url.protocol!=='https:'||url.port||url.username||url.password||url.hash||raw.length>8192)return null;
    const allowed=BASES.some(base=>url.hostname===base || new RegExp('^(www|d[0-9]*|v[0-9]+|data|download)\\.'+base.replaceAll('.','\\.')+'$').test(url.hostname));
    if(!allowed || !/^\/(file|download)\//.test(url.pathname))return null;
    return url;
  }catch{return null;}
}
export function publicIPv4(ip){
  const p=ip.split('.').map(Number);
  if(p.length!==4||p.some(x=>!Number.isInteger(x)||x<0||x>255))return false;
  const [a,b]=p;
  return !(a===0||a===10||a===127||a>=224||(a===100&&b>=64&&b<=127)||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&(b===0||b===168||b===88))||(a===198&&(b===18||b===19||b===51))||(a===203&&b===0));
}
export async function requestDownload(url,range){
  if(!remoteDownloadUrl(url.href))throw Error('invalid download source');
  const addresses=await lookup(url.hostname,{family:4,all:true});
  if(!addresses.length||addresses.some(a=>!publicIPv4(a.address)))throw Error('nonpublic destination');
  const address=addresses[0].address;
  return new Promise((resolve,reject)=>{
    // Pin the checked address; retain normal TLS hostname verification.
    const req=https.request(url,{method:'GET',family:4,agent:false,
      lookup:(_host,opts,cb)=>opts?.all?cb(null,[{address,family:4}]):cb(null,address,4),
      headers:{Range:range,'Accept-Encoding':'identity'}},res=>resolve(res));
    req.setTimeout(20000,()=>req.destroy(Error('timeout')));
    req.on('error',reject);req.end();
  });
}
export function readContentRange(value){
  const m=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(value||'');
  if(!m)return null;
  const [start,end,total]=m.slice(1).map(Number);
  if(![start,end,total].every(Number.isSafeInteger)||start>end||end>=total)return null;
  return {start,end,total};
}
export async function registerRemote(raw,request=requestDownload){
  const url=remoteDownloadUrl(raw);
  if(!url)throw Error('Use an official direct HTTPS download link on a supported TeraBox file host.');
  const res=await request(url,'bytes=0-0');
  try{
    const r=readContentRange(res.headers['content-range']);
    if(res.statusCode!==206||!r||r.start!==0||r.end!==0||res.headers['content-encoding']||Number(res.headers['content-length'])!==1)
      throw Error('Source did not provide an authorized single-byte range (206). No full download attempted.');
    const type=String(res.headers['content-type']||'').split(';')[0].toLowerCase();
    const name=url.searchParams.get('fn')||url.searchParams.get('filename')||'';
    const mime=['video/mp4','video/webm','video/ogg','video/quicktime'].includes(type)?type:
      (type==='application/octet-stream'&&/\.mp4$/i.test(name)?'video/mp4':null);
    if(!mime)throw Error('Source did not identify a supported video format.');
    return {id:randomBytes(24).toString('hex'),remote:true,url,size:r.total,mime,name:'Remote authorized video'};
  }finally{res.destroy();}
}
export async function openRemoteRange(file,start,end,request=requestDownload){
  const upstream=await request(file.url,'bytes='+start+'-'+end);
  const r=readContentRange(upstream.headers['content-range']);
  if(upstream.statusCode!==206||!r||r.start!==start||r.end!==end||r.total!==file.size||
    Number(upstream.headers['content-length'])!==end-start+1||upstream.headers['content-encoding']){
    upstream.destroy();throw Error('Remote source changed, expired or denied range.');
  }
  return upstream;
}

import {mediaUrl,matchesDuration} from './authorized-handoff.mjs';
const MAX_RESPONSE = 32 * 1024 * 1024;
export function supportsRedirectGuard(info) {
  if(!/^Tampermonkey(?: Beta)?$/i.test(info?.scriptHandler||''))return false;
  const match=/^(\d+)\.(\d+)(?:\.(\d+))?$/.exec(String(info.version||''));
  if(!match)return false;
  const major=Number(match[1]),minor=Number(match[2]),patch=Number(match[3]||0);
  // Stable releases use ordinary semantic versions; beta builds use a large build suffix.
  // Redirect control first appeared in 4.19.6180; stable 4.19.0 followed it.
  if(major<4 || (major===4 && minor<19))return false;
  if(patch>=1000 && patch<6180)return false;
  return true;
}
function statsObject() {
  return {aborted:false,loaded:0,total:0,retry:0,chunkCount:0,bwEstimate:0,
    loading:{start:0,first:0,end:0},parsing:{start:0,end:0},buffering:{start:0,first:0,end:0}};
}
export function readHeader(raw, name) {
  const prefix = name.toLowerCase()+':';
  return String(raw||'').split(/\r?\n/).find(x=>x.toLowerCase().startsWith(prefix))?.slice(prefix.length).trim() || null;
}
export function validMediaRange(context,response) {
  if (!Number.isSafeInteger(context.rangeEnd) || context.rangeEnd <= 0) return response.status === 200;
  const m = /^bytes (\d+)-(\d+)\/(?:\d+|\*)$/i.exec(readHeader(response.responseHeaders,'content-range')||'');
  return response.status === 206 && !!m && Number(m[1]) === (context.rangeStart||0) &&
    Number(m[2]) === context.rangeEnd-1;
}
export function createAuthorizedLoader(gmRequest, blocked, now = ()=>performance.now()) {
  return class AuthorizedLoader {
    constructor() {this.stats=statsObject();this.context=null;this.request=null;this.finished=false;this.headers='';}
    getResponseHeader(name){return readHeader(this.headers,name);}
    abort(){this.stats.aborted=true;this.finished=true;this.request?.abort();}
    destroy(){this.abort();this.context=null;this.request=null;}
    load(context,config,callbacks) {
      this.context=context;this.stats=statsObject();this.stats.loading.start=now();this.finished=false;
      const stats=this.stats;
      const fail=(code,message)=>{
        if(this.finished)return;
        this.finished=true;stats.loading.end=now();
        blocked(message);callbacks.onError({code,text:message},context,null,stats);
      };
      if (!mediaUrl(context.url)) {fail(0,'Media host not approved.');return;}
      const headers={};
      if (Number.isSafeInteger(context.rangeEnd) && context.rangeEnd > 0) {
        const start=context.rangeStart||0;
        if(!Number.isSafeInteger(start)||start<0||start>=context.rangeEnd){fail(0,'Invalid media range.');return;}
        headers.Range='bytes='+start+'-'+(context.rangeEnd-1);
      }
      const binary=context.responseType==='arraybuffer';
      const maxLoadingTime = config.loadPolicy?.maxLoadTimeMs || config.timeout || 25000;
      const args={method:'GET',url:context.url,headers,anonymous:false,redirect:'error',
        responseType:binary?'arraybuffer':'text',timeout:Math.min(maxLoadingTime,30000),
        onprogress:r=>{
          if(this.finished)return;
          if(!stats.loading.first)stats.loading.first=now();
          if(r.loaded>MAX_RESPONSE || r.total>MAX_RESPONSE){fail(0,'Media response exceeded the buffer limit.');this.request?.abort();}
        },
        onload:r=>{
          if(this.finished)return;
          this.headers=r.responseHeaders||'';
          if(!mediaUrl(r.finalUrl||context.url) || !validMediaRange(context,r)){
            fail(r.status||0,'TeraBox did not permit the requested media response.');return;
          }
          const data=binary?r.response:r.responseText;
          const size=binary?data?.byteLength:typeof data==='string'?data.length:0;
          if(binary && headers.Range && size!==context.rangeEnd-(context.rangeStart||0)){fail(0,'Media range body length did not match.');return;}
          if(!size||size>MAX_RESPONSE){fail(0,'Invalid or oversized media response.');return;}
          if(!binary && !data.trimStart().startsWith('#EXTM3U')){fail(0,'No authorized HLS playlist returned.');return;}
          stats.loading.first ||= now();stats.loading.end=now();stats.loaded=size;stats.total=size;
          stats.chunkCount=1;this.finished=true;
          callbacks.onSuccess({url:r.finalUrl||context.url,data,code:r.status},stats,context,null);
        },
        onerror:()=>fail(0,'Media network request failed.'),
        ontimeout:()=>fail(0,'Media request timed out.'),
        onabort:()=>fail(0,'Media request aborted.')
      };
      try{this.request=gmRequest(args);}catch{fail(0,'Media transport unavailable.');}
    }
  };
}

export function attachAuthorizedHls(video,HlsClass,source,gmRequest,status=()=>{}) {
  if (!HlsClass?.isSupported()) throw new Error('HLS playback is unsupported in this browser.');
  let engine,disposed=false,verified=false;
  const cleanup=()=>{
    if(disposed)return;disposed=true;engine?.destroy();video.pause();video.removeAttribute('src');video.load();
  };
  const fail=message=>{if(!disposed){status(message,false);cleanup();}};
  const Loader=createAuthorizedLoader(gmRequest,message=>queueMicrotask(()=>fail(message)));
  engine=new HlsClass({loader:Loader,enableWorker:false,debug:false,maxBufferLength:25,maxMaxBufferLength:50,
    manifestLoadPolicy:{default:{maxTimeToFirstByteMs:10000,maxLoadTimeMs:30000,timeoutRetry:null,errorRetry:null}},
    playlistLoadPolicy:{default:{maxTimeToFirstByteMs:10000,maxLoadTimeMs:30000,timeoutRetry:null,errorRetry:null}},
    fragLoadPolicy:{default:{maxTimeToFirstByteMs:10000,maxLoadTimeMs:30000,timeoutRetry:null,errorRetry:null}}});
  video.controls=false;video.hidden=true;
  engine.on(HlsClass.Events.LEVEL_LOADED,(_,data)=>{
    const details=data.details;
    if(details?.live || !matchesDuration(source.duration,details?.totalduration)){
      fail('The returned playlist does not match the authorized full video.');return;
    }
    verified=true;video.hidden=false;video.controls=true;status('Authorized playlist loaded. Play or seek below.',true);
  });
  engine.on(HlsClass.Events.ERROR,(_,data)=>{if(data.fatal)fail('HLS playback was refused or failed.');});
  const error=()=>fail('Browser media playback failed.');
  video.addEventListener('error',error);
  video.addEventListener('playing',()=>{if(!verified)video.pause();});
  engine.attachMedia(video);engine.loadSource(source.url);
  return ()=>{video.removeEventListener('error',error);cleanup();};
}

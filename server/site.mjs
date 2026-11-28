import assets from 'virtual:redline-client';
import {voiceRequest} from './worker.mjs';

export default {
  fetch(request,env){
    const path=new URL(request.url).pathname;
    if(path.startsWith('/api/voice/'))return voiceRequest(request,env);
    if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405});
    const asset=assets[path==='/'?'/index.html':path];
    if(!asset)return new Response('Not found',{status:404});
    const [type,base64]=asset;
    const headers={'Content-Type':type,'X-Content-Type-Options':'nosniff','Cache-Control':path.startsWith('/assets/')?'public,max-age=31536000,immutable':'no-cache'};
    const bytes=request.method==='HEAD'?null:Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
    return new Response(bytes,{headers});
  }
};

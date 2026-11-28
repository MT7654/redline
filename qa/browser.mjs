// Isolated browser fixture for a 1280×720 game capture. Requires local Google Chrome.
import {spawn} from 'node:child_process';
import {EventEmitter, once} from 'node:events';
import {mkdtemp, readFile, writeFile, mkdir, realpath, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

const privateOrigin='https://redline-orbital-flight.maltoh12345.chatgpt.site';
let siteAccess;
async function hiddenSiteAccess() {
  if(siteAccess)return siteAccess;
  if(!process.stdin.isTTY)throw Error('Private Sites QA requires a TTY with hidden input');
  process.stdin.setRawMode(true);process.stdin.setEncoding('utf8');process.stdin.resume();
  console.log('Ready for private Sites access on hidden stdin.');
  try{
    let line='';
    while(!/[\r\n]/.test(line)){
      const [chunk]=await once(process.stdin,'data');line+=chunk;
      if(line.length>32000 || line.includes('\x03'))throw Error('Private Sites QA input cancelled');
    }
    siteAccess=line.split(/[\r\n]/,1)[0].trim();
    if(!siteAccess||/\s/.test(siteAccess))throw Error('Expected one private Sites access token');
    return siteAccess;
  }finally{process.stdin.setRawMode(false);process.stdin.pause();}
}

class Connection extends EventEmitter {
  constructor(url) {
    super();
    this.socket = new WebSocket(url);
    this.pending = new Map();
    this.serial = 0;
    this.ready = new Promise((resolve,reject) => {
      this.socket.onopen = resolve;
      this.socket.onerror = reject;
    });
    this.socket.onmessage = ({data}) => {
      const received = JSON.parse(data);
      if (!received.id) { this.emit(received.method, received.params); return; }
      const waiting = this.pending.get(received.id);
      if (!waiting) return;
      this.pending.delete(received.id);
      if (received.error) waiting.reject(new Error(received.error.message));
      else waiting.resolve(received.result);
    };
  }
  async call(method, params={}) {
    await this.ready;
    const id=++this.serial;
    const answer=new Promise((resolve,reject)=>this.pending.set(id,{resolve,reject}));
    this.socket.send(JSON.stringify({id,method,params}));
    return answer;
  }
}

export async function browser(url, {voice=false}={}) {
  const wantsAccess=process.env.REDLINE_SITE_SERVICE_ACCESS==='1';
  if(wantsAccess&&new URL(url).origin!==privateOrigin)throw Error('Private access token is restricted to the Redline Site origin');
  const access=wantsAccess?await hiddenSiteAccess():null;
  const profile=await mkdtemp(path.join(tmpdir(),'redline-playtest-'));
  const chrome=process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const child=spawn(chrome,['--headless=new','--remote-debugging-port=0','--user-data-dir='+profile,
    '--disable-background-networking','--no-first-run','--no-default-browser-check','--disable-extensions',
    '--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling',
    '--disable-renderer-backgrounding','--window-size=1280,720','about:blank'],{stdio:'ignore',windowsHide:true});
  let address;
  for(let i=0;i<100;i++) {
    try {address=(await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).trim().split(/\r?\n/);break;}
    catch {await delay(100);}
  }
  if(!address) {child.kill();throw new Error('Chrome did not expose its debugging endpoint');}
  const http='http://127.0.0.1:'+address[0];
  const host=new Connection('ws://127.0.0.1:'+address[0]+address[1]);
  const targets=await (await fetch(http+'/json/list')).json();
  const c=new Connection(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
  const evaluate=async(expression)=>{
    const r=await c.call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});
    if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const hardware=await host.call('SystemInfo.getInfo');
  const info={browser:(await host.call('Browser.getVersion')).product,gpu:hardware.gpu.devices.map(x=>x.deviceString),renderer:hardware.gpu.auxAttributes.glRenderer};
  const resources=[],errors=[];
  c.on('Network.responseReceived',({response})=>{
    const parsed=new URL(response.url);
    if(parsed.origin===new URL(url).origin)resources.push({path:parsed.pathname.startsWith('/cdn-cgi/')?'/cdn-cgi/[internal]':parsed.pathname,status:response.status});
  });
  c.on('Runtime.exceptionThrown',({exceptionDetails})=>errors.push(exceptionDetails.exception?.description?.split('\n')[0]||exceptionDetails.text));
  c.on('Runtime.consoleAPICalled',({type,args})=>{if(type==='error')errors.push(args.map(a=>typeof a.value==='string'?a.value.replace(/(Bearer|Basic)\s+\S+/gi,'[redacted]'):'[object]').join(' ').slice(0,150));});
  await Promise.all(['Page.enable','Runtime.enable','Network.enable'].map(m=>c.call(m)));
  if(access) {
    c.on('Fetch.requestPaused',({requestId,request})=>{
      const params={requestId};
      if(new URL(request.url).origin===privateOrigin){
        params.headers=Object.entries(request.headers).filter(([k])=>k.toLowerCase()!=='oai-sites-authorization').map(([name,value])=>({name,value}));
        params.headers.push({name:'OAI-Sites-Authorization',value:'Bearer '+access});
      }
      c.call('Fetch.continueRequest',params).catch(()=>{});
    });
    await c.call('Fetch.enable',{patterns:[{urlPattern:privateOrigin+'/*',requestStage:'Request'}]});
  }
  await c.call('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  await c.call('Page.addScriptToEvaluateOnNewDocument',{source:`window.qaTimes=[]; let last=0; function sample(t){if(last && window.qaTimes.length<30000)window.qaTimes.push(t-last);last=t;requestAnimationFrame(sample)}requestAnimationFrame(sample);`});
  if(voice){
    await c.call('Page.addScriptToEvaluateOnNewDocument',{source:`navigator.mediaDevices.getUserMedia=async()=>{
      const audio=window.qaMicContext ||= new AudioContext();await audio.resume();
      const dst=window.qaMicDestination=audio.createMediaStreamDestination();
      // A quiet floor keeps virtual-speaker silence flowing as continuous mic input.
      const room=audio.createBuffer(1,audio.sampleRate,audio.sampleRate),samples=room.getChannelData(0);
      let seed=15;for(let i=0;i<samples.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;samples[i]=(seed/2147483648-1)*.001;}
      const ambient=audio.createBufferSource();ambient.buffer=room;ambient.loop=true;ambient.connect(dst);ambient.start();
      window.qaSpeak=async(base64)=>{
        const buffer=Uint8Array.from(atob(base64),c=>c.charCodeAt(0)).buffer;
        const sound=audio.createBufferSource();sound.buffer=await audio.decodeAudioData(buffer);
        const pcm=sound.buffer.getChannelData(0),width=Math.ceil(sound.buffer.sampleRate*.01);
        let lastVoice=0;
        for(let i=0;i<pcm.length;i+=width){
          const end=Math.min(i+width,pcm.length);let power=0;
          for(let j=i;j<end;j++)power+=pcm[j]*pcm[j];
          if(power/(end-i)>.0001) lastVoice=end;
        }
        sound.connect(dst);if(window.qaRecordMic) sound.connect(window.qaRecordMic);
        const start=performance.now(),audioStart=audio.currentTime+.06;
        return new Promise(done=>{sound.onended=()=>{
          const ended=performance.now(),tailMs=1000*(sound.buffer.duration-lastVoice/sound.buffer.sampleRate);
            (window.qaSpeechHistory??=[]).push({ended,startedAt:start+60,acousticEnd:start+60+lastVoice/sound.buffer.sampleRate*1000,
            callbackAcousticEnd:ended-tailMs,callbackDelayMs:ended-(start+60+sound.buffer.duration*1000)});
          done(ended);
        };sound.start(audioStart);});
      };return dst.stream;
    };`});
  }
  const loaded=once(c,'Page.loadEventFired');
  await c.call('Page.navigate',{url});await loaded;
  const screenshot=async file=>{
    await mkdir(path.dirname(file),{recursive:true});
    const shot=await c.call('Page.captureScreenshot',{format:'png',fromSurface:true});
    await writeFile(file,Buffer.from(shot.data,'base64'));
  };
  const close=async()=>{
    try{await host.call('Browser.close');}catch{}
    c.socket.close();host.socket.close();
    const folder=await realpath(profile).catch(()=>''),temp=await realpath(tmpdir());
    if(path.dirname(folder)===temp && path.basename(folder).startsWith('redline-playtest-')){
      await rm(folder,{recursive:true,force:true,maxRetries:3,retryDelay:120}).catch(()=>{});
    }
  };
  return {c,info,resources,errors,evaluate,screenshot,close};
}

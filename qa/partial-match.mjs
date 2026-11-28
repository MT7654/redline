import {browser} from './browser.mjs';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
const [origin,label]=process.argv.slice(2),dir='evidence/partial-match';
function playMusic(){
  const ac=window.qaMicContext,rate=ac.sampleRate;
  const loop=ac.createBuffer(1,rate*4,rate),samples=loop.getChannelData(0);
  const melody=[330,392,494,440,294,370,440,392];
  for(let i=0;i<samples.length;i++){
    const t=i/rate,beat=Math.floor(t*2),age=t-beat*.5,p=2*Math.PI;
    const bass=beat<4?110:147,lead=melody[beat];
    const fade=Math.min(1,age/.012)*Math.exp(-5*age);
    samples[i]=fade*(.034*Math.sin(p*lead*t)+.011*Math.sin(p*2*lead*t)+.026*Math.sin(p*bass*t))+.04*Math.exp(-28*age)*Math.sin(p*(57*age+.45*(1-Math.exp(-25*age))));
  }
  const music=ac.createBufferSource();music.buffer=loop;music.loop=true;music.connect(window.qaMicDestination);music.start();
  return Math.round(10*Math.log10(samples.reduce((s,v)=>s+v*v,0)/samples.length)*10)/10;
}

const b=await browser(origin,{voice:true});await mkdir(dir,{recursive:true});
try{
 await b.evaluate(`window.matchProbe={live:false,cmd:[],frames:[]};
 addEventListener('redline-voice',e=>matchProbe.live=e.detail.state==='live');
 addEventListener('redline-pilot',e=>{const r={...e.detail,t:performance.now()};matchProbe.cmd.push(r);requestAnimationFrame(()=>requestAnimationFrame(()=>r.frame=performance.now()))});
 document.querySelector('#listen').click()`);
 for(let i=0;i<200&&!await b.evaluate('matchProbe.live');i++)await delay(100);
 if(!await b.evaluate('matchProbe.live'))throw Error('Inworld connection failed');
 const volume=await b.evaluate('('+playMusic.toString()+')()');await delay(4000);
 const intro=await b.evaluate('matchProbe.cmd.length'),rows=[];
 for(const [key,expected] of [['nearLaunch','launch'],['accelerate','speed'],['nearChase','follow'],['all','lock'],['nearGuard','shield'],['nearFire','fire'],['noShot',''],['unrelated','']]){
   const n=await b.evaluate('matchProbe.cmd.length'),wav=await readFile(path.join(tmpdir(),'redline-pilot-audio',key+'.wav'));
   await b.evaluate('qaSpeak('+JSON.stringify(wav.toString('base64'))+')');
   await delay(2500);
   const r=await b.evaluate('({events:matchProbe.cmd.slice('+n+'),end:qaSpeechHistory.at(-1).acousticEnd})');
   const applied=r.events.filter(e=>e.result?.ok).flatMap(e=>e.actions.map(a=>({...a,route:e.route,text:e.transcript,ms:Math.round(e.frame-r.end)})));
   const arg={accelerate:'boost',nearChase:'comet',all:'all',nearFire:'pulse'}[key];
   rows.push({key,expected,applied,pass:expected?applied.length===1&&applied[0].verb===expected&&applied[0].arg===arg:!applied.length,heard:r.events.map(e=>e.transcript)});
 }
 const n=await b.evaluate('matchProbe.cmd.length');await delay(4000);const tail=await b.evaluate('matchProbe.cmd.slice('+n+').filter(e=>e.result?.ok).length');
 const report={origin,volume,intro,tail,rows,errors:b.errors};await writeFile(dir+'/'+label+'.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 if(intro||tail||b.errors.length||rows.some(r=>!r.pass))process.exitCode=1;
}finally{await b.close()}

import {browser} from './browser.mjs';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

const [origin,label]=process.argv.slice(2);
const b=await browser(origin,{voice:true});
const out='evidence/stage-latency';
try{
 await b.evaluate(`window.probe={live:false,calls:[],heard:[],final:[]};
 addEventListener('redline-voice',e=>probe.live=e.detail.state==='live');
 addEventListener('redline-pilot',e=>probe.calls.push({...e.detail,at:performance.now()}));
 addEventListener('redline-voice-timing',e=>{if(e.detail.event==='completed')probe.final.push(e.detail)});
 new MutationObserver(()=>probe.heard.push({at:performance.now(),text:document.querySelector('#heard').textContent})).observe(document.querySelector('#heard'),{subtree:true,childList:true,characterData:true});
 document.querySelector('#listen').click()`);
 for(let i=0;i<200&&!await b.evaluate('probe.live');i++)await delay(120);
 if(!await b.evaluate('probe.live'))throw Error('Mic offline');
 const rows=[];
 for(const [key,verb] of [['release','launch'],['accelerate','speed'],['chase','follow'],['all','lock'],['shield','shield'],['fire','fire']]){
  const bytes=await readFile(path.join(tmpdir(),'redline-pilot-audio',key+'.wav'));
  const before=await b.evaluate('probe.calls.length');
  await b.evaluate('qaSpeak('+JSON.stringify(bytes.toString('base64'))+')');
  for(let i=0;i<100&&await b.evaluate('probe.calls.length')===before;i++)await delay(55);
  await delay(650);
  const r=await b.evaluate('({calls:probe.calls.slice('+before+'),end:qaSpeechHistory.at(-1).acousticEnd})');
  const call=r.calls.find(c=>c.actions?.some(a=>a.verb===verb)&&c.result?.ok);
  if(!call||r.calls.length!==1)throw Error(key+' failed: '+JSON.stringify(r.calls));
  rows.push({key,text:call.transcript,route:call.route,ms:Math.round(call.at-r.end),dispatchMs:+call.dispatchMs.toFixed(2)});
 }
 await mkdir(out,{recursive:true});await writeFile(out+'/'+label+'.json',JSON.stringify({origin,rows,errors:b.errors},null,2));
 console.log(JSON.stringify(rows));
}finally{await b.close()}

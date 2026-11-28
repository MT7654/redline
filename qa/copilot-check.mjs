// Acoustic end-to-end measurements use a synthetic microphone and the real game and service.
import {browser} from './browser.mjs';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';

const [url,label,mode]=process.argv.slice(2);
if(!url||!label)throw Error('Usage: node qa/copilot-check.mjs URL LABEL');
const dir=path.join('evidence',label);
await mkdir(dir,{recursive:true});
const b=await browser(url,{voice:true});
const rows=[];
const snap=()=>b.evaluate('window.redline.snapshot()');
const wait=async(fn,limit=10000)=>{
  const start=Date.now();
  while(Date.now()-start<limit){const result=await fn();if(result)return result;await delay(45);}
  return null;
};
let result;
try{
  if(!await wait(()=>b.evaluate('!!window.redline')))throw Error('Game unavailable');
  if(!await wait(()=>b.evaluate("!('sceneReady' in window.redline)||window.redline.sceneReady"),20000))throw Error('Arena has not rendered');
  await b.evaluate(`window.probe={states:[],calls:[],ack:[],vad:[],game:[]};
    for(const [key,name] of Object.entries({states:'redline-voice',calls:'redline-pilot',ack:'redline-copilot',vad:'redline-voice-timing',game:'redline-event'})){
      addEventListener(name,e=>{const item={...e.detail,t:performance.now()};if(key==='ack')item.caption=document.querySelector('#copilot')?.textContent;window.probe[key].push(item);
        if(key==='calls')requestAnimationFrame(()=>item.frame=performance.now());
      });
    }
    document.querySelector('#listen').click();
  `);
  if(!await wait(()=>b.evaluate("probe.states.some(s=>s.state==='live')"),28000))throw Error('Voice did not start');
  const play=async(key,{barge=false,quietMs=650}={})=>{
    const wav=await readFile(path.join(tmpdir(),'redline-pilot-audio',key+'.wav'));
    const before=await snap(),counts=await b.evaluate('({calls:probe.calls.length,ack:probe.ack.length,game:probe.game.length,vad:probe.vad.length})');
    await b.evaluate('qaSpeak('+JSON.stringify(wav.toString('base64'))+')');
    await wait(()=>b.evaluate('probe.calls.length>'+counts.calls),7500);
    await delay(barge?40:quietMs);
    const detail=await b.evaluate('('+((c)=>({
      acousticEnd:window.qaSpeechHistory.at(-1).acousticEnd,fixtureTiming:window.qaSpeechHistory.at(-1),calls:probe.calls.slice(c.calls),
      ack:probe.ack.slice(c.ack),game:probe.game.slice(c.game),vad:probe.vad.slice(c.vad),
      hudLocks:document.querySelectorAll('.target.locked:not([hidden])').length,
      caption:document.querySelector('#status')?.textContent,
      heard:document.querySelector('#heard')?.textContent
    })).toString()+')('+JSON.stringify(counts)+')');
    const after=await snap(),first=detail.calls.at(-1),ack=detail.ack.find(a=>a.event==='start'&&a.t>=(first?.t??0)-25);
    const row={key,before,after,...detail,endToActionMs:first?Math.round(first.t-detail.acousticEnd):null,
      endToNextFrameMs:first?.frame?Math.round(first.frame-detail.acousticEnd):null,
      endToSpokenConfirmationMs:ack?Math.round(ack.t-detail.acousticEnd):null};
    rows.push(row);
    console.log(key,JSON.stringify({transcript:first?.transcript,route:first?.route??first?.source,result:first?.result?.ok,
      locks:detail.hudLocks,speed:after.speed,phase:after.phase,spoken:ack?.text,endToActionMs:row.endToActionMs}));
    return row;
  };
  const phonetic=mode==='phonetic'||mode==='near-launch';
  const keys=mode==='loadout'?['equipViolet','equipAmber']:mode==='rapid'?['release','accelerate','chase','status','accelerate','chase','status','accelerate','chase','status']:
    mode==='near-launch'?['nearLaunch']:phonetic?['noLaunch','unrelated','nearLaunch']:['release','accelerate','fire','identity','fire','all','novel','hold','status'];
  for(const key of keys){
    const observed=await play(key,{barge:key==='status',quietMs:mode==='loadout'?2900:650});
    if(mode==='loadout'){
      const color=key==='equipViolet'?'violet':'amber',weapon=key==='equipViolet'?'missile':'blast';
      assert.deepEqual(observed.calls.at(-1)?.actions,[{verb:'select',arg:weapon},{verb:'color',arg:color}]);
      assert.equal(observed.after.colors[weapon],color);
      const cue=observed.ack.find(a=>a.id===color&&a.event==='start');
      assert.ok(cue?.text&&cue.caption.includes(cue.text),'Color voice and visible caption');
    }
    if(phonetic){
      assert.ok(observed.calls.length,'No provider transcript for '+key);
      if(key==='nearLaunch'){
        assert.ok(['launch','pursuit'].includes(observed.after.phase),'Soundalike did not launch');
        assert.ok(observed.calls.some(c=>c.result?.ok&&c.actions.some(a=>a.verb==='launch')),'No accepted launch action');
      }else{
        assert.equal(observed.after.phase,'hangar','Protected phrase triggered launch');
        assert.ok(!observed.calls.some(c=>c.actions.some(a=>a.verb==='launch')),'Protected phrase produced launch action');
      }
    }
    if(key==='identity')await delay(150);
    if(key==='all'&&label!=='copilot-baseline')await b.screenshot(path.join(dir,'group-lock.png'));
  }
  if(mode!=='rapid'&&!phonetic&&mode!=='loadout'){
    await play('echo');
    await wait(async()=>{const s=await snap();return s.exposedUntil>s.clock},3000);
    await play('fire');
    if(await wait(async()=>(await snap()).phase==='won',4000))await play('restart');
  }
  result={final:await snap(),check:'completed'};
}catch(e){result={failure:e.message};process.exitCode=1;}
finally{
  const probe=await b.evaluate('window.probe').catch(()=>null);
  const report={url,...b.info,result,rows,probe,resources:b.resources,errors:b.errors};
  await writeFile(path.join(dir,'report.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(result));
  await b.close();
}

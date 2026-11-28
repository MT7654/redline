import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {tmpdir,cpus} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {browser} from './browser.mjs';
import {record} from './record.mjs';

const mode=process.argv[2]??'first';
const url=process.argv[3]??'http://127.0.0.1:4188';
const label=process.argv[4]??mode;
const palette=mode==='voice-palette',arsenal=mode==='voice-arsenal'||palette;
const copilot=mode==='voice-copilot'||mode==='voice-similarity'||arsenal;
const voice=mode==='voice'||copilot, first=mode==='first';
const out=path.join('evidence',label);
await mkdir(out,{recursive:true});
const b=await browser(url,{voice});
const events=[];
const report={mode,url,cpu:cpus()[0]?.model,...b.info,viewport:[1280,720],events};
const now=()=>Date.now();
const snapshot=()=>b.evaluate('window.redline.snapshot()');
async function wait(check,limit=16000){
  const end=now()+limit;
  for(;;){const value=await check();if(value)return value;if(now()>end)throw Error('Timeout waiting for '+check.toString().slice(0,160));await delay(65);}
}
const state=(predicate,limit)=>wait(async()=>{const s=await snapshot();return predicate(s)&&s;},limit);
const image=async(name)=>b.screenshot(path.join(out,name+'.png'));
const timedShots=new Map();
async function captureFlightEvents(){
  await b.c.call('Runtime.addBinding',{name:'qaSceneShot'});
  b.c.on('Runtime.bindingCalled',({name,payload})=>{
    if(name==='qaSceneShot'&&!timedShots.has(payload))timedShots.set(payload,image(payload));
  });
  await b.evaluate(`window.qaRivalCues=[];window.qaAttackEvents=[];
    window.addEventListener('redline-event',({detail})=>{
    if(detail.event.startsWith('radio-'))window.qaRivalCues.push({id:detail.event.slice(6),t:performance.now()});
    if(['pulse','missile','blast'].includes(detail.event)){
      const s=window.redline.snapshot();
      window.qaAttackEvents.push({id:detail.event,t:performance.now(),color:s.colors?.[detail.event],selected:s.selected,phase:s.phase});
    }
    const capture=(name,ms)=>setTimeout(()=>window.qaSceneShot(name),ms);
    if(detail.event==='launch'){capture('02-launch',520);capture('03-flyby',2920);}
    if(${arsenal}&&detail.event==='pulse')capture('pulse-ray',90);
    if(${arsenal}&&detail.event==='missile')capture('missile-flight',220);
    if(${arsenal}&&detail.event==='blast')capture('energy-blast',120);
    if(detail.event==='hit')capture('04-pulse-contact',125);
    if(detail.event==='reveal')capture('05-echo-reveal',100);
    if(detail.event==='save')capture('06-shield-impact',130);
  });`);
}
const dev=async(text)=>{
  await b.evaluate('('+((text)=>{
    const form=document.querySelector('#command');
    if(form.hidden)document.querySelector('#dev-toggle').click();
    const input=document.querySelector('#pilot-input');input.value=text;
    const started=performance.now();form.requestSubmit();
    window.qaActionMs??=[];requestAnimationFrame(()=>window.qaActionMs.push(performance.now()-started));
    if(!form.hidden)document.querySelector('#dev-toggle').click();
  }).toString()+')('+JSON.stringify(text)+')');
  events.push({source:'development input',text,after:await snapshot()});
};
async function speak(key){
  const wav=await readFile(path.join(tmpdir(),'redline-pilot-audio',key+'.wav'));
  const ended=await b.evaluate('qaSpeak('+JSON.stringify(wav.toString('base64'))+')');
  const timing=await b.evaluate('window.qaSpeechHistory.at(-1)');
  events.push({source:'Windows SAPI virtual microphone',fixture:key,audioEndedAt:ended,timing});
}
const input=async (key,text)=>voice?speak(key):dev(text);
let stop;
let filmStart=0;
const at=async seconds=>{if(filmStart)await delay(Math.max(0,filmStart+seconds*1000-now()));};
try{
  await wait(()=>b.evaluate('Boolean(window.redline?.snapshot)'),12000);
  await wait(()=>b.evaluate("!('sceneReady' in window.redline)||window.redline.sceneReady"),20000);
  await delay(800);
  await image('01-hangar');
  await captureFlightEvents();
  await b.evaluate(`window.qaProvider=[];window.qaStates=[];window.addEventListener('redline-voice',e=>window.qaStates.push({at:performance.now(),...e.detail}));window.addEventListener('redline-pilot',e=>{const row={at:performance.now(),...e.detail};window.qaProvider.push(row);requestAnimationFrame(()=>row.nextFrameAt=performance.now());});`);
  await b.evaluate(`window.qaVad=[];window.addEventListener('redline-voice-timing',e=>window.qaVad.push(e.detail));`);
  await b.evaluate(`window.qaCopilot=[];window.addEventListener('redline-copilot',e=>window.qaCopilot.push({t:performance.now(),...e.detail}));`);
  if(voice){
    await b.evaluate("document.querySelector('#listen').click()");
    await wait(()=>b.evaluate("window.qaStates.some(e=>e.state==='live')"),24000);
    await delay(650);
  } else {
    await b.evaluate("document.querySelector('#dev-toggle').click()");
    await b.evaluate("if(!document.querySelector('#command').hidden)document.querySelector('#dev-toggle').click()");
  }
  if(!first){report.recordStartAt=await b.evaluate('performance.now()');stop=await record(b,path.join(out,'uncut-round.mp4'));filmStart=now();await delay(900);}
  if(mode==='voice-similarity'||arsenal){
    await input('nearLaunch','Bass off');
    await state(s=>s.phase==='launch'||s.phase==='pursuit',7000);
    await input('accelerate','Full boost');
    await state(s=>s.speed==='boost',7000);
  }else{
    await input('launch','Blast off');
    await state(s=>s.phase==='launch'||s.phase==='pursuit');
  }
  await state(s=>s.phase==='pursuit');await delay(280);
  if(!voice)await dev('Full boost');
  if(first){
    await input('chase','Chase Comet');assert.equal((await snapshot()).following,'comet');
    await delay(1200);await input('brake','Slow down and let him pass');
    assert.equal((await snapshot()).following,null);
    await delay(400);await image('brake');
    await input('lock','Lock onto Comet');
  } else {
    await at(5);
    await input('lock','Lock onto the one who just spoke and follow him');
    await state(s=>s.selected==='comet'&&s.following==='comet');
    await delay(900);
  }
  await state(s=>s.selected==='comet');
  await at(11);await input(arsenal?'ray':'fire',arsenal?'Fire a pulse ray':'Fire Pulse');await state(s=>s.tags===1);
  await delay(arsenal?1600:300);
  if(!first){
    await input('brake','Slow down and let him pass');
    await state(s=>s.following===null&&s.speed==='slow',7000);
    for(let attempt=0;attempt<3;attempt++){
      await state(s=>s.warning,24000);
      if(voice)await delay(720);else await delay(1600);
      await input('shield','Shield up');
      const impact=await state(s=>s.shieldSaves>0||!s.warning,9000);
      if(impact.shieldSaves>0)break;
      events.push({source:'game',event:'missedShieldWindow',at:impact.elapsed,hull:impact.hull});
    }
    assert.ok((await snapshot()).shieldSaves>0,'Shield did not intercept a warning-ring hit');
    await delay(300);
    if(copilot){
      const groupStart=await snapshot();
      assert.equal(groupStart.locked.length,0);
      assert.equal(groupStart.speed,'slow');
      await input('novel','Put a bracket around every copy and cut the throttle to idle');
      const interpreted=await state(s=>s.speed==='hover'&&s.locked.length===3,7500);
      await wait(()=>b.evaluate("document.querySelectorAll('.target.locked:not([hidden])').length===3"),6500);
      events.push({check:'novel compound',before:groupStart,after:interpreted});
      await input('identity','Lock onto the one who just spoke');
      const single=await state(s=>s.locked.length===1,7500);
      await input('all','Lock in to all Comets');
      const group=await state(s=>s.locked.length===3,7500);
      await wait(()=>b.evaluate("document.querySelectorAll('.target.locked:not([hidden])').length===3"),6500);
      events.push({check:'spoken all contacts',before:single,after:group});
      await image('all-three-locks');
    }
    if(arsenal){
      await input('secondContact','Lock onto contact two');
      await state(s=>s.selected==='decoy1');
      await input(palette?'violetMissile':'missile',palette?'Fire a violet missile':'Fire a missile');
      await state(s=>s.tags===1&&!s.targets.includes('decoy1'));
    }
    await at(28);
    await input('echo','Fire Echo');await state(s=>s.exposedUntil>s.clock);
    await delay(300);
    const finalShot=()=>palette?input('orangeBlast','Shoot an orange energy blast'):
      arsenal?input('blast','Shoot an energy blast'):input('fire','Fire Pulse');
    await at(32);await finalShot();
    try{await state(s=>s.phase==='won',6500);}catch(e){
      const s=await snapshot();if(s.phase!=='split')throw e;
      events.push({source:'game',event:'repeat-reveal-and-shot',at:s.elapsed});
      await input('echo','Fire Echo');await state(s=>s.exposedUntil>s.clock+.5);
      await finalShot();await state(s=>s.phase==='won',10000);
    }
    await image('win');
    await at(40);await input('restart','Run it again');await state(s=>s.phase==='hangar'&&s.tags===0);
    await delay(1500);
    await at(45.25);
    report.video=await stop();stop=null;
  }
  report.outcome=first?'First tag landed after chase, brake and lock':'Won round and restarted';
  await Promise.all(timedShots.values());
}catch(error){report.failure=String(error.message).slice(0,400);process.exitCode=1;await image('failure').catch(()=>{});}
finally{
  if(stop)try{report.partialVideo=await stop();}catch{}
  report.resources=b.resources;report.browserErrors=b.errors;
  Object.assign(report,await b.evaluate(`(()=>{
    const a=[...window.qaTimes].sort((x,y)=>x-y);const n=performance.getEntriesByType('navigation')[0];
    return {coldLoadMs:n?.loadEventEnd,frameCount:a.length,frameMs:{p50:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)]},dispatchToNextFrameMs:window.qaActionMs,
    providerEvents:window.qaProvider,voiceTimings:window.qaVad,voiceStates:window.qaStates,
    copilotAudio:window.qaCopilot,rivalAudio:window.qaRivalCues,attacks:window.qaAttackEvents,final:window.redline?.snapshot?.()};
  })()`).catch(()=>({})));
  await writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify({outcome:report.outcome,failure:report.failure,frameMs:report.frameMs,voiceStates:report.voiceStates,final:report.final,browserErrors:b.errors},null,2));
  await b.close();
}

import {browser} from './browser.mjs';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';

const b=await browser(process.argv[2]||'http://127.0.0.1:5177',{voice:true});
const out='evidence/hunt-smoke';await mkdir(out,{recursive:true});
const snap=()=>b.evaluate('redline.snapshot()');
async function wait(condition,ms=18000){
  const end=Date.now()+ms;
  while(Date.now()<end){const state=await snap();if(condition(state))return state;await delay(100)}
  throw Error('Timed out waiting for '+condition);
}
async function speak(key){
  const wave=await readFile(path.join(tmpdir(),'redline-pilot-audio',key+'.wav'));
  const count=await b.evaluate('commands.length');
  await b.evaluate('qaSpeak('+JSON.stringify(wave.toString('base64'))+')');
  const end=Date.now()+5000;
  while(Date.now()<end){if(await b.evaluate('commands.length')>count)return;await delay(80)}
  throw Error('No Inworld action for '+key);
}
try{
  await b.evaluate(`window.commands=[];window.events=[];window.micLive=false;
  addEventListener('redline-event',e=>events.push(e.detail.event));
  addEventListener('redline-pilot',e=>commands.push({text:e.detail.transcript,actions:e.detail.actions,result:e.detail.result}));
  addEventListener('redline-voice',e=>{micLive=e.detail.state==='live'});
  document.querySelector('#listen').click()`);
  for(let i=0;i<200&&!await b.evaluate('micLive');i++)await delay(120);
  assert(await b.evaluate('micLive'),'Inworld mic connection failed');
  await speak('release');await wait(s=>s.phase==='pursuit');
  await speak('all');await speak('blast');await wait(s=>s.phase==='split');
  await speak('echo');await delay(1900);await speak('blast');await wait(s=>s.rival==='cinderwing');
  await b.screenshot(out+'/cinderwing.png');
  await wait(s=>s.warning);await speak('shield');await wait(s=>s.shieldSaves>=1);
  await speak('all');
  for(let i=0;i<5&&(await snap()).rival==='cinderwing';i++){await speak('blast');await delay(2600)}
  await wait(s=>s.rival==='vesper');await b.screenshot(out+'/vesper.png');
  for(let i=0;i<5&&(await snap()).phase==='pursuit';i++){
    const state=await snap();if(state.warning)await speak('shield');
    await speak('echo');await delay(800);await speak('blast');await delay(3400);
  }
  const won=await wait(s=>s.phase==='won');assert.equal(won.defeated,3);assert(won.elapsed<=150);
  await b.screenshot(out+'/won.png');
  await speak('restart');await wait(s=>s.roundId===2);
  const report={won,afterRestart:await snap(),commands:await b.evaluate('commands'),events:await b.evaluate('events'),errors:b.errors};
  await writeFile(out+'/report.json',JSON.stringify(report,null,2));assert.equal(b.errors.length,0);
  console.log(JSON.stringify({seconds:won.elapsed,defeated:won.defeated,guards:won.shieldSaves,commands:report.commands.length,restart:true,errors:b.errors}));
}finally{await b.close()}

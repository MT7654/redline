import {browser} from './browser.mjs';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';

const b=await browser(process.argv[2]||'http://127.0.0.1:5177',{voice:true});
const out='evidence/vesper/round';await mkdir(out,{recursive:true});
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
  while(Date.now()<end){if(await b.evaluate('commands.length')>count){console.log('Pilot:',key);return;}await delay(80)}
  throw Error('No Inworld action for '+key);
}
const eventCount=kind=>b.evaluate('events.filter(x=>x.event==='+JSON.stringify(kind)+').length');
async function capture(name){await b.screenshot(out+'/'+name+'.png')}
try {
  await b.evaluate(`window.commands=[];window.events=[];window.micLive=false;
    window.landmarkCheck={frames:0,offscreen:0,overHud:0,exposed:0};
    addEventListener('redline-event',e=>events.push({...e.detail,state:redline.snapshot()}));
    addEventListener('redline-pilot',e=>commands.push({text:e.detail.transcript,actions:e.detail.actions,result:e.detail.result,source:e.detail.source}));
    addEventListener('redline-voice',e=>micLive=e.detail.state==='live');
    function sampleLandmarks(){
      const state=window.redline?.snapshot(),points=window.redline?.bossLandmarks;
      if(points&&state?.rival==='vesper'&&state.phase==='pursuit'&&state.bossAge>=1.8){
        const hud=document.querySelector('#boss-hud').getBoundingClientRect();
        landmarkCheck.frames++;
        for(const name of ['eye','mouth','core']){
          const p=points[name];if(!p.visible&&name==='core')continue;
          if(p.x<0||p.x>1||p.y<0||p.y>1)landmarkCheck.offscreen++;
          const x=p.x*innerWidth,y=p.y*innerHeight;
          if(x>=hud.left&&x<=hud.right&&y>=hud.top&&y<=hud.bottom)landmarkCheck.overHud++;
        }
        if(points.core.visible&&state.bossState==='exposed')landmarkCheck.exposed++;
      }
      requestAnimationFrame(sampleLandmarks)
    }requestAnimationFrame(sampleLandmarks);document.querySelector('#listen').click()`);
  for(let i=0;i<220&&!await b.evaluate('micLive');i++)await delay(120);
  assert(await b.evaluate('micLive'),'Inworld mic connection failed');
  await speak('release');await wait(s=>s.phase==='pursuit');await speak('all');
  for(let i=0;i<3&&(await snap()).phase==='pursuit';i++){
    await wait(s=>s.clock%9>=6&&s.clock%9<8.6);
    await speak('blast');await delay(800);
  }
  await wait(s=>s.phase==='split');await speak('all');await wait(s=>s.locked.length===3);
  const firstShot=await b.evaluate("events.find(e=>e.event==='blast').clock");
  await wait(s=>s.clock>firstShot+2.5&&(s.clock%9<2.4||s.clock%9>6.5));
  const photographVolley=(async()=>{
    const until=Date.now()+6500;
    while(Date.now()<until&&await eventCount('missile')<3)await delay(25);
    await delay(190);await capture('missile-volley');
  })();
  await Promise.all([speak('missiles'),photographVolley]);
  await wait(s=>s.targets.length===1);
  if((await snap()).rival==='comet'){await delay(2900);await speak('blast')}
  await wait(s=>s.rival==='cinderwing');
  assert.equal(await eventCount('missile'),3);
  await speak('all');await wait(s=>s.warning);await speak('shield');await wait(s=>!s.warning);
  for(let i=0;i<5&&(await snap()).rival==='cinderwing';i++){
    const s=await snap();if(s.warning)await speak('shield');
    await delay(2500);await speak('blast');await delay(700);
  }
  await wait(s=>s.rival==='vesper');await capture('entrance');await speak('all');
  await wait(s=>s.bossState==='armored'&&s.bossAge>2.6);
  const blocks=await eventCount('blocked');await speak('fire');await wait(s=>s.event==='blocked'||s.warning);
  assert(await eventCount('blocked')>blocks,'Armored shell did not block the shot');assert.equal((await snap()).health,5);
  await capture('armored');
  await wait(s=>s.warning);await capture('charge');await speak('shield');
  await wait(s=>s.bossState==='exposed');await capture('guard-exposure');await speak('blast');
  await wait(s=>s.health<5);await speak('bankLeft');
  for(let i=0;i<5&&(await snap()).phase==='pursuit';i++){
    await delay(1750);const s=await snap();if(s.warning){await speak('shield');await wait(s=>!s.warning)}
    await speak('echo');
    await wait(s=>s.bossState==='exposed');await speak('blast');await delay(750);
    if((await snap()).bossWounded&&(await snap()).phase==='pursuit')await capture('wounded');
  }
  const won=await wait(s=>s.phase==='won');await capture('won');
  assert.equal(won.defeated,3);assert(won.elapsed<=150);
  await speak('restart');await wait(s=>s.roundId===2);
  const report={won,afterRestart:await snap(),commands:await b.evaluate('commands'),events:await b.evaluate('events'),landmarks:await b.evaluate('landmarkCheck'),errors:b.errors};
  await writeFile(out+'/report.json',JSON.stringify(report,null,2));
  const shots=report.events.filter(row=>row.event==='missile');assert.deepEqual(shots.map(row=>row.target).sort(),['comet','decoy1','decoy2']);
  assert(report.landmarks.frames>0&&report.landmarks.exposed>0);assert.equal(report.landmarks.offscreen,0);assert.equal(report.landmarks.overHud,0);
  assert(!report.errors.length);
  console.log(JSON.stringify({elapsed:won.elapsed,guards:won.shieldSaves,volley:shots.length,...report.landmarks,restarted:true}));
}catch(error){await capture('failure').catch(()=>{});console.error(await b.evaluate('({state:redline.snapshot(),last:commands.slice(-4)})').catch(()=>null));throw error}
finally{await b.close()}

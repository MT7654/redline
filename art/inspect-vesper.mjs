import {browser} from '../qa/browser.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
const dir='evidence/vesper-art';
await mkdir(dir,{recursive:true});
const b=await browser(process.argv[2]||'http://127.0.0.1:5177');
try{
  const deadline=Date.now()+28000;
  while(!await b.evaluate('window.redline?.sceneReady')){if(Date.now()>deadline)throw Error('Arena unavailable '+JSON.stringify(b.errors));await delay(130)}
  const info=await b.evaluate(`(async()=>{
    const url=performance.getEntriesByType('resource').findLast(r=>new URL(r.name).pathname==='/src/arena.ts').name;
    const {Arena}=await import(url),render=Arena.prototype.render;
    const arena=await new Promise(resolve=>{Arena.prototype.render=function(){resolve(this)}});
    const canvas=document.querySelector('#arena');canvas.style.position='fixed';canvas.style.inset='0';canvas.style.zIndex='1000';canvas.style.width='100vw';canvas.style.height='100vh';document.body.append(canvas);
    arena.running=18;arena.distance=150;arena.pace=9;
    const state={rival:'vesper',phase:'pursuit',speed:'cruise',following:true,followedIndex:0,targets:['comet'],elapsed:20,maneuver:'steady',bossWounded:false,woundAge:40};
    // Render the same clock and ship-relative distances as a live stage. The UI
    // is hidden to expose the face, ribs and arms for this visual inspection.
    window.pose=(name,seconds,remaining=20,extra={})=>{
      Object.assign(state,{bossState:name,bossAge:10,bossWounded:false,woundAge:40,warning:name==='charging',maneuver:name==='charging'?'windup':'steady',shieldActive:false},extra);
      const start=arena.time;
      for(let i=0;i<Math.max(1,Math.round(seconds*60));i++){
        state.threatRemaining=name==='charging'?Math.max(remaining,remaining+seconds-i/60):remaining;
        if(name==='entrance')state.bossAge=i/60;
        render.call(arena,state,1/60);
      }
      return {landmarks:arena.bossLandmarks,time:arena.time,elapsed:arena.time-start,state:name,remaining:state.threatRemaining,position:arena.activeShip.position.toArray(),clips:arena.activeShip.animations.map(a=>a.name)};
    };
    window.guardFlash=()=>arena.effect('save');window.hitFlash=()=>arena.effect('hit');
    return {width:canvas.width,height:canvas.height};
  })()`);
  const shots={};
  for(const [name,phase,secs,remaining,changes] of [
    ['01-curled','entrance',.15,20,{}],['02-front','armored',6.55,20,{}],['03-quarter','armored',3.3,20,{}],
    ['04-charge','charging',1.87,1.46,{}],['05-orb-release','charging',.64,.75,{}],['06-exposed','exposed',.64,20,{}],
    ['07-wounded','exposed',.23,20,{bossWounded:true,woundAge:.23}],['08-defeated','defeated',1.22,20,{bossWounded:true,woundAge:3}]
  ]){
    if(name==='06-exposed')await b.evaluate('guardFlash()');
    if(name==='07-wounded')await b.evaluate('hitFlash()');
    const s=await b.evaluate('pose('+[JSON.stringify(phase),secs,remaining,JSON.stringify(changes)].join(',')+')');
    await b.screenshot(dir+'/'+name+'.png');shots[name]=s;console.log(name);
  }
  await writeFile(dir+'/inspection.json',JSON.stringify({method:'Deterministic living Vesper study in real Chrome, loaded game renderer and Blender asset with cockpit hands. HUD hidden for art inspection.',info,shots,errors:b.errors},null,2));
}finally{await b.close()}

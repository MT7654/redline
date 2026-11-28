import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {createServer} from 'vite';

// Real client logic, simulated transcription event delivery and delayed interpretation.
const server=await createServer({configFile:false,server:{middlewareMode:true,watch:null},appType:'custom'});
try{
  const {SpokenIntents}=await server.ssrLoadModule('/src/spoken-intents.ts');
  const {quickPilotActions}=await server.ssrLoadModule('/src/intent.ts');
  const {confirmationCues,Copilot,cleanPilotTranscript}=await server.ssrLoadModule('/src/copilot.ts');
  const clips=JSON.parse(await readFile('src/copilot-clips.json','utf8'));
  globalThis.window=new EventTarget();
  let state={roundId:1,selected:'comet',lastSpeaker:'comet'},connected=true;
  const events=[],calls=[],resolvers=[],notifications=[];
  window.addEventListener('redline-pilot',e=>events.push(e.detail));
  const turns=new SpokenIntents({snapshot:()=>state,quickActions:quickPilotActions,
    resolveIntent:()=>new Promise(ok=>resolvers.push(ok)),heard:()=>{},
    command:(actions,id,snapshot)=>{calls.push({actions,id,snapshot});return {ok:true}},
    feedback:text=>notifications.push(text),
  },()=>connected);
  const turn=()=>({snapshot:{...state},onset:performance.now(),end:performance.now(),transcript:''});
  const quickCalls=[];
  let lockState={roundId:1,selected:null,lastSpeaker:null};
  const streaming=new SpokenIntents({snapshot:()=>lockState,quickActions:quickPilotActions,heard:()=>{},
    command:(steps,id,context)=>{quickCalls.push({steps,context});if(steps[0].verb==='lock')lockState={...lockState,selected:'comet'};return {ok:true}}},()=>true);
  const compound=turn();
  streaming.partial('group',compound,'Lock into all comets.');await delay(55);streaming.onLocalSilence();
  streaming.final('group',compound,'Lock into all comets, then fire pulse.');
  assert.deepEqual(quickCalls.map(row=>row.steps[0].verb),['lock','fire']);
  assert.equal(quickCalls[1].context.selected,'comet');
  const aimed={...turn(),snapshot:{...lockState,phase:'pursuit',locked:['comet']}};
  streaming.partial('aimed',aimed,'Fire Pulse.');await delay(120);streaming.onLocalSilence(120);
  assert.equal(quickCalls.length,2);
  streaming.onLocalSilence(210);streaming.final('aimed',aimed,'Fire Pulse.');
  assert.equal(quickCalls.length,3);assert.deepEqual(quickCalls.at(-1).steps,[{verb:'fire',arg:'pulse'}]);
  const fuzzy=[];
  const fuzzyState={roundId:1,selected:'comet',lastSpeaker:null,rival:'comet',phase:'pursuit',locked:['comet']};
  const stream=new SpokenIntents({snapshot:()=>fuzzyState,quickActions:quickPilotActions,heard:()=>{},
    command:steps=>{fuzzy.push(...steps);return {ok:true}}},()=>true);
  for(const [raw,final,phase,expected] of [
    ['Bas off.','Blast off.','hangar','launch'],['Chase comment.','Chase Comet.','pursuit','follow'],
    ['Gard up.','Guard up.','pursuit','shield'],['Fire pols.','Fire Pulse.','pursuit','fire'],
  ]){
    fuzzyState.phase=phase;const t={...turn(),snapshot:{...fuzzyState}};const n=fuzzy.length;
    stream.partial(raw,t,raw);await delay(115);stream.onLocalSilence(220);
    assert.equal(fuzzy[n]?.verb,expected,raw);stream.final(raw,t,final);assert.equal(fuzzy.length,n+1);
  }
  for(const raw of ['Hire Pulse.','Pulse.','Do not fire pols.','Fire balls.','Take the bus home.']){
    const n=fuzzy.length;stream.partial(raw,{...turn(),snapshot:{...fuzzyState}},raw);
    await delay(115);stream.onLocalSilence(220);assert.equal(fuzzy.length,n,raw);
  }
  const shield=turn();
  turns.partial('s',shield,'Shield');turns.onLocalSilence();assert.equal(calls.length,0);
  turns.partial('s',shield,'Shield up.');await delay(165);turns.onLocalSilence();
  assert.deepEqual(calls.at(-1).actions,[{verb:'shield'}]);
  turns.final('s',shield,'Shield up, then bank left.');
  assert.deepEqual(calls.at(-1).actions,[{verb:'bank',arg:'left'}]);
  turns.final('s',shield,'Shield up, then bank left.');assert.equal(calls.length,2);
  const fire=turn();turns.partial('f',fire,'Fire pulse');await delay(165);turns.onLocalSilence();assert.equal(calls.length,2);
  turns.final('f',fire,'Fire Pulse.');assert.equal(calls.length,3);
  const noncanonical=turn();turns.final('n',noncanonical,'Put a ring around the whole formation');
  turns.final('b',turn(),'Brake.');assert.equal(calls.length,3);
  resolvers.shift()({actions:[{verb:'lock',arg:'all'}],source:'openai'});await delay(1);
  assert.deepEqual(calls.slice(3).map(c=>c.actions[0].verb),['lock','brake']);
  turns.final('t',turn(),'Do not bank.');resolvers.shift()({actions:[],feedback:'hold',source:'openai'});await delay(1);
  assert.deepEqual(notifications,['hold']);assert.equal(calls.length,5);
  const stale=turn();turns.final('a',stale,'Get the trace from his beacon.');state={...state,roundId:2};
  resolvers.shift()({actions:[{verb:'lock',arg:'comet'}],source:'openai'});await delay(1);assert.equal(calls.length,5);
  turns.final('x',turn(),'Pick one.');assert.equal(calls.length,5);
  turns.final('y',turn(),'Follow his heat trail.');connected=false;
  resolvers.shift()({actions:[{verb:'follow',arg:'comet'}],source:'openai'});await delay(1);assert.equal(calls.length,5);
  assert.deepEqual(confirmationCues([{verb:'fire'}],{ok:false,results:[{ok:false,message:'Lock a target first'}]}),['noTarget']);
  assert.deepEqual(confirmationCues([{verb:'fire'},{verb:'fire'}],{ok:true,results:[{ok:true,message:'Echo away'},{ok:true,message:'Pulse queued for the Echo return'}]}),['echo']);
  for(const weapon of ['missile','blast']){
    const name=weapon==='blast'?'Energy blast':'Missile';
    const firing={ok:true,message:name+' away'};
    const result={ok:true,results:[{ok:true,message:name+' selected'},firing]};
    assert.deepEqual(confirmationCues([{verb:'select',arg:weapon}],{ok:true,results:result.results.slice(0,1)}),[weapon+'Selected']);
    assert.deepEqual(confirmationCues([{verb:'select',arg:weapon},{verb:'fire',arg:weapon}],result),[weapon]);
    assert.deepEqual(confirmationCues([{verb:'fire'}],{ok:true,results:[firing]}),[weapon]);
  }
  assert.deepEqual(confirmationCues([{verb:'status'}],{ok:true,results:[{ok:true,message:'split · 1/2 tags · hull 3'}]}),['hull3','tags1']);
  for(const [phrase,action] of [
    ['Lock onto Cinderwing',{verb:'lock',arg:'cinderwing'}],['Chase the demon',{verb:'follow',arg:'cinderwing'}],
    ['Follow the alien',{verb:'follow',arg:'vesper'}],['Target Vesper',{verb:'lock',arg:'vesper'}],
    ['Lock onto the enemy',{verb:'lock',arg:'selected'}],['Guard up',{verb:'shield'}],
    ['How much guard do I have left?',{verb:'guardStatus'}],["What's the enemy's health?",{verb:'status'}],
  ])assert.deepEqual(quickPilotActions(phrase),[action],phrase);
  const readout=(verb,message)=>confirmationCues([{verb}],{ok:true,results:[{ok:true,message}]});
  assert.deepEqual(readout('status','Rival health 2 of 5 · Guard 40 percent · Hull 2'),['health2Of5','guard40','hull2']);
  assert.deepEqual(readout('guardStatus','Guard 0 percent'),['guard0']);
  for(const color of ['cyan','amber','violet']){
    assert.deepEqual(confirmationCues([{verb:'color',arg:color}],{ok:true,results:[{ok:true,message:color}]}),[color]);
  }
  const coloredShot=[{verb:'select',arg:'blast'},{verb:'color',arg:'amber'},{verb:'fire'}];
  const coloredVolley=[{verb:'select',arg:'missile'},{verb:'color',arg:'amber'},{verb:'fire',arg:'missile'}];
  const salvo={ok:true,message:'Missiles away · 3 contacts'};
  assert.deepEqual(confirmationCues(coloredVolley,{results:[{ok:true,message:'Missile selected'},{ok:true,message:'Amber selected'},salvo]}),['missileVolley']);
  assert.deepEqual(confirmationCues([{verb:'fire'}],{results:[salvo]}),['missileVolley']);
  const prepared=[{ok:true,message:'Energy blast selected'},{ok:true,message:'Amber selected'}];
  assert.deepEqual(confirmationCues(coloredShot,{results:[...prepared,{ok:true,message:'Energy blast away'}]}),['blast']);
  assert.deepEqual(confirmationCues(coloredShot,{results:[...prepared,{ok:false,message:'System recharging'}]}),['cooling']);
  let scheduled;
  const connect=()=>{},disconnect=()=>{},sources=[];
  const ctx={currentTime:0,decodeAudioData:async()=>({}),createBiquadFilter:()=>({type:'',frequency:{value:0},connect,disconnect}),
    createBufferSource:()=>{const source={connect,disconnect,start:(when,offset,duration)=>scheduled={when,offset,duration},stop:()=>queueMicrotask(()=>source.onended())};sources.push(source);return source}};
  const copilot=new Copilot(ctx,{},()=>{});copilot.buffer={};
  const spoken=[];window.addEventListener('redline-copilot',e=>spoken.push(e.detail.event));
  copilot.feedback('hold');assert.equal(scheduled.offset,clips.hold.offset);assert.equal(scheduled.duration,clips.hold.duration);
  const heard=cleanPilotTranscript('Holding current settings. Fire Pulse.',performance.now());
  assert.equal(heard,'Fire Pulse.');
  copilot.interrupt();await delay(1);assert.deepEqual(spoken,['start','interrupted']);
  console.log('Passed streaming/final deduplication, protected fire, ordered semantic/quick controls, ambiguity, stale round, disconnected session, no-target rejection, queued Pulse, spoken status, barge-in and real clip metadata checks.');
}finally{await server.close();}

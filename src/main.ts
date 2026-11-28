import './style.css';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {Arena,type ArenaEffect} from './arena';
import {SuitAudio} from './audio';
import {Game,attacks,palette,type Attack,speedLevels,type Action,type Snapshot,type Target} from './game';
import {PilotVoice} from './voice';
import {quickPilotActions,resolvePilotIntent} from './intent';

const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const game=new Game(), sound=new SuitAudio();
const motion=el<HTMLInputElement>('reduced-motion'), low=el<HTMLInputElement>('quality');
motion.checked=matchMedia('(prefers-reduced-motion: reduce)').matches;
let arena:Arena|undefined, sceneReady=false;
async function assembleArena(){
  const loader=new GLTFLoader();
  const [comet,gauntlet,gantry,tagSkate,cinderwing,vesper]=await Promise.all(['comet','gauntlet','dock-gantry','tag-skate','cinderwing','vesper'].map(name=>
    loader.loadAsync('/models/'+name+'.glb').then(asset=>{asset.scene.animations=asset.animations;return asset.scene}).catch(()=>undefined)));
  try{
    const cockpit=new Arena(el<HTMLCanvasElement>('arena'),comet,gauntlet,gantry,tagSkate,cinderwing,vesper);
    await cockpit.prepareFlight().catch(()=>{});arena=cockpit;
  }
  catch{el('alert').textContent='WebGL unavailable. Enable hardware acceleration.'}
}
const cockpitReady=assembleArena();
const display=(id:string,text:string)=>{const node=el(id);if(node.textContent!==text)node.textContent=text};
let currentCue='';
window.addEventListener('redline-copilot',event=>{
  const cue=(event as CustomEvent<{playbackId:string,text:string,event:string}>).detail;
  if(cue.event==='start'){
    currentCue=cue.playbackId;display('copilot','VECTOR   /   '+cue.text);el('captions').classList.add('vector-speaking');
  }else if(cue.playbackId===currentCue){
    currentCue='';display('copilot','');el('captions').classList.remove('vector-speaking');
  }
});
let radioEnd=0,captionEnd=0,wasLive=false,pausedForMic=false;
const lines={launch:'First flight?',split:'Pick one.',win:'Okay. Second flight?'};
let lastMissileSound=-1;
game.onEvent=(event,target)=>{
  window.dispatchEvent(new CustomEvent('redline-event',{detail:{event,target,clock:game.clock,roundId:game.roundId}}));
  if(event.startsWith('radio-')){
    const line=event.slice(6) as keyof typeof lines;
    sound.radio(line,()=>{game.lastSpeaker='comet';display('radio','COMET   /   “'+lines[line]+'”');radioEnd=performance.now()+2300});return;
  }
  if(['pulse','missile','blast','hit','brake','echo','shield','save','damage','win','miss','blocked'].includes(event))
    arena?.effect(event as ArenaEffect,target==='decoy1'?1:target==='decoy2'?2:0,Object.hasOwn(attacks,event)?game.colors[event as Attack]:undefined);
  if(event!=='missile'||lastMissileSound!==game.clock)sound.cue(event);
  if(event==='missile')lastMissileSound=game.clock;
  if(event==='restart')lastMissileSound=-1;
  if(event==='warning'){sound.interruptSpeech();sound.speakFeedback(game.rival.id+'Warning')}
  if(event==='boss-awake'||(event==='arrival'&&game.rival.id!=='vesper')){sound.interruptSpeech();sound.speakFeedback(game.rival.id+'Acquired')}
  if(event==='win')sound.speakFeedback('huntWin');
  if(event==='loss' && game.hull===0){sound.interruptSpeech();sound.speakFeedback('hull0')}
  if(event.startsWith('queued-'))sound.speakFeedback(event.slice(7));
  if(event==='restart'){sound.interruptRadio();display('radio','');display('heard','');display('status','')}
  const info:Record<string,string>={hit:game.rival.name+' · '+game.health+'/'+game.rival.hp+' HP',miss:'Hologram dispersed',blocked:game.rival.id==='vesper'?'Shell held · try Echo':'Hologram interference · use Echo',evaded:'Shot evaded',arrival:game.rival.id==='vesper'?'Unknown lifeform inbound':game.rival.name+' inbound · acquire target',save:'Shield absorbed impact',damage:'Hull struck',reveal:game.rival.id==='vesper'?'Core exposed':'Real Comet exposed'};
  if(info[event]){display('status',info[event]);captionEnd=performance.now()+2600}
};
function dispatch(actions:Action[],id:string,context:Snapshot){
  const response=game.commands(actions,id,context);
  if(context.roundId===game.roundId||(actions[0]?.verb==='restart'&&response.ok))sound.confirm(actions,response,game.phase);
  display('status',response.reason??response.results?.map(r=>r.message).join('  /  ')??'');
  captionEnd=performance.now()+2800;return response;
}
const button=el<HTMLButtonElement>('listen');
const names:Target[]=['comet','decoy1','decoy2'];
function pilotSnapshot():Snapshot{
  const state=game.snapshot();
  const byPosition=state.targets?.filter(target=>arena?.targets[names.indexOf(target)]?.visible)
    .sort((a,b)=>arena!.targets[names.indexOf(a)].x-arena!.targets[names.indexOf(b)].x);
  return {...state,leftmost:byPosition?.[0],rightmost:byPosition?.at(-1)};
}
function feedback(id:string){
  const messages:Record<string,string>={clarify:'Which action or contact did you mean?',unsupported:'The suit cannot perform that manoeuvre.',
    unavailable:'Pilot interpreter offline. Basic flight controls are available.',hold:'Holding. No controls changed.',
    too_many:'Split that request into two transmissions.'};
  display('status',messages[id]??messages.clarify);captionEnd=performance.now()+3300;sound.speakFeedback(id);
}
const voice=new PilotVoice({snapshot:pilotSnapshot,command:dispatch,heard:text=>display('heard','“'+text+'”'),
  quickActions:quickPilotActions,resolveIntent:(text,context)=>resolvePilotIntent(text,game,context),feedback,
  speech:active=>{if(active){sound.interruptSpeech();display('radio','')}},
  status:(state,message)=>{
    display('voice-state',state==='live'?(message.toLowerCase().includes('local controls')?'MIC · INWORLD STT':'MIC LIVE'):state.toUpperCase());
    el('visor').classList.toggle('live',state==='live');display('mic-detail',message);
    button.disabled=state==='connecting';display('listen-label',state==='live'?'Vector is listening':state==='connecting'?'Connecting…':'Reconnect microphone');
    if(state==='offline'){if(wasLive&&game.phase!=='hangar'){pausedForMic=true;game.paused=true}if(game.phase!=='hangar')el('reconnect').hidden=false;display('status',message);captionEnd=Infinity}
    if(state==='live'){if(pausedForMic){game.paused=false;pausedForMic=false}else if(!wasLive&&game.phase==='hangar')sound.speakFeedback('ready');el('reconnect').hidden=true;wasLive=true;captionEnd=0}
  }});
let connecting=false;
async function connect(){
  if(connecting)return;
  connecting=true;button.disabled=true;display('listen-label','Connecting…');
  try{await Promise.all([sound.start(),cockpitReady]);await voice.connect()}
  catch{display('mic-detail','Audio setup failed. Check playback and retry.');display('listen-label','Reconnect microphone')}
  finally{connecting=false;button.disabled=false}
}
button.onclick=()=>{if(!el('visor').classList.contains('live'))void connect()};
const reconnect=document.createElement('button');reconnect.id='reconnect';reconnect.className='reconnect';reconnect.textContent='Reconnect microphone';reconnect.hidden=true;reconnect.onclick=()=>void connect();el('visor').append(reconnect);
el('dev-toggle').onclick=()=>{const f=el('command');f.hidden=!f.hidden;el('dev-toggle').setAttribute('aria-expanded',String(!f.hidden));if(!f.hidden){void sound.start().catch(()=>display('status','Radio audio unavailable'));el('pilot-input').focus()}};
el('command').onsubmit=async e=>{
  e.preventDefault();const input=el<HTMLInputElement>('pilot-input'),value=input.value.trim();if(!value)return;
  const context=pilotSnapshot();input.value='';await sound.start();display('heard','DEV   /   '+value);
  const intent=await resolvePilotIntent(value,game,context);if(context.roundId!==game.roundId)return;
  if(intent.correctedText)display('heard','DEV   /   '+value+' → '+intent.correctedText);
  if(intent.actions.length)dispatch(intent.actions,crypto.randomUUID(),context);else feedback(intent.feedback??'clarify');
};
el('settings-btn').onclick=()=>el('settings').hidden=!el('settings').hidden;el('close-settings').onclick=()=>el('settings').hidden=true;
for(const [bus,value] of Object.entries({engine:.6,impact:.75,radio:.92,voice:.8})){
  const label=document.createElement('label');label.textContent=bus==='radio'?'Comet radio':bus==='voice'?'Vector copilot':bus[0].toUpperCase()+bus.slice(1);
  const slider=document.createElement('input');slider.type='range';slider.min='0';slider.max='1';slider.step='.05';slider.value=String(value);slider.oninput=()=>sound.setVolume(bus as 'engine'|'impact'|'radio'|'voice',+slider.value);label.append(slider);el('levels').append(label);
}
const loadoutPicker=el<HTMLSelectElement>('loadout-picker'),colorPicker=el<HTMLSelectElement>('color-picker');
loadoutPicker.onchange=()=>dispatch([{verb:'select',arg:loadoutPicker.value}],crypto.randomUUID(),pilotSnapshot());
colorPicker.onchange=()=>dispatch([{verb:'color',arg:colorPicker.value}],crypto.randomUUID(),pilotSnapshot());
const labels=Array.from({length:3},()=>{const div=document.createElement('div');div.className='target';div.append(document.createElement('b'));el('targets').append(div);return div});

function draw(dt:number){
  const p=game.phase,hangar=p==='hangar',result=p==='won'||p==='lost';
  const state={bossState:game.bossState,bossAge:game.bossAge,woundAge:game.woundAge,bossWounded:game.bossWounded,rival:game.rival.id,maneuver:game.maneuver,evadeOffset:game.evadeOffset,shotAimOffset:game.shotAimOffset,threatRemaining:Math.max(0,game.nextImpact-game.elapsed),phase:p,speed:game.speed,lane:game.lane,bank:game.bank,heading:game.heading,
    following:!!game.following,followedIndex:game.following?names.indexOf(game.following):-1,elapsed:game.elapsed,
    targets:game.targets,exposed:game.exposedUntil>game.clock,shieldActive:game.shieldUntil>game.clock,
    warning:game.warning,reducedMotion:motion.checked,lowQuality:low.checked};
  arena?.render(state,game.paused?0:dt);
  if(arena&&!sceneReady){sceneReady=true;el('visor').dataset.scene='ready'}
  labels.forEach((node,i)=>{
    const t=arena?.targets[i],active=game.targets.includes(names[i] as 'comet');
    node.hidden=game.rival.id==='vesper'||hangar||result||p==='ending'||!t||!active||(i>0&&game.exposedUntil>game.clock);
    if(node.hidden||!t)return;
    node.style.left=(Math.max(.07,Math.min(.93,t.x))*100)+'%';node.style.top=(Math.max(.14,Math.min(.85,t.y))*100)+'%';
    const arrow=t.visible?'':({left:'◂ ',right:'▸ ',up:'▴ ',down:'▾ '}[t.direction]??'');
    node.classList.toggle('locked',game.locked.includes(names[i]));node.classList.toggle('primary-contact',game.selected===names[i]);
    const contact=game.phase==='split'&&game.targets.length>1&&game.exposedUntil<=game.clock?'CONTACT 0'+(i+1):game.rival.name.toUpperCase();
    node.firstChild!.textContent=arrow+contact+'  '+('▰'.repeat(game.health)+'▱'.repeat(game.rival.hp-game.health))+' '+game.health+'/'+game.rival.hp+(game.locked.length>1&&game.selected===names[i]?' · PRIMARY':'');
  });
  const bossHud=el('boss-hud');
  bossHud.hidden=game.rival.id!=='vesper'||result||p==='ending';
  if(!bossHud.hidden){
    display('boss-hp','▰'.repeat(game.health)+'▱'.repeat(5-game.health)+' '+game.health+'/5');
    display('boss-condition',({entrance:'APPROACHING',armored:'ARMORED',charging:'ORB CHARGING',exposed:'CORE EXPOSED / '+game.exposureRemaining.toFixed(1)+' S',defeated:'DEFEATED'})[game.bossState]);
    display('boss-lock',game.locked.length?'LOCKED':'ACQUIRE');
    bossHud.dataset.state=game.bossState;
  }
  sound.speed(game.paused?0:speedLevels.indexOf(game.speed));
  el('visor').dataset.phase=p;el('intro').hidden=!hangar;el('result').hidden=!result;
  display('phase',game.paused?'FLIGHT PAUSED':({hangar:'LAUNCH BAY',launch:'LAUNCH',pursuit:'PURSUIT',split:'HOLOGRAM SPLIT',ending:'EJECTION',won:'ROUND COMPLETE',lost:'ROUND COMPLETE'})[p]);
  const left=Math.max(0,Math.ceil(150-game.elapsed));display('timer',String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0'));display('hull','HULL '+'▰'.repeat(game.hull)+'▱'.repeat(3-game.hull));
  display('guard-value',String(Math.floor(game.guard))+'%');el('guard-fill').style.width=game.guard+'%';el('guard-meter').classList.toggle('low',game.guard<40);
  display('throttle',game.speed.toUpperCase());el('bars').style.width=(8+speedLevels.indexOf(game.speed)*8)+'px';display('weapon',game.weapon==='echo'?'ECHO':attacks[game.weapon].label.toUpperCase());
  loadoutPicker.value=game.weapon;
  loadoutPicker.disabled=game.paused||result||p==='ending';colorPicker.disabled=loadoutPicker.disabled||game.weapon==='echo';
  const tint=game.weapon==='echo'?null:game.colors[game.weapon];
  if(tint)colorPicker.value=tint;
  el('tint').style.color=tint?palette[tint]:'';
  display('tint',tint?tint.toUpperCase():'SCAN');
  const cd=(game.weapon==='echo'?game.echoReady:game.pulseReady)-game.clock;display('charge',cd>0?cd.toFixed(1)+' S':'READY');
  display('system',hangar?'SUIT ONLINE':game.defeated+' / 3 RIVALS');
  display('hints',game.paused?'Resume when ready':hangar?'Tell Vector when to launch':result?'Request another flight':game.guidance());
  if(arena)display('alert',game.shieldUntil>game.clock?'SHIELD ACTIVE':game.warning?game.rival.attack.toUpperCase()+' · GUARD NOW / '+Math.max(0,game.nextImpact-game.elapsed).toFixed(1)+' S':game.exposureRemaining>0?'EXPOSED  /  '+game.exposureRemaining.toFixed(1)+' S':'');
  if(result){display('outcome',p==='won'?'Sector clear.':'Flight ended.');display('score',game.defeated+'/3 rivals   ·   '+game.tags+' damage   ·   '+game.elapsed.toFixed(1)+'s   ·   '+game.shieldSaves+' shield saves')}
  if(performance.now()>radioEnd)display('radio','');if(performance.now()>captionEnd)display('status','');
}
Object.defineProperty(window,'redline',{value:Object.freeze({get sceneReady(){return sceneReady},get captureStream(){return sound.captureStream},get bossLandmarks(){return arena?.bossLandmarks??null},snapshot:()=>({...game.snapshot(),phase:game.phase,tags:game.tags,health:game.health,guard:game.guard,defeated:game.defeated,maneuver:game.maneuver,shellClosed:game.shellClosed,bossState:game.bossState,bossAge:game.bossAge,bossWounded:game.bossWounded,hull:game.hull,speed:game.speed,elapsed:game.elapsed,clock:game.clock,paused:game.paused,following:game.following,shieldSaves:game.shieldSaves,event:game.event,lastEventTime:game.lastEventTime,warning:game.warning,exposedUntil:game.exposedUntil,targets:[...game.targets]})})});
let last=performance.now(),carry=0;
function frame(now:number){const dt=Math.max(0,Math.min(.35,(now-last)/1000));last=now;carry+=dt;while(carry>=1/60){game.tick(1/60);carry-=1/60}draw(dt);requestAnimationFrame(frame)}
requestAnimationFrame(frame);

import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const origin=process.argv[2]||'http://127.0.0.1:5176';
const state={phase:'split',targets:['contact1','contact2','contact3'],selected:null,following:null,weapon:'pulse',exposed:false};
const cases=[
  ['Put tracking brackets on the whole formation, then give me some altitude.',['lock.all','lane.up']],
  ['Find out which blip actually has a pilot in it.',['fire.echo']],
  ['Get on the tail of the contact furthest to port.',['follow.leftmost']],
  ['I need a little breathing room. Let the other pilot overtake us.',['brake']],
  ['I am not asking you to fire. Keep the weapon silent.',[],'hold'],
  ['Teleport me past the finish line.',[],'unsupported'],
  ['Take the bus home.',[],'unsupported',{phase:'hangar'}],
  ['Book us a taxi to the airport.',[],'unsupported',{phase:'hangar'}],
  ['Put a bracket around every copy and cut the throttle to idle.',['lock.all','speed.hover'],null,{speed:'slow',lastControl:'shield',lastSpeaker:'contact1'}],
  ['Light up every return on my display and reverse our heading.',['lock.all','turn']],
  ['Without shooting, mark every transponder for me.',['lock.all']],
  ['Designate the pilot who radioed and sit on their tail.',['lock.last_rival_speaker','follow.selected'],null,{lastSpeaker:'contact2'}],
  ['Send a purple guided missile at the blip I already have boxed.',['select.missile','color.violet','fire.missile'],null,{selected:'contact2'}],
  ['Give the energy blast an orange glow. Hold your fire.',['select.blast','color.amber']],
  ['Give every one of those blips a purple guided missile.',['lock.all','select.missile','color.violet','fire.missile']],
  ['Pry this creature open so I can see its heart.',['fire.echo'],null,{phase:'pursuit',rival:'vesper',targets:['contact1']}],
  ['Catch that incoming orb for me.',['shield'],null,{phase:'pursuit',rival:'vesper',incoming:true,targets:['contact1']}],
];
// A model may return the actual contact ID or the reference grounded in the
// utterance snapshot. Compare the controls after resolving those references.
function grounded(steps,state){
  let referent=state.selected;
  return steps.map(step=>{
    const [verb,arg]=step.split('.');
    if(verb!=='lock'&&verb!=='follow')return step;
    const target=arg==='last_rival_speaker'?(state.lastSpeaker??arg):arg==='selected'?(referent??arg):arg;
    referent=target;return verb+'.'+target;
  });
}
const rows=await Promise.all(cases.map(async([text,expected,feedback,extra])=>{
  const start=performance.now();
  const res=await fetch(origin+'/api/voice/intent',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({text,state:{...state,...extra}})});
  const body=await res.json();const steps=(body.actions??[]).map(a=>a.verb+(a.arg?'.'+a.arg:''));
  const ms=Math.round(performance.now()-start);
  const context={...state,...extra};
  return {text,status:res.status,steps,feedback:body.feedback,ms,pass:res.ok&&JSON.stringify(grounded(steps,context))===JSON.stringify(grounded(expected,context))&&(!feedback||body.feedback===feedback)};
}));
console.table(rows.map(({text,status,steps,feedback,ms,pass})=>({text,status,steps:steps.join(' / '),feedback,ms,pass})));
if(process.argv[3]){await mkdir(process.argv[3],{recursive:true});await writeFile(process.argv[3]+'/intent.json',JSON.stringify({origin,rows},null,2));}
assert(rows.every(row=>row.pass),'Some intent checks failed');


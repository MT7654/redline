import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {Game} from '../src/game.ts';
const rows=[];
function test(name,fn){try{fn();rows.push({name,pass:true})}catch(e){rows.push({name,pass:false,error:e.message});process.exitCode=1}}
function cmd(g,verb,arg,id=crypto.randomUUID(),ctx=g.snapshot()){return g.commands([{verb,arg}],id,ctx)}
function time(g,secs){for(let i=0;i<Math.ceil(secs*60);i++)g.tick(1/60);}
function active(){const g=new Game();cmd(g,'launch');time(g,2);return g;}
function split(){const g=active();cmd(g,'lock','comet');cmd(g,'fire','pulse');time(g,2.2);assert.equal(g.phase,'split');return g;}
test('No lock, unknown input and compound failure preserve score',()=>{
  const g=active();assert.equal(cmd(g,'fire','pulse').ok,false);assert.equal(cmd(g,'banana').ok,false);
  const result=g.commands([{verb:'lock',arg:'last_rival_speaker'},{verb:'fire',arg:'pulse'}],'compound',g.snapshot());
  assert.equal(result.results.length,1);assert.equal(g.tags,0);assert.equal(g.pulseReady,0);
});
test('Launch accepts ordered boost and lock while doors are opening',()=>{
  const g=new Game();assert.equal(g.commands([{verb:'launch'},{verb:'speed',arg:'boost'},{verb:'lock',arg:'comet'}],'ordered',g.snapshot()).ok,true);
  assert.equal(g.speed,'boost');assert.equal(g.selected,'comet');assert.equal(g.following,null);
});
test('Last speaker is resolved at utterance time',()=>{
  const g=active();g.lastSpeaker='comet';const ctx=g.snapshot();g.lastSpeaker=null;
  assert.equal(cmd(g,'lock','last_rival_speaker','relative',ctx).ok,true);assert.equal(g.selected,'comet');
});
test('Duplicate delivery and cooldown apply one shot and one tag',()=>{
  const g=active(),events=[];g.onEvent=(e)=>events.push(e);cmd(g,'lock','comet');const ctx=g.snapshot();
  const first=cmd(g,'fire','pulse','same',ctx);assert.deepEqual(cmd(g,'fire','pulse','same',ctx),first);
  assert.equal(cmd(g,'fire','pulse').ok,false);time(g,.5);
  assert.equal(g.tags,1);assert.equal(events.filter(e=>e==='pulse').length,1);assert.equal(events.filter(e=>e==='hit').length,1);
});
test('Decoy pops for zero; unresolved real target gives zero too',()=>{
  const g=split();cmd(g,'lock','comet');cmd(g,'lock','next');assert.equal(g.selected,'decoy1');
  cmd(g,'fire','pulse');time(g,2.1);assert.deepEqual(g.targets,['comet','decoy2']);assert.equal(g.tags,1);
  cmd(g,'lock','comet');cmd(g,'fire','pulse');time(g,.5);assert.equal(g.tags,1);
});
test('Echo selects only when reveal arrives; expiry and repeat recover',()=>{
  const g=split();cmd(g,'select','echo');assert.equal(g.selected,null);assert.equal(g.echoReady,0);
  cmd(g,'fire');assert.equal(cmd(g,'fire','echo').ok,false);time(g,.4);assert.equal(g.selected,null);
  time(g,.4);assert.equal(g.selected,'comet');assert.ok(g.exposedUntil>g.clock);
  time(g,8.1);cmd(g,'fire','pulse');time(g,2.1);assert.equal(g.tags,1);
  cmd(g,'fire','echo');time(g,.7);cmd(g,'fire','pulse');time(g,2.7);assert.equal(g.phase,'won');
});
test('Early shield misses; correctly timed shield absorbs one impact',()=>{
  const g=active();time(g,14.6);cmd(g,'shield');assert.equal(cmd(g,'shield').ok,false);time(g,4.2);assert.equal(g.hull,2);
  while(g.elapsed<37.3)g.tick(1/60);cmd(g,'shield');time(g,2);assert.equal(g.shieldSaves,1);assert.equal(g.hull,2);
});
test('Three unshielded hits lose round; restart clears stale callbacks and all state',()=>{
  const g=split(),ctx=g.snapshot();time(g,62);assert.equal(g.phase,'lost');assert.equal(g.hull,0);
  assert.equal(cmd(g,'restart').ok,true);assert.equal(g.phase,'hangar');assert.deepEqual(g.targets,['comet']);
  for(const key of ['clock','elapsed','pulseReady','echoReady','shieldReady','tags','shieldSaves'])assert.equal(g[key],0,key);
  assert.equal(g.selected,null);assert.equal(g.following,null);assert.equal(g.lastSpeaker,null);assert.equal(g.hull,3);
  assert.equal(cmd(g,'launch',undefined,'old',ctx).ok,false);
});
test('Pausing preserves clock, cooldowns and deadlines; voice resume restores simulation',()=>{
  const g=active();cmd(g,'shield');cmd(g,'pause');const clock=g.clock;time(g,5);assert.equal(g.clock,clock);
  assert.equal(cmd(g,'fire','pulse').ok,false);cmd(g,'resume');time(g,.5);assert.ok(g.clock>clock);
});
test('90 active seconds times out with hull remaining',()=>{
  const g=active();for(let i=0;i<5600&&g.phase!=='lost';i++){if(g.warning&&g.nextImpact-g.elapsed<2&&g.shieldUntil<=g.clock)cmd(g,'shield');g.tick(1/60);}
  assert.equal(g.phase,'lost');assert.equal(g.hull,3);assert.ok(g.elapsed>=90);assert.equal(cmd(g,'restart').ok,true);
});
test('Group lock includes only visible contacts and keeps pursuit independent',()=>{
  const g=active();
  assert.equal(cmd(g,'lock','all').ok,true);
  assert.deepEqual(g.locked,['comet']);assert.equal(g.selected,'comet');assert.equal(g.following,null);
  cmd(g,'fire','pulse');time(g,.5);assert.equal(g.phase,'split');
  assert.deepEqual(g.locked,[]);assert.equal(g.selected,null);
  cmd(g,'lock','comet');cmd(g,'lock','next');assert.equal(g.selected,'decoy1');
  const ctx=g.snapshot();
  const plan=[{verb:'lock',arg:'all'},{verb:'follow',arg:'selected'}];
  assert.equal(g.commands(plan,'group-pursuit',ctx).ok,true);
  assert.deepEqual(g.locked,['comet','decoy1','decoy2']);
  assert.equal(g.selected,'decoy1');assert.equal(g.following,'decoy1');
  time(g,2);cmd(g,'fire','pulse');time(g,.5);
  assert.equal(g.tags,1);assert.deepEqual(g.locked,['comet','decoy2']);assert.equal(g.selected,'comet');
});
test('Echo collapses group lock and a voiced replay clears all brackets',()=>{
  const g=split();cmd(g,'lock','all');assert.equal(g.locked.length,3);
  cmd(g,'fire','echo');time(g,.7);assert.deepEqual(g.locked,['comet']);
  cmd(g,'lock','all');assert.deepEqual(g.locked,['comet']);
  cmd(g,'fire','pulse');time(g,2.7);assert.equal(g.phase,'won');cmd(g,'restart');
  assert.deepEqual(g.locked,[]);assert.equal(g.selected,null);assert.equal(g.following,null);
});
test('Compound Echo then Pulse queues one shot on the returning reveal',()=>{
  const g=split(),events=[];g.onEvent=e=>events.push(e);
  const plan=[{verb:'fire',arg:'echo'},{verb:'fire',arg:'pulse'}],ctx=g.snapshot();
  const ack=g.commands(plan,'scan-shoot',ctx);assert.equal(ack.ok,true);
  assert.match(ack.results[1].message,/queued/i);assert.equal(g.tags,1);
  assert.deepEqual(g.commands(plan,'scan-shoot',ctx),ack);
  time(g,.5);assert.deepEqual(events,['echo']);
  time(g,.2);assert.deepEqual(events,['echo','reveal','pulse','queued-pulse']);
  time(g,.4);assert.equal(g.tags,2);assert.equal(g.phase,'ending');
});
test('Compound follow contact two then lock it resolves to the followed contact',()=>{
  const g=split();cmd(g,'lock','comet');
  const result=g.commands([{verb:'follow',arg:'contact2'},{verb:'lock',arg:'selected'}],'follow-and-lock',g.snapshot());
  assert.equal(result.ok,true);assert.equal(g.following,'decoy1');assert.equal(g.selected,'decoy1');
  assert.deepEqual(g.locked,['decoy1']);assert.deepEqual(g.snapshot().lastControl,{verb:'lock',arg:'selected'});
});
const evidence=process.argv[2]??'evidence/recovery';
await mkdir(evidence,{recursive:true});
await writeFile(evidence+'/state.json',JSON.stringify(rows,null,2));console.log(rows);

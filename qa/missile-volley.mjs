import assert from 'node:assert/strict';
import {Game} from '../src/game.ts';

const game=new Game(),events=[];
game.onEvent=(event,target)=>events.push({event,target});
const cmd=(verb,arg,id=crypto.randomUUID())=>game.commands([{verb,arg}],id,game.snapshot());
const advance=seconds=>{for(let i=0;i<Math.ceil(seconds*60);i++)game.tick(1/60)};
cmd('launch');advance(2);cmd('lock','all');cmd('fire','pulse');advance(7);
assert.equal(game.phase,'split');
cmd('lock','all');assert.equal(game.locked.length,3);
const pre=game.health,request=crypto.randomUUID(),context=game.snapshot();
const launch=cmd('fire','missile',request);assert(launch.ok);
game.commands([{verb:'fire',arg:'missile'}],request,context);
assert.deepEqual(events.filter(e=>e.event==='missile').map(e=>e.target).sort(),['comet','decoy1','decoy2']);
assert(!cmd('fire','missile').ok);
cmd('lock','contact2');advance(.8);
assert.deepEqual(game.targets,['comet']);assert.equal(game.health,pre-1);
assert.equal(events.filter(e=>e.event==='miss').length,2);
console.log('Verified three distinct launch targets, two decoy impacts, one hull hit, one recharge and no duplicate volley.');

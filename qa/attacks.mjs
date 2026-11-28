import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';
import { browser } from './browser.mjs';

const output = process.argv[2] || 'evidence/flight-attacks';
const server = await createServer({configFile:false, optimizeDeps:{noDiscovery:true,include:[]},
  server:{middlewareMode:true,watch:null},appType:'custom'});
const rows = [];
const fixtures = [
  { weapon:'pulse', select:'Select the pulse ray', fire:'Fire a pulse ray' },
  { weapon:'missile', select:'Select a missile', fire:'Fire a missile' },
  { weapon:'blast', select:'Select the energy blast', fire:'Shoot an energy blast' },
];

function run(name, check) {
  try { const measured=check(); rows.push({name, pass:true, measured}); }
  catch (error) { rows.push({name, pass:false, error:error.message}); process.exitCode=1; }
}
function clock(game, seconds) {
  for (let frame=0; frame<Math.ceil(seconds*60); frame++) game.tick(1/60);
}
function send(game, verb, arg, id=crypto.randomUUID(), context=game.snapshot()) {
  return game.commands([{verb,arg}],id,context);
}

try {
  const { Game } = await server.ssrLoadModule('/src/game.ts');
  const { quickPilotActions } = await server.ssrLoadModule('/src/intent.ts');
  const { parseSpokenControls } = await server.ssrLoadModule('/src/dev-input.ts');
  const fly = () => {
    const game = new Game();
    assert.equal(send(game,'launch').ok,true);
    clock(game,2);
    return game;
  };
  const split = () => {
    const game = fly();
    assert.equal(send(game,'lock','comet').ok,true);
    assert.equal(send(game,'fire','pulse').ok,true);
    clock(game,3);
    assert.equal(game.phase,'split');
    return game;
  };

  for (const {weapon,select,fire} of fixtures) {
    run(weapon+' spoken fire and selection resolve through production and typed parsers',()=>{
      for (const parse of [quickPilotActions,parseSpokenControls]) {
        assert.deepEqual(parse(fire),[{verb:'fire',arg:weapon}],fire);
        assert.deepEqual(parse(select),[{verb:'select',arg:weapon}],select);
      }
      assert.ok(!quickPilotActions('Do not '+fire.toLowerCase()).some(a=>a.verb==='fire'));
    });
    run(weapon+' selection, aimed impact, cooldown and delivery deduplication',()=>{
      const game=fly(),events=[];
      game.onEvent=(event,target)=>events.push({event,target});
      assert.equal(send(game,'fire',weapon).ok,false,'No lock');
      assert.equal(game.tags,0);
      assert.equal(send(game,'select',weapon).ok,true);
      assert.equal(game.snapshot().weapon,weapon);
      assert.equal(game.tags,0,'Selection must leave score alone');
      assert.equal(send(game,'lock','comet').ok,true);
      const context=game.snapshot();
      const result=send(game,'fire',undefined,'same-shot',context);
      assert.equal(result.ok,true);
      assert.deepEqual(send(game,'fire',undefined,'same-shot',context),result);
      assert.equal(send(game,'fire',weapon).ok,false,'Immediate repeat');
      clock(game,2);
      assert.equal(game.tags,weapon==='blast'?2:1);
      assert.equal(game.phase,'split');
      assert.equal(events.filter(e=>e.event===weapon).length,1,'One launch event');
      assert.equal(events.filter(e=>e.event==='hit'&&e.target==='comet').length,1,'One scored impact');
    });
    run(weapon+' can clear a decoy and needs Echo to finish the real contact',()=>{
      const game=split();
      assert.equal(send(game,'lock','contact2').ok,true);
      assert.equal(send(game,'fire',weapon).ok,true);
      clock(game,6);
      assert.equal(game.tags,1);
      assert.deepEqual(game.targets,['comet','decoy2']);
      assert.equal(send(game,'lock','comet').ok,true);
      assert.equal(send(game,'fire',weapon).ok,true);
      clock(game,6);
      assert.equal(game.tags,1);
      assert.equal(send(game,'fire','echo').ok,true);
      clock(game,.8);
      assert.equal(game.snapshot().exposed,true);
      assert.deepEqual(game.locked,['comet']);
      assert.equal(send(game,'fire',weapon).ok,true);
      clock(game,4);
      assert.equal(game.tags,weapon==='blast'?3:2);
      assert.equal(game.rival.id,weapon==='blast'?'cinderwing':'comet');
      clock(game,151);
      assert.equal(game.phase,'lost');
      const previousRound=game.snapshot();
      assert.equal(send(game,'fire',weapon).ok,false);
      assert.equal(send(game,'restart').ok,true);
      assert.equal(game.phase,'launch');
      assert.equal(game.weapon,'pulse');
      assert.equal(game.tags,0);
      assert.equal(send(game,'fire',weapon,'late-shot',previousRound).ok,false);
    });
    run(weapon+' queued by a compound Echo returns once and locks the game target',()=>{
      const game=split(),events=[];
      clock(game,3); // Fire during a steady path so this check isolates queue ordering.
      game.onEvent=(event,target)=>events.push({event,target,time:game.clock});
      const orders=[{verb:'fire',arg:'echo'},{verb:'fire',arg:weapon}];
      const context=game.snapshot(), accepted=game.commands(orders,'reveal-shot',context);
      assert.equal(accepted.ok,true);
      assert.deepEqual(game.commands(orders,'reveal-shot',context),accepted);
      assert.deepEqual(events.map(e=>e.event),['echo']);
      clock(game,3.6);
      assert.equal(game.tags,weapon==='blast'?3:2);
      const shot=events.filter(e=>e.event===weapon);
      assert.equal(shot.length,1);
      assert.equal(shot[0].target,'comet');
      assert.ok(shot[0].time>=events.find(e=>e.event==='reveal').time);
      const impact=events.find(e=>e.event==='hit');
      assert.equal(impact.target,'comet');
      return {flightMs:Math.round((impact.time-shot[0].time)*1000)};
    });
  }
  run('Spoken colored attacks select the named equipment, set its color and fire once',()=>{
    const samples=[
      ['Fire a violet missile','missile','violet'],['Shoot an orange energy blast','blast','amber'],
      ['Fire a blue pulse ray','pulse','cyan'],['Shoot a purple energy blast','blast','violet'],
      ['Fire an amber missile','missile','amber'],['Fire a cyan pulse ray','pulse','cyan'],
    ];
    for(const [phrase,weapon,color] of samples){
      const expected=[{verb:'select',arg:weapon},{verb:'color',arg:color},{verb:'fire',arg:weapon}];
      for(const parse of [quickPilotActions,parseSpokenControls])assert.deepEqual(parse(phrase),expected,phrase);
      assert.ok(!quickPilotActions('Do not '+phrase.toLowerCase()).some(a=>a.verb==='fire'));
    }
  });
  run('Each projector remembers its own hue and fires using the selected color',()=>{
    const game=new Game();
    assert.deepEqual(game.snapshot().colors,{pulse:'cyan',missile:'amber',blast:'violet'});
    assert.equal(send(game,'select','missile').ok,true);
    assert.equal(send(game,'color','violet').ok,true);
    assert.equal(send(game,'select','blast').ok,true);
    assert.equal(send(game,'color','amber').ok,true);
    assert.deepEqual(game.snapshot().colors,{pulse:'cyan',missile:'violet',blast:'amber'});
    assert.equal(send(game,'fire','missile').ok,false);
    assert.equal(send(game,'launch').ok,true);clock(game,2);
    assert.equal(send(game,'lock','comet').ok,true);
    const shots=[];
    game.onEvent=e=>{if(fixtures.some(f=>f.weapon===e))shots.push([e,game.colors[e]])};
    assert.equal(send(game,'select','missile').ok,true);
    assert.equal(send(game,'fire').ok,true);
    assert.deepEqual(shots,[['missile','violet']]);
    const before=game.snapshot().colors;
    assert.equal(send(game,'color','ultraviolet').ok,false);
    assert.deepEqual(game.snapshot().colors,before);
    assert.equal(send(game,'select','echo').ok,true);
    assert.equal(send(game,'color','cyan').ok,false);
    assert.deepEqual(game.snapshot().colors,before);
    clock(game,6);
    assert.equal(send(game,'fire','echo').ok,true);clock(game,.8);
    assert.equal(send(game,'fire','blast').ok,true);clock(game,4);
    assert.equal(game.rival.id,'cinderwing');
    clock(game,151);
    assert.equal(send(game,'restart').ok,true);
    assert.equal(game.phase,'launch');
    assert.deepEqual(game.snapshot().colors,{pulse:'cyan',missile:'violet',blast:'amber'});
  });
  run('Switching loadout cannot bypass the shared attack cooldown or change an airborne shot',()=>{
    const game=fly(),events=[];
    game.onEvent=(event,target)=>events.push({event,target});
    send(game,'lock','comet');assert.equal(send(game,'fire','missile').ok,true);
    for(const other of ['blast','pulse']){
      assert.equal(send(game,'select',other).ok,true);
      assert.equal(send(game,'fire').ok,false);
    }
    clock(game,.8);
    assert.equal(game.tags,1);
    assert.deepEqual(events.filter(e=>['pulse','missile','blast'].includes(e.event)).map(e=>e.event),['missile']);
  });
  run('Unsupported equipment, targets and launches outside the arena leave score unchanged',()=>{
    const game=new Game();
    for(const {weapon} of fixtures)assert.equal(send(game,'fire',weapon).ok,false);
    send(game,'launch');clock(game,2);
    assert.equal(send(game,'select','unknown').ok,false);
    assert.equal(send(game,'fire','unknown').ok,false);
    assert.equal(send(game,'lock','contact99').ok,false);
    assert.equal(game.tags,0);
    assert.equal(game.phase,'pursuit');
  });
} finally {
  await server.close();
  await mkdir(output,{recursive:true});
  if(process.argv[3]){
    const page=await browser(process.argv[3]);
    try{
      const states=await page.evaluate(`(async()=>{
        const wait=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
        for(let i=0;i<400&&!window.redline?.sceneReady;i++)await wait();
        const control=id=>document.getElementById(id);
        window.attackCaptions=[];
        addEventListener('redline-copilot',({detail:c})=>{
          if(c.event==='start')window.attackCaptions.push({id:c.id,text:c.text,caption:control('copilot').textContent});
        });
        control('dev-toggle').click();
        for(let i=0;i<300&&!performance.getEntriesByType('resource').some(r=>r.name.endsWith('/audio/vector.mp3'));i++)await wait();
        await new Promise(done=>setTimeout(done,600));
        control('dev-toggle').click();
        control('settings-btn').click();
        if(control('settings').hidden)throw Error('Flight settings unavailable');
        const select=async(id,value)=>{
          const field=control(id);if(field.disabled)throw Error(id+' is disabled');
          field.value=value;field.dispatchEvent(new Event('change',{bubbles:true}));
          await wait();
        };
        const states=[];
        const observe=()=>states.push({weapon:window.redline.snapshot().weapon,colors:window.redline.snapshot().colors,
          picker:control('color-picker').value,disabled:control('color-picker').disabled,hud:control('tint').textContent});
        await select('loadout-picker','missile');await select('color-picker','violet');observe();
        await select('loadout-picker','blast');await select('color-picker','amber');observe();
        await select('loadout-picker','echo');observe();
        await select('loadout-picker','missile');observe();
        return states;
      })()`);
      assert.deepEqual(states.map(s=>s.hud),['VIOLET','AMBER','SCAN','VIOLET']);
      assert.deepEqual(states.map(s=>s.disabled),[false,false,true,false]);
      assert.equal(states.at(-1).colors.missile,'violet');
      assert.equal(states.at(-1).colors.blast,'amber');
      assert.equal(states.at(-1).picker,'violet');
      const captions=await page.evaluate('window.attackCaptions');
      for(const color of ['violet','amber']){
        const cue=captions.find(c=>c.id===color);
        assert.ok(cue?.caption?.includes(cue.text)&&cue.text.length>0,'Visible caption for '+color);
      }
      await page.screenshot(path.join(output,'loadout.png'));
      rows.push({name:'Real browser loadout and color settings persist across equipment changes',pass:true,states,captions});
    }catch(error){rows.push({name:'Real browser loadout',pass:false,error:error.message});process.exitCode=1;}
    finally{await page.close();}
  }
  await writeFile(path.join(output,'attacks.json'),JSON.stringify(rows,null,2));
  console.log(rows);
}

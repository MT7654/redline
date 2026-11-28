import {browser} from './browser.mjs';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';

const out='evidence/attacks';
await mkdir(out,{recursive:true});
const b=await browser(process.argv[2]||'http://127.0.0.1:5177');
const report=[];
async function waitFor(expr,timeout=25000){
  const start=Date.now();
  while(Date.now()-start<timeout){if(await b.evaluate(expr))return;await delay(70);}
  throw Error('Timed out '+expr+' | '+JSON.stringify(await b.evaluate("({status:document.querySelector('#status')?.textContent,snap:window.redline?.snapshot(),study:window.study,alert:document.querySelector('#alert')?.textContent})")));
}
async function command(text){
  await b.evaluate(`(()=>{const form=document.querySelector('#command');if(form.hidden)document.querySelector('#dev-toggle').click();document.querySelector('#pilot-input').value=${JSON.stringify(text)};form.requestSubmit();if(!form.hidden)document.querySelector('#dev-toggle').click()})()`);
}
function holdSelectedFrames(kind,flight,contact){
  const cfg=window.study={events:[],queue:[],held:false,label:''};
  let offset=0,heldAt=0;
  const native=window.requestAnimationFrame.bind(window);
  window.addEventListener('redline-event',({detail})=>{
    cfg.events.push(detail);
    if(detail.event===kind)cfg.queue.push({at:detail.clock+flight,label:'flight'});
    if(detail.event==='hit')cfg.queue.push({at:detail.clock+contact,label:'impact'});
  });
  window.requestAnimationFrame=fn=>{
    if(fn.name!=='frame')return native(fn);
    const step=t=>{
      if(cfg.held){native(step);return;}
      if(heldAt){offset+=Math.max(0,t-heldAt-16.667);heldAt=0;}
      fn(t-offset);
      const mark=cfg.queue[0];
      if(mark&&window.redline.snapshot().clock>=mark.at){
        cfg.frame=window.redline.snapshot();cfg.queue.shift();cfg.label=mark.label;cfg.held=true;heldAt=t;
      }
    };
    return native(step);
  };
}
try{
  for(const [key,phrase,flight,contact] of [['blast','Fire energy blast',.34,.18],['missile','Fire missile',.32,.16],['pulse','Fire pulse ray',.055,.13]]){
    if(report.length){const loaded=once(b.c,'Page.loadEventFired');await b.c.call('Page.reload',{});await loaded;}
    await waitFor('window.redline?.sceneReady');
    await b.evaluate('('+holdSelectedFrames.toString()+')('+[JSON.stringify(key),flight,contact].join(',')+')');
    await command('Blast off');await waitFor("redline.snapshot().phase==='pursuit'");
    await command('Chase Comet');await waitFor("redline.snapshot().following==='comet'");
    await command('Lock onto Comet');await waitFor("redline.snapshot().selected==='comet'");
    await delay(360);await command(phrase);
    for(const label of ['flight','impact']){
      await waitFor("window.study?.held && window.study.label==="+JSON.stringify(label),8000);
      await b.screenshot(out+'/'+key+'-'+label+'.png');
      report.push({kind:key,frame:label,snapshot:await b.evaluate("window.study.frame"),events:await b.evaluate("window.study.events")});
      await b.evaluate("window.study.held=false");
    }
    console.log(key+' flight and impact captured');
  }
  await writeFile(out+'/frames.json',JSON.stringify({method:'Typed commands through the actual game development input. Chrome held each requested frame after drawing the game.',gpu:b.info,errors:b.errors,frames:report},null,2));
}finally{await b.close()}

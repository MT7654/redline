import {browser} from './browser.mjs';
import {cpus} from 'node:os';
import {mkdir,writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
const url=process.argv[2]||'http://127.0.0.1:4188';
const directory=process.argv[3]||'evidence/performance';
await mkdir(directory,{recursive:true});
for(const tier of ['standard','low']){
  const b=await browser(url);
  try{
    for(let poll=0;poll<100;poll++){
      if(await b.evaluate("window.redline && (!('sceneReady' in window.redline)||window.redline.sceneReady)"))break;
      await delay(150);
    }
    if(!await b.evaluate("window.redline && (!('sceneReady' in window.redline)||window.redline.sceneReady)"))throw Error('Arena has not rendered');
    if(tier==='low')await b.evaluate("document.querySelector('#quality').click()");
    await b.evaluate("document.querySelector('#dev-toggle').click()");
    for(const phrase of ['Blast off','Full boost','Chase Comet','Lock onto Comet','Fire Pulse']){
      await b.evaluate("document.querySelector('#pilot-input').value="+JSON.stringify(phrase)+";document.querySelector('#command').requestSubmit()");
      await delay(500);
    }
    await b.evaluate("document.querySelector('#dev-toggle').click()");
    await delay(4500);
    await b.evaluate("window.qaTimes=[]");
    await delay(15000);
    const metrics=await b.evaluate(`(()=>{
      const times=[...window.qaTimes].sort((a,b)=>a-b),sum=times.reduce((a,b)=>a+b,0);
      const nav=performance.getEntriesByType('navigation')[0];
      return {frames:times.length,sampleMs:sum,avgFps:1000*times.length/sum,p50ms:times[Math.floor(times.length*.5)],p95ms:times[Math.floor(times.length*.95)],p99ms:times[Math.floor(times.length*.99)],longestMs:times.at(-1),framesOver50ms:times.filter(x=>x>50).length,coldLoadMs:nav.loadEventEnd,phase:window.redline.snapshot().phase,clientWidth:innerWidth,clientHeight:innerHeight,renderWidth:document.querySelector('#arena').width,renderHeight:document.querySelector('#arena').height};
    })()`);
    const report={url,tier,...b.info,cpu:cpus()[0]?.model,...metrics,errors:b.errors};
    await writeFile(directory+'/'+tier+'.json',JSON.stringify(report,null,2));console.log(report);
  }finally{await b.close();}
}

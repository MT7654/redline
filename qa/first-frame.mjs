import {browser} from './browser.mjs';
import {setTimeout as delay} from 'node:timers/promises';
const b=await browser(process.argv[2]);
try{
  for(let i=0;i<150&&!await b.evaluate('window.redline?.sceneReady');i++)await delay(150);
  if(!await b.evaluate('window.redline?.sceneReady'))throw Error('Scene initialization timed out');
  const ready=await b.evaluate('performance.now()');
  await b.evaluate("document.querySelector('#dev-toggle').click()");
  await delay(650);
  const timings=await b.evaluate(`new Promise(resolve=>{
    window.addEventListener('redline-event',e=>{if(e.detail.event==='launch'){
      const start=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(Math.round(performance.now()-start))));
    }});
    document.querySelector('#pilot-input').value='Blast off';document.querySelector('#command').requestSubmit();
  })`);
  console.log(JSON.stringify({url:process.argv[2],sceneReadyMs:Math.round(ready),launchThroughTwoFramesMs:timings,errors:b.errors}));
}finally{await b.close()}


import {browser} from './browser.mjs';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
const origin=process.argv[2],folder=process.argv[3];const b=await browser(origin,{voice:true});
const wait=async expr=>{for(let i=0;i<100;i++){if(await b.evaluate(expr))return;await delay(300)}throw Error('Timed out: '+expr)};
const speak=async name=>{const wav=await readFile(join(tmpdir(),'redline-pilot-audio',name+'.wav'));
  await b.evaluate('qaSpeak('+JSON.stringify(wav.toString('base64'))+')')};
try{
  await wait('window.redline?.sceneReady');
  await b.evaluate("window.transitions=[];window.addEventListener('redline-voice',e=>transitions.push(e.detail.state));document.querySelector('#listen').click()");
  await wait("transitions.at(-1)==='live'");await speak('release');await wait("redline.snapshot().phase==='pursuit'");
  await b.evaluate("const t=qaMicDestination.stream.getAudioTracks()[0];t.stop();t.dispatchEvent(new Event('ended'))");
  await wait("transitions.at(-1)==='offline'&&redline.snapshot().paused");
  const at=await b.evaluate('redline.snapshot().clock');await delay(600);assert.equal(await b.evaluate('redline.snapshot().clock'),at);
  await b.evaluate("document.querySelector('#reconnect').click()");await wait("transitions.at(-1)==='live'&&!redline.snapshot().paused");
  await speak('accelerate');await wait("redline.snapshot().speed==='boost'");
  assert.equal(b.errors.length,0);
  const evidence={origin,trackEnded:'Test ended virtual audio track and dispatched its ended event',pausedClock:at,clockAfterReconnect:await b.evaluate('redline.snapshot().clock'),
    states:await b.evaluate('transitions'),spokenCommandAfterReconnect:'Full boost',result:'boost',browserErrors:b.errors};
  await mkdir(folder,{recursive:true});await writeFile(join(folder,'reconnect.json'),JSON.stringify(evidence,null,2));console.log(JSON.stringify(evidence));
}finally{await b.close()}


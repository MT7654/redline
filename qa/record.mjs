import {mkdtemp,writeFile,mkdir,realpath,rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const ffmpeg=require('ffmpeg-static');

export async function record(b, output) {
  const folder=await mkdtemp(path.join(tmpdir(),'redline-capture-'));
  const frames=[];
  const started=Date.now()/1000;
  const audio=await b.evaluate(`(async()=>{
    const game=window.redline?.captureStream;
    if(!game?.getAudioTracks?.().length)return false;
    const ac=new AudioContext();await ac.resume();
    const mix=ac.createMediaStreamDestination();
    ac.createMediaStreamSource(game).connect(mix);
    if(window.qaMicDestination) {
      const mic=ac.createMediaStreamSource(window.qaMicDestination.stream);
      mic.connect(mix);
    }
    const r=new MediaRecorder(mix.stream,{mimeType:'audio/webm;codecs=opus',audioBitsPerSecond:128000});
    const chunks=[];r.ondataavailable=e=>chunks.push(e.data);r.start(500);
    window.qaStopAudio=()=>new Promise(resolve=>{r.onstop=async()=>{
      const bytes=new Uint8Array(await new Blob(chunks).arrayBuffer());
      let data='';for(let i=0;i<bytes.length;i+=8192)data+=String.fromCharCode(...bytes.subarray(i,i+8192));
      resolve(btoa(data));ac.close();};r.stop();});
    return true;
  })()`);
  if(!audio)throw new Error('Game has no capture audio track');
  const writes=[];
  const onFrame=({sessionId,data,metadata})=>{
    const name='frame-'+String(frames.length).padStart(6,'0')+'.jpg';
    frames.push({name,time:metadata.timestamp});
    writes.push(writeFile(path.join(folder,name),Buffer.from(data,'base64')));
    b.c.call('Page.screencastFrameAck',{sessionId}).catch(()=>{});
  };
  b.c.on('Page.screencastFrame',onFrame);
  await b.c.call('Page.startScreencast',{format:'jpeg',quality:82,maxWidth:1280,maxHeight:720,everyNthFrame:2});
  return async()=>{
    const end=Date.now()/1000;
    await b.c.call('Page.stopScreencast'); b.c.off('Page.screencastFrame',onFrame);
    await Promise.all(writes);
    if(!frames.length)throw new Error('No compositor frames');
    // Concurrent PNG grabs can deliver screencast frames out of timestamp order.
    frames.sort((a,b)=>a.time-b.time);
    const encoded=await b.evaluate('window.qaStopAudio()');
    await writeFile(path.join(folder,'game.webm'), Buffer.from(encoded,'base64'));
    const manifest=['ffconcat version 1.0'];
    for(let i=0;i<frames.length;i++) {
      const duration=Math.min(end,frames[i+1]?.time??end)-Math.max(started,i===0?started:frames[i].time);
      if(duration>0)manifest.push('file '+frames[i].name,'option framerate 1000','duration '+duration.toFixed(6));
    }
    manifest.push('file '+frames.at(-1).name,'option framerate 1000');
    await writeFile(path.join(folder,'frames.ffconcat'),manifest.join('\n')+'\n');
    await mkdir(path.dirname(output),{recursive:true});
    const result=spawnSync(ffmpeg,['-hide_banner','-loglevel','error','-y','-f','concat','-safe','0',
      '-i','frames.ffconcat','-i','game.webm','-map','0:v','-map','1:a','-vf','fps=30,format=yuv420p',
      '-c:v','libx264','-crf','21','-preset','veryfast','-c:a','aac','-b:a','128k','-movflags','+faststart',
      path.resolve(output)],{cwd:folder,windowsHide:true,encoding:'utf8'});
    if(result.status!==0)throw new Error(result.stderr.slice(-1000));
    const resolved=await realpath(folder),temp=await realpath(tmpdir());
    if(path.dirname(resolved)===temp && path.basename(resolved).startsWith('redline-capture-')){
      await rm(resolved,{recursive:true,force:true,maxRetries:2});
    }
    return {frames:frames.length,seconds:end-started,audio:'live game mix; synthetic pilot included when enabled'};
  };
}

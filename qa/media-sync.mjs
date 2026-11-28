// Verify the recorded pilot audio against its original mic waveform at several points.
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
const ffmpeg=createRequire(import.meta.url)('ffmpeg-static'),rate=2400,dir=process.argv[2];
const report=JSON.parse(await readFile(path.join(dir,'report.json'),'utf8'));
function signal(file,preFilter=''){
  const p=spawnSync(ffmpeg,['-v','error','-i',file,'-vn','-af',preFilter+'highpass=f=140,lowpass=f=1000','-ac','1','-ar',String(rate),'-f','f32le','pipe:1'],{windowsHide:true,maxBuffer:4000000});
  if(p.status!==0)throw Error('Audio decoding failed');return new Float32Array(Uint8Array.from(p.stdout).buffer);
}
const recorded=signal(path.join(dir,'uncut-round.mp4')),rows=[],copilotSamples=[],rivalSamples=[];
function correlate(reference,expectedStart,track=recorded){
  const width=Math.round(rate*.22);
  let bestEnergy=0,offset=0;
  for(let i=0;i+width<reference.length;i+=40){
    let energy=0;for(let j=0;j<width;j++)energy+=reference[i+j]**2;
    if(energy>bestEnergy){bestEnergy=energy;offset=i;}
  }
  const expected=expectedStart+offset;
  let peak=-1,match=0;
  const left=Math.max(0,expected-rate),right=Math.min(track.length-width,expected+rate);
  for(let i=left;i<right;i++){
    let dot=0,energy=0;
    for(let j=0;j<width;j++){dot+=reference[offset+j]*track[i+j];energy+=track[i+j]**2;}
    const correlation=dot/Math.sqrt(energy*bestEnergy);
    if(correlation>peak){peak=correlation;match=i;}
  }
  return {clockOffsetMs:Math.round((match-expected)*1000/rate),waveformCorrelation:+peak.toFixed(3)};
}
for(const cue of report.events.filter(e=>e.fixture)){
  const reference=signal(path.join(tmpdir(),'redline-pilot-audio',cue.fixture+'.wav'));
  const expectedStart=cue.timing?.startedAt===undefined
    ?Math.round((cue.audioEndedAt-report.recordStartAt)*rate/1000)-reference.length
    :Math.round((cue.timing.startedAt-report.recordStartAt)*rate/1000);
  rows.push({fixture:cue.fixture,...correlate(reference,expectedStart)});
}
if(report.copilotAudio?.length){
  const index=JSON.parse(await readFile('src/copilot-clips.json','utf8'));
  const atlas=signal('public/audio/vector.mp3');
  const endOfRecording=report.recordStartAt+recorded.length*1000/rate;
  for(const cue of report.copilotAudio.filter(c=>c.event==='start'&&c.t>report.recordStartAt&&c.t<endOfRecording-250)){
    const clip=index[cue.id];if(!clip)continue;
    const end=report.copilotAudio.find(c=>c.id===cue.id&&c.t>cue.t&&c.event!=='start');
    const length=Math.min(clip.duration,end?(end.t-cue.t)/1000:clip.duration,(endOfRecording-cue.t)/1000);
    if(length<.25)continue;
    const reference=atlas.subarray(Math.round(clip.offset*rate),Math.round((clip.offset+length)*rate));
    const expectedStart=Math.round((cue.t-report.recordStartAt)*rate/1000);
    copilotSamples.push({id:cue.id,text:clip.text,voice:cue.voice,...correlate(reference,expectedStart)});
  }
}
const side=report.rivalAudio?.length?signal(path.join(dir,'uncut-round.mp4'),'pan=mono|c0=c0-c1,'):null;
for(const cue of report.rivalAudio??[]){
  if(!['launch','split','win'].includes(cue.id))continue;
  const clip=signal('public/audio/comet-'+cue.id+'.mp3','highpass=f=290,');
  const interruption=report.voiceTimings.find(e=>e.event==='local_onset'&&e.at>cue.t);
  const available=interruption?Math.min(clip.length,Math.floor((interruption.at-cue.t)*rate/1000)):clip.length;
  if(available<rate*.25)continue;
  const expectedStart=Math.round((cue.t-report.recordStartAt)*rate/1000);
  const reference=clip.subarray(0,available);
  const mono=correlate(reference,expectedStart);
  // The pilot and suit voices are centered. Isolate panned radio lines in the stereo difference.
  const panned=correlate(cue.id==='split'?reference.map(v=>-v):reference,expectedStart,side);
  const match=panned.waveformCorrelation>mono.waveformCorrelation?panned:mono;
  rivalSamples.push({id:cue.id,speaker:'Comet',channel:match===panned?'stereo difference':'mono',...match});
}
await writeFile(path.join(dir,'audio-sync.json'),JSON.stringify({method:'Normalized cross-correlation on a 220 ms high-energy waveform segment from each pilot fixture and eligible Vector and Comet cue, compared to its original browser playback timestamp. Negative offset means the muxed audio appears earlier than expected.',rows,copilotSamples,rivalSamples},null,2));
console.log({rows,copilotSamples,rivalSamples});

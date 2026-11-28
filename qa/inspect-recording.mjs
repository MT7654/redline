import {spawnSync} from 'node:child_process';
import {readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
const require=createRequire(import.meta.url),ffmpeg=require('ffmpeg-static'),ffprobe=require('ffprobe-static').path;
const dir=process.argv[2];
const report=JSON.parse(await readFile(path.join(dir,'report.json'),'utf8'));
if(report.outcome!=='Won round and restarted')throw Error('Successful full round required');
function run(cmd,args){const r=spawnSync(cmd,args,{encoding:'utf8',windowsHide:true});if(r.status!==0)throw Error(r.stderr.slice(-600));return r;}
const video=path.join(dir,'uncut-round.mp4'),highlight=path.join(dir,'highlight-45s.mp4');
const names=['01-hangar','02-launch','03-flyby','04-pulse-contact','05-echo-reveal','06-shield-impact'];
const filters=names.map((_,i)=>'['+i+':v]scale=480:270['+i+'s]');
filters.push(names.map((_,i)=>'['+i+'s]').join('')+'xstack=inputs=6:layout=0_0|480_0|960_0|0_270|480_270|960_270');
run(ffmpeg,['-loglevel','error','-y',...names.flatMap(n=>['-i',path.join(dir,n+'.png')]),'-filter_complex',filters.join(';'),'-frames:v','1',path.join(dir,'six-moments.jpg')]);
const info=file=>JSON.parse(run(ffprobe,['-v','error','-show_entries','format=duration,size:stream=codec_name,width,height,r_frame_rate,channels,duration','-of','json',file]).stdout);
const master=info(video);
if(+master.format.duration<45)throw Error('Recording shorter than 45 seconds');
// Longer rounds accept deliberate quiet intervals to remove, written in source seconds.
const remove=process.argv.slice(3).map(x=>x.split('-').map(Number));
const length=+master.format.duration;
if(length>48&&!remove.length)throw Error('Specify quiet intervals for the highlight as pairs, e.g. 12.4-13.8');
const keep=[];let start=0;
for(const [from,to] of remove){
  if(!(from>start&&to>from&&to<length))throw Error('Invalid cut interval');
  keep.push([start,from]);start=to;
}
keep.push([start,length]);
const remaining=keep.reduce((sum,[a,b])=>sum+b-a,0);
if(remove.length&&(remaining<44.98||remaining>45.08))throw Error('Select intervals leaving 45 seconds');
const parts=keep.flatMap(([a,b],i)=>[
  '[0:v]trim=start='+a+':end='+b+',setpts=PTS-STARTPTS[v'+i+']',
  '[0:a]atrim=start='+a+':end='+b+',asetpts=PTS-STARTPTS[a'+i+']'
]);
parts.push(keep.map((_,i)=>'[v'+i+'][a'+i+']').join('')+'concat=n='+keep.length+':v=1:a=1[v][a]');
const maps=remove.length?['-filter_complex',parts.join(';'),'-map','[v]','-map','[a]']:['-map','0:v','-map','0:a'];
run(ffmpeg,['-hide_banner','-loglevel','error','-y','-i',video,...maps,'-t','45','-c:v','libx264','-preset','veryfast','-crf','21','-c:a','aac','-b:a','128k','-movflags','+faststart',highlight]);
const levels=run(ffmpeg,['-hide_banner','-i',video,'-vn','-af','volumedetect','-f','null','-']).stderr;
const stats={uncut:master,highlight:info(highlight),removedIntervals:remove,meanDb:Number(levels.match(/mean_volume: (-?[\d.]+)/)?.[1]),peakDb:Number(levels.match(/max_volume: (-?[\d.]+)/)?.[1])};

const latency=[];
const cues=report.events.filter(e=>e.fixture);
const toolEvents=report.providerEvents??[];
let index=0;
for(const [position,cue] of cues.entries()){
  const wav=path.join(tmpdir(),'redline-pilot-audio',cue.fixture+'.wav');
  const seconds=+JSON.parse(run(ffprobe,['-v','error','-show_entries','format=duration','-of','json',wav]).stdout).format.duration;
  const analyzed=run(ffmpeg,['-i',wav,'-af','silencedetect=noise=-40dB:d=0.12','-f','null','-']).stderr;
  const silenceStarts=[...analyzed.matchAll(/silence_start: ([\d.]+)/g)].map(m=>+m[1]);
  const nextStart=cues[position+1]?.timing?.startedAt??Infinity;
  const matching=cue.timing?toolEvents.filter(e=>e.at>=cue.timing.startedAt&&e.at<nextStart):null;
  const count=matching?.length??(cue.fixture==='launch'&&toolEvents[index]?.actions?.length===1?2:1);
  const ends=silenceStarts.slice(-count);
  for(let n=0;n<count;n++){
    const ev=matching?matching[n]:toolEvents[index++];if(!ev)continue;
    const acousticEnd=cue.timing
      ?n===count-1?cue.timing.acousticEnd:cue.timing.startedAt+(ends[n]??seconds)*1000
      :cue.audioEndedAt-(seconds-(ends[n]??seconds))*1000;
    latency.push({transcript:ev.transcript,accepted:ev.result?.ok,endToActionMs:Math.round(ev.at-acousticEnd),
      endToNextFrameMs:Math.round(ev.nextFrameAt-acousticEnd),dispatchMs:+ev.dispatchMs.toFixed(2),acceptToFrameMs:Math.round(ev.nextFrameAt-ev.at)});
  }
}
stats.latencyMethod=cues[0]?.timing
  ?'Virtual mic waveform end from scheduled playback and the last 10 ms window above -40 dBFS. For multi-turn audio, preceding phrase ends derive from 120 ms silence intervals. The next animation callback is a proxy for presentation.'
  :'Virtual mic waveform end at -40 dBFS for >=120ms, anchored to AudioBufferSource ended in browser. Next animation callback is a proxy for presentation; compositor scanout is unmeasured.';
stats.latency=latency;
await writeFile(path.join(dir,'media-check.json'),JSON.stringify(stats,null,2));
console.log(JSON.stringify(stats));

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ff, measurePcm, wavRate } from './voice-media.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=join(root,'evidence','inworld-quality');
const audioDir=join(root,'public','audio');
await mkdir(output,{recursive:true});
const clips=JSON.parse(await readFile(join(root,'src','copilot-clips.json'),'utf8'));
const radio={launch:'First flight?',split:'Pick one.',win:'Okay. Second flight?'};
const recordings=new Map();
const rows=[];
const files=[];
function decode(name) {
  return readFile(join(audioDir,name)).then(encoded=>{
    const wav=ff(['-i','pipe:0','-f','wav','pipe:1'],encoded).stdout;
    const rate=wavRate(wav);
    const pcm=ff(['-i',join(audioDir,name),'-ac','1','-f','s16le','pipe:1']).stdout;
    files.push({name,rate,size:encoded.length,duration:pcm.length/(2*rate),sha256:createHash('sha256').update(encoded).digest('hex')});
    return {rate,pcm};
  });
}
function inspect(id,text,voice,rate,pcm){
  const {lufs,truePeak}=measurePcm(pcm,rate);
  const frames=pcm.length/2, duration=frames/rate;
  let onset=0;
  while(onset<frames&&Math.abs(pcm.readInt16LE(2*onset))<160)onset++;
  assert(onset<frames && duration>.18,'Missing voice for '+id);
  assert(truePeak<-.5,'Insufficient headroom for '+id);
  assert(lufs>=-23&&lufs<=-15,'Unexpected loudness for '+id+': '+lufs);
  recordings.set(id,{text,voice,rate,pcm});
  rows.push({id,voice,text,sampleRate:rate,duration:+duration.toFixed(3),audibleOnsetMs:Math.round(1000*onset/rate),lufs,truePeak});
}
const vector=await decode('vector.mp3');
let previousEnd=0;
for(const [id,cue] of Object.entries(clips)){
  const start=Math.round(cue.offset*vector.rate)*2;
  const end=start+Math.round(cue.duration*vector.rate)*2;
  assert(start>=previousEnd&&end<=vector.pcm.length,'Cue offset mismatch: '+id);
  inspect('vector-'+id,cue.text,'Fiona',vector.rate,vector.pcm.subarray(start,end));
  previousEnd=end;
}
for(const [id,text] of Object.entries(radio)){
  const {pcm,rate}=await decode('comet-'+id+'.mp3');
  inspect('comet-'+id,text,'Chip',rate,pcm);
}
const sequence=['vector-ready','comet-launch','vector-lock','vector-pulse','comet-split','vector-split','vector-echo','vector-missile','vector-blast','vector-win','comet-win'];
const stereo=[],timeline=[];
const reelRate=48000, gap=0.2;
let pos=0;
for(const id of sequence){
  const {pcm,rate,voice,text}=recordings.get(id);
  const rival=voice==='Chip', pan=rival?({'comet-launch':-.38,'comet-split':.46,'comet-win':-.2})[id]:0;
  const gain=rival?.92:.8, angle=(1+pan)*Math.PI/4;
  const filter='highpass=f='+(rival?290:145)+',pan=stereo|c0='+(Math.cos(angle)*gain).toFixed(4)+'*c0|c1='+(Math.sin(angle)*gain).toFixed(4)+'*c0';
  const clip=ff(['-f','s16le','-ar',String(rate),'-ac','1','-i','pipe:0','-af',filter,'-ar',String(reelRate),'-f','s16le','pipe:1'],pcm).stdout;
  timeline.push({id,text,startSeconds:+pos.toFixed(3)});
  stereo.push(clip,Buffer.alloc(4*Math.round(reelRate*gap)));
  pos+=clip.length/(4*reelRate)+gap;
}
ff(['-y','-f','s16le','-ar',String(reelRate),'-ac','2','-i','pipe:0','-c:a','libmp3lame','-q:a','1',join(output,'audition.mp3')],Buffer.concat(stereo));
await writeFile(join(output,'report.json'),JSON.stringify({model:'inworld-tts-2',files,rows,audition:timeline},null,2)+'\n');
console.log(rows.length+' final MP3 cue slices checked. '+pos.toFixed(1)+'-second stereo audition.');
if(process.argv.includes('--transcribe')){
  if(!process.env.INWORLD_API_KEY)throw Error('INWORLD_API_KEY is needed for the requested independent transcription check.');
  const selected=['vector-ready','vector-too_many','vector-incoming','vector-noTarget','vector-missileSelected','vector-missile','vector-blastSelected','vector-blast','vector-cyan','vector-amber','vector-violet','comet-launch','comet-split','comet-win','vector-cometWarning','vector-cinderwingWarning','vector-vesperWarning','vector-guardLow','vector-guard60','vector-health2Of5','vector-vesperAcquired','vector-missileVolley'];
  const transcripts=[];
  const numbers={2:'two',5:'five',60:'sixty'};
  const words=s=>s.toLowerCase().replace(/\bok\b/g,'okay').replace(/\bcolour\b/g,'color').replace(/\bcinder wing\b/g,'cinderwing').replace(/\bvesper['’]s firing\b/g,'vesper is firing').replace(/\b(?:2|5|60)\b/g,n=>numbers[n]).replace(/%/g,' percent').replace(/[^a-z0-9 ]/g,'').replace(/\s+/g,' ').trim();
  const transcriptPath=join(output,'transcription.json');
  const previous=await readFile(transcriptPath,'utf8').then(JSON.parse).catch(error=>{
    if(error.code==='ENOENT')return {};
    throw error;
  });
  for(const id of selected){
    const {text,rate,pcm}=recordings.get(id);
    const wav=ff(['-f','s16le','-ar',String(rate),'-ac','1','-i','pipe:0','-ar','16000','-f','wav','pipe:1'],pcm).stdout;
    const audioSha256=createHash('sha256').update(wav).digest('hex');
    const prior=previous.transcripts?.find(t=>t.id===id&&t.expected===text);
    const name=id.startsWith('vector-')?'vector.mp3':id+'.mp3';
    const sameFile=previous.files?.find(f=>f.name===name)?.sha256===files.find(f=>f.name===name)?.sha256;
    if(previous.model==='inworld/inworld-stt-1' && prior && (prior.audioSha256===audioSha256 || (!prior.audioSha256&&sameFile))){
      transcripts.push({...prior,audioSha256,matched:words(text)===words(prior.heard)});
      continue;
    }
    const response=await fetch('https://api.inworld.ai/stt/v1/transcribe',{
      method:'POST',headers:{Authorization:'Basic '+process.env.INWORLD_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({transcribeConfig:{modelId:'inworld/inworld-stt-1',language:'en',audioEncoding:'LINEAR16'},audioData:{content:wav.toString('base64')}}),
      signal:AbortSignal.timeout(25000),
    });
    if(!response.ok)throw Error('Verification transcription HTTP '+response.status+' for '+id);
    const result=await response.json(),heard=result.transcription?.transcript??'';
    transcripts.push({id,expected:text,heard,audioSha256,matched:words(text)===words(heard)});
  }
  await writeFile(transcriptPath,JSON.stringify({model:'inworld/inworld-stt-1',files:files.map(({name,sha256})=>({name,sha256})),transcripts},null,2)+'\n');
  console.table(transcripts.map(({id,heard,matched})=>({id,heard,matched})));
  assert(transcripts.every(t=>t.matched),'Inspect transcription mismatches.');
}

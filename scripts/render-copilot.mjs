import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const ffmpeg = require('ffmpeg-static');
const voice = 'Fiona', model = 'inworld-tts-2', rate = 1.1;
const lines = {
  ready: 'Vector online. Flight control is yours.',
  launch: 'Launch cleared.',
  boost: 'Full thrust.',
  cruise: 'Cruise thrust.',
  slow: 'Throttling back.',
  hover: 'Holding position.',
  brake: 'Braking. Letting him through.',
  lock: 'Contact locked.',
  lockAll: 'All contacts locked.',
  follow: 'On his tail.',
  break: 'Pursuit cancelled.',
  pulse: 'Pulse away.',
  echo: 'Echo away.',
  shield: 'Screen active.',
  pulseSelected: 'Pulse selected.',
  echoSelected: 'Echo selected.',
  climb: 'Ascending.',
  dive: 'Descending.',
  left: 'Banking port.',
  right: 'Banking starboard.',
  turn: 'Coming about.',
  pause: 'Flight suspended.',
  resume: 'Flight resumed.',
  restart: 'Launch bay ready.',
  cooling: 'System recharging.',
  noTarget: 'Acquire a contact first.',
  clarify: 'Which flight control, pilot?',
  unsupported: 'Outside suit capability.',
  unavailable: 'Guidance link unavailable.',
  acknowledged: 'Control confirmed.',
  wait: 'Control unavailable right now.',
  split: 'Multiple returns. Echo can resolve them.',
  incoming: 'Incoming ring. Defensive screen advised.',
  win: 'Second tag confirmed.',
  loss: 'Returning to the bay.',
  pursuit: 'Acquire Comet. Pulse needs a lock.',
  exposed: 'Solid return. Pulse has a clear shot.',
  hull0: 'Hull breached.',
  hull1: 'One hull segment.',
  hull2: 'Two hull segments.',
  hull3: 'Hull intact.',
  tags0: 'Zero tags.',
  tags1: 'One tag.',
  tags2: 'Two tags.',
  hold: 'Holding current settings.',
  too_many: 'Three controls per transmission.',
  bayHelp: 'Say blast off when ready.',
  pauseHelp: 'Say resume to continue.',
  replayHelp: 'Say again for another flight.',
};
if (!process.env.INWORLD_API_KEY) throw Error('Render from the repository with node --env-file=.env scripts/render-copilot.mjs');
const cache = join(tmpdir(), 'redline-inworld-copilot-cache');
await mkdir(cache,{recursive:true});
const clips = {};
const pcm = [];
let offset = 0;
for (const [id,text] of Object.entries(lines)) {
  const hash = createHash('sha256').update(JSON.stringify({voice,model,rate,text})).digest('hex');
  const path = join(cache,hash + '.mp3');
  try { await readFile(path); } catch {
    const response = await fetch('https://api.inworld.ai/tts/v1/voice',{
      method:'POST',headers:{Authorization:'Basic '+process.env.INWORLD_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({voiceId:voice,modelId:model,text,audioConfig:{audioEncoding:'MP3',sampleRateHertz:24000,speakingRate:rate}}),
      signal:AbortSignal.timeout(25000),
    });
    if(!response.ok)throw Error('Copilot synthesis returned HTTP '+response.status+' for '+id);
    const body=await response.json(),audio=Buffer.from(body.audioContent,'base64');
    if(audio.length < 500)throw Error('Missing audio for '+id);
    await writeFile(path,audio);
  }
  const decoded=spawnSync(ffmpeg,['-loglevel','error','-i',path,'-f','s16le','-ar','24000','-ac','1','pipe:1'],{windowsHide:true});
  if(decoded.status!==0)throw Error('Could not decode '+id);
  const bytes=decoded.stdout;
  let begin=0,end=bytes.length;
  while(begin+1<end&&Math.abs(bytes.readInt16LE(begin))<100)begin+=2;
  while(end>begin&&Math.abs(bytes.readInt16LE(end-2))<100)end-=2;
  begin=Math.max(0,begin-576);end=Math.min(bytes.length,end+1920);
  const speech=bytes.subarray(begin,end),samples=speech.length/2;
  if(samples<1000)throw Error('Silent cue '+id);
  clips[id]={text,offset:offset/24000,duration:samples/24000};
  pcm.push(speech,Buffer.alloc(2400)); offset+=samples+1200;
}
const output=join(root,'public','audio','vector.mp3');
await mkdir(dirname(output),{recursive:true});
const encoded=spawnSync(ffmpeg,['-y','-loglevel','error','-f','s16le','-ar','24000','-ac','1','-i','pipe:0','-c:a','libmp3lame','-q:a','4',output],{input:Buffer.concat(pcm),windowsHide:true});
if(encoded.status!==0)throw Error('Could not encode copilot bank');
await writeFile(join(root,'src','copilot-clips.json'),JSON.stringify(clips,null,2)+'\n');
console.log(Object.keys(clips).length+' Inworld '+voice+' clips, '+(offset/24000).toFixed(1)+' s in bank.');

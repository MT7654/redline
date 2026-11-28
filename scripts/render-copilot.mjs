import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, rename, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ff, measurePcm, wavRate } from './voice-media.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const modelId = 'inworld-tts-2';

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
  missile: 'Missile away.',
  blast: 'Energy blast away.',
  shield: 'Screen active.',
  pulseSelected: 'Pulse selected.',
  echoSelected: 'Echo selected.',
  missileSelected: 'Missile selected.',
  blastSelected: 'Energy blast selected.',
  cyan: 'Color set to cyan.',
  amber: 'Amber selected.',
  violet: 'Color set to violet.',
  climb: 'Ascending.',
  dive: 'Descending.',
  left: 'Banking port.',
  right: 'Banking starboard.',
  turn: 'Coming about.',
  pause: 'Flight suspended.',
  resume: 'Flight resumed.',
  restart: 'New round launched.',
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
  too_many: 'Split that request into two transmissions.',
  bayHelp: 'Say blast off when ready.',
  pauseHelp: 'Say resume to continue.',
  replayHelp: 'Say again for another flight.',
  cometAcquired: 'Comet acquired. Track his engine trail.',
  cinderwingAcquired: 'Cinderwing acquired. Watch those wings.',
  vesperAcquired: 'Vesper acquired. Watch the eye.',
  cometWarning: 'Comet has a shot. Raise your guard.',
  cinderwingWarning: 'Cinderwing is charging. Guard now.',
  vesperWarning: 'Vesper charging. Guard.',
  huntIncoming: 'Incoming fire. Raise your guard.',
  guardLow: 'Guard energy low.',
  huntHelp: 'Lock your target. Fire when ready. Guard against incoming fire.',
  huntWin: 'Hunt complete. All three rivals cleared.',
  rivalCleared: 'Rival cleared. Scanning ahead.',
  missileVolley: 'Missiles away.',
};
const countWords=['zero','one','two','three','four','five'];
for(const maximum of [3,4,5]){
  for(let current=0;current<=maximum;current++){
    lines['health'+current+'Of'+maximum]='Rival health, '+countWords[current]+' of '+countWords[maximum]+'.';
  }
}
for(const [i,amount] of ['zero','ten','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety','one hundred'].entries()){
  lines['guard'+i*10]='Guard energy, '+amount+' percent.';
}
const directions = {
  ready: 'Warm, composed flight-deck welcome. A smile on the second sentence.',
  incoming: 'Urgent and precise. Stress the first two words, then give the advice calmly.',
  win: 'Quiet pride in the pilot. A small smile in the voice.',
  loss: 'Reassuring after a hard landing. Settle the last word.',
  clarify: 'Curious, patient copilot. Make the question sound genuinely helpful.',
  split: 'Alert on the first sentence, certain and reassuring on the solution.',
  exposed: 'Focused and quietly pleased. Crisp, helpful, conversational.',
  missile: 'A flight controller confirms launch. Clearly pronounce missile, pause a beat, then away in a firm falling tone.',
  missileVolley: 'Flight controller confirming a group launch. Say missiles clearly in the plural, then away. Firm falling cadence.',
  vesperWarning: 'Calm, urgent cockpit warning. Distinct words with a short beat before the final word.',
  blastSelected: 'An onboard pilot confirms a weapon setting. Speak deliberately and enunciate the final st in blast before saying selected.',
};
const radio = {
  launch: { text: 'First flight?', direction: 'A rival exhibition pilot flies alongside. Ask with a dry smile, light and quick, as if the answer is obvious.' },
  split: { text: 'Pick one.', direction: 'Teasing a friend during a close race. Challenge them under your breath, land gently on one.' },
  win: { text: 'Okay. Second flight?', direction: 'Caught off guard by a worthy opponent. Concede okay quietly, pause, then ask the question with rueful amusement.' },
};
const defaultDirection = 'Brisk, poised onboard flight copilot. Speak directly to one pilot with clear consonants and a decisive falling cadence.';
const cache = join(tmpdir(), 'redline-directed-voice-masters');
const stage = await mkdtemp(join(tmpdir(),'redline-voice-render-'));
await mkdir(cache, {recursive:true});

async function take(id, text, character) {
  const vector = character === 'Vector';
  const direction = vector ? directions[id] || defaultDirection : radio[id].direction;
  const request = {
    text: '['+direction+'] '+text, voiceId: vector ? 'Fiona' : 'Chip', modelId,
    deliveryMode: vector ? 'BALANCED' : 'CREATIVE',
    audioConfig: {audioEncoding:'LINEAR16',speakingRate:['missile','blastSelected'].includes(id) ? .95 : vector ? 1.05 : 1.0},
    applyTextNormalization:'ON',
  };
  const hash = createHash('sha256').update(JSON.stringify(request)).digest('hex');
  const path = join(cache,hash+'.wav');
  let wav;
  try { wav = await readFile(path); }
  catch(e) {
    if(e.code!=='ENOENT')throw e;
    if(!process.env.INWORLD_API_KEY)throw Error('INWORLD_API_KEY is required for new voice takes.');
    const response=await fetch('https://api.inworld.ai/tts/v1/voice',{
      method:'POST',headers:{Authorization:'Basic '+process.env.INWORLD_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify(request),signal:AbortSignal.timeout(35000),
    });
    if(!response.ok)throw Error('Inworld synthesis HTTP '+response.status+' on '+id);
    const data=await response.json();
    if(data.usage?.modelId && data.usage.modelId!==modelId)throw Error('Unexpected synthesis model.');
    wav=Buffer.from(data.audioContent,'base64');
    wavRate(wav);
    const temp=join(stage,hash+'.wav');
    await writeFile(temp,wav);
    await rename(temp,path);
  }
  const sampleRate=wavRate(wav);
  const eq=vector?'highpass=f=75,equalizer=f=2600:t=q:w=0.9:g=1.2':'highpass=f=120,equalizer=f=1900:t=q:w=0.8:g=1.8,lowpass=f=9500';
  const pcm=ff(['-i','pipe:0','-af',eq,'-ac','1','-f','s16le','pipe:1'],wav).stdout;
  let first=0,last=pcm.length;
  while(first+1<last&&Math.abs(pcm.readInt16LE(first))<48)first+=2;
  while(last>first&&Math.abs(pcm.readInt16LE(last-2))<48)last-=2;
  const lead=2*Math.round(.012*sampleRate),tail=2*Math.round(.075*sampleRate);
  const speech=pcm.subarray(Math.max(0,first-lead),Math.min(pcm.length,last+tail));
  const {lufs,truePeak}=measurePcm(speech,sampleRate);
  const gain=10**(Math.min((vector?-18:-19)-lufs,-2-truePeak)/20);
  const samples=speech.length/2,fade=Math.max(1,Math.round(.003*sampleRate));
  for(let i=0;i<samples;i++){
    const edge=Math.min(1,i/fade,(samples-1-i)/fade);
    speech.writeInt16LE(Math.max(-32768,Math.min(32767,Math.round(speech.readInt16LE(2*i)*gain*edge))),2*i);
  }
  return {speech,sampleRate};
}
function encode(name,pcm,rate) {
  ff(['-y','-f','s16le','-ar',String(rate),'-ac','1','-i','pipe:0','-c:a','libmp3lame','-q:a','1',
    '-map_metadata','-1',join(stage,name)],pcm);
}
const clips={}, bank=[];
let offset=0,bankRate=0;
const entries=Object.entries(lines);
for(let start=0;start<entries.length;start+=3){
  const batch=entries.slice(start,start+3);
  const takes=await Promise.all(batch.map(([id,text])=>take(id,text,'Vector')));
  for(const [index,[id,text]] of batch.entries()){
  const {speech,sampleRate}=takes[index];
  if(bankRate && bankRate!==sampleRate)throw Error('Inconsistent sample rates in Vector bank.');
  bankRate=sampleRate;
  const n=speech.length/2,gap=Math.round(sampleRate*.055);
  clips[id]={text,offset:offset/sampleRate,duration:n/sampleRate};
  bank.push(speech,Buffer.alloc(gap*2));
  offset+=n+gap;
  }
}
encode('vector.mp3',Buffer.concat(bank),bankRate);
for(const [id,{text}] of Object.entries(radio)){
  const {speech,sampleRate}=await take(id,text,'Comet');
  encode('comet-'+id+'.mp3',speech,sampleRate);
}
const names=['vector.mp3',...Object.keys(radio).map(id=>'comet-'+id+'.mp3')];
const output=join(root,'public','audio');
await mkdir(output,{recursive:true});
for(const name of names){
  await copyFile(join(stage,name),join(output,name+'.next'));
  await rename(join(output,name+'.next'),join(output,name));
  await unlink(join(stage,name));
}
await writeFile(join(root,'src','copilot-clips.json.next'),JSON.stringify(clips,null,2)+'\n');
await rename(join(root,'src','copilot-clips.json.next'),join(root,'src','copilot-clips.json'));
await rmdir(stage);
console.log('Rendered '+Object.keys(clips).length+' Fiona confirmations at '+bankRate+' Hz and '+Object.keys(radio).length+' Chip radio cues.');

import {browser} from './browser.mjs';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';

const origin=process.argv[2]||'http://127.0.0.1:5177';
const out=process.argv[3]||'evidence/voice-vad';
const hintComparison=process.argv[4]==='hints';
const pilots=['accelerate','shield','chase','status','fire','lock','hold'];
const b=await browser(origin+'/api/voice/ice',{voice:true});
const evaluate=b.evaluate;
const wait=async(test,ms)=>{const until=Date.now()+ms;do{if(await test())return true;await delay(40)}while(Date.now()<until);return false};
const rows=[];
try{
  await evaluate(`(async()=>{window.vadProbe={ms:300,ready:false,events:[],direct:[],calls:[]};
    const factory=RTCPeerConnection.prototype.createDataChannel;
    RTCPeerConnection.prototype.createDataChannel=function(...args){
      const dc=factory.apply(this,args),send=dc.send.bind(dc);
      dc.send=text=>{const e=JSON.parse(text);if(e.type==='session.update'){
        e.session.audio.input.turn_detection.silence_duration_ms=vadProbe.ms;
        e.session.audio.input.transcription.prompts=vadProbe.hints
          ?['Comet','Blast off','Full boost','Fire Pulse','Fire Echo','Shield up','Chase Comet','Lock onto Comet','Status']
          :['Comet','Pulse','Echo','shield','blast off'];}
        send(JSON.stringify(e))};
      dc.addEventListener('message',event=>{const e=JSON.parse(event.data);
        if(e.type?.includes('transcription') || e.type?.startsWith('input_audio_buffer.speech_'))
          vadProbe.direct.push({t:performance.now(),type:e.type,item:e.item_id,delta:e.delta,transcript:e.transcript});
      });return dc;
    };
    window.addEventListener('redline-voice-timing',e=>vadProbe.events.push(e.detail));
    window.addEventListener('redline-pilot',e=>vadProbe.calls.push({...e.detail,t:performance.now()}));
    const {PilotVoice}=await import('/src/voice.ts'),{quickPilotActions}=await import('/src/intent.ts');
    window.beginProbe=async (ms,hints)=>{
      window.probeVoice?.disconnect();vadProbe.ready=false;vadProbe.ms=ms;vadProbe.hints=hints;
      window.probeVoice=new PilotVoice({snapshot:()=>({roundId:1,selected:'comet',lastSpeaker:'comet'}),
        quickActions:quickPilotActions,resolveIntent:async()=>({actions:[],feedback:'hold',source:'controlled-stub'}),
        command:(actions)=>({ok:true,actions}),heard:()=>{},feedback:()=>{},
        status:(state,message)=>{vadProbe.state=state;vadProbe.message=message;vadProbe.ready=state==='live'}});
      await probeVoice.connect();
    };
  })()`);
  for(const [ms,hints] of (hintComparison?[[300,false],[300,true]]:[[300,false],[180,false]])){
    await evaluate('beginProbe('+ms+','+hints+')');if(!await wait(()=>evaluate('vadProbe.ready'),22000))throw Error('VAD session not ready');
    for(const key of pilots){
      const start=await evaluate('({e:vadProbe.events.length,d:vadProbe.direct.length,c:vadProbe.calls.length})');
      const audio=await readFile(path.join(os.tmpdir(),'redline-pilot-audio',key+'.wav'));
      await evaluate('qaSpeak('+JSON.stringify(audio.toString('base64'))+')');
      await wait(()=>evaluate('vadProbe.calls.length>'+start.c),11000);await delay(280);
      const record=await evaluate('('+((s)=>({end:window.qaSpeechHistory.at(-1).acousticEnd,events:vadProbe.events.slice(s.e),provider:vadProbe.direct.slice(s.d),calls:vadProbe.calls.slice(s.c)})).toString()+')('+JSON.stringify(start)+')');
      const after=record.calls.at(-1);const row={ms,hints,key,endToAction:after?Math.round(after.t-record.end):null,...record};
      rows.push(row);console.log(ms,key,row.endToAction,record.calls.map(c=>c.route).join(', '));
    }
  }
}finally{await mkdir(out,{recursive:true});await writeFile(path.join(out,'report.json'),JSON.stringify({method:'Inworld speech to production PilotVoice using a virtual microphone. Typed feedback resolver stub for noncanonical turns. Synthetic fixture latency board, no game renderer.',rows},null,2));await b.close();}

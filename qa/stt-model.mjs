import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { browser } from './browser.mjs';

const [origin, output] = process.argv.slice(2);
if (!origin || !output) throw Error('Usage: node qa/stt-model.mjs ORIGIN OUTPUT');
const expected = {
  release: 'Blast off', accelerate: 'Full boost', shield: 'Shield up',
  chase: 'Chase Comet', all: 'Lock in to all Comets', fire: 'Fire Pulse',
};
const normalize = text => text.toLowerCase().replace(/[^a-z0-9 ]/g,'').replace(/\bin to\b/g,'into').trim();
const arms = [];
await mkdir(output, { recursive: true });
for (const hints of [false, true]) {
  const b = await browser(origin, { voice: true });
  const arm = { hints, rows: [] };
  arms.push(arm);
  try {
    await b.evaluate(`window.modelProbe={sessions:[],turns:[],errors:[],live:false};
      const create=RTCPeerConnection.prototype.createDataChannel;
      RTCPeerConnection.prototype.createDataChannel=function(...args){
        const dc=create.apply(this,args),send=dc.send.bind(dc);
        dc.send=t=>{
          const e=JSON.parse(t);
          if(e.type==='session.update'){
            const cfg=e.session.audio.input.transcription;
            if(!${hints}) delete cfg.prompts;
            modelProbe.request={model:cfg.model,language:cfg.language,prompts:cfg.prompts||[]};
          }
          send(JSON.stringify(e));
        };
        dc.addEventListener('message',({data})=>{
          const e=JSON.parse(data);
          if(e.type==='session.updated'){
            const cfg=e.session.audio?.input?.transcription;
            modelProbe.sessions.push({model:cfg?.model,language:cfg?.language,at:performance.now()});
          }
          if(e.type==='conversation.item.input_audio_transcription.completed')
            modelProbe.turns.push({at:performance.now(),text:e.transcript});
          if(e.type==='error')modelProbe.errors.push({code:e.error.code,param:e.error.param});
        });
        return dc;
      };
      addEventListener('redline-voice',e=>{modelProbe.live=e.detail.state==='live'});
      document.querySelector('#listen').click();`);
    const wait = async (expression, timeout = 10000) => {
      const deadline = Date.now() + timeout;
      do { if (await b.evaluate(expression)) return; await delay(65); } while (Date.now() < deadline);
      throw Error('Timed out waiting for ' + expression);
    };
    await wait('modelProbe.live', 30000);
    await wait('modelProbe.sessions.length');
    arm.request = await b.evaluate('modelProbe.request');
    arm.accepted = await b.evaluate('modelProbe.sessions[0]');
    assert.equal(arm.request.model, 'inworld/inworld-stt-1');
    assert.equal(arm.accepted.model, arm.request.model);
    assert.equal(arm.accepted.language, arm.request.language);
    for (const [key, phrase] of Object.entries(expected)) {
      const audio = await readFile(path.join(tmpdir(),'redline-pilot-audio',key+'.wav'));
      const before = await b.evaluate('modelProbe.turns.length');
      await b.evaluate('qaSpeak(' + JSON.stringify(audio.toString('base64')) + ')');
      await wait('modelProbe.turns.length>'+before);
      await delay(250);
      const row = await b.evaluate('({turns:modelProbe.turns.slice('+before+'),end:qaSpeechHistory.at(-1).acousticEnd})');
      const transcript = row.turns.map(t=>t.text).join(' ');
      arm.rows.push({key,expected:phrase,transcript,match:normalize(phrase)===normalize(transcript),
        finalTranscriptMs:Math.round(row.turns.at(-1).at-row.end)});
    }
    arm.errors = await b.evaluate('modelProbe.errors');
    arm.browserErrors = b.errors;
    console.log(arm);
  } finally {
    await b.close();
    await writeFile(path.join(output,'recognition.json'),JSON.stringify({origin,arms}, null, 2));
  }
}

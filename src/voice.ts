import { parseSpokenControls } from './dev-input';
import { cleanPilotTranscript } from './copilot';
import { SpokenIntents, type SpeechTurn, type IntentHooks } from './spoken-intents';
import type { Snapshot } from './game';

export type VoiceSnapshot = Snapshot;
export type PilotAction = { verb: string; arg?: string };
export type VoiceState = 'connecting' | 'offline' | 'live';
type Hooks = IntentHooks & {
  snapshot: () => VoiceSnapshot;
  command: (actions: PilotAction[], callId: string, snapshot: VoiceSnapshot) => unknown;
  heard: (text: string) => void;
  status: (state: VoiceState, message: string) => void;
  speech?: (active: boolean) => void;
};
const options: Record<string, string[]> = {
  launch: [], speed: ['hover','slow','cruise','boost'], follow: ['comet','cinderwing','vesper','selected','last_rival_speaker','next','leftmost','rightmost','contact1','contact2','contact3'],
  lock: ['comet','cinderwing','vesper','selected','last_rival_speaker','next','all','leftmost','rightmost','contact1','contact2','contact3'], brake: [], break: [], select: ['pulse','missile','blast','echo'],
  fire: ['pulse','missile','blast','echo'], color:['cyan','amber','violet'], shield: [], lane: ['up','down'], bank: ['left','right'], turn: [],
  status: [], guardStatus: [], help: [], pause: [], resume: [], restart: [],
};
const parameterSchema = {
  type: 'object', required: ['actions'], additionalProperties: false, properties: {
    actions: {type: 'array', minItems: 1, maxItems: 6, items: { type: 'object', required: ['verb'], additionalProperties: false,
      properties: {verb: {type:'string', enum:Object.keys(options)},arg:{type:'string',enum:[...new Set(Object.values(options).flat())]}}}},
  },
};
const session = {
  type: 'realtime', model: 'openai/gpt-4o-mini', output_modalities: ['text'], max_output_tokens: 220,
  instructions: "You are the pilot's concise arcade suit copilot. Recognize the pilot's latest spoken request. For controls, call pilot_command exactly once, ordering at most six control steps as spoken. Blast off=launch; chase=follow; let him pass=brake; break away=break; switch targets=lock(next); one who spoke=last_rival_speaker; him=selected; follow Comet=follow(comet); Cinderwing or the demon=cinderwing; Vesper or the alien=vesper; use explicit named arguments for a named rival. An unnamed enemy=selected. Guard up, brace or block=shield; guard level/charge query=guardStatus; target health/hull query=status; the real one after Echo=comet; boost=speed(boost); turn around=turn; reveal=fire(echo); switch to Echo=select(echo); fire Pulse=fire(pulse); just fire=fire without arg. Fire missiles=fire(missile). A missile goes to each current lock. A request to fire missiles at every contact means lock(all) then fire(missile). Colored shots are select(weapon), color(cyan/amber/violet), fire(weapon). Blue=cyan, orange=amber, purple=violet. Again=restart. Never create a score or alter game state in dialogue. The rival's lines 'First flight?', 'Pick one.', 'Okay. Second flight?' are ambient radio: never perform an action for those lines. If the request is unclear, ask one short question. Do not invent controls.",
  audio: {input:{transcription:{model:'inworld/inworld-stt-1',language:'en',prompts:[
    'Comet','Cinderwing','Vesper','Guard up','Guard status','enemy health','Blast off','Full boost','Fire Pulse','Fire Echo','Shield up','Chase Comet','Status','guided missile','pulse ray','energy blast',
  ]},
    turn_detection:{type:'server_vad',threshold:.45,prefix_padding_ms:200,silence_duration_ms:300,create_response:false,interrupt_response:true}}},
  tools:[{type:'function',name:'pilot_command',description:'Apply up to six explicit flight controls in order. Use enumerated arguments only for the verbs that accept them.', parameters:parameterSchema}],
  tool_choice:'auto', providerData:{ auto_tool_response:false },
};
type Turn = SpeechTurn;

export class PilotVoice {
  private pc?: RTCPeerConnection;
  private mic?: MediaStream;
  private attempt = 0;
  private toolRestricted = false;
  private monitor?: AudioContext;
  private levelTimer?: number;
  constructor(private hooks: Hooks) {}
  private state(state: VoiceState, message: string) {
    this.hooks.status(state, message);
    window.dispatchEvent(new CustomEvent('redline-voice', {detail: {state, message}}));
  }
  disconnect() {
    ++this.attempt;
    clearInterval(this.levelTimer);
    void this.monitor?.close().catch(()=>{});
    this.monitor = undefined;
    this.mic?.getTracks().forEach(track => track.stop());
    this.pc?.close();
    this.pc = undefined;
    this.mic = undefined;
  }
  async connect(): Promise<void> {
    this.disconnect();
    const id = this.attempt;
    const current = () => id === this.attempt;
    const intents = this.hooks.resolveIntent ? new SpokenIntents(this.hooks,current) : undefined;
    const fail = (message: string) => {
      if (!current()) return;
      this.disconnect();
      this.hooks.speech?.(false);
      this.state('offline', message);
    };
    this.state('connecting', 'Checking microphone and Inworld radio…');
    try {
      const mic = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
      if (!current()) { mic.getTracks().forEach(track => track.stop()); return; }
      this.mic = mic;
      const [track] = mic.getAudioTracks();
      if (!track || track.readyState !== 'live') throw new Error('No live microphone.');
      track.onended = () => fail('Microphone disconnected. Reconnect radio.');
      // The local envelope interrupts radio immediately, independently of provider latency.
      const monitor = this.monitor = new AudioContext();
      const meter = monitor.createAnalyser();
      meter.fftSize = 512;
      monitor.createMediaStreamSource(mic).connect(meter);
      void monitor.resume().catch(()=>{});
      const samples = new Float32Array(meter.fftSize);
      let talking = false, quietSince = 0;
      let micOnset: {at:number; snapshot:VoiceSnapshot} | undefined;
      let providerSpeaking = false;
      this.levelTimer = window.setInterval(() => {
        meter.getFloatTimeDomainData(samples);
        let energy = 0;
        for (const value of samples) energy += value * value;
        const now = performance.now();
        if (energy / samples.length > .0012) {
          if (!talking) {
            talking = true;
            window.dispatchEvent(new CustomEvent('redline-voice-timing',{detail:{event:'local_onset',at:now}}));
            if (!providerSpeaking && (!micOnset || now - micOnset.at > 4000)) {
              micOnset = {at:now, snapshot:{...this.hooks.snapshot()}};
            }
            this.hooks.speech?.(true);
          }
          quietSince = now;
        } else if (now - quietSince > 100 && quietSince) {
          if(talking){
            talking = false; this.hooks.speech?.(false);
            window.dispatchEvent(new CustomEvent('redline-voice-timing',{detail:{event:'local_end',at:quietSince}}));
          }
          intents?.onLocalSilence(now-quietSince);
        }
      }, 16);
      const iceResponse = await fetch('/api/voice/ice',{ method:'POST',cache:'no-store', signal:AbortSignal.timeout(12000) });
      if (!iceResponse.ok) throw new Error('Inworld radio unavailable ('+iceResponse.status+').');
      const {iceServers} = await iceResponse.json();
      if (!current()) return;
      const pc = this.pc = new RTCPeerConnection({iceServers});
      pc.addTrack(track, mic);
      const channel = pc.createDataChannel('oai-events', {ordered:true});
      const send = (event: unknown) => { if (current() && channel.readyState === 'open') channel.send(JSON.stringify(event)); };
      const turns = new Map<string,Turn>();
      const firstDelta = new Set<string>();
      const responses = new Map<string,Turn>();
      const outputs = new Map<string,string>();
      const queue: string[] = [];
      let active: string | null = null;
      let ready = false;
      let transcriptControls = this.toolRestricted;
      const transcriptStatus = 'Inworld speech live · local controls (plan limits tool calls)';
      const localCommand = (item: string) => {
        const turn = turns.get(item);
        if (!turn || turn.snapshot.roundId !== this.hooks.snapshot().roundId) return;
        const actions = parseSpokenControls(turn.transcript);
        const start = performance.now();
        const result = this.hooks.command(actions,'inworld-stt:'+item,turn.snapshot);
        window.dispatchEvent(new CustomEvent('redline-pilot',{detail:{
          source:'inworld-stt-local-controls',transcript:turn.transcript,actions,result,
          providerMs:Math.round(start-turn.end),dispatchMs:performance.now()-start,
        }}));
        turns.delete(item);
      };
      const pump = () => {
        if (transcriptControls) { while (queue.length) localCommand(queue.shift()!); return; }
        if (active || !queue.length) return;
        active = queue.shift()!;
        send({type:'response.create', response:{metadata:{redline_item:active}}});
      };
      const snapshot = (): Turn => ({ snapshot:{...this.hooks.snapshot()},onset:performance.now(),end:performance.now(),transcript:'' });
      channel.onopen = () => send({type:'session.update',session:transcriptControls ? {...session,tools:[],tool_choice:'none'} : session});
      channel.onclose = () => fail('Radio link closed. Reconnect radio.');
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') fail('Radio link interrupted. Reconnect radio.');
      };
      channel.onmessage = event => {
        if (!current()) return;
        let e;
        try { e = JSON.parse(event.data); } catch { return; }
        const timing = (event: string, audioMs?: number) => window.dispatchEvent(new CustomEvent(
          'redline-voice-timing', {detail:{event, at:performance.now(), itemId:e.item_id, audioMs}},
        ));
        switch (e.type) {
          case 'session.updated':
            if (!ready) { ready = true; this.state('live',intents ? 'Inworld speech live · Vector online' : transcriptControls ? transcriptStatus : 'Inworld radio live'); }
            break;
          case 'input_audio_buffer.speech_started':
            timing('speech_started',e.audio_start_ms);
            providerSpeaking = true;
            turns.set(e.item_id,micOnset ? {snapshot:micOnset.snapshot,onset:micOnset.at,end:performance.now(),transcript:''} : snapshot());
            micOnset = undefined;
            this.hooks.speech?.(true);
            break;
          case 'input_audio_buffer.speech_stopped': {
            timing('speech_stopped',e.audio_end_ms);
            providerSpeaking = false;
            const t = turns.get(e.item_id) ?? snapshot();
            t.end = performance.now();
            turns.set(e.item_id,t);
            this.hooks.speech?.(false);
            break;
          }
          case 'conversation.item.input_audio_transcription.delta':
            if (!firstDelta.has(e.item_id)) { firstDelta.add(e.item_id); timing('first_delta'); }
            if(intents && typeof e.delta==='string'){
              const turn=turns.get(e.item_id)??snapshot();turns.set(e.item_id,turn);
              intents.partial(e.item_id,turn,e.delta);
            }
            break;
          case 'conversation.item.input_audio_transcription.completed': {
            timing('completed');
            firstDelta.delete(e.item_id);
            const t = turns.get(e.item_id) ?? snapshot();
            if(intents){intents.final(e.item_id,t,String(e.transcript||''));turns.delete(e.item_id);break;}
            t.transcript = cleanPilotTranscript(String(e.transcript || ''),t.onset);
            turns.set(e.item_id,t);
            if (!t.transcript) { turns.delete(e.item_id); break; }
            this.hooks.heard(t.transcript);
            queue.push(e.item_id);
            pump();
            break;
          }
          case 'response.created': {
            const source = e.response?.metadata?.redline_item ?? active;
            const t = turns.get(source);
            if (t) responses.set(e.response.id,t);
            break;
          }
          case 'response.function_call_arguments.done': {
            if (e.name !== 'pilot_command' || typeof e.call_id !== 'string') break;
            let output = outputs.get(e.call_id);
            if (!output) {
              const turn = responses.get(e.response_id) ?? (active && turns.get(active));
              try {
                const {actions} = JSON.parse(e.arguments);
                if (!turn || turn.snapshot.roundId !== this.hooks.snapshot().roundId) throw new Error('Previous round');
                if (!Array.isArray(actions) || actions.length < 1 || actions.length > 6 || actions.some(a => !a || !Object.hasOwn(options,a.verb) || (a.arg != null && !options[a.verb].includes(a.arg)))) throw new Error('Unknown control');
                const start = performance.now();
                const result = this.hooks.command(actions,e.call_id,turn.snapshot);
                output = JSON.stringify(result) ?? '{}';
                window.dispatchEvent(new CustomEvent('redline-pilot',{detail:{source:'inworld-tool-call',transcript:turn.transcript,actions,result,providerMs:Math.round(start-turn.end),dispatchMs:performance.now()-start}}));
              } catch (err) { output = JSON.stringify({ok:false,reason:err instanceof Error ? err.message : 'Invalid command'}); }
              outputs.set(e.call_id,output);
              if (outputs.size > 256) outputs.delete(outputs.keys().next().value!);
            }
            send({type:'conversation.item.create',item:{type:'function_call_output',call_id:e.call_id,output}});
            break;
          }
          case 'response.output_text.done':
            if (e.text) this.hooks.heard('Copilot · '+String(e.text).slice(0,110));
            break;
          case 'response.done':
            responses.delete(e.response?.id);
            if (active) turns.delete(active);
            active = null;
            pump();
            break;
          case 'error':
            if (/tool calling is currently restricted on your plan/i.test(e.error?.message || '')) {
              transcriptControls = this.toolRestricted = true;
              this.state('live',transcriptStatus);
              if (active) localCommand(active);
              active = null;
              pump();
              break;
            }
            fail('Inworld radio error. Reconnect radio.');
            break;
        }
      };
      await pc.setLocalDescription(await pc.createOffer());
      if (pc.iceGatheringState !== 'complete') await new Promise<void>(resolve => {
        const finish = () => { clearTimeout(timeout); pc.removeEventListener('icegatheringstatechange',check); resolve(); };
        const check = () => { if (pc.iceGatheringState === 'complete') finish(); };
        const timeout = window.setTimeout(finish,2600);
        pc.addEventListener('icegatheringstatechange',check);
      });
      if (!current()) return;
      const answer = await fetch('/api/voice/call',{method:'POST', headers:{'Content-Type':'application/sdp'},body:pc.localDescription!.sdp,signal:AbortSignal.timeout(18000)});
      if (!answer.ok) throw new Error('Inworld call failed (' + answer.status + ').');
      await pc.setRemoteDescription({type:'answer',sdp:await answer.text()});
      window.setTimeout(() => { if (current() && !ready) fail('Inworld handshake timed out. Reconnect radio.'); },14000);
    } catch (e) {
      fail(e instanceof DOMException && e.name === 'NotAllowedError' ? 'Microphone permission denied. Allow access and reconnect.' : e instanceof Error ? e.message : 'Radio connection failed.');
    }
  }
}

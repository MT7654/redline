import { Copilot, confirmationCues } from './copilot';
import type { PilotAction } from './voice';

type Bus = 'engine' | 'impact' | 'voice' | 'radio';
type Radio = 'launch' | 'split' | 'win';
const defaults: Record<Bus,number> = {engine:.6,impact:.75,voice:.8,radio:.92};
export class SuitAudio {
  private context?: AudioContext;
  private buses?: Record<Bus, GainNode>;
  private recorder?: MediaStreamAudioDestinationNode;
  private motor?: OscillatorNode;
  private turbine?: OscillatorNode;
  private thrust?: BiquadFilterNode;
  private volume = {...defaults};
  private clips = new Map<Radio,AudioBuffer>();
  private playing?: AudioBufferSourceNode;
  private copilot?: Copilot;
  private loading?: Promise<void>;
  private level = -1;
  get captureStream() { return this.recorder?.stream; }
  async start() {
    if (this.context) { await this.context.resume(); await this.loading; return; }
    const ctx = this.context = new AudioContext();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 4;
    this.recorder = ctx.createMediaStreamDestination();
    limiter.connect(ctx.destination);
    limiter.connect(this.recorder);
    const bus = (name:Bus) => {
      const g = ctx.createGain();
      g.gain.value = this.volume[name];
      g.connect(limiter);
      return g;
    };
    this.buses = {engine:bus('engine'),impact:bus('impact'),voice:bus('voice'),radio:bus('radio')};
    this.copilot = new Copilot(ctx,this.buses.voice,seconds=>{
      this.duck(seconds);
      // Leave Comet audible off-centre while Vector speaks over the centre channel.
      const gain=this.buses!.radio.gain,now=ctx.currentTime;
      gain.cancelScheduledValues(now);gain.setTargetAtTime(this.volume.radio*.42,now,.025);
      gain.setTargetAtTime(this.volume.radio,now+seconds,.08);
    });
    const rumble = ctx.createGain(); rumble.gain.value = .11; rumble.connect(this.buses.engine);
    this.motor = ctx.createOscillator(); this.motor.type = 'triangle'; this.motor.frequency.value = 46; this.motor.connect(rumble); this.motor.start();
    const turbineGain = ctx.createGain(); turbineGain.gain.value = .02; turbineGain.connect(this.buses.engine);
    this.turbine = ctx.createOscillator(); this.turbine.type = 'sine'; this.turbine.frequency.value = 148; this.turbine.connect(turbineGain); this.turbine.start();
    const air = ctx.createBuffer(2,ctx.sampleRate*2,ctx.sampleRate);
    let seed = 179;
    for(let c=0;c<2;c++) {
      const data=air.getChannelData(c);
      for(let i=0;i<data.length;i++) { seed = (1664525 * seed + 1013904223) >>> 0; data[i]=(seed/2147483648-1)*.18; }
    }
    const wind=ctx.createBufferSource(); wind.buffer=air; wind.loop=true;
    this.thrust=ctx.createBiquadFilter(); this.thrust.type='bandpass'; this.thrust.Q.value=.5; this.thrust.frequency.value=170;
    wind.connect(this.thrust); this.thrust.connect(this.buses.engine); wind.start();
    const radioLoads = (['launch','split','win'] as Radio[]).map(async name=>{
      const response = await fetch('/audio/comet-'+name+'.mp3');
      if(!response.ok) throw new Error('Comet radio audio unavailable');
      this.clips.set(name,await ctx.decodeAudioData(await response.arrayBuffer()));
    });
    this.loading = Promise.all([...radioLoads,this.copilot.load()]).then(()=>{});
    await Promise.all([ctx.resume(),this.loading]);
  }
  setVolume(bus:Bus,value:number) {
    if (!(bus in defaults)) return;
    this.volume[bus]=Math.max(0,Math.min(1,value));
    if(this.buses && this.context) this.buses[bus].gain.setTargetAtTime(this.volume[bus],this.context.currentTime,.035);
  }
  speed(level:number) {
    if(!this.context || !this.motor || !this.turbine || !this.thrust || level===this.level) return;
    this.level=level;
    const now=this.context.currentTime, n=Math.max(0,Math.min(3,level));
    this.motor.frequency.setTargetAtTime(43+n*21,now,.12);
    this.turbine.frequency.setTargetAtTime(143+n*n*45,now,.16);
    this.thrust.frequency.setTargetAtTime(170+n*n*176,now,.14);
  }
  private tone(freq:number,end:number,duration:number,wave:OscillatorType,amplitude:number,delay=0,pan=0,bus:Bus='impact') {
    const ctx=this.context; if(!ctx||!this.buses) return;
    const t=ctx.currentTime+delay, osc=ctx.createOscillator(),gain=ctx.createGain(),stereo=ctx.createStereoPanner();
    osc.type=wave; osc.frequency.setValueAtTime(freq,t); osc.frequency.exponentialRampToValueAtTime(end,t+duration);
    gain.gain.setValueAtTime(.0001,t); gain.gain.exponentialRampToValueAtTime(amplitude,t+.008); gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
    stereo.pan.value=pan; osc.connect(gain);gain.connect(stereo);stereo.connect(this.buses[bus]);osc.start(t);osc.stop(t+duration+.01);
    osc.onended=()=>{osc.disconnect();gain.disconnect();stereo.disconnect();};
  }
  private duck(seconds:number) {
    const ctx=this.context, g=this.buses?.engine.gain;
    if(!ctx || !g) return;
    const t=ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(this.volume.engine*.28,t,.025);
    g.setTargetAtTime(this.volume.engine,t+seconds,.12);
  }
  cue(name:string) {
    switch(name){
      case 'launch': this.tone(180,38,.22,'sawtooth',.16,0,-.5); this.tone(52,340,.78,'triangle',.16,.12,.35); break;
      case 'brake': this.tone(420,60,.48,'sawtooth',.09,0,-.25);break;
      case 'lock': this.tone(680,680,.06,'sine',.16,0,0,'voice');this.tone(1020,1020,.11,'sine',.16,.085,0,'voice');break;
      case 'pulse': this.tone(2500,570,.035,'square',.09,0,.5);this.tone(840,93,.22,'sawtooth',.16,.018,.5);break;
      case 'hit': this.duck(.27);this.tone(1800,185,.10,'sawtooth',.25,0,-.12);this.tone(117,35,.4,'triangle',.38,.015);break;
      case 'miss': this.tone(840,260,.21,'sine',.09,0,.6);break;
      case 'missile':this.tone(82,260,.24,'sawtooth',.11,0,.4);this.tone(240,58,.58,'triangle',.16,.08,-.35);break;
      case 'blast':this.tone(130,930,.18,'sine',.20,0,.35);this.tone(410,48,.40,'triangle',.27,.16,.2);break;
      case 'echo': this.tone(290,440,.45,'sine',.23,0,-.6);this.tone(690,510,.61,'sine',.17,.14,.65);break;
      case 'warning': this.tone(480,570,.12,'square',.09,0,-.35);this.tone(480,570,.12,'square',.09,.21,-.35);break;
      case 'shield': this.tone(105,610,.27,'triangle',.18,0,-.4);this.tone(160,750,.24,'sine',.1,.065,.4);break;
      case 'save': this.tone(110,30,.57,'sine',.4);this.tone(1500,310,.56,'sine',.17,.035,-.4);break;
      case 'damage': this.duck(.2);this.tone(204,38,.18,'square',.23,0,-.64);this.tone(92,39,.34,'triangle',.22,.035);break;
      case 'win': [440,554,660,880].forEach((f,i)=>this.tone(f,f,.32,'sine',.11,i*.10));break;
      case 'loss': this.tone(178,41,.7,'triangle',.24);break;
    }
  }
  interruptRadio() { if(this.playing){try{this.playing.stop();}catch{} this.playing=undefined;} }
  interruptSpeech() { this.interruptRadio();this.copilot?.interrupt(); }
  confirm(actions:PilotAction[],response:unknown,phase?:string) { this.copilot?.say(confirmationCues(actions,response,phase)); }
  speakFeedback(value:string) { this.copilot?.feedback(value); }
  radio(line:Radio,onStarted?:()=>void) {
    const ctx=this.context, buffer=this.clips.get(line);
    if(!ctx||!this.buses||!buffer) return;
    this.interruptRadio();
    const s=this.playing=ctx.createBufferSource(), filter=ctx.createBiquadFilter(),p=ctx.createStereoPanner();
    filter.type='highpass';filter.frequency.value=290; p.pan.value=line==='launch'?-.38:line==='split'?.46:-.2;
    s.buffer=buffer;s.connect(filter);filter.connect(p);p.connect(this.buses.radio);
    this.duck(buffer.duration);s.start();onStarted?.();
    s.onended=()=>{s.disconnect();filter.disconnect();p.disconnect();if(this.playing===s)this.playing=undefined;};
  }
}

import clips from './copilot-clips.json';
import type { PilotAction } from './voice';

type CueId = keyof typeof clips;
const weaponCues = {
  pulse: { selected: 'pulseSelected', fired: 'pulse' },
  echo: { selected: 'echoSelected', fired: 'echo' },
  missile: { selected: 'missileSelected', fired: 'missile' },
  blast: { selected: 'blastSelected', fired: 'blast' },
} as const;

function weaponConfirmation(arg: string | undefined, message: string, event: 'selected' | 'fired'): CueId {
  if(event==='fired' && /^Missiles away\s*·\s*\d+ contacts$/i.test(message))return 'missileVolley';
  const weapon = (arg?.match(/^(pulse|echo|missile|blast)$/i) || message.match(/\b(pulse|echo|missile|blast)\b/i))?.[1].toLowerCase();
  return weapon ? weaponCues[weapon as keyof typeof weaponCues][event] : 'acknowledged';
}
type Result = { ok?: boolean; reason?: string; results?: { ok: boolean; message: string }[] };
const history: {text:string; until:number}[] = [];
const controls: Record<string,CueId> = {
  launch:'launch', follow:'follow', break:'break', brake:'brake', shield:'shield',
  pause:'pause', resume:'resume', restart:'restart', turn:'turn',
};
function helpFor(phase?: string): CueId {
  if(phase === 'hangar') return 'ready';
  if(phase === 'split') return 'split';
  if(phase === 'won') return 'win';
  if(phase === 'lost') return 'loss';
  return 'pursuit';
}
function issue(message:string):CueId {
  if(/guard.*(?:recharg|low|empty|insufficient)|(?:low|insufficient).*guard/i.test(message))return 'guardLow';
  if(/recharg|cooldown/i.test(message))return 'cooling';
  if(/target|lock|no rival|no contact/i.test(message))return 'noTarget';
  if(/unknown|which|clarif|what did/i.test(message))return 'clarify';
  if(/unsupported|outside/i.test(message))return 'unsupported';
  if(/link|unavailable.*(ai|service)/i.test(message))return 'unavailable';
  return 'wait';
}
export function confirmationCues(actions:PilotAction[], raw:unknown,phase?:string): CueId[] {
  if(!raw || typeof raw!=='object')return [];
  const result=raw as Result;
  if(result.reason)return [issue(result.reason)];
  const out:CueId[]=[];
  for(const [i,step] of (result.results||[]).entries()){
    const action=actions[i]; if(!action)break;
    if(!step.ok){out.push(issue(step.message));break;}
    if(action.verb==='select' || action.verb==='color'){
      const next=actions.slice(i+1).find(later=>later.verb!=='select' && later.verb!=='color');
      if(next?.verb==='fire')continue;
    }
    const arg=action.arg;
    switch(action.verb){
      case 'help':{
        const advice=step.message;
        out.push(/resume/i.test(advice)?'pauseHelp':/launch|leave the bay/i.test(advice)?'bayHelp':
          /another flight/i.test(advice)?'replayHelp':/shield|before impact/i.test(advice)?'huntIncoming':
          /guard|hunt|enemy|rival|missile|acquire a contact|cinderwing|vesper/i.test(advice)?'huntHelp':
          /identify|echo/i.test(advice)?'split':/your target/i.test(advice)?'exposed':helpFor(phase));
        break;
      }
      case 'health':
      case 'guardStatus':
      case 'status':{
        const hp=step.message.match(/rival health\s+(\d)\s+(?:of|\/)\s+(\d)/i);
        const charge=step.message.match(/guard\s+(\d+)\s*(?:percent|%)/i);
        const hpCue=hp&&('health'+hp[1]+'Of'+hp[2]);
        const guardCue=charge&&('guard'+charge[1]);
        if(hpCue&&Object.hasOwn(clips,hpCue))out.push(hpCue as CueId);
        if(guardCue&&Object.hasOwn(clips,guardCue))out.push(guardCue as CueId);
        const hull=step.message.match(/hull\D*([0-3])/i)?.[1];
        const tags=step.message.match(/([0-2])(?:\s*\/\s*2)?\s*tags?/i)?.[1];
        if(hull)out.push(('hull'+hull) as CueId);
        if(tags)out.push(('tags'+tags) as CueId);
        if(!hull && !tags && !hp && !charge)out.push('acknowledged');
        break;
      }
      case 'speed':out.push(arg && ['boost','cruise','slow','hover'].includes(arg)?arg as CueId:'acknowledged');break;
      case 'lock':out.push(arg==='all' && !/\b1 contact\b/i.test(step.message)?'lockAll':'lock');break;
      case 'color':out.push(arg==='cyan' || arg==='amber' || arg==='violet' ? arg : 'acknowledged');break;
      case 'select':out.push(weaponConfirmation(arg,step.message,'selected'));break;
      case 'fire':if(!/queued/i.test(step.message))out.push(weaponConfirmation(arg,step.message,'fired'));break;
      case 'lane':out.push(arg==='up'?'climb':'dive');break;
      case 'bank':out.push(arg==='left'?'left':'right');break;
      default:out.push(controls[action.verb]??'acknowledged');
    }
  }
  return out;
}

export function cleanPilotTranscript(text:string, onset:number) {
  let line=text.replace(/\b(?:first flight|pick one|(?:okay[, ]+)?second flight)\b[.,!?\s]*/gi,'').trim();
  // Remove only recent onboard playback; the same words may be an intentional pilot request later.
  for(const entry of history){
    if(entry.until < onset-1500)continue;
    const words=entry.text.toLowerCase().match(/[a-z0-9]+/g)??[];
    if(words.length)line=line.replace(new RegExp('\\b'+words.join('[\\s.,!?-]+')+'\\b[.,!?\\s]*','gi'),'').trim();
  }
  return line;
}

export class Copilot {
  private buffer?:AudioBuffer;
  private current?:AudioBufferSourceNode;
  private queue:CueId[]=[];
  constructor(private ctx:AudioContext,private bus:GainNode,private duck:(duration:number)=>void){}
  async load(){
    const response=await fetch('/audio/vector.mp3');
    if(!response.ok)throw Error('Vector copilot audio is unavailable.');
    this.buffer=await this.ctx.decodeAudioData(await response.arrayBuffer());
  }
  interrupt(){
    this.queue=[];
    if(this.current){const source=this.current;this.current=undefined;source.stop();}
  }
  feedback(value:string){
    const id=Object.hasOwn(clips,value)?value as CueId
      :value==='no-target'?'noTarget'
      :['hangar','launch','pursuit','ending','won','lost'].includes(value)?helpFor(value)
      :issue(value);
    this.say([id]);
  }
  say(ids:CueId[]){
    if(!this.buffer || !ids.length)return;
    this.interrupt();this.queue=[...ids];this.next();
  }
  private next(){
    const id=this.queue.shift();if(!id || !this.buffer)return;
    const line=clips[id],ctx=this.ctx,source=ctx.createBufferSource();
    const filter=ctx.createBiquadFilter(); filter.type='highpass';filter.frequency.value=145;
    source.buffer=this.buffer;source.connect(filter);filter.connect(this.bus);
    this.duck(line.duration);this.current=source;
    const detail={id,playbackId:crypto.randomUUID(),text:line.text,voice:'Fiona',speaker:'Vector'};
    const announce=(event:string)=>window.dispatchEvent(new CustomEvent('redline-copilot',{detail:{...detail,event,at:performance.now()}}));
    const entry={text:line.text,until:performance.now()+line.duration*1000};history.push(entry);
    if(history.length>24)history.shift();
    source.start(ctx.currentTime,line.offset,line.duration);announce('start');
    source.onended=()=>{
      const completed=this.current===source;source.disconnect();filter.disconnect();
      entry.until=performance.now();announce(completed?'end':'interrupted');
      if(completed){this.current=undefined;this.next();}
    };
  }
}

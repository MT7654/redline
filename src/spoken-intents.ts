import { cleanPilotTranscript } from './copilot';
import { repairPilotSpeech } from './speech-match';
import type { PilotAction, VoiceSnapshot } from './voice';

export type IntentResult = {actions:PilotAction[]; feedback?:string; source?:string;correctedText?:string};
export type IntentHooks = {
  quickActions?:(text:string)=>PilotAction[];
  resolveIntent?:(text:string,context:VoiceSnapshot)=>Promise<IntentResult>;
  feedback?:(message:string)=>void;
};
type Hooks = IntentHooks & {
  snapshot:()=>VoiceSnapshot;
  heard:(text:string)=>void;
  command:(actions:PilotAction[],callId:string,snapshot:VoiceSnapshot)=>unknown;
};
export type SpeechTurn = {
  snapshot:VoiceSnapshot; onset:number; end:number; transcript:string;
  partial?:string; changedAt?:number; early?:PilotAction[]; complete?:boolean; afterEarly?:VoiceSnapshot;
};
// Bare "shield" can still grow into "shield status".
const streamingVerbs=new Set(['speed','brake','pause','resume','lock','follow','bank','lane','status','guardStatus']);
function streamable(action:PilotAction,text:string){
  if(action.verb==='shield')return /^(?:guard up|guard now|shields? up|raise (?:my |the )?(?:guard|shields?)|brace for impact|block (?:it|that))\b/i.test(text);
  if(action.verb==='launch')return /^(?:blast off|take off|lift off)[.!]?$/i.test(text);
  return streamingVerbs.has(action.verb);
}
const controls = (actions:PilotAction[]|undefined) => actions?.length && actions.length<=3 && actions.every(a=>a && a.verb!=='unknown') ? actions : [];
function sameCommand(a:PilotAction,b:PilotAction) { return a.verb===b.verb && a.arg===b.arg; }

// Scope all dispatches to the captured utterance and connection. Slow intent resolution can
// overlap the next transcription, while commands still reach the simulation in spoken order.
export class SpokenIntents {
  private ordered:Promise<void> = Promise.resolve();
  private pending=0;
  private activePartial?:{item:string;turn:SpeechTurn;raw:string;matched:string;actions:PilotAction[]};
  private finished=new Set<string>();
  constructor(private hooks:Hooks,private connected:()=>boolean){}
  private applicable(turn:SpeechTurn) {
    const now=this.hooks.snapshot();
    return this.connected() && now.roundId===turn.snapshot.roundId && now.rival===turn.snapshot.rival;
  }
  private dispatch(item:string,turn:SpeechTurn,actions:PilotAction[],route:string,source:string,intentMs=0,feedback?:string,correctedText?:string) {
    if(!this.applicable(turn))return;
    const start=performance.now();
    const result=actions.length?this.hooks.command(actions,'inworld:'+item+':'+route,turn.snapshot):{ok:false,reason:feedback || 'Which flight control?'};
    if(!actions.length)this.hooks.feedback?.(feedback || 'Which flight control?');
    window.dispatchEvent(new CustomEvent('redline-pilot',{detail:{
      itemId:item,route,source,transcript:turn.transcript,correctedText,actions,result,intentMs,
      providerMs:Math.max(0,Math.round(start-turn.end)),dispatchMs:performance.now()-start,
    }}));
  }
  partial(item:string,turn:SpeechTurn,delta:string) {
    if(this.finished.has(item) || turn.early || !delta)return;
    // Inworld emits a revised hypothesis (e.g. "Stay tuned." followed by "Status.").
    if(delta===turn.partial)return;
    turn.partial=delta;turn.changedAt=performance.now();
    this.activePartial=undefined;
    if(!this.applicable(turn)||!this.hooks.quickActions)return;
    const raw=cleanPilotTranscript(delta,turn.onset);
    this.hooks.heard(raw);
    let matched=raw,actions=controls(this.hooks.quickActions(raw));
    if(!actions.length&&turn.snapshot.phase){
      const repair=repairPilotSpeech(raw,turn.snapshot.phase,turn.snapshot);
      if(!repair?.text)return;
      matched=repair.text;actions=controls(this.hooks.quickActions(matched));
    }
    if(actions.length===1)this.activePartial={item,turn,raw,matched,actions};
  }
  onLocalSilence(quietMs=0) {
    const candidate=this.activePartial;
    if(!candidate || this.pending || !this.hooks.quickActions)return;
    const {item,turn,raw,matched,actions}=candidate;
    if(turn.early || turn.complete || performance.now()-(turn.changedAt??Infinity)<40 || !this.applicable(turn))return;
    const action=actions[0];
    const repaired=raw!==matched;
    if(repaired&&(quietMs<100||turn.snapshot.paused||!raw.trim()))return;
    if(action.verb==='fire'){
      // Require a sentence-ended, explicitly named attack and an existing lock.
      // The verb must be explicit even when the weapon name needs repair.
      const s=turn.snapshot;
      if(quietMs<180||performance.now()-(turn.changedAt??Infinity)<100||
        !/^(?:fire|shoot|launch)\b/i.test(raw)||!/[.!]$/.test(raw)||
        !/^(?:fire|shoot|launch) (?:an? |the )?(?:pulse(?: ray)?|(?:guided )?missile|energy blast)[.!]?$/i.test(matched)||
        !s.selected||!s.locked?.some(target=>target===s.selected)||
        !['pursuit','split'].includes(s.phase??'')||s.paused)return;
    }else if(!streamable(action,matched))return;
    turn.transcript=raw;turn.early=actions;
    if(repaired)this.hooks.heard(raw+' → '+matched);
    this.activePartial=undefined;
    window.dispatchEvent(new CustomEvent('redline-voice-timing',{detail:{event:'stable_partial',itemId:item,at:performance.now()}}));
    this.dispatch(item,turn,actions,repaired?'similarity-stream':'quick-stream',repaired?'phonetic':'inworld-stt-quick',0,undefined,repaired?matched:undefined);
    turn.afterEarly=this.hooks.snapshot();
  }
  final(item:string,turn:SpeechTurn,text:string) {
    if(this.finished.has(item))return;
    this.finished.add(item);
    if(this.finished.size>256)this.finished.delete(this.finished.values().next().value!);
    if(this.activePartial?.item===item)this.activePartial=undefined;
    turn.complete=true;
    turn.transcript=cleanPilotTranscript(text,turn.onset);
    if(!turn.transcript || !this.applicable(turn))return;
    this.hooks.heard(turn.transcript);
    const start=performance.now();
    const quick=controls(this.hooks.quickActions?.(turn.transcript));
    const apply=(intent:IntentResult,route:string) => {
      if(!this.applicable(turn))return;
      let actions=intent.actions;
      if(turn.early){
        // Completed speech may append a second instruction. Never repeat the first.
        if(!actions.length || !sameCommand(turn.early[0],actions[0]))return;
        actions=actions.slice(1);
        if(!actions.length)return;
        if(turn.afterEarly&&['lock','follow'].includes(turn.early[0].verb)){
          turn.snapshot={...turn.snapshot,selected:turn.afterEarly.selected,following:turn.afterEarly.following};
        }
      }
      if(intent.correctedText)this.hooks.heard(turn.transcript+' → '+intent.correctedText);
      this.dispatch(item,turn,actions,intent.source==='phonetic'?'similarity-final':route,intent.source??'inworld-stt-interpreted',
        Math.round(performance.now()-start),intent.feedback,intent.correctedText);
    };
    if(quick.length && !this.pending){apply({actions:quick,source:'inworld-stt-quick'},'quick-final');return;}
    const intent = quick.length? Promise.resolve({actions:quick,source:'inworld-stt-quick'})
      :this.hooks.resolveIntent!(turn.transcript,turn.snapshot)
        .catch(()=>({actions:[],feedback:'unavailable',source:'unavailable'}));
    ++this.pending;
    this.ordered=this.ordered.then(async()=>apply(await intent,quick.length?'quick-final':'interpreted'))
      .finally(()=>{--this.pending;});
  }
}

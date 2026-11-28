import type {Action, Game, Snapshot} from './game';
import {repairPilotSpeech} from './speech-match';

export type PilotIntent = {actions:Action[],feedback?:string,source?:'openai'|'scope'|'local'|'phonetic'|'unavailable',correctedText?:string};
const immediate: [RegExp,Action][] = [
  [/^(?:blast ?off|blasted off|take ?off|lift ?off|launch(?: the suit)?)$/, {verb:'launch'}],
  [/^(?:boost|full (?:boost|speed|throttle)|maximum speed|speed up)$/, {verb:'speed',arg:'boost'}],
  [/^(?:brake|back off|slow down|ease off(?: the throttle)?|let (?:him|comet) (?:pass|fly (?:past|by)|go by))$/, {verb:'brake'}],
  [/^(?:hover|idle)$/, {verb:'speed',arg:'hover'}],
  [/^(?:cruise|cruising speed)$/, {verb:'speed',arg:'cruise'}],
  [/^(?:break away|stop following|disengage pursuit)$/, {verb:'break'}],
  [/^(?:shield(?:s)?(?: up)?|raise (?:the |my )?shields?)$/, {verb:'shield'}],
  [/^(?:guard(?: up| now)?|(?:activate|engage|raise|use) (?:(?:the|my|our) )?(?:guard|barrier)|block(?: (?:it|that|now|the shot))?|defend(?: me| now)?|brace(?: for impact)?)$/, {verb:'shield'}],
  [/^(?:(?:check|report|show|what(?:'s| is)) (?:my |our |the )?(?:guard|shield|barrier)(?: (?:meter|status|charge|energy|level|percentage))?|(?:guard|shield|barrier) (?:meter|status|charge|energy|level|percentage)|how much (?:guard|shield)(?: energy| charge)? (?:is left|do (?:i|we) have)(?: left)?)$/, {verb:'guardStatus'}],
  [/^(?:(?:(?:check|report|show|what(?:'s| is)) )?(?:(?:the|his|their|its|my) )?(?:(?:rival|enemy|target|comet|cinderwing|vesper)(?:'s)? )?(?:health|hit points|hp|hull)(?: status)?|how much health (?:does (?:he|it|the (?:enemy|rival|target)) have|is left)(?: left)?)$/, {verb:'status'}],
  [/^(?:reveal (?:the real (?:one|comet)|him)|echo (?:scan|pulse)|scan for holograms)$/, {verb:'fire',arg:'echo'}],
  [/^(?:fire|shoot)$/, {verb:'fire'}], [/^(?:turn around|reverse course)$/, {verb:'turn'}],
  [/^(?:switch (?:targets?|contacts?)|next target)$/, {verb:'lock',arg:'next'}],
  [/^(?:pause|hold the game)$/, {verb:'pause'}], [/^(?:resume(?: flight)?|unpause|continue)$/, {verb:'resume'}],
  [/^(?:status|systems check|report status)$/, {verb:'status'}], [/^(?:help|what (?:now|next)|what should i do)$/, {verb:'help'}],
  [/^(?:run it again|again|restart|replay|rematch|another round)$/, {verb:'restart'}],
];
function quickClause(line:string):Action|Action[]|undefined {
  const text=line.replace(/^please | please$/g,'');
  for(const [pattern,action] of immediate)if(pattern.test(text))return {...action};
  if(/^(?:fire|shoot|launch) (?:the |a )?(?:guided )?missiles? (?:at|on) (?:all(?: the)?|every) (?:targets?|contacts?|comets?|copies|holograms?)$/.test(text))
    return [{verb:'lock',arg:'all'},{verb:'fire',arg:'missile'}];
  const colors:Record<string,string>={cyan:'cyan',blue:'cyan',amber:'amber',orange:'amber',violet:'violet',purple:'violet'};
  const tint=text.match(/^(?:set (?:the )?colou?r to|change (?:the )?colou?r to|make it|switch colou?r to|colou?r) (cyan|blue|amber|orange|violet|purple)$/);
  if(tint)return {verb:'color',arg:colors[tint[1]]};
  const painted=text.match(/^(fire|shoot|launch|select|equip|switch to) (?:(?:a|an|the) )?(cyan|blue|amber|orange|violet|purple) ((?:guided )?missiles?|pulse(?: ray)?|(?:energy )?blast)$/);
  if(painted){
    const weapon=painted[3].includes('missile')?'missile':painted[3].includes('pulse')?'pulse':'blast';
    const sequence:Action[]=[{verb:'select',arg:weapon},{verb:'color',arg:colors[painted[2]]}];
    if(['fire','shoot','launch'].includes(painted[1]))sequence.push({verb:'fire',arg:weapon});
    return sequence;
  }
  const weapon=text.match(/^(fire|shoot|launch|select|equip|switch to) (?:(?:a|an|the) )?(pulse(?: ray| missile)?|echo(?: missile)?|(?:guided )?missiles?|(?:energy )?blast)$/);
  if(weapon){
    const arg=weapon[2].startsWith('pulse')?'pulse':weapon[2].startsWith('echo')?'echo':weapon[2].endsWith('blast')?'blast':'missile';
    return {verb:['fire','shoot','launch'].includes(weapon[1])?'fire':'select',arg};
  }
  const steer=text.match(/^(?:bank|veer) (left|right)$/);
  if(steer)return {verb:'bank',arg:steer[1]};
  if(/^(climb|dive)$/.test(text))return {verb:'lane',arg:text==='climb'?'up':'down'};
  const target=text.match(/^(lock(?: (?:on ?to|on|in ?to))?|mark|acquire|target|chase|follow|pursue|tail) (.+)$/);
  if(!target)return;
  const verb=/^(chase|follow|pursue|tail)$/.test(target[1])?'follow':'lock';
  const word=target[2].replace(/^the /,'');
  const arg=/^(?:all|every)(?:(?: the)? (?:contacts?|targets?|comets?|copies|clones?|holograms?))?$/.test(word)?'all':
    /^(?:one|rival|pilot) (?:who|that) (?:just )?spoke$/.test(word)?'last_rival_speaker':
    /^(?:real )?comet$/.test(word)?'comet':/^(?:cinder ?wing|demon|winged demon)$/.test(word)?'cinderwing':
    /^(?:vesper|space alien|alien)$/.test(word)?'vesper':
    /^(?:him|her|it|enemy|current enemy|rival|my target|target|selected target)$/.test(word)?'selected':undefined;
  return arg&&(arg!=='all'||verb==='lock')?{verb,arg}:undefined;
}
// Whole-clause matching keeps negation, qualifications and unfamiliar phrasing on the semantic path.
export function quickPilotActions(input:string):Action[]{
  const text=input.toLowerCase().trim().replace(/[’‘]/g,"'").replace(/[.!?]+$/g,'')
    .replace(/\b(?:brake|slow down|ease off(?: the throttle)?)\s*,?\s*(?:and\s+)?let (?:him|comet) (?:pass|fly (?:past|by)|go by)\b/g,'brake');
  const clauses=text.split(/\s*(?:[,.;!?]+\s*(?:(?:and then|and|then)\s+)?|\s+(?:and then|then|and)\s+)\s*/).filter(Boolean);
  if(!clauses.length||clauses.length>3)return [];
  const plan=clauses.map(quickClause).flat();
  return plan.length<=6&&plan.every((step):step is Action=>!!step)?plan:[];
}
export async function resolvePilotIntent(text:string,game:Game,context:Snapshot):Promise<PilotIntent>{
  const actions=quickPilotActions(text);
  if(actions.length)return {actions,source:'local'};
  const state=context.phase?context:{...game.snapshot(),...context};
  const repair=repairPilotSpeech(text,state.phase,state);
  if(repair?.feedback)return {actions:[],feedback:repair.feedback,source:'phonetic'};
  const correctedText=repair?.text;
  if(correctedText){
    const repaired=quickPilotActions(correctedText);
    if(repaired.length)return {actions:repaired,source:'phonetic',correctedText};
  }
  const number=(target:string|null|undefined)=>target==='comet'?'contact1':target==='decoy1'?'contact2':target==='decoy2'?'contact3':null;
  try{
    const response=await fetch('/api/voice/intent',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({text:correctedText??text,state:{phase:state.phase,rival:state.rival,selected:number(state.selected),locks:state.locked?.map(number),incoming:state.warning,following:number(state.following),
        lastSpeaker:number(state.lastSpeaker),targets:state.targets?.map(number),weapon:state.weapon,speed:state.speed,
        exposed:state.exposed,paused:state.paused,lastControl:state.lastControl&&state.lastControl.verb+(state.lastControl.arg?'.'+state.lastControl.arg:'')}}),signal:AbortSignal.timeout(7200)});
    if(!response.ok)return {actions:[],feedback:'unavailable',source:'unavailable'};
    const result=await response.json();
    return Array.isArray(result.actions)&&result.actions.length<=6?{...result,source:result.source==='scope'?'scope':'openai',correctedText}:{actions:[],feedback:'clarify'};
  }catch{return {actions:[],feedback:'unavailable',source:'unavailable'}}
}


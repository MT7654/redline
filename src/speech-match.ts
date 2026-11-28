import type {Phase,Snapshot} from './game';

type Domain='bay'|'flight'|'result'|'any';
type Phrase={text:string,domain:Domain,words:string[],meaning:string};
const phrases:Phrase[]=[];
function add(domain:Domain,meaning:string,...forms:string[]){
  for(const text of forms)phrases.push({text,domain,words:text.split(' '),meaning});
}
add('bay','launch','blast off','lift off','take off','launch the suit','launch');
add('flight','boost','full boost','full throttle','full speed','speed up','boost');
add('flight','brake','slow down','let him pass','ease off the throttle','brake');
add('flight','hover','hover');add('flight','cruise','cruise');
add('flight','shield','shield up','shields up','raise the shield','shield','guard up','raise my guard','block it','brace for impact');
add('flight','guardStatus','guard status','guard level','guard charge','check my guard');
add('any','health','enemy health','rival health','target health');
add('flight','turn','turn around','reverse course');
add('flight','break','break away','stop following');
add('flight','bank.left','bank left','veer left');add('flight','bank.right','bank right','veer right');
add('flight','follow','chase comet','follow comet','pursue comet');
add('flight','lock','lock onto comet','lock on to comet','lock on comet','acquire comet');
for(const rival of ['cinderwing','vesper']){
  add('flight','lock.'+rival,'lock onto '+rival,'lock on to '+rival,'target '+rival,'acquire '+rival);
  add('flight','follow.'+rival,'chase '+rival,'follow '+rival,'pursue '+rival);
}
add('flight','lock.all','lock onto all comets','lock into all comets','lock in to all comets','mark all contacts');
add('flight','lock.next','switch targets','next target');
add('flight','echo','fire echo','shoot echo');add('flight','pulse','fire pulse','shoot pulse');
add('flight','missile','fire a missile','launch a missile','shoot a missile');
add('flight','blast','fire an energy blast','shoot an energy blast');
add('flight','pulse','fire a pulse ray','shoot a pulse ray');
const discharge=new Set(['echo','pulse','missile','blast']);
add('flight','select.echo','select echo','equip echo');add('flight','select.pulse','select pulse','equip pulse');
add('any','status','systems check','report status','status');add('result','restart','run it again','another round');

// Optimal-string-alignment distance handles dropped sounds, substitutions and transpositions.
function distance(a:string,b:string):number{
  let previous=Array.from({length:b.length+1},(_,i)=>i),older=previous;
  for(let i=1;i<=a.length;i++){
    const row=[i];
    for(let j=1;j<=b.length;j++){
      let d=Math.min(row[j-1]+1,previous[j]+1,previous[j-1]+Number(a[i-1]!==b[j-1]));
      if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d=Math.min(d,older[j-2]+1);
      row.push(d);
    }
    older=previous;previous=row;
  }
  return previous[b.length];
}
function consonants(word:string){
  const folded=word.replace(/ph/g,'f').replace(/ck|qu/g,'k').replace(/gh(?=t)/g,'').replace(/(.)\1+/g,'$1');
  return folded[0]+folded.slice(1).replace(/[aeiouy]/g,'');
}
function similarity(a:string,b:string){
  if(a===b)return 1;
  if(a[0]!==b[0]||Math.abs(a.length-b.length)>3)return 0;
  const d=distance(a,b),letters=1-d/Math.max(a.length,b.length);
  if(b.length<=3&&d>1)return 0;
  const x=consonants(a),y=consonants(b);
  if(x===y&&d<=2)return .93;
  const sounds=1-distance(x,y)/Math.max(x.length,y.length);
  return .70*letters+.30*sounds;
}
const reserved=/\b(?:not|don't|dont|never|without|except|unless|if|instead|maybe|whether|why|what|when|should)\b/;
type FlightContext=Pick<Snapshot,'rival'|'warning'>;
function matchClause(line:string,phase:Phase|undefined,flight?:FlightContext):string|undefined{
  const inputWords=line.split(' ');if(inputWords.length>6||reserved.test(line))return;
  const domain=phase==='hangar'?'bay':phase==='won'||phase==='lost'?'result':'flight';
  const ranked=new Map<string,{text:string,score:number}>();
  for(const phrase of phrases){
    if(phrase.domain!=='any'&&phrase.domain!==domain)continue;
    if(flight?.rival&&['comet','cinderwing','vesper'].some(r=>r!==flight.rival&&phrase.words.includes(r)))continue;
    let words=inputWords;
    if(words.length===1&&phrase.words.length===2&&line.length>=6&&phrase.words[1].length>=3
      &&line.endsWith(phrase.words[1])&&!discharge.has(phrase.meaning)&&phrase.meaning!=='restart'){
      words=[line.slice(0,-phrase.words[1].length),phrase.words[1]];
    }
    if(phrase.words.length!==words.length)continue;
    if(discharge.has(phrase.meaning)&&words[0]!==phrase.words[0])continue;
    // Replaying a finished round is deliberate. Require the action-bearing word.
    if(phrase.domain==='result'&&words[0]!==phrase.words[0])continue;
    const scores=phrase.words.map((word,i)=>similarity(words[i],word));
    const score=scores.reduce((sum,v)=>sum+v,0)/scores.length;
    if(score<.60)continue;
    if(words.length===1){
      if(line.length<4||scores[0]<.90)continue;
    }else{
      // Short qualifiers such as "up" and "off" must agree. Never discard a
      // word to make an unrelated sentence look like a command.
      if(scores.some((v,i)=>v<.40||(phrase.words[i].length<=3&&v!==1)))continue;
      if(discharge.has(phrase.meaning)&&scores[scores.length-1]<.68)continue;
      if(!scores.includes(1)&&Math.min(...scores)<.66)continue;
    }
    const contextBonus=(flight?.warning&&phrase.meaning==='shield')||
      (flight?.rival&&phrase.words.includes(flight.rival))||phrase.domain==='bay' ? .045:0;
    const evidence=score+contextBonus;
    const previous=ranked.get(phrase.meaning);
    if(!previous||previous.score<evidence)ranked.set(phrase.meaning,{text:phrase.text,score:evidence});
  }
  const [best,runnerUp]=Array.from(ranked.values()).sort((a,b)=>b.score-a.score);
  if(best&&best.score>=.77&&(!runnerUp||best.score-runnerUp.score>=.085))return best.text;
}
export function repairPilotSpeech(input:string,phase:Phase|undefined,flight?:FlightContext){
  const raw=input.toLowerCase().replace(/[’‘]/g,"'").trim().replace(/[.!?]+$/,'')
    .replace(/^vector[,\s]+/,'').replace(/^please\s+|\s+please$/g,'');
  if(!raw||raw.length>220)return;
  if(/^(?:(?:cyan|amber|violet|blue|orange|purple) )?(?:pulse(?: ray)?|(?:guided )?missile|energy blast|echo)$/.test(raw))return {feedback:'clarify'};
  const negative=raw.match(/^(?:don't|dont|do not|never)\s+(.+)$/);
  if(negative&&!/\b(and|then|but|instead)\b|[,;]/.test(negative[1])&&matchClause(negative[1],phase))return {feedback:'hold'};
  // "Hire Pulse" may be a bad recognition of "fire Pulse"; require clarification.
  if(/^\w+ (?:(?:a|an|the) )?(?:(?:cyan|amber|violet|blue|orange|purple) )?(?:echo|pulse(?: ray)?|(?:guided )?missile|(?:energy )?blast)$/.test(raw)){
    const verb=raw.split(' ')[0];
    if(verb!=='fire'&&verb!=='shoot'&&(distance(verb,'fire')===1||distance(verb,'shoot')===1))return {feedback:'clarify'};
  }
  if(reserved.test(raw))return;
  const clauses=raw.split(/\s*(?:,\s*(?:(?:and then|and|then)\s+)?|\s+(?:and then|and|then)\s+)\s*/);
  if(clauses.length>3||clauses.some(s=>!s))return;
  let context=phase,changed=false;
  const repaired=clauses.map(clause=>{
    const found=matchClause(clause,context,flight)??clause;
    if(found!==clause)changed=true;
    if(['blast off','lift off','take off','launch the suit'].includes(found))context='launch';
    return found;
  });
  return changed?{text:repaired.join(' then ')}:undefined;
}


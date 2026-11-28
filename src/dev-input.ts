import type {Action} from './game';
import {quickPilotActions} from './intent';

// Shared by typed controls and the transcript fallback on tool-restricted Inworld plans.
export function parseSpokenControls(text:string):Action[] {
  const exact=quickPilotActions(text);
  if(exact.length)return exact;
  const clauses = text.toLowerCase()
    .replace(/(?:slow down|brake|ease off(?: the throttle)?)\s*,?\s*(?:and\s+)?let (?:him|comet) (?:pass|go by|fly (?:by|past))/g,'brake')
    .replace(/\b(?:blastoff|blasted off)\b/g,'blast off')
    .replace(/\b(?:lockon|lockon to)\b/g,'lock on')
    .split(/\s+(?:and then|and|then)\s+|[.,;!?]+/).map(s=>s.trim()).filter(Boolean);
  return clauses.map(p=>{
    const arg=/spoke|speak|speaker|talked|talking|heard/.test(p)?'last_rival_speaker':/switch targets|next/.test(p)?'next':/cinder ?wing|demon/.test(p)?'cinderwing':/vesper|alien/.test(p)?'vesper':/comet|real|genuine/.test(p)?'comet':'selected';
    if(/\b(?:don't|do not|never)\b/.test(p))return {verb:'unknown'};
    if(/\b(?:guard|shield|barrier)\b/.test(p)&&/\b(?:how much|how full|status|charge|energy|percentage|level|left)\b/.test(p))return {verb:'guardStatus'};
    if(/\b(?:health|hit points|hull)\b/.test(p))return {verb:'status'};
    if(/\b(?:again|restart|replay|rematch)\b/.test(p))return {verb:'restart'};
    if(/\b(?:blast off|take off|lift off|liftoff)\b|^launch(?: the suit)?$/.test(p))return {verb:'launch'};
    if(/\bbrake\b|let .*?(?:pass|past|by|overtake)|ease off/.test(p))return {verb:'brake'};
    if(/\b(?:boost|full speed|full throttle|half speed|slow|cruise|hover)\b/.test(p))return {verb:'speed',arg:/boost|full/.test(p)?'boost':/slow/.test(p)?'slow':/hover/.test(p)?'hover':'cruise'};
    if(/break away|cancel|stop following/.test(p))return {verb:'break'};
    if(/\b(?:follow|chase|pursue|track|tail)\b|stay with|after him|on his tail/.test(p))return {verb:'follow',arg};
    if(/\block\b|switch targets|target (?:the|comet)|acquire/.test(p))return {verb:'lock',arg};
    if(/\b(?:shields?|guard|block|barrier|defend|brace)\b/.test(p))return {verb:'shield'};
    const namedAttack=/\b(?:pulse ray|pulse missile)\b/.test(p)?'pulse':/\bmissiles?\b/.test(p)?'missile':/\benergy blast\b/.test(p)?'blast':null;
    if(namedAttack&&/^(?:select|switch to|equip|arm|fire|shoot|launch)\b/.test(p))return {verb:/^(?:fire|shoot|launch)\b/.test(p)?'fire':'select',arg:namedAttack};
    if(/select|switch to|equip|arm (?:the |a )?(?:pulse|echo)/.test(p))return {verb:'select',arg:/echo/.test(p)?'echo':/pulse/.test(p)?'pulse':'unknown'};
    if(/\b(?:fire|reveal|shoot|unmask|send|launch|ping)\b/.test(p)){
      if(/\b(?:echo|reveal|unmask|ping)\b/.test(p))return {verb:'fire',arg:'echo'};
      if(/\bpulse\b/.test(p))return {verb:'fire',arg:'pulse'};
      if(/^(?:please )?(?:fire|shoot)(?: (?:now|it|him|them|(?:a|the|my|your) missile|at (?:him|comet|the target)))?(?: please)?$/.test(p))return {verb:'fire'};
      return {verb:'unknown'};
    }
    if(/climb|dive/.test(p))return {verb:'lane',arg:/climb/.test(p)?'up':'down'};
    if(/bank|veer/.test(p))return {verb:'bank',arg:/left/.test(p)?'left':/right/.test(p)?'right':'unknown'};
    if(/turn around|reverse course/.test(p))return {verb:'turn'};
    if(/status|systems check/.test(p))return {verb:'status'};
    if(/unpause|resume|continue/.test(p))return {verb:'resume'};
    if(/pause/.test(p))return {verb:'pause'};
    return {verb:'unknown'};
  });
}
export const parseDevelopmentInput = parseSpokenControls;

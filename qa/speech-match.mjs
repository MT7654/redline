import assert from 'node:assert/strict';
import {repairPilotSpeech} from '../src/speech-match.ts';
const tests=[
  ['Bas off.','hangar',{text:'blast off'}],['Bass off','hangar',{text:'blast off'}],['Basoff','hangar',{text:'blast off'}],
  ['Chase comment','pursuit',{text:'chase comet'}],['Shild up','split',{text:'shield up'}],
  ['Full boos','pursuit',{text:'full boost'}],['Bank lift','split',{text:'bank left'}],
  ['Booost','pursuit',{text:'boost'}],['Breake','pursuit',{text:'brake'}],['Hoover','pursuit',{text:'hover'}],
  ['Lock onto all comments','split',{text:'lock onto all comets'}],
  ['Bas off then full boos','hangar',{text:'blast off then full boost'}],
  ['Bas off and give me some altitude','hangar',{text:'blast off then give me some altitude'}],
  ["Don't bas off",'hangar',{feedback:'hold'}],['Do not blast off','hangar',{feedback:'hold'}],
  ['Hire Pulse','split',{feedback:'clarify'}],['Fire pullse','pursuit',{text:'fire pulse'}],
  ['Pulse','pursuit',{feedback:'clarify'}],['Fire pols','pursuit',{text:'fire pulse'}],
  ['Gard up','pursuit',{text:'guard up'}],['Fire balls','pursuit',undefined],
  ['When I say bas off','hangar',undefined],['Blast office','hangar',undefined],['Pass off','hangar',undefined],
  ['Take the bus home','hangar',undefined],['Bas off','split',undefined],['firepower','split',undefined],
];
for(const [raw,phase,expected] of tests)assert.deepEqual(repairPilotSpeech(raw,phase),expected,raw);
console.log(tests.length+' command similarity, context, and near-miss checks passed.');


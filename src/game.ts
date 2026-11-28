export type Speed = 'hover' | 'slow' | 'cruise' | 'boost';
export type Target = 'comet' | 'decoy1' | 'decoy2';
export type Phase = 'hangar' | 'launch' | 'pursuit' | 'split' | 'ending' | 'won' | 'lost';
export type Action = {verb:string, arg?:string};
export const attacks={
  pulse:{label:'Pulse ray',flight:.18,recharge:2},
  missile:{label:'Missile',flight:.70,recharge:2.8},
  blast:{label:'Energy blast',flight:.48,recharge:2.4},
} as const;
export type Attack=keyof typeof attacks;
export const palette={cyan:'#66eaff',amber:'#ffad41',violet:'#c383ff'};
export type AttackColor=keyof typeof palette;
export type Weapon=Attack|'echo';
const isAttack=(value:unknown):value is Attack=>typeof value==='string'&&Object.hasOwn(attacks,value);
export type Snapshot = {roundId:number, lastSpeaker:string|null, selected:string|null, phase?:Phase, targets?:Target[],
  following?:Target|null, locked?:Target[], leftmost?:Target, rightmost?:Target, speed?:Speed, weapon?:Weapon, exposed?:boolean, paused?:boolean,
  colors?:Record<Attack,AttackColor>,lastControl?:Action|null, referent?:Target|null};
export type CommandResult = {ok:boolean,reason?:string,results?:{ok:boolean,message:string}[]};
export const speedLevels: Speed[] = ['hover','slow','cruise','boost'];

export class Game {
  roundId=1; phase:Phase='hangar'; elapsed=0; clock=0; paused=false;
  tags=0; hull=3; shieldSaves=0; speed:Speed='hover'; lane=0; bank=0; heading=0;
  selected:Target|null=null; following:Target|null=null; lastSpeaker:Target|null=null;
  locked:Target[]=[];
  private lastControl:Action|null=null;
  weapon:Weapon='pulse'; pulseReady=0; echoReady=0; shieldReady=0; shieldUntil=0; exposedUntil=0;
  colors:Record<Attack,AttackColor>={pulse:'cyan',missile:'amber',blast:'violet'};
  warning=false; event='ready'; lastEventTime=0;
  nextImpact=19; private echoAt=Infinity; private revealPending=false;
  private attackOnReturn:Attack|null=null;
  private scoreAt=Infinity; private ejectAt=Infinity; private splitRadioAt=Infinity;
  targets:Target[]=['comet'];
  private calls=new Map<string,CommandResult>();
  private shot:{at:number,target:Target,valid:boolean}|null=null;
  onEvent: (name:string,target?:Target)=>void=()=>{};
  emit(name:string,target?:Target){this.event=name;this.lastEventTime=this.clock;this.onEvent(name,target)}
  snapshot():Snapshot{return {roundId:this.roundId,selected:this.selected,lastSpeaker:this.lastSpeaker,phase:this.phase,
    following:this.following,locked:[...this.locked],targets:this.exposedUntil>this.clock?['comet']:[...this.targets],speed:this.speed,
    weapon:this.weapon,colors:{...this.colors},exposed:this.exposedUntil>this.clock,paused:this.paused,lastControl:this.lastControl}}
  guidance(){
    if(this.paused)return 'Resume flight when ready';
    if(this.phase==='hangar')return 'Launch to leave the bay';
    if(this.phase==='lost'||this.phase==='won')return 'Ready for another flight';
    if(this.warning)return 'Raise your shield before impact';
    if(this.phase==='split'&&this.clock>=this.exposedUntil)return 'Use Echo to identify the real Comet';
    return this.selected?'Fire a missile, pulse ray or energy blast':'Acquire a contact, then fire';
  }
  commands(actions:Action[],id:string,context:Snapshot):CommandResult{
    if(context.roundId!==this.roundId)return {ok:false,reason:'Previous round'};
    const previous=this.calls.get(id);if(previous)return previous;
    if(!Array.isArray(actions)||actions.length<1||actions.length>3)return {ok:false,reason:'Use one to three actions'};
    const results=[];
    const resolved={...context};
    let scanStarted=false;
    for(const action of actions){
      const weapon=action.arg??this.weapon;
      const result=scanStarted&&this.revealPending&&this.phase==='split'&&action.verb==='fire'&&isAttack(weapon)
        ?this.queueAttack(weapon):this.apply(action,resolved);
      results.push(result); if(!result.ok||action.verb==='restart')break;
      if(action.verb==='fire'&&this.weapon==='echo')scanStarted=true;
      if(action.verb==='lock'){resolved.selected=this.selected;resolved.referent=this.selected}
      if(action.verb==='follow'){resolved.following=this.following;resolved.referent=this.following}
      if(action.verb!=='status'&&action.verb!=='help')this.lastControl={...action};
    }
    const response={ok:results.every(r=>r.ok),results};
    this.calls.set(id,response);return response;
  }
  private queueAttack(weapon:Attack){
    if(this.pulseReady>this.echoAt)return {ok:false,message:'Attack recharging'};
    this.attackOnReturn=weapon;
    return {ok:true,message:attacks[weapon].label+' queued for the Echo return'};
  }
  private apply(action:Action,context:Snapshot){
    const ok=(message:string)=>({ok:true,message}),fail=(message:string)=>({ok:false,message});
    if(!action||typeof action.verb!=='string')return fail('Unknown command');
    const {verb,arg}=action;
    if(verb==='help')return ok(this.guidance());
    if(verb==='status')return ok(this.phase+' · '+this.tags+'/2 tags · hull '+this.hull);
    if(verb==='restart'){
      if(this.phase!=='won'&&this.phase!=='lost')return fail('Finish the round first');
      const roundId=this.roundId+1, onEvent=this.onEvent;
      const colors={...this.colors};
      Object.assign(this,new Game(),{roundId,onEvent,colors});this.emit('restart');return ok('Launch bay ready');
    }
    if(verb==='pause'){this.paused=true;return ok('Flight paused')}
    if(verb==='resume'){this.paused=false;return ok('Flight resumed')}
    if(this.paused)return fail('Resume flight first');
    if(verb==='launch'){
      if(this.phase!=='hangar')return fail('Already in flight');
      this.phase='launch';this.speed='cruise';this.emit('launch');return ok('Launch authorised');
    }
    if(['hangar','launch','pursuit','split'].includes(this.phase)){
      if(verb==='select'){
        if(!isAttack(arg)&&arg!=='echo')return fail('Choose an attack or Echo');
        this.attackOnReturn=null;this.weapon=arg;return ok(arg+' selected');
      }
      if(verb==='color'){
        if(!arg||!Object.hasOwn(palette,arg))return fail('Choose cyan, amber or violet');
        if(!isAttack(this.weapon))return fail('Select an attack to change its color');
        this.colors[this.weapon]=arg as AttackColor;
        return ok(attacks[this.weapon].label+' · '+arg);
      }
    }
    if(!['launch','pursuit','split'].includes(this.phase))return fail(this.phase==='hangar'?'Launch to leave the bay':'Round complete');
    const visible=this.exposedUntil>this.clock?['comet' as Target]:this.targets;
    const contacts=context.targets??visible;
    const byNumber:Record<string,Target>={contact1:'comet',contact2:'decoy1',contact3:'decoy2'};
    const target=arg==='last_rival_speaker'?context.lastSpeaker:arg==='selected'?(context.referent??context.selected??context.following??(contacts.length===1?contacts[0]:null)):
      arg==='next'?contacts[(contacts.indexOf(context.selected as Target)+1)%contacts.length]:
      arg==='leftmost'?context.leftmost:arg==='rightmost'?context.rightmost:
      arg==='comet'?'comet':byNumber[arg??''];
    switch(verb){
      case 'brake':this.speed='slow';this.following=null;this.emit('brake');return ok('Braking · rival passing');
      case 'break':this.following=null;return ok('Pursuit cancelled');
      case 'speed':
        if(!speedLevels.includes(arg as Speed))return fail('Choose a speed');
        this.speed=arg as Speed; if(arg==='slow'||arg==='hover')this.emit('brake');
        return ok('Throttle · '+arg);
      case 'lock':case 'follow':
        if(verb==='lock'&&arg==='all'){
          this.locked=contacts.filter(id=>visible.includes(id));
          if(!this.locked.length)return fail('No rival identified');
          this.selected=this.locked.includes(context.selected as Target)?context.selected as Target:this.locked[0];
          this.emit('lock');return ok(this.locked.length===1?'1 contact locked':'All '+this.locked.length+' contacts locked');
        }
        if(!visible.includes(target as Target))return fail('No rival identified');
        if(verb==='lock'){this.selected=target as Target;this.locked=[this.selected];this.emit('lock')}else this.following=target as Target;
        return ok(verb==='lock'?'Target locked':'Pursuit engaged');
      case 'lane':if(arg!=='up'&&arg!=='down')return fail('Choose up or down');
        this.lane=Math.max(-1,Math.min(1,this.lane+(arg==='up'?1:-1)));return ok('Altitude changed');
      case 'bank':if(arg!=='left'&&arg!=='right')return fail('Choose left or right');
        this.bank=Math.max(-1,Math.min(1,this.bank+(arg==='left'?-1:1)));return ok('Flight path changed');
      case 'turn':this.heading+=Math.PI;this.following=null;return ok('Turning around');
      case 'shield':
        if(this.clock<this.shieldReady)return fail('Shield recharging');
        this.shieldUntil=this.clock+3;this.shieldReady=this.clock+6;this.emit('shield');return ok('Shield up');
      case 'fire':
        if(arg!==undefined&&!isAttack(arg)&&arg!=='echo')return fail('Unknown weapon');
        if(arg!==undefined)this.weapon=arg;
        if(this.weapon==='echo'){
          if(this.clock<this.echoReady)return fail('Echo recharging');
          this.echoReady=this.clock+5;this.echoAt=this.clock+.65;this.revealPending=this.phase==='split';
          this.emit('echo');return ok('Echo away');
        }
        const aimed=context.selected as Target|null;
        if(!aimed||!visible.includes(aimed)||!this.locked.includes(aimed))return fail('Lock a target first');
        if(this.clock<this.pulseReady)return fail('Attack recharging');
        const spec=attacks[this.weapon],arrival=this.clock+spec.flight;
        this.attackOnReturn=null;this.pulseReady=this.clock+spec.recharge;
        this.shot={at:arrival,target:aimed,valid:this.phase!=='split'||this.exposedUntil>arrival};
        this.emit(this.weapon,aimed);return ok(spec.label+' away');
      default:return fail('Unknown command');
    }
  }
  tick(dt:number){
    if(this.paused||this.phase==='hangar'||this.phase==='won'||this.phase==='lost')return;
    this.clock+=dt;
    if(this.phase==='ending'){
      if(this.clock>=this.ejectAt){this.ejectAt=Infinity;this.emit('win');this.emit('radio-win')}
      if(this.clock>=this.scoreAt){this.phase='won';this.emit('score')}
      return;
    }
    if(this.phase==='launch'&&this.clock>=1.45){this.phase='pursuit';this.emit('radio-launch')}
    if(this.phase!=='launch')this.elapsed+=dt;
    if(this.shot&&this.clock>=this.shot.at){
      const shot=this.shot;this.shot=null;
      if(shot.target==='comet'&&shot.valid){
        this.tags++;this.emit('hit',shot.target);
        if(this.tags===1){
          this.phase='split';this.targets=['comet','decoy1','decoy2'];this.selected=null;this.locked=[];
          this.following=null;this.splitRadioAt=this.clock+.65;
        }else{
          this.phase='ending';this.warning=false;this.ejectAt=this.clock+.38;this.scoreAt=this.clock+2.1;return;
        }
      }else{
        if(shot.target!=='comet'){
          this.targets=this.targets.filter(id=>id!==shot.target);
          this.locked=this.locked.filter(id=>id!==shot.target);
          if(this.selected===shot.target)this.selected=this.locked[0]??null;
          if(this.following===shot.target)this.following=null;
        }
        this.emit('miss',shot.target);
      }
    }
    if(this.clock>=this.splitRadioAt){this.splitRadioAt=Infinity;this.emit('radio-split')}
    if(this.clock>=this.echoAt){
      this.echoAt=Infinity;
      if(this.revealPending){
        this.revealPending=false;this.exposedUntil=this.clock+8;this.selected='comet';this.locked=['comet'];this.emit('reveal');
        if(this.attackOnReturn){
          const weapon=this.attackOnReturn;this.attackOnReturn=null;
          const result=this.apply({verb:'fire',arg:weapon},this.snapshot());
          if(result.ok)this.emit('queued-'+weapon);
        }
      }
    }
    if(this.elapsed>=this.nextImpact-4&&!this.warning){this.warning=true;this.emit('warning')}
    if(this.elapsed>=this.nextImpact){
      this.nextImpact+=20;this.warning=false;
      if(this.shieldUntil>this.clock){this.shieldSaves++;this.shieldUntil=0;this.emit('save')}
      else {this.hull--;this.emit('damage')}
    }
    if(!this.hull||this.elapsed>=90){this.phase='lost';this.warning=false;this.emit('loss')}
  }
}

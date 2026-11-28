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
  rival?:string,warning?:boolean,colors?:Record<Attack,AttackColor>,lastControl?:Action|null, referent?:Target|null};
export type CommandResult = {ok:boolean,reason?:string,results?:{ok:boolean,message:string}[]};
export const speedLevels: Speed[] = ['hover','slow','cruise','boost'];

export const rivals=[
  {id:'comet',name:'Comet',hp:3,attack:'Tracer burst',interval:13},
  {id:'cinderwing',name:'Cinderwing',hp:4,attack:'Diving strike',interval:11},
  {id:'vesper',name:'Vesper',hp:5,attack:'Gravity orb',interval:12},
] as const;
export class Game {
  rivalIndex=0; health:number=rivals[0].hp; defeated=0; guard=100;
  private stageStart=0; private recoverUntil=0; private regenAfter=0;
  private woundedAt=-Infinity;private bossAnnounced=false;
  get bossAge(){return this.clock-this.stageStart}
  get woundAge(){return this.clock-this.woundedAt}
  get exposureRemaining(){
    const until=this.rival.id==='vesper'?Math.max(this.exposedUntil,this.recoverUntil):this.exposedUntil;
    return Math.max(0,until-this.clock);
  }
  get bossWounded(){return this.rival.id==='vesper'&&this.health<=2}
  get bossState():'entrance'|'armored'|'charging'|'exposed'|'defeated'{
    if(this.rival.id!=='vesper')return 'armored';
    if(!this.health)return 'defeated';
    if(this.exposureRemaining>0)return 'exposed';
    if(this.warning)return 'charging';
    return this.bossAge<1.8?'entrance':'armored';
  }
  get rival(){return rivals[this.rivalIndex]}
  get maneuver(): 'steady'|'windup'|'evade'|'recover' {
    if(this.clock<this.recoverUntil)return 'recover';
    if(this.warning)return 'windup';
    const t=(this.clock-this.stageStart)%9;
    return t<4?'steady':t<4.8?'windup':t<6?'evade':t<8?'recover':'steady';
  }
  get evadeOffset(){
    const retreat=this.woundAge<1.45?2.6*Math.sin(Math.PI*this.woundAge/1.45):0;
    return retreat+(this.maneuver==='evade'?Math.sin(Math.PI*((this.clock-this.stageStart)%9-4.8)/1.2)*4.5:0);
  }
  get shotAimOffset(){const shot=this.shots.find(s=>s.target==='comet');return shot?shot.aim-this.evadeOffset:0}
  get shellClosed(){return this.rival.id==='vesper'&&this.bossState!=='exposed'&&this.bossState!=='defeated'}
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
  private shots:{at:number,target:Target,weapon:Attack,aim:number}[]=[];
  onEvent: (name:string,target?:Target)=>void=()=>{};
  emit(name:string,target?:Target){this.event=name;this.lastEventTime=this.clock;this.onEvent(name,target)}
  snapshot():Snapshot{return {rival:this.rival.id,warning:this.warning,roundId:this.roundId,selected:this.selected,lastSpeaker:this.lastSpeaker,phase:this.phase,
    following:this.following,locked:[...this.locked],targets:this.exposedUntil>this.clock?['comet']:[...this.targets],speed:this.speed,
    weapon:this.weapon,colors:{...this.colors},exposed:this.rival.id==='vesper'?this.bossState==='exposed':this.exposedUntil>this.clock,paused:this.paused,lastControl:this.lastControl}}
  guidance(){
    if(this.paused)return 'Resume flight when ready';
    if(this.phase==='hangar')return 'Launch to leave the bay';
    if(this.phase==='lost'||this.phase==='won')return 'Ready for another flight';
    if(this.phase==='ending')return 'Sector clear · all rivals defeated';
    if(this.warning)return this.shieldUntil>this.clock?'Shield up · awaiting impact':'Raise your shield before impact';
    if(this.phase==='split'&&this.targets.length>1&&this.clock>=this.exposedUntil)return 'Use Echo or lock all contacts and fire missiles';
    if(this.shellClosed)return 'Echo opens the shell · guard the gravity orb';
    if(this.maneuver==='evade')return 'Rival evading · wait for the opening';
    return this.selected?'Fire a missile, pulse ray or energy blast':'Acquire a contact, then fire';
  }
  commands(actions:Action[],id:string,context:Snapshot):CommandResult{
    if(context.rival&&context.rival!==this.rival.id)return {ok:false,reason:'Contact changed'};
    if(context.roundId!==this.roundId)return {ok:false,reason:'Previous round'};
    const previous=this.calls.get(id);if(previous)return previous;
    if(!Array.isArray(actions)||actions.length<1||actions.length>6)return {ok:false,reason:'Use one to six control steps'};
    const results=[];
    const resolved={...context};
    let scanStarted=false;
    for(const action of actions){
      const weapon=action.arg??this.weapon;
      const result=scanStarted&&this.revealPending&&action.verb==='fire'&&isAttack(weapon)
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
    const guardLevel=Math.floor(this.guard/10)*10;
    if(verb==='guardStatus')return ok('Guard '+guardLevel+' percent');
    if(verb==='status'||verb==='health')return ok('Rival health '+this.health+' of '+this.rival.hp+' · Guard '+guardLevel+' percent · Hull '+this.hull);
    if(verb==='restart'){
      if(this.phase!=='won'&&this.phase!=='lost')return fail('Finish the round first');
      const roundId=this.roundId+1, onEvent=this.onEvent;
      const colors={...this.colors};
      Object.assign(this,new Game(),{roundId,onEvent,colors});this.emit('restart');
      this.phase='launch';this.speed='cruise';this.emit('launch');return ok('New hunt launched');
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
      arg===this.rival.id?'comet':byNumber[arg??''];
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
        if(this.clock<this.shieldUntil)return ok('Guard already active');
        if(this.guard<40)return fail('Guard recharging');
        this.guard-=40;
        this.shieldUntil=this.clock+(this.warning?Math.max(.5,this.nextImpact-this.elapsed+.25):3);
        this.regenAfter=this.shieldUntil+1.5;this.emit('shield');return ok('Shield up');
      case 'fire':
        if(arg!==undefined&&!isAttack(arg)&&arg!=='echo')return fail('Unknown weapon');
        if(arg!==undefined)this.weapon=arg;
        if(this.weapon==='echo'){
          if(this.clock<this.echoReady)return fail('Echo recharging');
          this.echoReady=this.clock+5;this.echoAt=this.clock+.65;this.revealPending=this.phase==='split'||this.rival.id==='vesper';
          this.emit('echo');return ok('Echo away');
        }
        const aimed=context.selected as Target|null;
        if(!aimed||!visible.includes(aimed)||!this.locked.includes(aimed))return fail('Lock a target first');
        if(this.clock<this.pulseReady)return fail('Attack recharging');
        const spec=attacks[this.weapon],arrival=this.clock+spec.flight;
        this.attackOnReturn=null;this.pulseReady=this.clock+spec.recharge;
        const targets=this.weapon==='missile'?this.locked.filter(id=>visible.includes(id)):[aimed];
        // Resolve hologram dispersion before checking interference on the real hull.
        const ordered=targets.filter(id=>id!=='comet');
        const salvo:Target[]=[...ordered,...(targets.includes('comet')?['comet' as const]:[])];
        for(const target of salvo){
          this.shots.push({at:arrival,target,weapon:this.weapon,aim:this.evadeOffset});
          this.emit(this.weapon,target);
        }
        return ok(salvo.length>1?'Missiles away · '+salvo.length+' contacts':spec.label+' away');
      default:return fail('Unknown command');
    }
  }
  tick(dt:number){
    if(this.paused||this.phase==='hangar'||this.phase==='won'||this.phase==='lost')return;
    this.clock+=dt;
    if(this.phase==='ending'){
      if(this.clock>=this.ejectAt){this.ejectAt=Infinity;this.emit('win')}
      if(this.clock>=this.scoreAt){this.phase='won';this.emit('score')}
      return;
    }
    if(this.phase==='launch'&&this.clock>=1.45){this.phase='pursuit';this.emit('radio-launch')}
    this.elapsed+=dt;
    if(this.rival.id==='vesper'&&!this.bossAnnounced&&this.bossAge>=1.8){
      this.bossAnnounced=true;this.emit('boss-awake');
    }
    if(this.elapsed>=150){this.elapsed=150;this.phase='lost';this.warning=false;this.emit('loss');return}
    if(this.clock>=this.regenAfter)this.guard=Math.min(100,this.guard+12*dt);
    for(const shot of this.shots){
      if(shot.weapon!=='missile'||shot.target!=='comet')continue;
      const delta=this.evadeOffset-shot.aim;
      shot.aim+=Math.sign(delta)*Math.min(Math.abs(delta),3*dt);
    }
    while(this.shots.length&&this.clock>=this.shots[0].at){
      const shot=this.shots.shift()!;
      const delta=Math.abs(shot.aim-this.evadeOffset);
      if(shot.target==='comet'){
        if(delta>(shot.weapon==='blast'?2.4:1.1)){this.emit('evaded',shot.target)}
        else if(this.shellClosed||(this.phase==='split'&&this.targets.length>1&&this.exposedUntil<=this.clock)){this.emit('blocked',shot.target)}
        else{
          const damage=Math.min(this.health,shot.weapon==='blast'&&delta<=1.1?2:1);
          this.health-=damage;this.tags+=damage;
          if(this.bossWounded&&this.health>0&&!Number.isFinite(this.woundedAt))this.woundedAt=this.clock;
          this.emit('hit',shot.target);
          if(!this.health){
            this.defeated++;this.warning=false;this.selected=this.following=this.lastSpeaker=null;this.locked=[];
            this.targets=['comet'];this.echoAt=this.splitRadioAt=Infinity;this.revealPending=false;
            this.attackOnReturn=null;this.exposedUntil=this.recoverUntil=0;
            if(this.defeated===rivals.length){
              this.phase='ending';this.ejectAt=this.clock+.38;this.scoreAt=this.clock+2.1;return;
            }
            this.rivalIndex++;this.health=this.rival.hp;this.phase='pursuit';this.stageStart=this.clock;
            this.nextImpact=this.elapsed+8;this.emit('arrival');return;
          }
          if(this.rivalIndex===0&&this.phase!=='split'){
            this.phase='split';this.targets=['comet','decoy1','decoy2'];this.selected=null;this.locked=[];
            this.following=null;this.splitRadioAt=this.clock+.65;
          }
        }
      }else{
          this.targets=this.targets.filter(id=>id!==shot.target);
          this.locked=this.locked.filter(id=>id!==shot.target);
          if(this.selected===shot.target)this.selected=this.locked[0]??null;
          if(this.following===shot.target)this.following=null;
        this.emit('miss',shot.target);
      }
    }
    if(this.clock>=this.splitRadioAt){this.splitRadioAt=Infinity;this.emit('radio-split')}
    if(this.clock>=this.echoAt){
      this.echoAt=Infinity;
      if(this.revealPending){
          this.revealPending=false;this.exposedUntil=this.clock+(this.rival.id==='vesper'?3.8:8);this.selected='comet';this.locked=['comet'];this.emit('reveal');
        if(this.attackOnReturn){
          const weapon=this.attackOnReturn;this.attackOnReturn=null;
          const result=this.apply({verb:'fire',arg:weapon},this.snapshot());
          if(result.ok)this.emit('queued-'+weapon);
        }
      }
    }
    if(this.elapsed>=this.nextImpact-3.2&&!this.warning){this.warning=true;this.emit('warning')}
    if(this.elapsed>=this.nextImpact){
      this.nextImpact+=this.rival.interval;this.warning=false;
      if(this.shieldUntil>this.clock){this.shieldSaves++;this.shieldUntil=0;this.regenAfter=this.clock+1.5;this.recoverUntil=this.clock+3.6;this.emit('save')}
      else {this.hull--;this.emit('damage')}
    }
    if(!this.hull){this.phase='lost';this.warning=false;this.emit('loss')}
  }
}

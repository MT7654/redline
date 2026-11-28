import * as T from 'three';
import { finishHardware, industrialReflection } from './hardware-finish';
import { AttackEffects, type AttackKind, type AttackColor } from './attack-fx';
import { cometModel, gauntlet, mesh, metal } from './armour';
import { FieldEffects, decoyOf } from './fields';
import { type BossState } from './vesper-actor';
import { RivalFlight, type RivalId, type RivalManeuver } from './rival-flight';
import { shipyard, sky } from './shipyard';

export interface ArenaState {
  phase: string; elapsed: number; speed: 'hover'|'slow'|'cruise'|'boost';
  bossState?:BossState;bossAge?:number;bossWounded?:boolean;woundAge?:number;
  rival?:RivalId; maneuver?:RivalManeuver; threatRemaining?:number; evadeOffset?:number; shotAimOffset?:number;
  following?:boolean; followedIndex?:number; heading?:number; targets?:string[]; exposed?:boolean; shieldActive?:boolean; warning?:boolean; lane?:number; bank?:number; reducedMotion?:boolean; lowQuality?:boolean;
}
export type ArenaEffect = AttackKind|'hit'|'blocked'|'brake'|'echo'|'shield'|'save'|'damage'|'win'|'miss';
const WORLD_UP=new T.Vector3(0,1,0);
const angleDifference=(a:number,b:number)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const ease=(a:number,b:number,t:number)=>T.MathUtils.lerp(a,b,1-Math.exp(-t));
export class Arena {
  readonly targets=Array.from({length:3},()=>({x:.5,y:.5,visible:false,direction:'right',behind:false}));
  get bossLandmarks(){return this.lastRival==='vesper'?this.rivals.boss.landmarks:null;}
  readonly renderer:T.WebGLRenderer;
  private world=new T.Scene(); private gear=new T.Scene();
  private view=new T.PerspectiveCamera(56,1,.15,4200);
  private visor=new T.PerspectiveCamera(49,1,.04,12);
  private yard:ReturnType<typeof shipyard>; private comet:ReturnType<typeof cometModel>;
  private rivals:RivalFlight;private activeShip:T.Group;private lastRival:RivalId='comet';
  private shotAim=new T.Vector3();
  private decoys:ReturnType<typeof decoyOf>[];
  private fields=new FieldEffects(this.world,this.gear);
  private lastQuality:boolean|undefined;private realHit=true;
  private echo=-100;private save=-100;private damage=-100;private win=-100;private split=-100;private lightOwner=0;
  private guard=0;private ejection=new T.Vector3();private handPlate=new T.Group();
  private hands:T.Group[];
  private orbit=0;private hullRadius=3.4;
  private pilotOffset=new T.Vector3();private focus=new T.Vector3();
  private contactTint=new T.MeshBasicMaterial({color:0x43edff,toneMapped:false});
  private contactHot=new T.MeshBasicMaterial({color:0xc7ffff,toneMapped:false});
  private sun=new T.DirectionalLight(0xffdcaa,3);
  private muzzleLight=new T.PointLight(0xffffff,0,4);
  private shots=Array.from({length:3},(_,target)=>({
    effect:new AttackEffects(this.world,this.muzzleLight,target), fired:-100, impact:-100, at:new T.Vector3(),
  }));
  private pieces=new T.Group();
  private tmp=new T.Vector3();private start=new T.Vector3();private hitAt=new T.Vector3();
  private time=0; private running=0; private distance=0; private pace=0;
  private relativeDepth=0;private brakingFromBehind=false;
  private brake=-100; private fired=-100; private impact=-100; private pitch=0; private yaw=0; private bank=0;
  private previousPhase=''; private w=0;private h=0;private ratio=0;
  constructor(private canvas:HTMLCanvasElement,blenderHull?:T.Group,glove?:T.Group,gantry?:T.Group,tagSkate?:T.Group,cinderwing?:T.Group,vesper?:T.Group){
    this.muzzleLight.position.set(.65,-.17,-1.6);this.gear.add(this.muzzleLight);
    if(tagSkate)for(const shot of this.shots)shot.effect.useTagSkate(tagSkate);
    if(glove)finishHardware(glove);
    if(gantry)finishHardware(gantry);
    this.yard=shipyard(gantry);
    this.hands=[-1,1].map(side=>{
      if(!glove)return gauntlet(side);
      const pose=new T.Group(),armour=glove.clone(true);armour.scale.x=side;
      pose.add(armour);return pose;
    });
    if(blenderHull){
      finishHardware(blenderHull);
      blenderHull.traverse(part=>{
        if(!(part instanceof T.Mesh))return;
        const m=part.material;
        if(!(m instanceof T.MeshStandardMaterial))return;
        if(/canopy|glass/i.test(m.name)){m.roughness=.20;m.envMapIntensity=.74;}
        if(/pearl|white|ivory/i.test(m.name)){m.color.multiplyScalar(.80);m.roughness=.39;}
      });
    }
    this.comet=cometModel(blenderHull);
    this.activeShip=this.comet.ship;this.rivals=new RivalFlight(this.world,this.comet.ship,cinderwing,vesper);
    const hullBox=new T.Box3(),partBox=new T.Box3();
    this.comet.ship.updateWorldMatrix(false,true);
    this.comet.ship.traverse(part=>{
      if(!(part instanceof T.Mesh)||part.material instanceof T.ShaderMaterial)return;
      part.geometry.computeBoundingBox();
      hullBox.union(partBox.copy(part.geometry.boundingBox!).applyMatrix4(part.matrixWorld));
    });
    this.hullRadius=Math.max(hullBox.min.length(),hullBox.max.length());
    this.decoys=[decoyOf(this.comet.ship),decoyOf(this.comet.ship)];
    this.renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
    this.renderer.toneMapping=T.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.02;this.renderer.autoClear=false;
    this.world.background=new T.Color(0x050912);this.world.fog=new T.FogExp2(0x132334,.0022);
    const env=industrialReflection(this.renderer);
    this.gear.environment=this.world.environment=env;this.gear.environmentIntensity=1.5;this.world.environmentIntensity=1.02;
    for(const s of [this.gear,this.world]){
      const light=new T.DirectionalLight(0xffe3c2,s===this.world?2.0:2.7);light.position.set(-6,10,3);s.add(light);
      const fill=new T.DirectionalLight(0x96c8f2,.80);fill.position.set(7,2,-6);s.add(fill,new T.HemisphereLight(0xbbd4ec,0x465668,.70));
      if(s===this.world){const bounce=new T.DirectionalLight(0xacc8ea,1.32);bounce.position.set(2,-8,4);s.add(bounce);}
    }
    // Bake the fixed gantry shadows once in bay space. The light and its target ride
    // with the deck through launch, keeping the shadow registration stable.
    const bayLight=new T.DirectionalLight(0xffbb82,2.55);
    bayLight.position.set(-6.6,4.1,-2);bayLight.target.position.set(3,-3.4,-16);
    Object.assign(bayLight.shadow.camera,{left:-13,right:13,bottom:-14,top:14,near:.1,far:46});
    bayLight.shadow.camera.updateProjectionMatrix();
    bayLight.shadow.mapSize.set(1024,1024);bayLight.shadow.bias=-.0008;bayLight.shadow.normalBias=.028;
    bayLight.castShadow=true;this.yard.bay.add(bayLight,bayLight.target);
    this.yard.bay.traverse(obj=>{if(obj instanceof T.Mesh&&!obj.material.transparent){obj.castShadow=true;obj.receiveShadow=true;}});
    this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=T.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate=false;this.renderer.shadowMap.needsUpdate=true;
    this.sun.position.set(-2,3,1);this.gear.add(this.sun);
    sky(this.world);this.world.add(this.yard.bay,this.yard.portal,this.yard.distant,this.yard.track,this.yard.cranes,this.comet.ship);
    this.world.add(...this.decoys.map(d=>d.ship));
    const hatch=mesh(this.handPlate,new T.BoxGeometry(.105,.12,.022),metal(0x9b8568,.29,.78),0,.08,0);hatch.rotation.x=-.09;this.handPlate.position.set(.10,.35,glove ? .240 : .285);this.hands[1].add(this.handPlate);
    this.gear.add(...this.hands);this.world.add(this.pieces);
    for(let i=0;i<16;i++){
      const a=mesh(this.pieces,new T.TorusGeometry(1.1+i%3*.19,.037,3,7,.28+i%3*.14),i%3?this.contactTint:this.contactHot);a.rotation.set(i*.37,i*.91,i*.72);
    }
  }
  async prepareFlight(){
    // Bay lights and open space compile different PBR variants. Prepare both while
    // the launch-bay still is on screen, before the first spoken action needs them.
    await Promise.all([this.renderer.compileAsync(this.world,this.view),this.renderer.compileAsync(this.gear,this.visor)]);
    this.yard.bay.visible=false;
    try{await this.renderer.compileAsync(this.world,this.view)}
    finally{this.yard.bay.visible=true}
  }
  effect(type:ArenaEffect,target=0,color?:AttackColor){
    if(type==='echo')this.echo=this.time;
    if(type==='save'){this.save=this.time;if(this.lastRival==='vesper')this.rivals.boss.guard(this.time);}
    if(type==='damage')this.damage=this.time;
    if(type==='win'){this.win=this.time;this.ejection.copy(this.activeShip.position);}
    const shot=this.shots[target];
    if(type==='hit'||type==='blocked'||(type==='miss'&&target>0)){
      const tint=shot.effect.contact(type==='blocked');
      const model=target?this.decoys[target-1].ship:this.activeShip;
      shot.at.copy(model.position);
      if(!target&&this.lastRival==='vesper'){
        this.rivals.boss.position('core',shot.at);
        if(type==='hit')this.rivals.boss.impact(this.time);
      }
      shot.impact=this.time;
      // Keep the real hull's recoil independent of simultaneous decoy hits.
      if(type==='hit'||(type==='miss'&&this.impact!==this.time)){
        this.realHit=type==='hit';this.impact=this.time;this.hitAt.copy(shot.at);
        this.contactTint.color.setHex(tint.tint);this.contactHot.color.setHex(tint.hot);
      }
    }
    if(type==='brake'){this.brake=this.time;this.brakingFromBehind=this.activeShip.position.z>-6;}
    if(type==='pulse'||type==='missile'||type==='blast'){
      this.fired=shot.fired=this.time;this.lightOwner=target;
      this.start.set(.57,-.30,-1).unproject(this.view).sub(this.view.position).normalize().multiplyScalar(2.3).add(this.view.position);
      shot.effect.launch(type,this.start,this.view,color);
    }
  }
  render(s:ArenaState,dt:number){
    const hangar=s.phase.toLowerCase()==='hangar';
    const rival=s.rival??'comet',ship=this.rivals.select(rival);
    this.activeShip=ship;
    if(rival!==this.lastRival){this.fired=this.impact=this.win=this.split=-100;this.lastRival=rival;}
    if((hangar||s.phase==='launch')&&this.previousPhase!==s.phase){this.running=this.distance=this.pace=this.yaw=this.bank=this.relativeDepth=this.orbit=this.pitch=this.guard=0;this.brakingFromBehind=false;this.brake=this.fired=this.impact=-100;this.echo=this.save=this.damage=this.win=this.split=-100;this.view.position.set(0,0,0);for(const shot of this.shots)shot.impact=shot.fired=-100;}
    if(s.phase==='split'&&this.previousPhase!=='split')this.split=this.time;
    this.previousPhase=s.phase;this.time+=dt;
    if(!hangar)this.running+=dt;
    const t=this.time,r=this.running,motion=s.reducedMotion?0:1;
    const w=Math.max(1,this.canvas.clientWidth),h=Math.max(1,this.canvas.clientHeight);
    const ratio=s.lowQuality?Math.min(1,devicePixelRatio)*.75:Math.min(devicePixelRatio,1.4);
    if(w!==this.w||h!==this.h||ratio!==this.ratio){this.w=w;this.h=h;this.ratio=ratio;this.renderer.setPixelRatio(ratio);this.renderer.setSize(w,h,false);this.visor.aspect=this.view.aspect=w/h;this.visor.updateProjectionMatrix();this.view.updateProjectionMatrix();}
    if(this.lastQuality!==!!s.lowQuality){
      this.lastQuality=!!s.lowQuality;this.yard.distant.visible=!s.lowQuality;
      for(const unit of this.yard.cranes.children)(unit as T.InstancedMesh).count=s.lowQuality?4:6;
      for(const section of this.yard.track.children) (section as T.InstancedMesh).count=s.lowQuality?7:12;
      for(const item of this.world.children)if(item instanceof T.Points)item.geometry.setDrawRange(0,s.lowQuality?650:1800);
    }
    const desired=hangar?0:({hover:0,slow:2.7,cruise:9,boost:21}[s.speed]??9);
    this.pace=ease(this.pace,desired,dt*5);if(!hangar)this.distance+=this.pace*dt;
    const liftoff=hangar?0:T.MathUtils.smoothstep(r,.10,2.6),open=hangar?0:T.MathUtils.smoothstep(r,0,1.4);
    this.yard.doors.forEach((d,i)=>d.position.x=(i?1:-1)*open*9.4);
    this.yard.bay.position.set(0,-liftoff*1.1,liftoff*27);this.yard.bay.visible=r<3.4||hangar;
    this.yard.track.visible=!hangar;this.yard.track.position.z=this.distance%16;this.yard.cranes.visible=!hangar;this.yard.cranes.position.z=this.distance%82;
    this.yard.portal.position.set(1,1.7,-56+this.distance%100);this.yard.portal.rotation.set(-.17,.19,.12);
    this.yard.distant.position.z=-143+Math.sin(this.distance*.008)*5;
    const pass=t-this.brake;
    const crossing=!this.brakingFromBehind&&pass<3?Math.exp(-Math.pow((pass-.94)/.70,2)):0;
    const flyby=r<4.4?Math.exp(-Math.pow((r-2.92)/.74,2)):0;
    // Positive relative depth means the pilot is gaining on Comet. The first crossing
    // is authored; after that Comet maintains cruise while the pilot changes speed.
    if(!hangar&&r>3.4){
      if(s.following||s.phase==='split') this.relativeDepth=ease(this.relativeDepth,0,dt*.75);
      else if(s.speed==='boost') this.relativeDepth=Math.min(32,this.relativeDepth+dt*Math.max(0,this.pace-9)*.34);
      else if(s.speed==='cruise') this.relativeDepth=ease(this.relativeDepth,0,dt*.18);
      else this.relativeDepth=Math.max(-4,this.relativeDepth-dt*Math.max(0,9-this.pace)*(pass<3.2?2.5:.35));
    }
    const recoil=t-this.impact, flinch=this.realHit&&recoil>=0&&recoil<1.1?Math.sin(recoil/.95*Math.PI)*Math.exp(-recoil*2.4):0;
    ship.visible=!hangar;
    const sideDrift=Math.sin(r*.51)*7.2+Math.sin(r*.19)*2;
    ship.position.set(sideDrift*(1-Math.max(crossing,flyby))*.83 + crossing*(pass-.98)*16 + flyby*(r-2.95)*16+flinch*2.8,1.2+Math.sin(r*.83)*1.15+flinch*1.4,-20+Math.max(crossing*10,flyby*9)+Math.sin(r*.34)*3+(this.pace-9)*.17+this.relativeDepth);
    // Pass along the starboard side so a ship crossing the camera plane never intersects the visor.
    if(this.relativeDepth>5)ship.position.x=T.MathUtils.lerp(ship.position.x,10,T.MathUtils.smoothstep(ship.position.z,-13,0));
    ship.rotation.set(-.12+Math.sin(r*.8)*.09,Math.sin(r*.51+.9)*.64+crossing*1.05+flyby*.8,-.16*Math.cos(r*.51)-flinch*.96);
    this.comet.engines.forEach((g,i)=>g.scale.z=.84+Math.sin(r*18+i)*.14+this.pace*.014);
    const splitAge=t-this.split;
    if(s.phase==='split'){const forming=T.MathUtils.smoothstep(splitAge,0,.75);ship.position.x*=1-.35*forming;ship.position.z=T.MathUtils.lerp(ship.position.z,Math.min(ship.position.z,-15),forming);}
    if(s.phase==='won')ship.visible=false;
    this.rivals.pose(ship,s.maneuver??'steady',s.evadeOffset??0,!!s.warning,s.threatRemaining??Infinity,!!s.exposed,t,dt,this.view.position,
      rival==='vesper'?{state:s.bossState??'armored',age:s.bossAge??0,wounded:!!s.bossWounded,woundAge:s.woundAge??Infinity,threatRemaining:s.threatRemaining??Infinity}:undefined);
    this.decoys.forEach((decoy,i)=>{
      const dx=i?1:-1,scan=t-this.echo;
      const live=!!s.targets?.includes(i?'decoy2':'decoy1'),d=decoy.ship;
      const peeling=live&&scan>.53&&scan<1.4&&s.phase==='split';
      d.visible=(s.phase==='split'&&live&&!s.exposed)||peeling;
      if(!d.visible)return;
      const apart=T.MathUtils.smoothstep(splitAge,0,.65);
      d.position.copy(ship.position);d.position.x+=dx*(4.4+1.5*Math.sin(r*.6+i))*apart;
      d.position.y+=(i?1.8:-1.4)*apart+Math.sin(r*.49+i)*.4;
      d.position.z-=1.9+i*1.4;d.rotation.copy(ship.rotation);
      d.rotation.z+=dx*.18;decoy.peel(peeling);d.scale.setScalar(peeling?Math.max(.05,1-(scan-.53)):1);
    });
    const ejected=t-this.win;if(rival!=='vesper'&&ejected<4){ship.position.y-=ejected*.75;ship.rotation.z+=ejected*1.12;ship.scale.setScalar(Math.max(.02,1-ejected*.58));}else ship.scale.setScalar(rival==='vesper'?1.23:1);
    this.fields.update(t,this.echo,!!s.shieldActive,!!s.warning&&!s.rival,this.save,this.damage,rival==='vesper'?-100:this.win,this.ejection,!!s.reducedMotion,this.view.aspect);
    const tracked=s.followedIndex===1?this.decoys[0].ship:s.followedIndex===2?this.decoys[1].ship:ship;
    const keepContact=this.realHit&&recoil>=0&&recoil<.72;
    const tracking=(s.following||keepContact)&&!hangar;
    this.view.fov=ease(this.view.fov,56+this.pace*.29*motion,dt*4);
    this.view.position.y=ease(this.view.position.y,(s.lane??0)*2.4+liftoff*.45,dt*3.6);
    this.bank=ease(this.bank,-(s.bank??0)*.075*motion,dt*4.1);
    if(!hangar){
      // When the pilot turns, orbit the engagement. Parallax and a full change
      // of heading remain visible while the suit keeps Comet in the visor.
      this.orbit=ease(this.orbit,s.heading??0,dt*2.6);
      this.pilotOffset.set(-ship.position.x,0,-ship.position.z);
      if(this.pilotOffset.lengthSq()<.001)this.pilotOffset.set(0,0,1);
      const vTan=Math.tan(T.MathUtils.degToRad(this.view.fov*.5)),hTan=vTan*this.view.aspect;
      const vertical=Math.atan(vTan*.72),horizontal=Math.atan(hTan*.81);
      const radius=rival==='comet'?this.hullRadius:rival==='vesper'?Math.max(5.45,this.hullRadius):Math.max(4.24,this.hullRadius);
      const minRange=radius/Math.sin(Math.min(vertical,horizontal));
      this.pilotOffset.applyAxisAngle(WORLD_UP,this.orbit).setLength(Math.max(minRange,this.pilotOffset.length()));
      this.view.position.x=ship.position.x+this.pilotOffset.x;
      this.view.position.z=ship.position.z+this.pilotOffset.z;
      this.focus.copy(ship.position);
      if(tracking&&tracked!==ship)this.focus.lerp(tracked.position,.63);
      const realYaw=Math.atan2(this.pilotOffset.x,this.pilotOffset.z);
      const realPitch=Math.atan2(ship.position.y-this.view.position.y,this.pilotOffset.length());
      const hullAngle=Math.asin(Math.min(.99,radius/this.view.position.distanceTo(ship.position)));
      const targetYaw=tracking?Math.atan2(this.view.position.x-this.focus.x,this.view.position.z-this.focus.z):this.orbit-(s.bank??0)*.21;
      const desiredPitch=tracking?Math.atan2(this.focus.y-this.view.position.y,Math.hypot(this.focus.x-this.view.position.x,this.focus.z-this.view.position.z))*.83:0;
      this.yaw+=angleDifference(targetYaw,this.yaw)*(1-Math.exp(-dt*4.2));
      this.yaw=realYaw+T.MathUtils.clamp(angleDifference(this.yaw,realYaw),-Math.max(0,horizontal-hullAngle),Math.max(0,horizontal-hullAngle));
      this.pitch=T.MathUtils.clamp(ease(this.pitch,desiredPitch,dt*4),realPitch-Math.max(0,vertical-hullAngle),realPitch+Math.max(0,vertical-hullAngle));
    }
    this.view.rotation.set(this.pitch,this.yaw,this.bank,'YXZ');this.view.updateProjectionMatrix();this.view.updateMatrixWorld();
    if(rival==='vesper')this.rivals.boss.project(this.view,ship.visible&&!hangar);
    this.rivals.updateFire(ship,this.view,!!s.warning,s.threatRemaining??Infinity,t,t-Math.max(this.save,this.damage),!!s.rival&&!hangar&&ship.visible,!!s.reducedMotion);
    this.targets.forEach((mark,i)=>{
      const model=i?this.decoys[i-1].ship:ship;
      this.tmp.copy(model.position).applyMatrix4(this.view.matrixWorldInverse);
      mark.behind=this.tmp.z>=-.15;
      if(mark.behind){
        mark.direction=this.tmp.x<0?'left':'right';mark.x=this.tmp.x<0?-.1:1.1;mark.y=.50;mark.visible=false;
      }else{
        this.tmp.applyMatrix4(this.view.projectionMatrix);
        mark.direction=Math.abs(this.tmp.x)>=Math.abs(this.tmp.y)?(this.tmp.x<0?'left':'right'):(this.tmp.y<0?'down':'up');
        mark.x=(this.tmp.x+1)/2;mark.y=(1-this.tmp.y)/2;
        mark.visible=model.visible&&Math.abs(this.tmp.x)<1&&Math.abs(this.tmp.y)<1&&Math.abs(this.tmp.z)<1;
      }
    });
    const braking=pass<2.85?Math.min(1,pass*6)*Math.min(1,(2.85-pass)*2.5):0;
    const shot=t-this.fired,release=shot<.5?Math.sin(shot/.5*Math.PI):0;
    this.guard=ease(this.guard,s.shieldActive||t-this.save<.7?1:0,dt*7.6);
    this.handPlate.rotation.x=release*1.05; this.handPlate.visible=release>0;
    const spread=Math.min(1.5,w/h*.64);
    this.hands.forEach((g,i)=>{const sign=i?1:-1;
      const idle=Math.sin(t*1.8+i)*.028;
      g.position.set(sign*spread*(1.02-braking*.07-this.guard*.59),-.66+idle-.038*liftoff+braking*.12+this.guard*.30+(i?release*.09:0),-2.04);
      g.rotation.set(-.72-.19*liftoff+braking*.91-(i?release*.36:0),sign*(.16+braking*2.21),sign*(.46+braking*.06+this.guard*.57)+motion*idle);
      g.scale.setScalar(.69);
    });
    this.sun.color.setHex(hangar?0xffbf7f:0xffe4c5);this.sun.intensity=.32+liftoff*1.14;
    this.shots.forEach((flight,target)=>{
      const aimed=target?this.decoys[target-1].ship:ship;
      this.shotAim.copy(aimed.position);
      if(!target){if(rival==='vesper')this.rivals.boss.position('core',this.shotAim);this.shotAim.x+=s.shotAimOffset??0;}
      flight.effect.update(t-flight.fired,t-flight.impact,this.shotAim,flight.at,this.view,!!s.reducedMotion,w,h,target===this.lightOwner);
    });
    this.pieces.visible=recoil>=0&&recoil<.79;
    if(this.pieces.visible){this.pieces.position.copy(this.hitAt);this.pieces.scale.setScalar(1+recoil*4);this.pieces.rotation.set(t,2*recoil,0);
      this.pieces.children.forEach((piece,i)=>{const a=i*2.4;piece.position.set(Math.sin(a)*recoil,Math.cos(a)*recoil,Math.sin(a*3)*recoil);piece.scale.setScalar(Math.max(.1,1-recoil));});}
    this.renderer.clear();this.renderer.render(this.world,this.view);this.renderer.clearDepth();this.renderer.render(this.gear,this.visor);
  }
}

import * as T from 'three';
import { VesperActor, type BossPose } from './vesper-actor';
import { finishHardware } from './hardware-finish';

export type RivalId='comet'|'cinderwing'|'vesper';
export type RivalManeuver='steady'|'windup'|'evade'|'recover';
const tint={comet:0xffbb59,cinderwing:0xff572c,vesper:0xb77bff};
const up=new T.Vector3(0,1,0);

function light(color:number,alpha=1){
  return new T.MeshBasicMaterial({color,transparent:true,opacity:alpha,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false});
}
function haloTexture(){
  const c=document.createElement('canvas');c.width=c.height=64;
  const x=c.getContext('2d')!,g=x.createRadialGradient(32,32,0,32,32,32);
  for(const [at,a] of [[0,1],[.15,.95],[.35,.45],[.70,.1],[1,0]])g.addColorStop(at,'rgba(255,255,255,'+a+')');
  x.fillStyle=g;x.fillRect(0,0,64,64);return new T.CanvasTexture(c);
}

export class RivalFlight{
  readonly boss:VesperActor;
  private craft:Record<RivalId,T.Group>;
  private foils:{part:T.Object3D,sign:number}[][]=[[],[]];
  private muzzle=new T.Group();
  private chargeMat=light(0xffbb59);
  private bolts:T.Mesh<T.CapsuleGeometry,T.MeshBasicMaterial>[]=[];
  private sphere=new T.Group();

  private orbGlow:T.Sprite;
  private contact:T.Sprite;
  private port=new T.Vector3();private to=new T.Vector3();private toward=new T.Vector3();
  private aim=new T.Vector3();private prevPort=new T.Vector3();
  private current:RivalId='comet';private dive=0;private lastRemaining=Infinity;
  private charge:number=0;
  constructor(world:T.Scene,comet:T.Group,cinder?:T.Group,vesper?:T.Group){
    const fallback=(color:number)=>{
      const ship=comet.clone(true);
      ship.traverse(part=>{if(part instanceof T.Mesh&&part.material instanceof T.MeshStandardMaterial){part.material=part.material.clone();part.material.color.lerp(new T.Color(color),.7);}});
      return ship;
    };
    this.craft={comet,cinderwing:cinder??fallback(tint.cinderwing),vesper:vesper??fallback(tint.vesper)};
    this.boss=new VesperActor(this.craft.vesper);
    for(const [i,key] of (['cinderwing','vesper'] as const).entries()){
      const ship=this.craft[key];if(key!=='vesper')finishHardware(ship);ship.visible=false;world.add(ship);
      ship.traverse(part=>{
        if(/Foil[ _][LR]/i.test(part.name)){
          this.foils[i].push({part,sign:/Foil[ _]L/i.test(part.name)?-1:1});
        }
      });
    }
    const texture=haloTexture();
    const sprite=(color:number)=>new T.Sprite(new T.SpriteMaterial({map:texture,color,transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));
    const glow=sprite(0xffefb3);this.muzzle.add(glow);glow.scale.setScalar(2.2);
    const emitter=new T.Mesh(new T.TorusGeometry(.31,.035,6,36),this.chargeMat);this.muzzle.add(emitter);
    for(let i=0;i<3;i++){
      const bolt=new T.Mesh(new T.CapsuleGeometry(.045,.87,2,8),light(tint.comet));this.bolts.push(bolt);world.add(bolt);bolt.visible=false;
    }
    this.orbGlow=sprite(tint.vesper);this.orbGlow.scale.setScalar(3.4);this.sphere.add(this.orbGlow);
    const kernel=new T.Mesh(new T.IcosahedronGeometry(.30,1),light(0xe7ceff,.8));this.sphere.add(kernel);
    for(let i=0;i<2;i++){
      const ring=new T.Mesh(new T.TorusGeometry(.51+i*.17,.026,5,48,Math.PI*1.8),light(i?0x886dff:0xdd90ff));
      ring.rotation.set(.45+i,.42*i,i*.6);this.sphere.add(ring);
    }
    this.contact=sprite(0xffbb59);
    this.muzzle.visible=this.sphere.visible=this.contact.visible=false;
    world.add(this.muzzle,this.sphere,this.contact);
  }
  select(id:RivalId){
    if(id!==this.current){this.boss.reset();this.craft[this.current].visible=false;this.current=id;this.dive=0;this.lastRemaining=Infinity;}
    return this.craft[id];
  }
  pose(ship:T.Group,maneuver:RivalManeuver,evade:number,warning:boolean,remaining:number,_exposed:boolean,time:number,dt:number,eye:T.Vector3,bossPose?:BossPose){
    const id=this.current,wind=maneuver==='windup',evading=maneuver==='evade';
    if(id==='cinderwing'){
      const foil=wind?.32:evading?-.27:.065;
      for(const {part,sign} of this.foils[0])part.rotation.z=sign*(foil+.035*Math.sin(time*3.3));
      ship.rotation.z+=.09*Math.sin(time*.84);
    }
    // The game's aim solver uses exactly this horizontal displacement in metres.
    ship.position.x+=evade;
    ship.rotation.z+=(wind?-.14:0)+evade*.135;
    const dive=id==='cinderwing'&&warning?T.MathUtils.smoothstep(1.8-remaining,0,1.8):0;
    this.dive=T.MathUtils.damp(this.dive,dive,dt*(dive?13:6),1);
    if(this.dive>.001){
      this.toward.copy(eye).sub(ship.position).normalize();
      ship.position.addScaledVector(this.toward,6.4*this.dive);
      ship.position.y+=Math.sin(this.dive*Math.PI)*1.65;
      ship.rotation.x+=.34*this.dive;ship.rotation.z-=.40*this.dive;
    }
    if(id==='vesper'&&bossPose){
      const entry=bossPose.state==='entrance'?1-T.MathUtils.smoothstep(bossPose.age,0,1.8):0;
      ship.position.y+=entry*1.35+.10*Math.sin(time*1.5);
      ship.position.z-=entry*3.8;
      // Front-facing gaze carries through orbital turns; the alternating quarter
      // angle reveals the mantle's depth without turning the face away.
      ship.rotation.y=Math.atan2(eye.x-ship.position.x,eye.z-ship.position.z)+.59*Math.sin(time*.46);
      ship.rotation.x=-.055+.065*Math.sin(time*.75);ship.rotation.z*=.66;
      this.boss.animate(bossPose,time,dt,eye);
    }
  }
  updateFire(ship:T.Group,view:T.PerspectiveCamera,warning:boolean,remaining:number,time:number,contactAge:number,live:boolean,reduced:boolean){
    const id=this.current,active=live&&warning&&Number.isFinite(remaining);
    this.muzzle.visible=active&&(id!=='vesper'||remaining>1.34);
    ship.updateWorldMatrix(true,false);
    if(id==='vesper')this.boss.position('mouth',this.port);
    else this.port.set(id==='cinderwing'?.85:0,.18,id==='comet'?1.66:1.06).applyMatrix4(ship.matrixWorld);
    this.aim.set(.18,-.17,-1).unproject(view).sub(view.position).normalize().multiplyScalar(1.04).add(view.position);
    const travel=id==='comet'?.86:id==='cinderwing'?.52:1.34;
    if(active){
      if(this.lastRemaining>travel||remaining>this.lastRemaining)this.prevPort.copy(this.port);
      this.lastRemaining=remaining;this.charge=T.MathUtils.clamp(1-remaining/3.5,0,1);
      this.muzzle.position.copy(this.port);this.muzzle.quaternion.copy(view.quaternion);
      this.muzzle.scale.setScalar(.29+this.charge*(reduced?.6:1.15));
      this.chargeMat.color.setHex(tint[id]);(this.muzzle.children[0] as T.Sprite).material.color.setHex(tint[id]);
    }else this.lastRemaining=Infinity;
    this.bolts.forEach((bolt,i)=>{
      const delay=id==='comet'?i*.14:i*.06;
      const p=(travel-remaining-delay)/Math.max(.01,travel-delay);
      bolt.visible=active&&id!=='vesper'&&p>=0&&p<1;
      if(!bolt.visible)return;
      this.to.copy(this.aim);this.to.x+=(i-1)*.08;
      bolt.position.lerpVectors(this.prevPort,this.to,p);
      this.toward.copy(this.to).sub(this.prevPort).normalize();
      bolt.quaternion.setFromUnitVectors(up,this.toward);bolt.material.color.setHex(tint[id]);
      bolt.scale.setScalar(id==='comet'?1:1.35);
    });
    const orbP=1-remaining/travel;
    this.sphere.visible=active&&id==='vesper'&&orbP<1;
    if(this.sphere.visible){
      if(orbP<0){this.sphere.position.copy(this.port);this.sphere.scale.setScalar(.035+.55*this.charge);}
      else{this.sphere.position.lerpVectors(this.prevPort,this.aim,orbP*orbP);this.sphere.scale.setScalar(.60-orbP*.34);}
      this.sphere.rotation.set(time*2.25,time*.95,time*.65);
    }
    this.contact.visible=live&&contactAge>=0&&contactAge<.34;
    if(this.contact.visible){
      this.contact.position.copy(this.aim);this.contact.material.color.setHex(tint[id]);
      this.contact.material.opacity=(1-contactAge/.34)*(reduced?.24:.62);this.contact.scale.setScalar(.16+contactAge*1.45);
    }
  }
}

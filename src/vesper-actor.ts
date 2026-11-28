import * as T from 'three';

export type BossState='entrance'|'armored'|'charging'|'exposed'|'defeated';
export interface BossPose {
  state:BossState;
  age:number;
  wounded:boolean;
  woundAge:number;
  threatRemaining:number;
}
const clipForState:Record<BossState,string>={
  entrance:'VesperEntrance',armored:'VesperArmored',charging:'VesperCharge',exposed:'VesperExpose',defeated:'VesperDefeat',
};
const front=new T.Vector3(0,0,1);
const vertical=new T.Vector3(0,1,0);
const lateral=new T.Vector3(1,0,0);
const clamp=T.MathUtils.clamp;
const landmark=()=>({x:.5,y:.5,visible:false});
export class VesperActor{
  readonly landmarks={eye:landmark(),mouth:landmark(),core:landmark(),mouthWorld:{x:0,y:0,z:0}};
  private mixer:T.AnimationMixer;
  private poses:Partial<Record<BossState,T.AnimationAction>>={};
  private hit?:T.AnimationAction;
  private state?:BossState;
  private entered=0;
  private hitAt=-100;
  private guardAt=-100;
  private eye?:T.Object3D;
  private heart?:T.Object3D;
  private mouth?:T.Object3D;
  private plate?:T.Object3D;
  private eyeBase=new T.Quaternion();private plateBase=new T.Quaternion();
  private eyeYaw=0;private eyePitch=0;
  private guardWave={value:-50};
  private nerves:T.MeshStandardMaterial[]=[];
  private organ:T.Mesh[]=[];private fractures:T.Mesh[]=[];
  private ribs:T.MeshStandardMaterial[]=[];
  private temp=new T.Vector3();private look=new T.Vector3();
  constructor(private model:T.Group){
    this.mixer=new T.AnimationMixer(model);
    this.eye=model.getObjectByName('WatchEye');this.heart=model.getObjectByName('Heart');
    this.mouth=model.getObjectByName('MouthOrigin');this.plate=model.getObjectByName('ValveLeft');
    if(this.eye)this.eyeBase.copy(this.eye.quaternion);
    if(this.plate)this.plateBase.copy(this.plate.quaternion);
    for(const state of Object.keys(clipForState) as BossState[]){
      const c=T.AnimationClip.findByName(model.animations,clipForState[state]);
      if(c){const a=this.mixer.clipAction(c);a.paused=true;a.setLoop(T.LoopOnce,1);a.clampWhenFinished=true;this.poses[state]=a;}
    }
    const recoil=T.AnimationClip.findByName(model.animations,'VesperHit');
    if(recoil){
      const additive=recoil.clone();
      additive.tracks=additive.tracks.filter(track=>track.name.startsWith('Mantle.'));
      T.AnimationUtils.makeClipAdditive(additive,0);
      this.hit=this.mixer.clipAction(additive);
      this.hit.blendMode=T.AdditiveAnimationBlendMode;this.hit.setLoop(T.LoopOnce,1);this.hit.paused=true;this.hit.play();this.hit.setEffectiveWeight(0);
    }
    model.traverse(node=>{
      if(!(node instanceof T.Mesh)||!(node.material instanceof T.MeshStandardMaterial))return;
      const material=node.material;
      node.frustumCulled=false;
      const nerve=/Vesper nerve (\d)/.exec(material.name);
      if(nerve)this.nerves[+nerve[1]]=material;
      if(material.name.includes('core '))this.organ.push(node);
      if(material.name.includes('fracture'))this.fractures.push(node);
      if(material.name.includes('translucent rib')){
        this.ribs.push(material);material.depthWrite=false;
      }
      if(/weathered nacre|polished shell|dusk membrane|tendon/.test(material.name)){
        material.envMapIntensity=.64;
        material.onBeforeCompile=shader=>{
          shader.uniforms.vesperGuardWave=this.guardWave;
          shader.vertexShader='varying float vesperRadius;\n'+shader.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\nvesperRadius=length((position.xy-vec2(0.,-.55))*vec2(.8,1.));');
          shader.fragmentShader='varying float vesperRadius;uniform float vesperGuardWave;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',
            '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(.10,.68,.95)*exp(-pow((vesperRadius-vesperGuardWave)*6.5,2.));');
        };
      }
    });
  }

  reset(){
    this.state=undefined;this.hitAt=this.guardAt=-100;this.eyeYaw=this.eyePitch=0;
    for(const action of Object.values(this.poses))action.stop();
  }
  impact(time:number){this.hitAt=time;}
  guard(time:number){this.guardAt=time;}

  animate(pose:BossPose,time:number,dt:number,viewer:T.Vector3){
    const state=pose.state;
    if(this.eye)this.eye.quaternion.copy(this.eyeBase);
    if(this.plate)this.plate.quaternion.copy(this.plateBase);
    if(state!==this.state){
      const before=this.state&&this.poses[this.state],next=this.poses[state];
      if(next){
        next.reset();next.paused=true;next.setEffectiveWeight(1);next.play();
        if(before)next.crossFadeFrom(before,state==='exposed'?.09:.16,false);
      }
      this.state=state;this.entered=time;
    }
    const action=this.poses[state],age=time-this.entered;
    if(action){
      const length=action.getClip().duration;
      const at=state==='entrance'?pose.age:state==='armored'?age%length:state==='charging'?3.2-pose.threatRemaining:age;
      action.time=clamp(at,0,length-.0001);
    }
    if(this.hit){
      const hitAge=time-this.hitAt;
      this.hit.setEffectiveWeight(hitAge>=0&&hitAge<.62?1:0);
      this.hit.time=clamp(hitAge,0,.62);
    }
    this.mixer.update(dt);
    if(this.plate){
      this.plateBase.copy(this.plate.quaternion);
      if(pose.wounded&&state!=='defeated'){
        // The broken shutter stays below the other two even after its flinch.
        const flex=.30+.09*Math.exp(-Math.min(8,pose.woundAge)*2.5)*Math.sin(14*pose.woundAge||0);
        this.plate.rotateOnAxis(front,-flex);
      }
    }
    if(this.eye){
      this.eyeBase.copy(this.eye.quaternion);
      this.look.copy(viewer);this.model.worldToLocal(this.look);
      this.look.sub(this.temp.set(0,1.07,.78)).normalize();
      this.eyeYaw=T.MathUtils.damp(this.eyeYaw,clamp(Math.atan2(this.look.x,this.look.z),-.58,.58),8,dt);
      this.eyePitch=T.MathUtils.damp(this.eyePitch,clamp(Math.asin(clamp(this.look.y,-1,1)),-.36,.36),8,dt);
      this.eye.rotateOnAxis(vertical,this.eyeYaw);this.eye.rotateOnAxis(lateral,-this.eyePitch);
    }
    const guardAge=time-this.guardAt,canHit=state==='exposed',dying=state==='defeated';
    this.guardWave.value=guardAge>=0&&guardAge<.95?guardAge*4.2:-50;
    for(const mesh of this.organ){
      mesh.visible=canHit;
      const m=mesh.material as T.MeshStandardMaterial;
      m.emissiveIntensity=(m.name.includes('filaments')?1.25:.48)+.20*Math.sin(time*8);
    }
    for(const mesh of this.fractures)mesh.visible=pose.wounded;
    for(let i=0;i<this.nerves.length;i++){
      const mat=this.nerves[i];if(!mat)continue;
      const position=(4-i)/4;
      const incoming=state==='charging'&&pose.threatRemaining>1.31?
        Math.exp(-Math.pow((((3.2-pose.threatRemaining)*1.10+.25)%1.30)-position,2)/.045):0;
      const ripple=guardAge>=0&&guardAge<1.1?Math.exp(-Math.pow(guardAge*1.5-(1-position),2)/.028):0;
      mat.emissive.setHex(ripple>.2?0x82efff:0xa952fd);
      mat.emissiveIntensity=(.21+incoming*4.8+ripple*4.0)*(dying?Math.max(0,1-age*.65):1);
    }
    for(const m of this.ribs){
      m.emissive.setHex(0x8fcfff);m.emissiveIntensity=guardAge<.9?1.75*Math.exp(-guardAge*4.1):canHit?.16:.03;
      m.opacity=canHit?.62:.78;
    }
  }
  position(which:'eye'|'core'|'mouth',out:T.Vector3){
    const bone=which==='eye'?this.eye:which==='core'?this.heart:this.mouth;
    if(bone)return bone.getWorldPosition(out);
    return this.model.localToWorld(out.set(0,which==='eye'?1.05:which==='core'?-.65:.21,1.12));
  }
  project(view:T.Camera,show:boolean){
    for(const id of ['eye','mouth','core'] as const){
      const v=this.position(id,this.temp);
      if(id==='mouth')Object.assign(this.landmarks.mouthWorld,{x:v.x,y:v.y,z:v.z});
      v.project(view);
      const m=this.landmarks[id];m.x=.5+.5*v.x;m.y=.5-.5*v.y;
      m.visible=show&&v.z>-1&&v.z<1&&Math.abs(v.x)<1&&Math.abs(v.y)<1&&(id!=='core'||this.state==='exposed');
    }
  }
}

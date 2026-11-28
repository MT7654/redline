import * as T from 'three';
import { amber, box, mesh, steel, graphite, white } from './armour';

const hologram=new T.MeshBasicMaterial({color:0x9cfff6,transparent:true,opacity:.57,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide});
hologram.onBeforeCompile=shader=>{
  shader.vertexShader='varying float vBand;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    vBand=position.y;transformed.x+=floor(position.y*9.)*.19;`);
  shader.fragmentShader='varying float vBand;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
    if(fract(vBand*9.)>.43)discard;`);
};
export function decoyOf(ship:T.Group){
  const copy=ship.clone(true),materials=new Map<T.Mesh,T.Material|T.Material[]>();
  copy.traverse(node=>{if(node instanceof T.Mesh)materials.set(node,node.material);});let peeled=false;
  return {ship:copy, peel(on:boolean){if(on===peeled)return;peeled=on;materials.forEach((material,node)=>node.material=on?hologram:material);}};
}
const additive=(color:number,opacity:number)=>new T.MeshBasicMaterial({color,opacity,transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide});
export class FieldEffects{
  private echo=new T.Group();private shield=new T.Group();private impact=new T.Group();
  private warning=new T.Group();private eject=new T.Group();private shock:T.Mesh;
  private echoMat=additive(0x67eae2,.43);private shieldMat=additive(0x4bacff,.25);
  private saveMat=additive(0xb8f6ff,.72);private damageMat=additive(0xff6639,.6);
  constructor(world:T.Scene,gear:T.Scene){
    world.add(this.echo,this.warning,this.eject);gear.add(this.shield,this.impact);
    for(let j=0;j<3;j++){
      const ring=mesh(this.echo,new T.TorusGeometry(1,.012,5,96),this.echoMat);ring.rotation.y=(j-1)*.7;ring.rotation.x=j*.24;
    }
    for(let i=0;i<24;i++){
      const a=(i+.5)*Math.PI/12;
      const facet=mesh(this.shield,new T.RingGeometry(1,1.065,1,1,-.098,.196),this.shieldMat,0,0,-1.44);
      facet.rotation.z=a;facet.scale.set(1.22,.73,1);
    }
    for(let i=0;i<4;i++){
      const band=mesh(this.impact,new T.TorusGeometry(1,.018+i*.007,3,40,Math.PI*1.25),this.saveMat,0,0,-1.24);
      band.rotation.z=.62+i*.31;
    }
    this.shock=mesh(this.impact,new T.RingGeometry(.94,1.1,24),this.damageMat,0,0,-1.22);
    for(let j=0;j<8;j++){const arc=mesh(this.warning,new T.TorusGeometry(5.8,.085,4,12,Math.PI*.18),amber);arc.rotation.z=j*Math.PI/4;}
    const seat=box(this.eject,graphite,0,0,0,.7,.12,.70,.04);
    box(this.eject,steel,0,.36,.26,.73,.74,.11,.05);box(this.eject,white,0,.69,.15,.33,.30,.33,.08);
    box(this.eject,steel,0,.33,0,.43,.47,.29,.05);
    for(const s of [-1,1]){box(this.eject,graphite,s*.17,.01,-.21,.15,.14,.4,.03);box(this.eject,amber,s*.24,-.22,.22,.1,.42,.1);}
    seat.rotation.x=.05;
  }
  update(time:number,echo:number,shield:boolean,warning:boolean,save:number,damage:number,win:number,target:T.Vector3,reduced:boolean,aspect:number){
    const scan=time-echo,saved=time-save,hurt=time-damage,ejected=time-win;
    this.echo.visible=scan>=0&&scan<1.12;
    if(this.echo.visible){
      this.echo.position.set(0,0,-.5-scan*30);this.echo.scale.setScalar(.7+scan*20);
      this.echoMat.opacity=.48*Math.max(0,1-scan/1.12)*(reduced?.65:1);
    }
    this.shield.visible=shield||saved<.7;
    this.shield.scale.x=aspect/1.78;this.shieldMat.opacity=.18+.05*Math.sin(time*3);
    this.impact.visible=saved<.78||hurt<.56;
    this.impact.children.forEach((band,j)=>{
      const isDamage=band===this.shock;const age=isDamage?hurt:saved;
      band.visible=age>=0&&age<(isDamage?.56:.78);
      if(band.visible){const radius=isDamage?.65+age*.75:.31+age*1.35+j*.08;band.scale.set(radius*aspect,radius,1);}
    });
    this.saveMat.opacity=Math.max(0,.84*(1-saved/.78))*(reduced?.5:1);
    this.damageMat.opacity=Math.max(0,.36*(1-hurt/.56))*(reduced?.5:1);
    this.warning.visible=warning;
    if(warning){this.warning.position.set(0,0,-9-4*(1+Math.cos(time*2)));this.warning.rotation.z=time*.32;}
    this.eject.visible=ejected>=0&&ejected<3.4;
    if(this.eject.visible){
      this.eject.position.copy(target);this.eject.position.y+=ejected*4.5;this.eject.position.x+=ejected*1.2;
      this.eject.rotation.set(ejected*.41,ejected*.54,ejected*.12);
    }
  }
}

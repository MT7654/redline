import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// A shared satin finish breaks up the specular reflections along each plate.
const grain = (() => {
  const size=128, pixels=new Uint8Array(size*size*4); let seed=771;
  for(let y=0;y<size;y++) for(let x=0;x<size;x++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const shade=201+(seed>>>27)+Math.round(9*Math.sin(y*.47));
    pixels.set([shade,shade,shade,255],4*(y*size+x));
  }
  const tex=new T.DataTexture(pixels,size,size);tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipMapLinearFilter;tex.generateMipmaps=true;tex.needsUpdate=true;
  return tex;
})();
export const metal = (color: number, roughness = .4, metalness = .65) => new T.MeshStandardMaterial({color, roughness, metalness,map:grain,roughnessMap:grain});
export const graphite = metal(0x222832), dark = metal(0x0c1119, .67, .35), steel = metal(0x77818d,.28,.92), ceramic = metal(0xd5cfc1,.38,.42), red = metal(0xc54527,.35,.54), canopy = metal(0x316a79,.13,.88);
export const amber = new T.MeshBasicMaterial({color:0xffac50}), white = new T.MeshBasicMaterial({color:0xe2faf7}), ice = new T.MeshBasicMaterial({color:0x7fe6fd});
const boxes = new Map<string,T.BufferGeometry>();
export function box(group:T.Object3D, mat:T.Material, x:number,y:number,z:number,w:number,h:number,d:number, bevel=0) {
  const key=[w,h,d,bevel].join('/');
  let geom=boxes.get(key);
  if(!geom){geom=bevel ? new RoundedBoxGeometry(w,h,d,1,Math.min(bevel,w/3,h/3,d/3)) : new T.BoxGeometry(w,h,d);boxes.set(key,geom);}
  const m=new T.Mesh(geom,mat); m.position.set(x,y,z);group.add(m);return m;
}
export function mesh(group:T.Object3D,g:T.BufferGeometry,mat:T.Material,x=0,y=0,z=0) {const m=new T.Mesh(g,mat);m.position.set(x,y,z);group.add(m);return m;}
export function lineBeam(group:T.Object3D,mat:T.Material,a:T.Vector3,b:T.Vector3,w:number,d=w) {
  const v=b.clone().sub(a); const p=b.clone().add(a).multiplyScalar(.5);const m=box(group,mat,p.x,p.y,p.z,w,v.length(),d);
  m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());return m;
}
// A bevelled sheet cut to an authored outline in the XY plane, front face toward the eye.
export function plate(group:T.Object3D, points:number[][], depth:number, mat:T.Material, bevel=.025) {
  const path=new T.Shape();points.forEach(([x,y],i)=>i?path.lineTo(x,y):path.moveTo(x,y));path.closePath();
  return mesh(group,new T.ExtrudeGeometry(path,{depth, bevelEnabled:bevel>0, bevelSegments:1,bevelSize:bevel,bevelThickness:bevel,curveSegments:1}),mat);
}
export function bake(group:T.Group) {
  group.updateMatrixWorld(true);
  const inverse=group.matrixWorld.clone().invert();
  const batches=new Map<T.Material,T.BufferGeometry[]>();
  group.traverse(obj=>{
    if(!(obj instanceof T.Mesh)||Array.isArray(obj.material)) return;
    const g=obj.geometry.index?obj.geometry.toNonIndexed():obj.geometry.clone();
    const transform=inverse.clone().multiply(obj.matrixWorld);
    g.applyMatrix4(transform);
    // The baked result has identity scale, so mirrored plates need reversed winding.
    if(transform.determinant()<0){
      const indices=Array.from({length:g.attributes.position.count},(_,i)=>i);
      for(let i=0;i<indices.length;i+=3)[indices[i+1],indices[i+2]]=[indices[i+2],indices[i+1]];
      g.setIndex(indices);
      const flipped=g.toNonIndexed();
      g.copy(flipped);flipped.dispose();
    }
    for(const prop of Object.keys(g.attributes)) if(!['normal','position','uv'].includes(prop))g.deleteAttribute(prop);
    const arr=batches.get(obj.material)??[]; arr.push(g);batches.set(obj.material,arr);
  });
  group.clear();
  batches.forEach((arr,mat)=>{const geo=mergeGeometries(arr);if(geo)group.add(new T.Mesh(geo,mat));arr.forEach(g=>g.dispose());});
  return group;
}
const labels=new Map<string,T.MeshBasicMaterial>();
export function decal(group:T.Object3D,txt:string,x:number,y:number,z:number,w:number,h:number,color='#d9d7c9'){
  const key=txt+color; let m=labels.get(key);
  if(!m){const c=document.createElement('canvas');c.width=512;c.height=128;const ctx=c.getContext('2d')!;ctx.fillStyle=color;ctx.font='800 90px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.translate(256,68);ctx.scale(490/Math.max(1,ctx.measureText(txt).width),1);ctx.fillText(txt,0,0);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;m=new T.MeshBasicMaterial({map:t,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});labels.set(key,m);}
  return mesh(group,new T.PlaneGeometry(w,h),m,x,y,z);
}
export function gauntlet(side:number) {
  const shell=new T.Group();
  const contour=[[-.38,-1.45],[-.44,-.6],[-.35,-.14],[-.23,.03],[.27,.02],[.37,-.22],[.46,-1.29],[.32,-1.5]];
  const underlying=plate(shell,contour,.34,graphite,.055);underlying.position.z=-.16;
  const top=plate(shell,[[-.31,-1.36],[-.35,-.63],[-.27,-.27],[-.13,-.11],[.20,-.13],[.27,-.33],[.33,-1.26],[.2,-1.41]],.09,ceramic,.038);top.position.z=.19;
  for(const s of [-1,1]){
    const seam=box(shell,steel,s*.348,-.86,.135,.055,.89,.085,.019);seam.rotation.z=s*-.09;
    box(shell,dark,s*.233,-.59,.325,.029,.43,.015,.005).rotation.z=s*-.08;
  }
  const patch=plate(shell,[[-.2,-1.27],[-.23,-.95],[-.15,-.80],[.19,-.85],[.22,-1.21],[.13,-1.31]],.036,graphite);patch.position.z=.317;
  for(let n=0;n<4;n++)box(shell,steel,-.1+n*.068,-1.02,.384,.025,.18,.012);
  box(shell,red,0,-.67,.325,.41,.072,.014);box(shell,red,0,-.56,.325,.41,.033,.014);
  decal(shell,side<0?'LX / 02':'RX / 02',0,-.39,.33,.33,.085,'#252a31');
  for(let i=0;i<3;i++)box(shell,dark,0,.015+i*.059,.008,.59,.052,.37,.023);
  // Wrist cuff and deep floating radius joint under the dorsal metacarpal plate.
  box(shell,steel,0,-.085,.015,.80,.13,.48,.045);
  box(shell,graphite,0,.35,0,.68,.44,.40,.085);
  const dorsal=plate(shell,[[-.32,.20],[-.29,.43],[-.21,.59],[.20,.60],[.31,.50],[.32,.21],[.15,.13],[-.15,.13]],.048,ceramic,.035);dorsal.position.z=.19;
  box(shell,graphite,0,.405,.267,.40,.055,.023,.01);
  box(shell,amber,-.09,.405,.286,.16,.023,.01);
  for(const sign of [-1,1]){
    const corner=plate(shell,[[.05,.19],[.13,.17],[.25,.23],[.26,.32],[.19,.28]],.012,steel,.007);
    corner.scale.x=sign;corner.position.z=.265;
    for(const y of [.27,.49]){
      const bolt=mesh(shell,new T.CylinderGeometry(.023,.023,.014,6),graphite,sign*(y<.4?.21:.24),y,.275);bolt.rotation.x=Math.PI/2;
    }
  }
  decal(shell,side<0?'L    R/L':'R    R/L',0,.315,.282,.23,.042,'#383c3f');
  for(let i=0;i<3;i++)box(shell,red,-.075+i*.047,.505,.279,.026,.076,.014).rotation.z=-.36;
  for(const sidewall of [-1,1])box(shell,steel,sidewall*.323,.34,0,.066,.27,.25,.014);
  for(let i=0;i<4;i++){
    const fx=(i-1.5)*.165,fy=.55+.04*Math.sin((i+.5)*Math.PI/4);
    const finger=box(shell,dark,fx,fy+.09,-.01,.15,.36,.31,.044);
    finger.rotation.x=-.4;
    box(shell,steel,fx,fy+.077,.16,.149,.16,.11,.03).rotation.x=-.23;
    box(shell,ceramic,fx,fy+.190,.084,.136,.17,.14,.027).rotation.x=-.63;
    box(shell,graphite,fx,fy+.244,-.04,.13,.13,.13,.024);
  }
  const thumb=new T.Group();thumb.position.set(-side*.34,.27,.05);thumb.rotation.z=side*.74;shell.add(thumb);
  box(thumb,graphite,0,.11,0,.20,.36,.28,.045);
  box(thumb,ceramic,0,.16,.13,.18,.25,.08,.035);
  box(thumb,steel,0,.31,.045,.165,.15,.18,.03).rotation.x=-.55;
  const emitter=mesh(shell,new T.CylinderGeometry(.18,.20,.065,12),steel,0,.36,-.235);emitter.rotation.x=Math.PI/2;
  const ribs=mesh(shell,new T.TorusGeometry(.159,.015,4,18),graphite,0,.36,-.272);ribs.rotation.x=Math.PI;
  const core=mesh(shell,new T.CylinderGeometry(.128,.128,.07,12),ice,0,.36,-.25);core.rotation.x=Math.PI/2;
  return bake(shell);
}
function originalCometHull() {
  const g=new T.Group();
  const wing=(points:number[][], y:number, mat:T.Material, thickness=.11)=>{
    const p=plate(g,points,thickness,mat,.035);p.rotation.x=-Math.PI/2;p.position.y=y;return p;
  };
  // Draw wings in aircraft plan view; the cut tip and raked sail distinguish the port side.
  wing([[-.4,1.65],[-1.02,.69],[-3.12,-1.49],[-3.04,-1.86],[-1.16,-1.41],[-.53,-1.73]],-.04,steel);
  wing([[.42,1.6],[1.1,.53],[2.46,-.79],[2.56,-1.37],[1.07,-1.28],[.45,-1.70]],-.035,ceramic);
  wing([[-.54,1.32],[-1.02,.54],[-2.80,-1.47],[-1.25,-1.12],[-.6,-1.49]],.10,ceramic,.025);
  for(const side of [-1,1]) {
    wing([[side*.64,.83],[side*1.0,.28],[side*1.97,-.93],[side*1.72,-.84]],.18,red,.012);
    wing([[side*1.15,-.24],[side*1.26,-.29],[side*1.92,-1.12],[side*1.75,-1.04]],.183,graphite,.012);
  }
  const loops=[[2.82,.035,.03],[2.1,.30,.155],[.75,.65,.28],[-.55,.69,.37],[-1.68,.46,.20]];
  const hull=new T.BufferGeometry();const v:number[]=[];const ix:number[]=[];const uv:number[]=[];
  loops.forEach(([z,r,h],j)=>{for(let i=0;i<8;i++){const a=(i+.5)*Math.PI/4;v.push(Math.cos(a)*r,Math.sin(a)*h+.17,-z);uv.push(i/7,j/(loops.length-1));if(j){const k=j*8+i,n=j*8+(i+1)%8;ix.push(k-8,n,k,n-8,n,k-8);}}});
  hull.setAttribute('position',new T.Float32BufferAttribute(v,3));hull.setAttribute('uv',new T.Float32BufferAttribute(uv,2));hull.setIndex(ix);hull.computeVertexNormals();
  mesh(g,hull,ceramic);
  const glass=mesh(g,new T.SphereGeometry(1,10,6),canopy,0,.40,-.58);glass.scale.set(.38,.26,.98);
  for(const s of [-1,1]){
    box(g,graphite,s*.68,.17,.51,.48,.47,1.92,.095);box(g,ceramic,s*.68,.39,.31,.44,.13,1.29,.046);
    const fin=wing([[s*.73,-.60],[s*.86,-.66],[s*1.24,-1.53],[s*1.08,-1.47]],.52,red,.065); fin.rotation.z=s*.18;
    const nozzle=mesh(g,new T.CylinderGeometry(.235,.24,.32,10),steel,s*.68,.18,1.54);nozzle.rotation.x=Math.PI/2;
    const light=mesh(g,new T.CircleGeometry(.189,12),amber,s*.68,.18,1.711);light.material.side=T.DoubleSide;
  }
  const sail=plate(g,[[-.78,0],[.75,0],[1.07,1.02],[.64,.92]],.12,graphite,.033);sail.rotation.y=-Math.PI/2;sail.position.set(-.33,.43,.69);
  const finCap=box(g,red,-.382,1.36,1.54,.13,.12,.37,.03);finCap.rotation.x=.24;
  return bake(g);
}

export function cometModel(blenderHull?:T.Group) {
  const ship=blenderHull??originalCometHull();
  const engines=[-1,1].map(side=>{
    const trail=new T.Group();
    if(blenderHull)trail.position.set(side*.74,.14,1.82);
    else trail.position.set(side*.68,.18,1.72);
    for(const [radius,length,color] of [[.178,2.2,0xff772c],[.096,1.01,0xffdf92]]){
      const material=new T.ShaderMaterial({
        uniforms:{plumeColor:{value:new T.Color(color)}},transparent:true,
        blending:T.AdditiveBlending,depthWrite:false,
        vertexShader:`varying float axial;
          varying vec3 viewNormal,eye;
          void main(){
            axial=uv.y; vec4 v=modelViewMatrix*vec4(position,1.);
            viewNormal=normalMatrix*normal;eye=-v.xyz;
            gl_Position=projectionMatrix*v;
          }`,
        fragmentShader:`uniform vec3 plumeColor;
          varying float axial;varying vec3 viewNormal,eye;
          void main(){
            float rim=abs(dot(normalize(viewNormal),normalize(eye)));
            float cells=.7+.3*cos(axial*25.);
            float density=pow(1.-axial,1.25)*(.12+.88*rim)*cells;
            gl_FragColor=vec4(mix(plumeColor,vec3(1.,.87,.58),.75*exp(-axial*7.)),density);
            #include <colorspace_fragment>
          }`,
      });
      const flame=mesh(trail,new T.ConeGeometry(radius,length,16,8,true),material,0,0,length/2);
      flame.rotation.x=Math.PI/2;
    }
    return trail;
  });
  ship.add(...engines);
  return {ship,engines};
}

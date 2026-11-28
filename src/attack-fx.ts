import * as T from 'three';

export type AttackKind = 'pulse' | 'missile' | 'blast';
const duration = {pulse: .18, missile: .70, blast: .48};
export type AttackColor = 'cyan' | 'amber' | 'violet';
const defaultColors: Record<AttackKind,AttackColor> = {pulse:'cyan',missile:'amber',blast:'violet'};
const colors = {
  cyan: {tint:0x43edff,hot:0xc7ffff,deep:0x1676e8},
  amber:{tint:0xff9738,hot:0xffe4a1,deep:0xf24318},
  violet:{tint:0xc05aff,hot:0xffc4ff,deep:0x7938ee},
};
const up = new T.Vector3(0, 1, 0);
const clamp = T.MathUtils.clamp;

function additive(color: number, opacity = 1) {
  return new T.MeshBasicMaterial({color, opacity, transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false});
}

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  const light = ctx.createRadialGradient(48,48,0,48,48,48);
  for (const [r,a] of [[0,1],[.09,.95],[.26,.52],[.55,.14],[1,0]]) light.addColorStop(r, 'rgba(255,255,255,'+a+')');
  ctx.fillStyle = light;
  ctx.fillRect(0,0,96,96);
  return new T.CanvasTexture(canvas);
}

function glow(map: T.Texture, color: number) {
  return new T.Sprite(new T.SpriteMaterial({map, color, blending: T.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false}));
}

// Expand the straight segment in screen pixels. A physical cylinder would
// subtend a large angle at the gauntlet and read like a projected triangular cone.
function pulseRay() {
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute([0,0,0, 0,0,0, 0,0,0, 0,0,0],3));
  geo.setAttribute('uv',new T.Float32BufferAttribute([0,0,0,1,1,0,1,1],2));
  geo.setIndex([0,1,2,1,3,2]);
  const material=new T.ShaderMaterial({
    uniforms:{origin:{value:new T.Vector3()},destination:{value:new T.Vector3()},viewport:{value:new T.Vector2()},tint:{value:new T.Color()},hot:{value:new T.Color()},fade:{value:1}},
    vertexShader:`uniform vec3 origin,destination;uniform vec2 viewport;varying float edge;
      void main(){
        vec4 a=projectionMatrix*viewMatrix*vec4(origin,1.);
        vec4 b=projectionMatrix*viewMatrix*vec4(destination,1.);
        vec2 dir=normalize((b.xy/b.w-a.xy/a.w)*viewport+vec2(.00001));
        vec2 normal=vec2(-dir.y,dir.x);
        vec4 p=mix(a,b,uv.x);
        edge=uv.y*2.-1.;
        p/=p.w;
        p.xy+=normal*edge*21./viewport;
        gl_Position=p;
      }`,
    fragmentShader:`uniform vec3 tint,hot;uniform float fade;varying float edge;
      void main(){
        float d=abs(edge);
        float core=1.-smoothstep(.075,.205,d);
        float halo=exp(-3.15*d)*(1.-smoothstep(.72,1.,d));
        gl_FragColor=vec4(mix(tint,hot,core),fade*(core+.89*halo));
        #include <colorspace_fragment>
      }`,
    depthWrite:false,transparent:true,blending:T.AdditiveBlending,side:T.DoubleSide,toneMapped:false,
  });
  const mesh=new T.Mesh(geo,material);mesh.frustumCulled=false;return mesh;
}

const trailSteps = 28;

// A short camera-facing ribbon follows the actual curved trajectory. Updating its
// indexed strip in place avoids spawning smoke meshes every time a missile fires.
class ExhaustRibbon extends T.Mesh<T.BufferGeometry,T.MeshBasicMaterial> {
  private positions = new Float32Array((trailSteps+1)*6);
  private center = new T.Vector3();
  private tangent = new T.Vector3();
  private width = new T.Vector3();
  constructor(color: number, private radius: number) {
    const geometry = new T.BufferGeometry();
    super(geometry,additive(color));
    const indices: number[] = [];
    const colors: number[] = [];
    for(let i=0;i<=trailSteps;i++) {
      const strength = Math.pow(1-i/trailSteps,.65);
      colors.push(strength,strength,strength,strength,strength,strength);
      if(i<trailSteps){const a=i*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);}
    }
    geometry.setIndex(indices);
    const uv=[];
    for(let i=0;i<=trailSteps;i++)uv.push(i/trailSteps,0,i/trailSteps,1);
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    this.material.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec2 trailUV;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntrailUV=uv;');
      shader.fragmentShader='varying vec2 trailUV;\n'+shader.fragmentShader.replace('#include <alphamap_fragment>',`#include <alphamap_fragment>
        float rim=abs(trailUV.y*2.-1.);
        diffuseColor.a*=(1.-smoothstep(.03,1.,rim))*(.88+.12*sin(trailUV.x*57.));
      `);
    };
    geometry.setAttribute('position',new T.BufferAttribute(this.positions,3).setUsage(T.DynamicDrawUsage));
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    this.material.vertexColors=true;
    this.material.side=T.DoubleSide;
    this.frustumCulled=false;
  }
  update(path: T.CubicBezierCurve3, head: number, eye: T.Vector3) {
    for(let i=0;i<=trailSteps;i++) {
      const f=i/trailSteps, u=clamp(head-f*.62,0,1);
      path.getPoint(u,this.center);
      path.getTangent(u,this.tangent);
      this.width.copy(eye).sub(this.center).cross(this.tangent).normalize().multiplyScalar(this.radius*(1-.84*f));
      for(let j=0;j<2;j++) {
        const n=(i*2+j)*3, side=j?1:-1;
        this.positions[n]=this.center.x+side*this.width.x;
        this.positions[n+1]=this.center.y+side*this.width.y;
        this.positions[n+2]=this.center.z+side*this.width.z;
      }
    }
    this.geometry.attributes.position.needsUpdate=true;
  }
}

export class AttackEffects {
  private ray = pulseRay();
  private missile = new T.Group();
  private exhaust = new T.Group();
  private hotTrail = new ExhaustRibbon(0xffc85e,.063);
  private plume = new ExhaustRibbon(0xea4514,.19);
  private orb = new T.Group();
  private texture = glowTexture();
  private corona = glow(this.texture,colors.violet.tint);
  private flare = glow(this.texture,colors.cyan.tint);
  private shieldContact=false;
  private burst = new T.Group();
  private flash = glow(this.texture,colors.cyan.tint);
  private rings: T.Mesh<T.TorusGeometry,T.MeshBasicMaterial>[] = [];
  private sparks: T.InstancedMesh<T.ConeGeometry,T.MeshBasicMaterial>;
  private transform = new T.Object3D();
  private path = new T.CubicBezierCurve3(new T.Vector3(),new T.Vector3(),new T.Vector3(),new T.Vector3());
  private tangent = new T.Vector3();
  private side = new T.Vector3();
  private kind: AttackKind = 'pulse';
  private hitKind: AttackKind = 'pulse';

  private color: AttackColor = 'cyan';
  private hitColor: AttackColor = 'cyan';
  private nose = new T.MeshStandardMaterial({color:0xffba5b,emissive:0xffba5b,emissiveIntensity:1.1,metalness:.3,roughness:.3});
  private jet = glow(this.texture,0xffb544);
  private orbCore = new T.ShaderMaterial({
    uniforms:{tint:{value:new T.Color()},hot:{value:new T.Color()},phase:{value:0}},
    vertexShader:`varying vec3 n,viewDir,local;
      void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;local=normalize(position);viewDir=-p.xyz;gl_Position=projectionMatrix*p;}`,
    fragmentShader:`uniform vec3 tint,hot;uniform float phase;varying vec3 n,viewDir,local;
      void main(){
        float rim=pow(1.-abs(dot(normalize(n),normalize(viewDir))),1.6);
        vec3 p=normalize(local);
        float swirl=sin(8.*p.y+4.*sin(3.*p.x+phase)+3.*cos(3.*p.z-phase));
        float arc=pow(max(0.,1.-abs(swirl)),4.);
        float strength=.21+.45*rim+.56*arc;
        gl_FragColor=vec4(mix(tint*.74,hot,.62*arc+.32*rim),strength);
        #include <colorspace_fragment>
      }`,
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false,
  });
  private orbitBands = [additive(0x994dff),additive(0x994dff),additive(0xffaeff)];

  constructor(world: T.Scene, private light:T.PointLight, private lane:number) {
    this.exhaust.add(this.plume,this.hotTrail);
    const casing = new T.MeshStandardMaterial({color:0xafbdc8,metalness:.66,roughness:.36});
    const shell = new T.Mesh(new T.BoxGeometry(.33,1.27,.22),casing);
    const fins = new T.Mesh(new T.BoxGeometry(.8,.24,.07),casing);
    fins.position.y=-.35;this.missile.add(shell,fins);
    const jet = this.jet;
    jet.position.y=-.78;jet.scale.setScalar(.66);this.missile.add(jet);
    const body = new T.Mesh(new T.IcosahedronGeometry(.36,3),this.orbCore);
    this.orb.add(this.corona,body);
    for(let i=0;i<3;i++){
      const loop = new T.Mesh(new T.TorusGeometry(.46+i*.042,.012,5,54,Math.PI*1.75),this.orbitBands[i]);
      loop.rotation.set(i*.87,i*.76,.60+i);this.orb.add(loop);
    }
    this.corona.scale.setScalar(2.7);
    this.burst.add(this.flash);
    for(let i=0;i<2;i++){
      const ring=new T.Mesh(new T.TorusGeometry(1,.028,5,64),additive(colors.cyan.tint));
      this.rings.push(ring);this.burst.add(ring);
    }
    this.sparks=new T.InstancedMesh(new T.ConeGeometry(.06,.46,4),additive(colors.cyan.tint),24);
    this.sparks.frustumCulled=false;this.burst.add(this.sparks);
    world.add(this.ray,this.missile,this.exhaust,this.orb,this.flare,this.burst);
    this.ray.visible=this.missile.visible=this.exhaust.visible=this.orb.visible=this.flare.visible=this.burst.visible=false;
  }

  useTagSkate(source:T.Group){
    const model=source.clone(true);
    this.missile.clear();
    model.traverse(part=>{
      if(part instanceof T.Mesh&&part.material instanceof T.MeshStandardMaterial&&part.material.name.includes('Tunable luminous glass'))part.material=this.nose;
    });
    model.rotation.y=.50;model.scale.setScalar(.94);
    this.jet.position.y=-.99;this.missile.add(model,this.jet);
  }

  launch(kind: AttackKind, from: T.Vector3, camera: T.Camera, color: AttackColor = defaultColors[kind]) {
    this.kind=kind;
    this.path.v0.copy(from);
    this.side.set(1,0,0).applyQuaternion(camera.quaternion);
    this.color=color;
    const {tint,hot,deep}=colors[color];
    this.flare.position.copy(from);this.flare.material.color.setHex(tint);this.light.color.setHex(tint);
    this.ray.material.uniforms.hot.value.setHex(hot);this.ray.material.uniforms.tint.value.setHex(tint);
    this.nose.color.setHex(tint);this.nose.emissive.setHex(tint);this.jet.material.color.setHex(hot);
    this.hotTrail.material.color.setHex(tint);this.plume.material.color.setHex(deep);
    this.orbCore.uniforms.hot.value.setHex(hot);this.orbCore.uniforms.tint.value.setHex(tint);this.corona.material.color.setHex(tint);this.corona.material.opacity=.68;
    this.orbitBands.forEach((m,i)=>m.color.setHex(i===2?hot:deep));
  }

  contact(blocked=false) { this.hitKind=this.kind;this.hitColor=this.color;this.shieldContact=blocked;return colors[this.hitColor]; }

  update(shotAge: number, hitAge: number, target: T.Vector3, hit: T.Vector3, camera: T.Camera, reduced: boolean, width: number, height: number, lightOwner:boolean) {
    const kind=this.kind, p=shotAge/duration[kind], live=p>=0&&p<1;
    const path=this.path, start=path.v0;
    this.ray.visible=live&&kind==='pulse';
    this.missile.visible=live&&kind==='missile';
    this.exhaust.visible=kind==='missile'&&p>=0&&p<1.24;
    this.orb.visible=live&&kind==='blast';
    this.flare.visible=live;
    if(lightOwner)this.light.intensity=live?(kind==='blast'?3:2)*(1-p)*(reduced?.4:1):0;
    if(live) {
      this.flare.material.opacity=(1-p)*(kind==='blast'?.9:.65);
      this.flare.scale.setScalar(kind==='blast' ? .4+.85*Math.sin(Math.min(1,p/.32)*Math.PI*.5) : .68*(1-p)+.18);
    }
    if(this.ray.visible) {
      const u=this.ray.material.uniforms;
      u.origin.value.copy(start);u.destination.value.copy(target);u.viewport.value.set(width,height);u.fade.value=1-.38*p;
    }
    if(this.exhaust.visible) {
      // Keep the tail attached to the last arrival point after contact as the
      // target recoils. Starboard departure and an elevated apex show guidance.
      if(live) {
        path.v3.copy(target);
        // Each lock uses a different exit bearing and apex, so overlapping
        // targets still produce three visually independent flight paths.
        const spread=this.lane===1?-2.75:this.lane===2?3.9:2.45;
        const rise=this.lane===1?1.08:this.lane===2?.66:2.65;
        path.v1.copy(start).lerp(target,.20).addScaledVector(this.side,spread);path.v1.y+=rise;
        path.v2.copy(start).lerp(target,.64).addScaledVector(this.side,spread*1.28);path.v2.y+=rise*1.30;
        path.getPoint(p,this.missile.position);path.getTangent(p,this.tangent);
        this.missile.quaternion.setFromUnitVectors(up,this.tangent);
        this.missile.rotateY(.75*p);this.missile.scale.setScalar(.75+p*.72);
      }
      const tailFade=clamp((1.24-p)/.24,0,1);
      this.plume.material.opacity=.55*tailFade;this.hotTrail.material.opacity=.94*tailFade;
      this.plume.update(path,p,camera.position);this.hotTrail.update(path,p,camera.position);
    }
    if(this.orb.visible) {
      const flight=clamp((p-.28)/.72,0,1);
      this.orb.position.lerpVectors(start,target,flight*flight);
      this.orb.scale.setScalar(.12+.88*T.MathUtils.smoothstep(p,0,.42)+flight*.63);
      this.orbCore.uniforms.phase.value=p*3.;this.orb.rotation.set(p*3,p*6,p*4);
    }
    const style=this.hitKind, life=style==='blast'?.85:style==='missile'?.68:.38;
    const q=hitAge/life;
    this.burst.visible=q>=0&&q<1;
    if(!this.burst.visible)return;
    const {tint,hot}=this.shieldContact?colors.cyan:colors[this.hitColor], fade=1-q;
    this.burst.position.copy(hit);this.flash.material.color.setHex(tint);
    this.flash.material.opacity=fade*fade*(reduced?.48:.85);
    this.flash.scale.setScalar((style==='blast'?7:style==='missile'?5:2.6)*(.4+Math.sin(Math.sqrt(q)*Math.PI*.80)));
    this.rings.forEach((ring,i)=>{
      ring.visible=this.shieldContact||style==='blast'||(style==='pulse'&&i===0);
      ring.quaternion.copy(camera.quaternion);
      ring.rotateX(i?.86:.20);ring.rotateZ(i?-.55:.12);
      ring.scale.setScalar((this.shieldContact?3.8:style==='blast'?5.4:2.6)*(.08+Math.sqrt(q))*(i?.73:1));
      ring.material.color.setHex(i?hot:tint);ring.material.opacity=fade*(i?.53:.82);
    });
    this.sparks.count=this.shieldContact?8:style==='missile'?24:style==='blast'?14:8;
    this.sparks.material.color.setHex(style==='missile'?hot:tint);this.sparks.material.opacity=fade;
    for(let i=0;i<this.sparks.count;i++){
      const a=i*2.39996,y=1-2*(i+.5)/this.sparks.count,r=Math.sqrt(1-y*y);
      this.tangent.set(Math.cos(a)*r,y,Math.sin(a)*r);
      this.transform.position.copy(this.tangent).multiplyScalar((style==='missile'?4.5:2.9)*Math.sqrt(q)*(.65+(i%4)*.12));
      this.transform.quaternion.setFromUnitVectors(up,this.tangent);
      this.transform.scale.set(fade,(style==='missile'?2.2:1.1)*fade,fade);
      this.transform.updateMatrix();this.sparks.setMatrixAt(i,this.transform.matrix);
    }
    this.sparks.instanceMatrix.needsUpdate=true;
  }
}

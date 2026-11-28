import * as T from 'three';
import { amber,bake,box,canopy,ceramic,dark,decal,graphite,ice,lineBeam,mesh,metal,plate,red,steel,white } from './armour';

const v=(x:number,y:number,z:number)=>new T.Vector3(x,y,z);
const baySteel=metal(0x404a4f,.41),bayPale=metal(0x68716e,.47),bayFloor=metal(0x3b4244,.49);
export function shipyard(gantry?:T.Group) {
  const bay=new T.Group(), doors:T.Group[]=[];
  const trim=new T.Group();bay.add(trim);
  box(trim,dark,0,-3.68,-6,19,.26,32);
  const etched=metal(0x555758,.72,.22), tyre=metal(0x252830,.9,.14);
  for(let i=0;i<30;i++)for(const s of [-1,1]){
    box(trim,tyre,s*(1.75+(i%3)*.14),-3.307,6-i*.76,.14+(i%3)*.2,.007,.61);
    if(i%3===0)box(trim,etched,s*3.40,-3.299,6-i*.76,.65,.008,.11).rotation.y=s*.58;
  }
  for(let k=0;k<10;k++){
    const z=8-k*2.8;
    for(const s of [-1,1]){
      // Recessed service galleries and continuous cable runs give the bay depth
      // beyond the primary ribs. Small lit windows define its human scale.
      box(trim,dark,s*7.78,.18,z,.48,2.03,2.62,.03);
      for(let j=0;j<5;j++){
        box(trim,steel,s*7.50,.41,z-.99+j*.49,.16,.59,.40,.045);
        box(trim,canopy,s*7.395,.41,z-.99+j*.49,.07,.43,.30,.025);
        if((j+k)%4===0)box(trim,amber,s*7.350,.45,z-.99+j*.49,.027,.078,.22);
      }
      for(const y of [-1.95,-1.68,3.25]){
        const tube=mesh(trim,new T.CylinderGeometry(.088,.088,2.79,10),steel,s*7.21,y,z);
        tube.rotation.x=Math.PI/2;
        box(trim,graphite,s*7.2,y,z-.77,.26,.26,.09,.025);
      }
      box(trim,dark,s*3.68,-3.29,z,1.28,.028,2.08);
      for(let j=0;j<15;j++)box(trim,baySteel,s*3.68,-3.255,z-.97+j*.139,1.19,.047,.047);
      box(trim,bayFloor,s*3.65,-3.42,z,7.20,.21,2.74,.04);
      box(trim,graphite,s*5.56,-3.11,z,1.8,.39,2.72,.06);
      box(trim,steel,s*5.02,-2.49,z,.12,.13,2.82,.025);
      box(trim,steel,s*5.02,-2.8,z,.08,.66,.09);
      box(trim,bayPale,s*3.38,-3.30,z,.1,.012,2.59);
      box(trim,amber,s*4.69,-2.89,z,.13,.10,.8);
      box(trim,baySteel,s*8.08,.55,z,.26,8.1,2.74);
      box(trim,graphite,s*7.88,.2,z,.22,2.6,2.57,.08);
      box(trim,steel,s*7.71,1.59,z,.09,.09,2.49);
      box(trim,amber,s*7.72,2.6,z,.13,.25,1.33);
      box(trim,graphite,s*4.2,5.63,z,8.58,.33,2.77,.05);
    }
  }
  for(const z of [6,-.1,-6.2,-12.3,-18.4]){
    for(const s of [-1,1]){
      lineBeam(trim,bayPale,v(s*7.04,-3.3,z),v(s*7.25,3.32,z),.49,.68);
      lineBeam(trim,bayPale,v(s*7.24,3.32,z),v(s*4.7,5.4,z),.55,.68);
      lineBeam(trim,graphite,v(s*7.09,1.9,z+.19),v(s*5.52,4.65,z+.19),.15,.22);
      box(trim,amber,s*6.55,3.84,z+.36,.76,.12,.04).rotation.z=s*-.67;
      box(trim,dark,s*6.93,-3.245,z,1.4,.19,1.22,.05);
      box(trim,graphite,s*7.0,-2.74,z,.81,.90,.91,.07);
      box(trim,red,s*7.01,-2.44,z+.42,.80,.16,.09);
      for(let n=0;n<6;n++) box(trim,baySteel,s*7.73,.91,z-.88+n*.33,.10,.36,.12).rotation.z=s*.15;
      box(trim,steel,s*4.3,5.12,z,1.55,.33,.85,.06);
      box(trim,white,s*4.3,4.94,z,1.1,.035,.60);
    }
    box(trim,baySteel,0,5.2,z,9.6,.47,.70,.06);
  }
  for(const s of [-1,1]){
    const door=new T.Group();
    box(door,graphite,s*4.6,.95,-18.9,9.2,9.2,.6,.1);
    for(let i=0;i<4;i++){
      const y=-2.34+i*2.12;
      const p=plate(door,[[.17,-.86],[.62,-1.0],[8.61,-1],[8.93,-.65],[8.93,.79],[8.61,1.01],[.46,1.01],[.17,.76]],.12,bayPale,.045);
      p.scale.x=s;p.position.set(0,y,-18.54);
      for(const x of [1.18,2.02,5.95,6.5]){
        const mount=mesh(door,new T.CylinderGeometry(.066,.066,.052,8),steel,s*x,y+.63,-18.281);mount.rotation.x=Math.PI/2;
      }
      box(door,steel,s*4.1,y-.38,-18.335,4.0,.030,.018);
      box(door,graphite,s*2.03,y-.32,-18.328,.077,.147,.027);
      box(door,graphite,s*7.72,y,-18.31,1.28,1.63,.18,.09);
      for(let j=0;j<5;j++)box(door,baySteel,s*7.72,y-.58+j*.24,-18.185,.96,.055,.08).rotation.z=s*.10;
      box(door,graphite,s*4.35,y-.77,-18.348,6.87,.09,.016);
      box(door,dark,s*.53,y,-18.34,.15,1.57,.06);
      box(door,i%2?amber:white,s*.53,y,-18.296,.055,i%2?1.12:.39,.02);
      box(door,steel,s*5.85,y+.65,-18.34,1.08,.045,.02);
    }
    const band=box(door,red,s*3.35,.16,-18.31,5.72,.54,.035);band.rotation.z=s*-.043;
    for(let j=0;j<7;j++)box(door,bayPale,s*(1.0+j*.35),.18,-18.277,.14,.49,.014).rotation.z=-.46;
    decal(door,s<0?'07':'BAY',s*3.9,2.04,-18.27,s<0?3.0:3.5,1.58,'#afb1a6');
    decal(door,s<0?'DOCK AUTHORITY':'ORBITAL TRANSIT',s*4.13,-1.34,-18.27,3.65,.42,'#9ca3a1');
    for(const h of [-1.55,2.62]){
      const strut=lineBeam(door,graphite,v(s*.86,h-.59,-18.16),v(s*2.10,h+.18,-18.16),.17,.25);
      strut.translateZ(.04);
      lineBeam(door,steel,v(s*.90,h-.54,-18.0),v(s*1.54,h-.13,-18.0),.104,.094);
      box(door,graphite,s*2.1,h+.18,-18.15,.44,.3,.24,.053);
    }
    bake(door);doors.push(door);bay.add(door);
  }
  bake(trim);
  const portal=new T.Group();
  for(let i=0;i<32;i++){
    const a=i*Math.PI/16;const seg=new T.Group();
    seg.position.set(Math.sin(a)*18,Math.cos(a)*18,0);seg.rotation.z=-a;portal.add(seg);
    // Twin interrupted structural rings sandwich a service trench and radiator banks.
    box(seg,graphite,0,0,-.85,3.65,1.72,3.2,.10);
    box(seg,baySteel,0,-.73,1.41,3.57,.19,.42,.033);
    box(seg,baySteel,0,.69,1.36,3.55,.20,.63,.037);
    for(const x of [-1.37,1.37]){
      box(seg,steel,x,0,1.27,.16,1.35,.70,.023);
      box(seg,graphite,x,-.85,-1.3,.22,.5,2.65,.018);
    }
    if(i%3===0){for(let j=0;j<7;j++)box(seg,graphite,-.99+j*.33,.09,1.51,.13,.48,.29);}
    else{box(seg,canopy,0,.07,1.53,1.5,.33,.17,.043);for(let j=0;j<6;j++)box(seg,steel,-.65+j*.26,.08,1.64,.046,.27,.07);}
    lineBeam(seg,steel,v(-1.56,-1.15,-2),v(1.53,-1.15,1.06),.12);
    lineBeam(seg,steel,v(1.53,-1.15,-2),v(-1.56,-1.15,1.06),.12);
    box(seg,bayPale,0,-.36,1.30,2.61,.56,.31,.055);
    box(seg,steel,0,-1.19,-.08,3.52,.24,2.19);
    box(seg,amber,0,-.52,1.48,i%4===0?.78:.22,.044,.035);
    if(i%4===0){box(seg,red,0,1.05,.2,1.4,1.31,2.38,.08);box(seg,white,0,.88,1.43,.80,.10,.07);}
  }
  bake(portal);
  const distant=new T.Group();
  for(let i=0;i<2;i++){
    const hoop=mesh(distant,new T.TorusGeometry(23+i*3,.39,5,48),steel);hoop.rotation.set(.22,1.05,.4);
  }
  for(let i=0;i<21;i++){
    const x=(i-10)*2.5;const y=Math.sin(i*2.13)*1.1;
    box(distant,i%4?bayPale:red,x,y,0,2.32,1.33+(i%4),3.6,.12);
    box(distant,amber,x,y+.28,1.88,1.78,.13,.06);
    if(i%3===0)lineBeam(distant,steel,v(x,y,0),v(x+2.4,4.4,-1),.3);
  }
  for(const sign of [-1,1]){
    const mast=sign*13;
    lineBeam(distant,steel,v(mast,0,0),v(mast,sign*11,0),.47);
    for(let k=0;k<3;k++){
      box(distant,graphite,mast,sign*(4+k*2.5),0,12,.16,1.6);
      for(let m=0;m<7;m++) box(distant,canopy,mast-5.2+m*1.7,sign*(4+k*2.5),.87,1.6,1.74,.09);
    }
  }
  bake(distant);distant.position.set(-60,19,-143);distant.rotation.z=.24;
  const runway=new T.Group();
  for(const s of [-1,1]){
    box(runway,graphite,s*11,-4.9,0,1.44,1.15,15.98);
    box(runway,bayPale,s*11,-4.24,0,1.71,.28,15.93);
    box(runway,amber,s*10.27,-4.26,0,.12,.16,1.6);
    lineBeam(runway,steel,v(s*11,-4.9,7.7),v(s*11,-8,-7.7),.28);
    lineBeam(runway,steel,v(s*11,-8,7.7),v(s*11,-4.9,-7.7),.28);
    box(runway,graphite,s*11,-8,0,.35,.43,15.98);
    for(let n=0;n<3;n++){
      box(runway,graphite,s*11,-4.01,-5.2+5*n,1.46,.06,1.35);
      box(runway,steel,s*11,-3.96,-5.2+5*n,1.5,.06,.105);
    }
    for(let j=0;j<4;j++)box(runway,baySteel,s*11,-5.91,-6+j*4,.6,2.25,.46);
  }
  bake(runway);
  const track=new T.Group(); // Static repeated sections share mesh buffers and draw calls.
  for(const piece of runway.children as T.Mesh[]){
    const instances=new T.InstancedMesh(piece.geometry,piece.material,12);
    for(let k=0;k<12;k++)instances.setMatrixAt(k,new T.Matrix4().makeTranslation(0,0,8-k*16));
    track.add(instances);
  }
  const cranes=new T.Group();
  if(gantry){
    gantry.updateMatrixWorld(true);
    // Spaced, offset transfer berths avoid repetition across the entire corridor.
    // Each material draws all six docking structures in one instanced call.
    gantry.traverse(part=>{
      if(!(part instanceof T.Mesh))return;
      const inst=new T.InstancedMesh(part.geometry,part.material,6);
      for(let i=0;i<6;i++){
        const side=i%2===0?-1:1;
        const pose=new T.Object3D();
        pose.position.set(side*(13+(i%3)*1.1),-7.0,-74-Math.floor(i/2)*82-(side>0?15:0));
        pose.rotation.y=side<0?Math.PI:0;pose.scale.setScalar(1.63);pose.updateMatrix();
        inst.setMatrixAt(i,pose.matrix.clone().multiply(part.matrixWorld));
      }
      cranes.add(inst);
    });
  }
  return {bay,doors,portal,distant,track,cranes};
}
export function sky(scene:T.Scene) {
  const positions:number[]=[];let seed=7653;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<1800;i++){const a=random()*Math.PI*2,h=random()*2-1,r=Math.sqrt(1-h*h)*2400;positions.push(Math.cos(a)*r,h*2400,Math.sin(a)*r);}
  const points=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(positions,3));
  scene.add(new T.Points(points,new T.PointsMaterial({color:0xc9d7e4,size:2.5,sizeAttenuation:true,fog:false})));
  // Sunlight scatters through the optical stack at the upper port edge of the visor.
  const sunCanvas=document.createElement('canvas');sunCanvas.width=sunCanvas.height=256;
  const sunCtx=sunCanvas.getContext('2d')!,halo=sunCtx.createRadialGradient(128,128,.4,128,128,128);
  halo.addColorStop(0,'rgba(255,252,232,1)');halo.addColorStop(.022,'rgba(255,247,218,1)');
  halo.addColorStop(.042,'rgba(255,218,160,.68)');halo.addColorStop(.105,'rgba(255,202,143,.16)');
  halo.addColorStop(.37,'rgba(255,196,130,.039)');halo.addColorStop(1,'rgba(255,180,107,0)');
  sunCtx.fillStyle=halo;sunCtx.fillRect(0,0,256,256);
  const sunMap=new T.CanvasTexture(sunCanvas);sunMap.colorSpace=T.SRGBColorSpace;
  const sun=new T.Sprite(new T.SpriteMaterial({map:sunMap,transparent:true,depthWrite:false,blending:T.AdditiveBlending,fog:false,toneMapped:false}));
  sun.position.set(-890,380,-1230);sun.scale.set(850,850,1);scene.add(sun);
  const loader=new T.TextureLoader();
  const surface=loader.load('/textures/earth-clouds.webp');
  const clouds=loader.load('/textures/cloud-cover.webp');
  surface.colorSpace=T.SRGBColorSpace;surface.anisotropy=4;clouds.anisotropy=4;
  const planet=mesh(scene,new T.SphereGeometry(1,112,56),new T.ShaderMaterial({
    uniforms:{surface:{value:surface},clouds:{value:clouds}},
    vertexShader:`varying vec3 N; varying vec3 W; varying vec2 U;
      void main(){N=normalize(mat3(modelMatrix)*normal);U=uv;vec4 w=modelMatrix*vec4(position,1.);W=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`uniform sampler2D surface; uniform sampler2D clouds;varying vec3 N;varying vec3 W;varying vec2 U;
      void main(){
        vec3 n=normalize(N),v=normalize(cameraPosition-W),sun=normalize(vec3(-.60,.35,.50));
        vec3 land=texture2D(surface,U).rgb;
        float cloud=texture2D(clouds,U).r, cloudShadow=texture2D(clouds,U+vec2(.0012,.0007)).r;
        float diffuse=smoothstep(-.19,.84,dot(n,sun));
        float edge=1.-max(dot(n,v),0.);
        vec3 ocean=land*vec3(.64,.90,1.08)+vec3(.002,.012,.026);
        vec3 ground=ocean*(1.-.43*cloudShadow);
        vec3 deck=mix(ground,vec3(.69,.79,.86),cloud*.86);
        vec3 haze=vec3(.019,.115,.235)*pow(edge,2.4)+vec3(.19,.47,.73)*pow(edge,16.);
        gl_FragColor=vec4(deck*(.18+1.15*diffuse)+haze*(.40+.70*diffuse),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }),310,-1410,-650);
  planet.scale.setScalar(1335);planet.rotation.set(-.47,1.42,.18);
  const atmosphere=mesh(scene,new T.SphereGeometry(1,112,56),new T.ShaderMaterial({
    side:T.BackSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`varying vec3 N,W;void main(){N=normalize(mat3(modelMatrix)*normal);vec4 p=modelMatrix*vec4(position,1.);W=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader:`varying vec3 N,W;void main(){vec3 n=normalize(N);float mu=abs(dot(n,normalize(cameraPosition-W)));float glow=exp(-mu*mu*77.);
      float day=smoothstep(-.40,.8,dot(n,normalize(vec3(-.60,.35,.5))));
      gl_FragColor=vec4(vec3(.23,.54,.94),glow*(.27+.48*day));
      #include <colorspace_fragment>
    }`
  }));atmosphere.position.copy(planet.position);atmosphere.scale.setScalar(1342);
  return planet;
}

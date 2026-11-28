import * as T from 'three';

type DetailSet={metal:T.DataTexture;furrow:T.DataTexture;cloth:T.DataTexture};
let detail:DetailSet | undefined;

function makeTexture(data:Uint8Array,size:number){
  const texture=new T.DataTexture(data,size,size);
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;texture.needsUpdate=true;texture.anisotropy=4;
  return texture;
}

function surfaceDetail():DetailSet{
  if(detail)return detail;
  const size=256, n=size*size, brushed=new Uint8Array(n*4), normal=new Uint8Array(n*4), cloth=new Uint8Array(n*4);
  let seed=711;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const elevation=new Float32Array(n);
  for(let y=0;y<size;y++){
    const toolmark=(rand()-.5)*.12;
    for(let x=0;x<size;x++){
      const i=x+y*size;
      elevation[i]=toolmark+(rand()-.5)*.09+Math.sin((x*.011+y*.013)*Math.PI)*.026;
    }
  }
  for(let i=0;i<142;i++){
    const x=rand()*size,y=rand()*size,dx=(rand()-.48)*33,dy=(rand()-.48)*31;
    const len=Math.ceil(Math.hypot(dx,dy));
    for(let k=0;k<len;k++){
      const off=((Math.floor(y+dy*k/len)+size)%size)*size+(Math.floor(x+dx*k/len)+size)%size;
      elevation[off]-=.17*Math.sin(Math.PI*k/len);
    }
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=y*size+x,h=elevation[i],dx=elevation[y*size+(x+1)%size]-h,dy=elevation[((y+1)%size)*size+x]-h;
    const gray=236+Math.round(h*103);
    brushed.set([gray,gray,gray,255],i*4);
    normal.set([Math.round(128-dx*285),Math.round(128-dy*285),250,255],i*4);
    const warp=Math.sin((x+y*.12)*Math.PI*.5),weft=Math.cos((y-x*.12)*Math.PI*.5);
    const val=179+Math.round(32*warp*weft+rand()*18);cloth.set([val,val,val,255],i*4);
  }
  detail={metal:makeTexture(brushed,size),furrow:makeTexture(normal,size),cloth:makeTexture(cloth,size)};
  return detail;
}

export function finishHardware(model:T.Group){
  const maps=surfaceDetail();const done=new Set<T.Material>();
  model.traverse(node=>{
    if(!(node instanceof T.Mesh))return;
    for(const m of Array.isArray(node.material)?node.material:[node.material]){
      if(!(m instanceof T.MeshStandardMaterial)||done.has(m))continue;
      done.add(m);
      if(m.emissiveIntensity>1.1)continue;
      const textile=/Aramid|Nitrile/.test(m.name);
      m.map=textile?maps.cloth:maps.metal;
      m.normalMap=maps.furrow;m.normalScale.setScalar(textile?.33:.20);
      m.roughnessMap=maps.metal;
    }
  });
}

// Extend the hangar's material into the reflections, with long bright ceiling strips,
// a warm service opening and a dark floor. The generated HDR panorama stays local.
export function industrialReflection(renderer:T.WebGLRenderer){
  const w=384,h=192,data=new Uint16Array(w*h*4);
  const tile=(x:number,y:number,rx:number,ry:number)=>
    Math.exp(-Math.pow(Math.abs(x)/rx,8)-Math.pow(Math.abs(y)/ry,6));
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=x/w,v=y/h;
    const strip=tile(u-.21,v-.72,.092,.014)+tile(u-.48,v-.68,.073,.011)+tile(u-.62,v-.72,.074,.019);
    const window=tile(u-.91,v-.57,.074,.068),practical=tile(u-.05,v-.48,.041,.029);
    const base=.18+.24*Math.max(0,v-.2);
    const values=[base+strip*4.7+window*2.9+practical*3.1,base*1.11+strip*4.6+window*3.45+practical*1.14,base*1.25+strip*4.35+window*4.1+practical*.31,1];
    for(let k=0;k<4;k++)data[(y*w+x)*4+k]=T.DataUtils.toHalfFloat(values[k]);
  }
  const pano=new T.DataTexture(data,w,h,T.RGBAFormat,T.HalfFloatType);
  pano.mapping=T.EquirectangularReflectionMapping;pano.needsUpdate=true;
  const gen=new T.PMREMGenerator(renderer);const rt=gen.fromEquirectangular(pano);gen.dispose();pano.dispose();
  return rt.texture;
}

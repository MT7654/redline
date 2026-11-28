import {browser} from './browser.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';

const b=await browser(process.argv[2]||'http://127.0.0.1:5177');
const out='evidence/attacks';
await mkdir(out,{recursive:true});
async function sampleFraming(){
  const source=performance.getEntriesByType('resource').findLast(item=>new URL(item.name).pathname==='/src/arena.ts');
  if(!source)throw Error('Run this geometry study against a local Vite dev server');
  const {Arena}=await import(source.name);
  const prev=Arena.prototype.render;
  const arena=await new Promise(resolve=>{
    Arena.prototype.render=function(...args){Arena.prototype.render=prev;prev.apply(this,args);resolve(this)};
  });
  // The live client loaded the original Blender GLB. Cache all of its opaque
  // vertices in ship-local space so these checks include the physical wingtips.
  const ship=arena.comet.ship, vertex=ship.position.clone();
  ship.updateWorldMatrix(true,true);
  const inverse=ship.matrixWorld.clone().invert(), local=new Map();
  ship.traverse(part=>{
    if(!part.isMesh||part.material.isShaderMaterial||part.material.transparent)return;
    const matrix=inverse.clone().multiply(part.matrixWorld), pos=part.geometry.attributes.position;
    for(let i=0;i<pos.count;i++){
      vertex.fromBufferAttribute(pos,i).applyMatrix4(matrix);
      local.set([vertex.x,vertex.y,vertex.z].map(n=>n.toFixed(4)).join(','),vertex.clone());
    }
  });
  const points=[...local.values()];
  if(points.length<80)throw Error('Too few Blender hull vertices '+points.length);
  const renderer=arena.renderer, draw=renderer.render,clear=renderer.clear,clearDepth=renderer.clearDepth;
  renderer.render=scene=>scene.updateMatrixWorld();renderer.clear=renderer.clearDepth=()=>{};
  const rows=[], sizes=[[1280,720],[1024,768],[390,844],[844,390]];
  const metrics={samples:0,inViewport:true,maxX:-Infinity,minX:Infinity,maxY:-Infinity,minY:Infinity,minDepth:Infinity,minBodyWidth:Infinity,maxBodyWidth:0};
  try{
    for(const [w,h] of sizes){
      Object.defineProperties(arena.canvas,{clientWidth:{configurable:true,value:w},clientHeight:{configurable:true,value:h}});
      const base={phase:'hangar',elapsed:0,speed:'cruise',targets:['comet']};
      arena.render(base,0);
      const maneuvers=[
        ['launch',{phase:'launch'},3.4],['pursuit',{phase:'pursuit'},4],
        ['boost overtake',{speed:'boost'},12],['brake pass',{speed:'slow'},4],
        ['hover',{speed:'hover'},3],['bank right climb',{bank:2,lane:2},3],
        ['full turn',{heading:Math.PI},3],['bank left descend',{bank:-2,lane:-2},3],
        ['lock and follow',{following:true,followedIndex:0},2],
        ['split and follow decoy',{phase:'split',targets:['comet','decoy1','decoy2'],following:true,followedIndex:2},3],
        ['second full turn',{heading:2*Math.PI,speed:'boost'},3],
      ];
      for(const [name,changes,time] of maneuvers){
        Object.assign(base,changes);if(name==='brake pass')arena.effect('brake');
        const result={...metrics};
        for(let i=0;i<time*60;i++){
          arena.render(base,1/60);base.elapsed+=1/60;
          // Sample actual projected hull at 20 Hz, including fast pass transitions.
          if(i%3)continue;
          const vp=arena.view.projectionMatrix.clone().multiply(arena.view.matrixWorldInverse).multiply(ship.matrixWorld);
          const eye=arena.view.matrixWorldInverse.clone().multiply(ship.matrixWorld);
          let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
          for(const p of points){
            vertex.copy(p).applyMatrix4(vp);
            x0=Math.min(x0,vertex.x);x1=Math.max(x1,vertex.x);
            y0=Math.min(y0,vertex.y);y1=Math.max(y1,vertex.y);
            result.minDepth=Math.min(result.minDepth,-vertex.copy(p).applyMatrix4(eye).z);
          }
          result.samples++;result.inViewport&&=ship.visible&&x0>=-1&&x1<=1&&y0>=-1&&y1<=1;
          result.minX=Math.min(result.minX,x0);result.maxX=Math.max(result.maxX,x1);
          result.minY=Math.min(result.minY,y0);result.maxY=Math.max(result.maxY,y1);
          result.minBodyWidth=Math.min(result.minBodyWidth,(x1-x0)*w/2);
          result.maxBodyWidth=Math.max(result.maxBodyWidth,(x1-x0)*w/2);
        }
        rows.push({viewport:[w,h],maneuver:name,...result});
      }
    }
  }finally{
    delete arena.canvas.clientWidth;delete arena.canvas.clientHeight;
    renderer.render=draw;renderer.clear=clear;renderer.clearDepth=clearDepth;
  }
  return {uniqueOpaqueHullVertices:points.length,format:'Unclamped NDC projection, visible viewport [-1,1]. Body width in CSS pixels.',rows};
}
try {
  const deadline=Date.now()+30000;
  while(!await b.evaluate('window.redline?.sceneReady')){if(Date.now()>deadline)throw Error('No arena');await delay(170)}
  const study=await b.evaluate('('+sampleFraming.toString()+')()');
  await writeFile(out+'/framing.json',JSON.stringify({method:'Deterministic 60 Hz simulation using the local game renderer and loaded Blender hull. 20 Hz geometry samples with GPU draw suppressed during this check.',...study},null,2));
  const bad=study.rows.filter(r=>!r.inViewport||r.minDepth<=.15||r.minBodyWidth<20);
  console.log(JSON.stringify({rows:study.rows.length,hullVertices:study.uniqueOpaqueHullVertices,samples:study.rows.reduce((n,r)=>n+r.samples,0),failures:bad}));
  if(bad.length)process.exitCode=1;
}finally{await b.close()}

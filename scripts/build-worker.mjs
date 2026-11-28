import {readFile, readdir, mkdir, copyFile} from 'node:fs/promises';
import {extname, join, relative, sep, resolve} from 'node:path';
import {build} from 'vite';

// The single-module Worker also serves the Vite output on hosts without an asset binding.
const root=resolve('dist/client');
const mediaTypes={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.mp3':'audio/mpeg','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'};
mediaTypes['.glb']='model/gltf-binary';
mediaTypes['.webp']='image/webp';
const files={};
async function collect(dir){
  for(const entry of await readdir(dir,{withFileTypes:true})){
    const path=join(dir,entry.name);
    if(entry.isDirectory()){await collect(path);continue}
    const type=mediaTypes[extname(path)];
    if(!type||!entry.isFile())throw Error('Unexpected public asset: '+entry.name);
    files['/'+relative(root,path).split(sep).join('/')]=[type,(await readFile(path)).toString('base64')];
  }
}
await collect(root);
await build({configFile:false,publicDir:false,plugins:[{
  name:'embed-redline-client',resolveId(id){if(id==='virtual:redline-client')return '\0'+id},
  load(id){if(id==='\0virtual:redline-client')return 'export default '+JSON.stringify(files)}
}],build:{target:'es2022',outDir:'dist/server',emptyOutDir:true,lib:{entry:'server/site.mjs',formats:['es'],fileName:()=> 'index.js'},minify:false}});
await mkdir('dist/.openai',{recursive:true});
await copyFile('.openai/hosting.json','dist/.openai/hosting.json');

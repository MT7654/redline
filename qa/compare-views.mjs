import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import path from 'node:path';
const ffmpeg=createRequire(import.meta.url)('ffmpeg-static');
const [previous,current,output]=process.argv.slice(2);
if(!previous||!current||!output)throw Error('Usage: node qa/compare-views.mjs PREVIOUS_CAPTURE CURRENT_CAPTURE FILE.jpg');
const args=['-v','error','-y'];
for(const moment of ['01-hangar.png','03-flyby.png']){
  for(const folder of [previous,current])args.push('-i',path.join(folder,moment));
}
const filters=[0,1,2,3].map((i)=>'['+i+':v]scale=640:360,setsar=1[cell'+i+']');
filters.push('[cell0][cell1][cell2][cell3]xstack=inputs=4:layout=0_0|640_0|0_360|640_360');
const run=spawnSync(ffmpeg,[...args,'-filter_complex',filters.join(';'),'-frames:v','1',output],{windowsHide:true,encoding:'utf8'});
if(run.status!==0)throw Error(run.stderr);

import { spawnSync } from 'node:child_process';
import ffmpeg from 'ffmpeg-static';

export function ff(args, input, logLevel = 'error') {
  const child = spawnSync(ffmpeg, ['-hide_banner', '-nostdin', '-loglevel', logLevel, ...args], {
    input, maxBuffer: 24 * 1024 * 1024, windowsHide: true,
    env: Object.fromEntries(['PATH','SystemRoot','TEMP','TMP'].filter(k=>process.env[k]).map(k=>[k,process.env[k]])),
  });
  if (child.status !== 0) throw Error('FFmpeg failed: ' + (child.error?.message ?? child.stderr.toString().slice(-400)));
  return child;
}

export function measurePcm(pcm, sampleRate) {
  const result = ff(['-f','s16le','-ar',String(sampleRate),'-ac','1','-i','pipe:0',
    '-af','loudnorm=I=-18:TP=-2:LRA=8:print_format=json','-f','null','-'], pcm, 'info');
  const stats = JSON.parse(result.stderr.toString().match(/\{[^{}]*"input_i"[^{}]*\}/)?.[0] || '{}');
  const lufs = Number(stats.input_i), truePeak = Number(stats.input_tp);
  if (!Number.isFinite(lufs) || !Number.isFinite(truePeak)) throw Error('Silent or invalid voice master.');
  return {lufs,truePeak};
}

export function wavRate(wav) {
  if(wav.toString('ascii',0,4) !== 'RIFF' || wav.toString('ascii',8,12) !== 'WAVE') throw Error('Expected lossless WAV source.');
  for(let pos=12;pos+16<=wav.length;){
    const size=wav.readUInt32LE(pos+4);
    if(wav.toString('ascii',pos,pos+4)==='fmt ')return wav.readUInt32LE(pos+12);
    pos+=8+size+(size%2);
  }
  throw Error('WAV format header missing.');
}

import {createHash} from 'node:crypto';
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {join,relative} from 'node:path';
import type {Plugin} from 'vite';

export function pwa():Plugin{
  return {
    name:'driving-game-pwa',
    apply:'build',
    async writeBundle({dir}){
      if(!dir)return;
      const entries=await readdir(dir,{recursive:true,withFileTypes:true});
      const files=entries.filter(entry=>entry.isFile())
        .map(entry=>relative(dir,join(entry.parentPath,entry.name)).replaceAll('\\','/'))
        .filter(file=>file!=='sw.js').sort();
      const precache=await Promise.all(files.map(async file=>({
        path:file.split('/').map(encodeURIComponent).join('/'),
        integrity:'sha256-'+createHash('sha256').update(await readFile(join(dir,file))).digest('base64'),
      })));
      const worker=await readFile(new URL('./service-worker.js',import.meta.url),'utf8');
      const revision=createHash('sha256').update(worker).update(JSON.stringify(precache)).digest('hex').slice(0,16);
      await writeFile(join(dir,'sw.js'),`const revision=${JSON.stringify(revision)};\nconst precache=${JSON.stringify(precache)};\n${worker}`);
    },
  };
}

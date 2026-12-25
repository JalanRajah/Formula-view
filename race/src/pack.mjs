import {build} from 'esbuild';
import {readFileSync as read, writeFileSync as write} from 'node:fs';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const result=await build({absWorkingDir:process.cwd(),entryPoints:['src/client.js'],bundle:true,minify:true,write:false,format:'iife',target:['chrome105','firefox112','safari16'],legalComments:'inline'});
const licenses=read('node_modules/three/LICENSE','utf8').replace('Copyright © 2010-2025 three.js authors','Copyright © 2010-2025 three.js authors\nCopyright (c) 2020 Arjun Barrett (fflate)');
const html=read('src/demo.html','utf8')
  .replace('__GEOMETRY__',()=>read('build/scene.gz').toString('base64'))
  .replace('__RACE__',()=>read('build/race.json','utf8'))
  .replace('__TRACK__',()=>read('build/track.json','utf8'))
  .replace('__TELEMETRY__',()=>read('build/telemetry.gz').toString('base64'))
  .replace('__STYLE__',()=>read('src/style.css','utf8'))
  .replace('__CODE__',()=>('/*\n'+licenses+'*/\n'+result.outputFiles[0].text.replaceAll('</script','<\\/script')));
write('../output/race/Baku-2026.html',html);
console.log('Baku-2026.html',Buffer.byteLength(html),'bytes');


import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {hash,selected,verify} from './lib/checks.mjs';
import {readJSON,writeJSON} from './lib/story.mjs';
const folder=path.join(import.meta.dirname,'models'),profile=process.argv[2]||'both';
if(!['both','fast','quality'].includes(profile))throw Error('Use fast, quality or both.');
fs.mkdirSync(folder,{recursive:true});
const entries=selected(profile);
console.log('Public files for '+profile+': '+(entries.reduce((s,[,d])=>s+d.size,0)/1e9).toFixed(2)+' GB. Existing model files will be verified.');
for(const [file,entry] of entries){
  if(path.basename(file)!==file||!entry.url.startsWith('https://huggingface.co/'))throw Error('Unexpected asset path');
  const target=path.join(folder,file),part=target+'.part';
  if(fs.existsSync(target)&&fs.statSync(target).size===entry.size&&await hash(target)===entry.sha256){
    console.log('Verified '+file);continue;
  }
  console.log('Downloading '+file+' ('+(entry.size/1e6).toFixed(1)+' MB)');
  let done=false;
  for(let i=0;i<2&&!done;i++){
    const current=fs.existsSync(part)?fs.statSync(part).size:0;
    if(current!==entry.size){
      const params=['-q','--fail','--location','--proto','=https','--proto-redir','=https','--retry','4','--retry-delay','2','--connect-timeout','30','--progress-bar'];
      if(current>0&&current<entry.size&&i===0)params.push('--continue-at','-');
      const p=spawnSync(process.platform==='win32'?'curl.exe':'curl',[...params,'--output',part,entry.url],{stdio:'inherit'});
      if(p.status!==0){
        if(i===0&&current>0&&[22,33,36].includes(p.status)){fs.rmSync(part,{force:true});continue;}
        throw Error('Download interrupted for '+file+'. Run setup again to resume. '+(p.error?.message||''));
      }
    }
    if(fs.statSync(part).size===entry.size&&await hash(part)===entry.sha256){
      fs.renameSync(part,target);console.log('Verified '+file);done=true;
    }else fs.rmSync(part,{force:true});
  }
  if(!done)throw Error('Verification failed. The downloaded file was not used: '+file);
}
const config=path.join(import.meta.dirname,'settings.json'),s=readJSON(config);
s.profile=profile==='fast'?'fast':'quality';writeJSON(config,s);
await verify(folder,profile,false);
console.log('Base models verified.');

import fs from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {readJSON} from './story.mjs';
export const manifest=readJSON(path.join(import.meta.dirname,'../assets.json'));
export function selected(profile) {
  return Object.entries(manifest).filter(([f])=>!f.endsWith('.gguf')||profile==='both'||f.includes(profile==='quality'?'9B.':'2B.'));
}
export async function hash(file){
  const h=createHash('sha256');for await(const data of fs.createReadStream(file))h.update(data);return h.digest('hex');
}
export async function verify(dir,profile,full=false) {
  let total=0;
  for(const [name,d] of selected(profile)){
    const file=path.join(dir,name);
    if(!fs.existsSync(file)||fs.statSync(file).size!==d.size)throw Error('Missing or incomplete model '+name+'. Run setup for '+profile+' mode.');
    if(full && (await hash(file))!==d.sha256)throw Error('Model verification failed for '+name+'. Run Setup again.');
    total+=d.size;
  }
  return total;
}
export function normalizeNames(blocks,dict,keepHonorifics=false) {
  const re=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  for(const b of blocks){
    if(!b.on||b.extra||b.corrected)continue;
    for(const [jp,en] of Object.entries(dict)){
      if(!b.jp.includes(jp)||!en)continue;
      if(!keepHonorifics&&/^[A-Z]/.test(en)){
        const suffix=new RegExp('\\b'+re(en)+'(?:[- ](?:chan|san|kun|sama|dono|senpai))?\\b','gi');
        b.en=b.en.replace(suffix,()=>en);
      }
      if(!b.en.toLowerCase().includes(en.toLowerCase()))b.flags.push('Check term '+en);
    }
    if(/[?？]/.test(b.jp)&&!b.en.includes('?'))b.flags.push('Check question');
    if(/(^|\s)(I|I.m|I.ve)\b/i.test(b.en)&&!/[私僕俺我]/.test(b.jp))b.flags.push('Check speaker');
    if(/(love call|[a-z]([a-z])\2\2)/i.test(b.en))b.flags.push('Review wording');
  }
}

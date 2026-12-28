import fs from 'node:fs';
import path from 'node:path';
import {previous,tree} from './previous.mjs';
import {createHash} from 'node:crypto';

function restore(source,folder,digest){
 const src=path.join(source,folder);
 if(!fs.existsSync(src))return false;
 console.log('Checking previous '+folder+' files.');
 const work=fs.mkdtempSync(path.resolve('runtime/temp/reuse-'));
 try{
   if(tree(src)!==digest)return false;
   fs.cpSync(src,work,{recursive:true});
   if(tree(work)!==digest)throw Error('Files changed during verification');
   if(fs.existsSync(folder))fs.renameSync(folder,work+'-previous');
   fs.renameSync(work,folder);
   console.log('Reused verified '+folder+'.');
   return true;
 }finally{fs.rmSync(work,{force:true,recursive:true});}
}

if(process.argv[2]==='runtime'){
 if(!restore(process.argv[3],'runtime/node-v24.24.0-win-x64','93abf715b5b1da569a55e6ed3ca14f5e01c5f8147288ad6b79d5839c616d2904'))process.exitCode=1;
}else{
 const lock=JSON.parse(fs.readFileSync('package-lock.json','utf8')).packages;
 const roots=previous();
 let count=0,missing=false;
 for(const d of Object.values(lock)){
   if(!d.integrity?.startsWith('sha512-')||d.os&&!d.os.includes(process.platform)||d.cpu&&!d.cpu.includes(process.arch))continue;
   const key=Buffer.from(d.integrity.slice(7),'base64').toString('hex');
   const file=path.join('runtime/npm-cache/_cacache/content-v2/sha512',key.slice(0,2),key.slice(2,4),key.slice(4));
   let ok=false;
   for(const root of ['.',...roots]){
     const src=path.join(root,file);
     if(!fs.existsSync(src))continue;
     const data=fs.readFileSync(src);
     if(createHash('sha512').update(data).digest('hex')!==key)continue;
     if(root!=='.'){
       fs.mkdirSync(path.dirname(file),{recursive:true});
       fs.writeFileSync(file+'.verified',data);
       fs.renameSync(file+'.verified',file);
     }
     count++;ok=true;break;
   }
   if(!ok)missing=true;
 }
 console.log(count+' package archives verified.');
 if(missing)for(const root of roots){
   if(restore(root,'node_modules','e64571a3f869caa3adf5c6ee47d6e36ee98ddeb22d289754c2e098fb78912da2'))break;
 }
}

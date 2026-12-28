import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';

export function previous(source=process.env.RAPHAEL_REUSE){
 const parent=path.resolve('..');
 const candidates=fs.readdirSync(parent,{withFileTypes:true}).filter(e=>e.isDirectory()&&/^(?:Raphael[ _-]?Sensei|MangaLocal)/i.test(e.name)).map(e=>path.join(parent,e.name));
 return [...new Set([source,...candidates].filter(Boolean).map(p=>path.resolve(p)))].filter(p=>p!==process.cwd()&&fs.existsSync(path.join(p,'assets.json')));
}

export function tree(root){
 const hash=createHash('sha256');
 function walk(dir){
   for(const name of fs.readdirSync(dir).sort()){
     const file=path.join(dir,name),s=fs.lstatSync(file);
     if(s.isDirectory())walk(file);
     else if(s.isFile()){
       hash.update(JSON.stringify([path.relative(root,file).split(path.sep),s.size]));
       const fd=fs.openSync(file,'r');
       try{let n;while((n=fs.readSync(fd,buf))>0)hash.update(buf.subarray(0,n));}
       finally{fs.closeSync(fd);}
     }else throw Error('Unexpected link in '+dir);
   }
 }
 const buf=Buffer.allocUnsafe(1024*1024);
 walk(root);
 return hash.digest('hex');
}

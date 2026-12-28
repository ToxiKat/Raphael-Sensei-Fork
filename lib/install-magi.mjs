import {fullCrop} from './graph.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {hash} from './checks.mjs'
import assets from './magi-assets.json' with {type:'json'}
const url='https://huggingface.co/masoniis/magi-onnx/resolve/f32874978302b02e889c45f8881fb5acb0b4fb11/'
export function prepareCrop(root){
 const dir=path.join(root,'magi'),file=path.join(dir,'crop-full.onnx')
 const data=fullCrop(fs.readFileSync(path.join(dir,'crop_embedding_model.onnx')))
 if(fs.existsSync(file)&&fs.readFileSync(file).equals(data))return
 const part=file+'.part-'+process.pid
 fs.writeFileSync(part,data);fs.renameSync(part,file)
}
export function hasMagi(root){
 return Object.entries(assets).every(([name,{size}])=>fs.statSync(path.join(root,'magi',name),{throwIfNoEntry:false})?.size===size)
}
export async function installMagi(root='models',offline=false){
 const dir=path.join(root,'magi')
 if(!offline)fs.mkdirSync(dir,{recursive:true})
 for(const [name,{sha256,size}] of Object.entries(assets)){
   const f=path.join(dir,name)
   const check=async file=>fs.statSync(file,{throwIfNoEntry:false})?.size===size&&await hash(file)===sha256
   if(await check(f))continue
   if(offline)throw Error('Missing or invalid Magi model '+name)
   const part=f+'.part'
   if(!await check(part)){
     const partial=fs.statSync(part,{throwIfNoEntry:false})?.size
     execFileSync('curl.exe',['-q','-fsSL','--proto','=https','--proto-redir','=https','--retry','3',...(partial&&partial<size?['-C','-']:[]),'-o',part,url+name],{stdio:'inherit',windowsHide:true})
   }
   if(!await check(part))throw Error('Invalid model '+name)
   fs.renameSync(part,f)
 }
 prepareCrop(root)
 console.log('Verified Magi character models.')
}

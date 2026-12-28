import fs from 'node:fs'
import {execFileSync as run} from 'node:child_process'
import {hash} from './checks.mjs'
import {supportsCUDA} from './accelerator.mjs'
const release='https://github.com/ggml-org/llama.cpp/releases/download/b13728/'
const archives=[
 ['cudart-llama-bin-win-cuda-13.5-x64.zip','c2bf4cc202bfbaaa7a0b75f5082457c3811326947bb216059b72839d844e9cba'],
 ['llama-b13728-bin-win-cuda-13.5-x64.zip','f1b0009dc3be1e39ed796b6167e9a4a15067715cc5d008fbee01216a6ec0bbe9']
]
export async function installCUDA(settings){
 if(process.platform!=='win32'||process.arch!=='x64'||!['auto','cuda'].includes(settings.gpu))return
 try{
   if(!supportsCUDA(run('nvidia-smi',['--version'],{windowsHide:true,encoding:'utf8',timeout:4000})))return
 }catch{return}
 for(const [name,digest] of archives){
   const file='runtime/'+name
   if(fs.existsSync(file)){
     if(await hash(file)!==digest)throw Error('Incorrect archive '+file)
   }else{
     console.log('Downloading optional GPU runtime',name)
     run('curl.exe',['-q','-fsSL','--proto','=https','--proto-redir','=https','--retry','3','-C','-','-o',file+'.part',release+name],{stdio:'inherit',windowsHide:true})
     if(await hash(file+'.part')!==digest){
       fs.unlinkSync(file+'.part')
       throw Error('Failed verification '+name)
     }
     fs.renameSync(file+'.part',file)
   }
   console.log('Verified',name)
 }
 fs.mkdirSync('runtime/cuda',{recursive:true})
 for(const [name] of archives)run('tar.exe',['-xf','runtime/'+name,'-C','runtime/cuda'],{windowsHide:true})
}

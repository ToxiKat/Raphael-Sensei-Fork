import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
const root=path.resolve(import.meta.dirname,'..')
export function supportsCUDA(version){
 const match=version.match(/CUDA (?:UMD )?version\s*:\s*(\d+)\.(\d+)/i)
 return !!match&&(+match[1]>13||+match[1]===13&&+match[2]>=5)
}
export function localCUDA(opts){
 if(process.platform!=='win32'||!['auto','cuda'].includes(opts.gpu))return false
 const dir=path.join(root,'runtime','cuda')
 if(!['cublas64_13.dll','cublasLt64_13.dll','cudart64_13.dll','ggml-cuda.dll','llama-mtmd-cli.exe','mtmd.dll'].every(n=>fs.existsSync(path.join(dir,n))))return false
 try{
   if(!supportsCUDA(execFileSync('nvidia-smi',['--version'],{windowsHide:true,encoding:'utf8',timeout:4000})))return false
   const cache=path.join(root,'runtime','cuda-cache')
   fs.mkdirSync(cache,{recursive:true})
   process.env.CUDA_CACHE_PATH=cache
   process.env.PATH=dir+path.delimiter+process.env.PATH
   return true
 }catch{return false}
}
export const reviewerFile=opts=>opts.localCUDA?'runtime/cuda/llama-mtmd-cli.exe':'runtime/reviewer/llama-mtmd-cli.exe'

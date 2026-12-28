import {installCUDA} from './lib/install-cuda.mjs'
import fs from 'node:fs';
import {hash} from './lib/checks.mjs';
import {execFileSync as run} from 'node:child_process';
const base='https://huggingface.co/Qwen/Qwen3-VL-8B-Instruct-GGUF/resolve/f982a07559d4a2f6c8744d840bf6fccab30eea96/';
fs.mkdirSync('runtime/reviewer',{recursive:true});
for(const [file,url,digest] of [
['runtime/reviewer.zip','https://github.com/ggml-org/llama.cpp/releases/download/b13728/llama-b13728-bin-win-vulkan-x64.zip','9b0bebed85db1b713fcd82ebb3fa97247a74fe83b30001db1e209c2c9dc03b9b'],
['models/mmproj-Qwen3VL-8B-Instruct-F16.gguf',base+'mmproj-Qwen3VL-8B-Instruct-F16.gguf','ca524100ebf825c9a870db1c580d03879e0da0ab2541697e2458e64891cf9d38'],
['models/Qwen3VL-8B-Instruct-Q4_K_M.gguf',base+'Qwen3VL-8B-Instruct-Q4_K_M.gguf','67d1659bfe71b89d50b45a4ad1a9e5b997e5bb16ce5da66a6a6167abd569e9e2']]){
 if(!fs.existsSync(file)){
 run('curl.exe',['-q','-fsSL','--proto','=https','--retry','4','-C','-','-o',file+'.part',url],{stdio:'inherit'});
 if(await hash(file+'.part')!==digest)throw Error('Failed verification '+file);
 fs.renameSync(file+'.part',file);
 }else if(await hash(file)!==digest)throw Error('Incorrect file '+file);
 if(file.endsWith('.zip')) run('tar.exe',['-xf',file,'-C','runtime/reviewer']);
 console.log('Verified',file);
}
try{await installCUDA(JSON.parse(fs.readFileSync('settings.json','utf8')))}
catch(e){console.warn('Optional CUDA setup failed. The Vulkan runtime is available.',e.message)}

import {installMagi} from './lib/install-magi.mjs'
try{await installMagi()}catch(e){console.warn('Optional character model setup failed.',e.message)}

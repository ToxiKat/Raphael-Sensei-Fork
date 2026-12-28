import {installCUDA} from './lib/install-cuda.mjs';
import {ensureFile,reviewFiles,extractRuntime} from './lib/installation.mjs';
import {readJSON} from './lib/story.mjs';
import {execFileSync as run} from 'node:child_process';
import {installMagi} from './lib/install-magi.mjs';
const base='https://huggingface.co/Qwen/Qwen3-VL-8B-Instruct-GGUF/resolve/f982a07559d4a2f6c8744d840bf6fccab30eea96/';
for(const [file,size,digest] of reviewFiles){
 const url=file.endsWith('.zip')?'https://github.com/ggml-org/llama.cpp/releases/download/b13728/llama-b13728-bin-win-vulkan-x64.zip':base+file.slice(7);
 await ensureFile(file,size,digest,(part,length)=>run('curl.exe',['-q','-fsSL','--proto','=https','--proto-redir','=https','--retry','4',...(length?['-C','-']:[]),'-o',part,url],{stdio:'inherit'}));
}
await extractRuntime(['runtime/reviewer.zip'],'runtime/reviewer');
console.log('Visual review verified.');
try{await installCUDA(readJSON('settings.json'))}
catch(e){console.warn('Optional NVIDIA runtime unavailable. Using Vulkan.',e.message)}
try{await installMagi()}catch(e){console.warn('Optional character model setup failed.',e.message)}

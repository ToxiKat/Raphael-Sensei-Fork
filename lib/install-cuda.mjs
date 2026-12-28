import {execFileSync as run} from 'node:child_process';
import {supportsCUDA} from './accelerator.mjs';
import {ensureFile,cudaFiles,extractRuntime} from './installation.mjs';
const release='https://github.com/ggml-org/llama.cpp/releases/download/b13728/';
export function canInstallCUDA(settings){
 if(process.platform!=='win32'||process.arch!=='x64'||!['auto','cuda'].includes(settings.gpu))return false;
 try{return supportsCUDA(run('nvidia-smi',['--version'],{windowsHide:true,encoding:'utf8',timeout:4000}))}
 catch{return false}
}
export async function installCUDA(settings){
 if(!canInstallCUDA(settings))return;
 for(const [name,size,digest] of cudaFiles){
   await ensureFile('runtime/'+name,size,digest,(part,length)=>run('curl.exe',['-q','-fsSL','--proto','=https','--proto-redir','=https','--retry','3',...(length?['-C','-']:[]),'-o',part,release+name],{stdio:'inherit',windowsHide:true}));
 }
 await extractRuntime(cudaFiles.map(([name])=>'runtime/'+name),'runtime/cuda');
 console.log('NVIDIA runtime verified.');
}

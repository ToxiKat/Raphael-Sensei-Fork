import os from 'node:os'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {reviewerFile} from './accelerator.mjs'

const priorities={high:os.constants.priority.PRIORITY_HIGH,normal:0,background:os.constants.priority.PRIORITY_BELOW_NORMAL}
export function priority(pid=0,mode=process.env.RAPHAEL_PRIORITY){
 if(!Object.hasOwn(priorities,mode))return 'unchanged'
 try{
   os.setPriority(pid,priorities[mode])
   const actual=os.getPriority(pid)
   return Object.keys(priorities).find(k=>priorities[k]===actual)||'system'
 }catch{return 'system'}
}
export function cpuPlan(settings,cores=os.availableParallelism()){
 const pct=Number(settings.threadPercent??50)
 if(!Number.isFinite(pct)||pct<1||pct>100)throw Error('Choose a threadPercent from 1 to 100.')
 const total=Math.max(1,Math.floor(cores*pct/100))
 const count=(n,max)=>Number.isInteger(n)&&n>0?Math.min(n,max):max
 const legacy=settings.threadPercent==null&&settings.threads===4&&settings.ocrThreads===12&&settings.repairThreads===8&&settings.gpuLayers===24
 const threads=count(legacy?null:settings.threads,total)
 const share=Math.max(1,Math.floor(total/3))
 const shared=Math.min(threads,share)
 return {threadBudget:total,threads,ocrThreads:count(legacy?null:settings.ocrThreads,total),
   repairThreads:count(legacy?null:settings.repairThreads,total),shared,
   gpuLayers:legacy?'auto':settings.gpuLayers??'auto',
   priority:Object.hasOwn(priorities,settings.priority)?settings.priority:'high'}
}
export function configure(opts){
 const cores=os.availableParallelism()
 Object.assign(opts,cpuPlan(opts,cores))
 process.env.RAPHAEL_PRIORITY=opts.priority
 process.env.OMP_NUM_THREADS=String(opts.threads)
 process.env.RAYON_NUM_THREADS=String(Math.min(3,opts.threads))
 const applied=priority()
 console.log('Hardware: '+opts.threadBudget+' of '+cores+' CPU threads. Priority: '+applied+'.')
}
export function bestDevice(text){
 const available=[]
 for(const line of text.split(/\r?\n/)){
   const m=line.match(/^\s*((?:CUDA|Vulkan)\d+):\s*(.+)\s+\((\d+) MiB,\s*(\d+) MiB free\)/i)
   if(m&&Number(m[4])<=Number(m[3]))available.push({id:m[1],name:m[2].trim(),free:Number(m[4])})
 }
 return available.sort((a,b)=>b.free-a.free)[0]
}
export function probe(opts){
 if(opts.gpu==='cpu')return
 try{
   const exe=path.resolve(import.meta.dirname,'..',reviewerFile(opts))
   return bestDevice(execFileSync(exe,['--list-devices'],{encoding:'utf8',windowsHide:true,timeout:6000,stdio:['ignore','pipe','ignore']}))
 }catch{return undefined}
}
export function reviewLayers(free,limit='auto'){
 // Keep room for the desktop, the image projector and context buffers.
 const safe=free>=10500?99:Math.max(0,Math.floor((free-3700)/190))
 return Number.isInteger(limit)?Math.max(0,Math.min(limit,safe)):safe
}

import './offline.mjs'
import {Tensor} from 'onnxruntime-node'
import {Vision} from './vision.mjs'
import os from 'node:os'
try{os.setPriority(0,os.constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
let model
process.on('message',async ({dir,threads,repairThreads,image,mask})=>{
 let output
 try{
   model??=new Vision(dir,{threads,repairThreads,vision:'cpu'})
   const result=await model.run('lama-manga',{
     image:new Tensor('float32',image,[1,3,512,512]),
     mask:new Tensor('float32',mask,[1,1,512,512])
   })
   output=result.output
   if(output.data.length!==3*512*512)throw Error('Incorrect repair output size')
   process.send({pixels:output.data,backend:model.backends['lama-manga']})
 }catch(e){if(process.connected)process.send({error:e.message})}
 finally{output?.dispose()}
})
process.once('disconnect',async ()=>{await model?.close()})

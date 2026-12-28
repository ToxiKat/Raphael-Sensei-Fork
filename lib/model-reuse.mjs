import os from 'node:os'
import {createInterface} from 'node:readline'
import {gpuRoom,probe} from './hardware.mjs'

// Only the desktop queue owns these handles. Story, prompts, counters and
// draft batches belong to one request and never enter the worker's cache.
export class DesktopModels {
  async prepare(opts,device){
    const key=JSON.stringify([opts,device?.name,device?.id])
    if(key!==this.key||!(await this.hasRoom(opts,device)))await this.close()
    this.key=key
    this.opts=opts
    if(this.tx){
      this.tx.previous=[]
      await this.tx.seq?.clearHistory()
    }
  }

  async hasRoom(opts,device){
    if(os.freemem()<Math.max(4*2**30,os.totalmem()*.15))return false
    if(opts.gpu==='cpu')return true
    // A Fast-only installation may have no reviewer GPU probe.
    if(device?.free!=null)return gpuRoom(device,opts.gpuMemoryPercent)>=512
    if(this.tx?.llama?.gpu){
      try{
        const state=await this.tx.llama.getVramState()
        return gpuRoom(state,opts.gpuMemoryPercent)>=512*2**20
      }catch{return false}
    }
    return !this.session?.layers&&opts.vision==='cpu'
  }

  // Keep the two Quality models resident only if both fit. They never
  // execute together. Allow for the projector, contexts and working space.
  canPair(device){
    const draftMiB=this.tx?.gen?0:7168
    const reviewMiB=this.session?.child?0:8192
    const needed=draftMiB+reviewMiB
    return os.freemem()>=(needed+6144)*2**20 &&
      (this.opts.gpu==='cpu'||gpuRoom(device,this.opts.gpuMemoryPercent)>=needed+1024)
  }

  async drop(...names){
    for(const name of names){
      const model=this[name]
      this[name]=undefined
      await model?.close()
    }
  }

  async close(){
    let failure
    for(const name of ['session','tx','magi','vision']){
      try{await this.drop(name)}catch(error){failure??=error}
    }
    if(failure)throw failure
  }
}

// The desktop sends the next job only after the previous completion marker.
// Serialize idle cleanup with incoming requests, including when stdin closes.
export async function serve(input,run,reply){
  const models=new DesktopModels()
  let timer,closing
  try{
    for await(const line of createInterface({input,crlfDelay:Infinity})){
      clearTimeout(timer)
      await closing
      await run(JSON.parse(line),models)
      if(models.opts&&!(await models.hasRoom(models.opts,probe(models.opts))))await models.close()
      timer=setTimeout(()=>{
        closing=models.close().catch(error=>console.warn('Model cleanup failed:',error.message))
      },15000)
      reply()
    }
  }finally{
    clearTimeout(timer)
    await closing
    await models.close()
  }
}

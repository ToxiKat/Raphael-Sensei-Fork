import {reviewerFile} from './accelerator.mjs'
import {cache} from './cache.mjs'
import {createCanvas} from '@napi-rs/canvas'
export async function focusRead(page,story,id,opts,prompt){
 const store=cache(story.where,'visual',[id,'focus',prompt,opts.gpu,opts.gpuLayers],['models/Qwen3VL-8B-Instruct-Q4_K_M.gguf','models/mmproj-Qwen3VL-8B-Instruct-F16.gguf',reviewerFile(opts)])
 const saved=store.get()
 if(saved)return {...saved,cached:true}
 const w=Math.min(page.width,1100),c=createCanvas(w,Math.round(page.height*w/page.width))
 c.getContext('2d').drawImage(page,0,0,c.width,c.height)
 const raw=await opts.session.infer(c.toBuffer('image/jpeg',96),prompt)
 if(!raw||raw.length>500)throw Error('Invalid visual answer length')
 store.put({raw})
 return {raw,cached:false}
}

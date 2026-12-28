import {priority} from './hardware.mjs'
import './offline.mjs'
import {cache} from './cache.mjs'
import path from 'node:path'
import {Translator,MODELS} from './translator.mjs'
import {writeJSON,readJSON} from './story.mjs'
import {reading} from './review.mjs'
import {readDrafts} from './draft-stream.mjs'
export async function draft(job,mode,model){
const {items:batch,modelDir,opts,glossary,progress}=readJSON(job)
const items=[]
const tx=model||new Translator(modelDir,opts)
try{
 let recent=[]
 for await(const item of mode==='stream'?readDrafts(process.stdin):batch){
   const terms=item.terms||glossary
   delete item.terms
   items.push(item)
   if(progress)console.log('Translating page '+(progress.offset+items.length)+' of '+progress.total+' (drafting dialogue).')
   const t=performance.now()
   const blocks=item.blocks.map(b=>{
     const kana=reading(b.jp)
     return kana&&b.h>3*b.w&&/[ァィゥェォー]{2,}|ヲ|オ{3,}/.test(b.jp)?{...b,jp:kana,original:b.jp}:b
   })
   const scene={...item.scene,history:opts.history?[...item.scene.history,...recent].slice(-12):[]}
   const store=cache(path.dirname(path.dirname(job)),'translation',[blocks,terms,opts,scene],['models/'+MODELS[opts.profile]])
   const before=store.get()
   if(before){item.blocks=before;item.cached=true}
   else await tx.translate(blocks,terms,opts.history,scene)
   for(const b of blocks)if(b.original){b.reading=b.jp;b.jp=b.original;delete b.original}
   if(!before){item.blocks=blocks;store.put(blocks)}
   recent.push(...item.blocks.filter(b=>b.on&&!b.extra).map(b=>b.jp+' → '+b.en))
   recent=recent.slice(-8)
   item.elapsed=(performance.now()-t)/1000
 }
 writeJSON(job,{items,info:tx.info})
}finally{if(!model)await tx.close()}
}
if(import.meta.main){
  priority()
  await draft(process.argv[2],process.argv[3])
}

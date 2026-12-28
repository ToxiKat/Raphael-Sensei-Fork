import './offline.mjs'
import {readDrafts} from './draft-stream.mjs'
import {Magi} from './magi.mjs'
import {makePage} from './vision.mjs'
import {readJSON} from './story.mjs'
import os from 'node:os'
import path from 'node:path'
try{os.setPriority(0,os.constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
const job=process.argv[2]
const {modelDir,opts}=readJSON(job)
const model=new Magi(modelDir,opts)
try{
 for await(const p of readDrafts(process.stdin)){
   await model.extract(path.dirname(path.dirname(job)),p.id,()=>makePage(p.files))
 }
}finally{await model.close()}

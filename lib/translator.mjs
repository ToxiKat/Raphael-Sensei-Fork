import path from 'node:path';
import os from 'node:os';
import {getLlama,LlamaCompletion,LlamaLogLevel} from 'node-llama-cpp';
export const MODELS={fast:'Index-Translate-2B.Q5_K_M.gguf',quality:'Index-Translate-9B.Q4_K_M.gguf'};
export const japanese=s=>/[\u3040-\u30ff\u3400-\u9fff\uff65-\uff9f]/.test(s);
export const safe=t=>String(t).replaceAll('<|','＜|').replaceAll('|>','|＞').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').trim();
export function parseResult(raw,count) {
  const clean=raw.replace(/<think>[\s\S]*?<\/think>/gi,'').trim();
  const left=clean.indexOf('['),right=clean.lastIndexOf(']');
  if(left<0||right<=left)return null;
  try{
    const v=JSON.parse(clean.slice(left,right+1));
    if(!Array.isArray(v)||v.length!==count||!v.every(t=>typeof t==='string'&&t.trim()&&t.length<800))return null;
    return v.map(t=>t.replace(/\s+/g,' ').trim());
  }catch{return null;}
}
export async function backend(pref='auto') {
  const opts={build:'never',progressLogs:false,logLevel:LlamaLogLevel.error};
  for(let mode of (pref==='cpu'?[false]:pref==='auto'?['auto',false]:pref==='cuda'?['cuda','vulkan',false]:[pref,false])){
    try{return await getLlama({...opts,gpu:mode});}
    catch(e){if(!mode)throw e;console.warn('GPU backend unavailable, trying CPU. '+e.message.slice(0,200));}
  }
}
function prompt(items,glossary,previous,notes,following,approved) {
  const texts=items.map(b=>safe(b.jp).replace(/^[―—](?=\.\.\.)/,'').replace(/\.{3,}/g,'…'));
  const terms=Object.entries(glossary).filter(([a])=>texts.some(s=>s.includes(a))).map(([k,v])=>safe(k)+' = '+safe(v)).join(', ');
  const p=[
    '请将以下日语漫画对白翻译成英语，并且严格遵循所有约束要求。','',
    '〖源文〗',JSON.stringify(texts),'','〖约束要求〗',
    '1. 〖硬性要求〗保留 JSON 数组格式和原来顺序，必须正好有 '+texts.length+' 个字符串。一句对应一项，不能增减或合并。只翻译字符串内容。',
    '2. 〖注意〗按同一页的上下文理解说话人、省略的主语与称呼。译文简洁、自然，使用英语母语者在漫画里的口语和缩写，保留情绪，不添加信息。'
  ];
  if(terms)p.push('3. 〖硬性要求〗人名与术语必须使用以下译法：'+terms.slice(0,600));
  p.push('〖注意〗每个气泡应有合适的英语标点，保留问句和惊叹。使用自然的英语称呼，不要添加日语敬称。');
  const speakers=items.map((b,i)=>b.speaker?String(i+1)+' '+safe(b.speaker):'').filter(Boolean);
  if(speakers.length)p.push('已知的说话人：'+speakers.join(', '));
  if(notes)p.push('故事设定，仅供参考：'+safe(notes));
  if(previous?.length)p.push('前文及译文，仅供参考，不要输出：'+previous.map(safe).join(' | ').slice(-860));
  if(following?.length)p.push('下文，仅供参考，不要输出：'+following.map(safe).join(' | ').slice(0,260));
  if(approved?.length)p.push('本页已校对的内容，仅供参考，不要输出：'+approved.map(safe).join(' | ').slice(0,400));
  return p.join('\n')+'\n\n只输出译文，不要有任何额外说明。';
}
export class Translator {
  constructor(modelDir,opts={}){this.dir=modelDir;this.opts=opts;this.previous=[];}
  async open(){
    if(this.gen)return;
    const profile=this.opts.profile||'fast';
    this.llama=await backend(this.opts.localCUDA?'cuda':this.opts.gpu);
    const l=this.llama;
    const devices=await l.getGpuDeviceNames();
    const modelPath=path.join(this.dir,MODELS[profile]);
    const load=async engine=>{
      this.model=await engine.loadModel({modelPath,gpuLayers:engine.gpu?(this.opts.gpuLayers??'auto'):0});
      this.ctx=await this.model.createContext({contextSize:4096,threads:this.opts.threads||Math.min(4,os.availableParallelism()),batchSize:192});
    };
    try{await load(l);}catch(error){
      if(!l.gpu)throw error;
      await l.dispose();
      console.warn('GPU model loading failed. Retrying on CPU.');
      this.llama=await backend('cpu');
      await load(this.llama);
    }
    this.seq=this.ctx.getSequence();this.gen=new LlamaCompletion({contextSequence:this.seq});
    this.info={model:MODELS[profile],backend:this.llama.gpu||'CPU',devices:this.llama.gpu?devices:[],threads:this.opts.threads,offloadedLayers:this.model.gpuLayers};
    console.log('Translation backend:',this.info.offloadedLayers?this.info.backend:'CPU',this.info.offloadedLayers?this.info.devices.join(', '):'');
    console.log('Local model:',this.info.model,'| GPU layers:',this.info.offloadedLayers);
  }
  async ask(user,limit,count=0){
    await this.open();
    const chat='<|im_start|>user\n'+user+'<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n';
    const tokens=this.model.tokenize(chat,true);
    if(tokens.length+limit>3990) return '';
    await this.seq.clearHistory();
    const grammar=count?await this.llama.createGrammarForJsonSchema({type:'array',items:{type:'string',minLength:1},minItems:count,maxItems:count}):undefined;
    return this.gen.generateCompletion(tokens,{temperature:0,repeatPenalty:false,maxTokens:limit,grammar});
  }
  async translate(blocks,glossary={},keepContext=true,scene={}) {
    const todo=[];
    for(const b of blocks){
      b.en=''; b.on=false; b.flags=[];
      if(b.approved){b.en=b.approved;b.on=true;b.corrected=true;continue;}
      if(b.extra){b.flags.push('Effect or margin');continue;}
      if(!b.jp||!japanese(b.jp)){b.flags.push('Check source');continue;}
      if(!b.sourceEdited&&(b.truncated||b.ocrScore<.62)){b.flags.push('Uncertain OCR');continue;}
      if(!b.sourceEdited&&(b.ocrScore<.89||b.confidence<.60))b.flags.push('Check OCR');
      todo.push(b);
    }
    const prior=keepContext?[...(scene.history||this.previous)]:[];
    const approved=blocks.filter(b=>b.approved).map(b=>b.jp+' → '+b.approved);
    const work=async (group)=>{
      const sourceLength=group.reduce((n,r)=>n+r.jp.length,0);
      let result=null;
      if(sourceLength<1450){
        const raw=await this.ask(prompt(group,glossary,prior,scene.notes,scene.next,approved),
          Math.min(1750,Math.max(112,Math.floor(sourceLength*1.65)+group.length*18+45)),group.length);
        result=parseResult(raw,group.length);
      }
      if(!result && group.length>1){
        const mid=Math.ceil(group.length/2);await work(group.slice(0,mid));await work(group.slice(mid));return;
      }
      if(!result){
        const raw=await this.ask('请将以下日语文本翻译为英语，只输出自然简练的英文译文。\n\n'+safe(group[0].jp),220);
        result=[raw.trim().replace(/^["“]|["”]$/g,'')];
      }
      group.forEach((b,i)=>{
        const t=result[i].trim();b.en=t;
        if(!t||japanese(t)||!/[a-zA-Z]/.test(t)||t.length>Math.max(100,b.jp.length*8)||/(.{7,})\1\1/i.test(t)){
          b.flags.push('Check translation');return;
        }
        b.on=true;prior.push(b.jp+' → '+b.en);
      });
    };
    for(let i=0;i<todo.length;i+=18)await work(todo.slice(i,i+18));
    this.previous=keepContext?todo.filter(b=>b.on).slice(-3).map(b=>b.en):[];
  }
  async close(){if(this.llama)await this.llama.dispose();this.gen=null;}
}

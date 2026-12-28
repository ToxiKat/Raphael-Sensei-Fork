import {createCanvas} from '@napi-rs/canvas'
import {createHash} from 'node:crypto'
import {focusRead} from './focus.mjs'
import {overlap} from './vision.mjs'
import {captionBox} from './placement.mjs'
import {compose} from './compose.mjs'

const sounds={
 'かちゃ':'CLICK','かっちゃ':'CLICK','ぱたんっ':'SHUT','がばっ':'JOLT','がば':'JOLT',
 'ぶん':'SWISH','ぐっ':'CLENCH','ぐっっ':'CLENCH','どくん':'THUMP','ばっ':'WHIP',
 'どさ':'THUD','どさっ':'THUD','どっさっ':'THUD','ばさっ':'FLAP','どしん':'THUD','ごとっ':'THUNK',
 'どき':'THUMP','どきどき':'THUMP THUMP','こんこん':'KNOCK KNOCK','がちゃ':'CLACK','ぴー':'BEEP',
 'ぴぴっ':'BEEP BEEP','ごごご':'RUMBLE','ざー':'SHHH','しーん':'SILENCE',
 'ぎょっ':'GASP','ひく':'TWITCH','ひくっ':'TWITCH','かた':'TAP','かたかた':'TAP TAP',
 'ぷるる':'RING','ぷるるる':'RING','じりり':'RING','がたがた':'RATTLE','はっ':'GASP',
 'ぱたん':'SHUT','ばたん':'SLAM','ぴく':'TWITCH','ぴくっ':'TWITCH','ぱちっ':'SNAP'
}
export function normalizeReading(raw){
 const s=raw.normalize('NFKC').trim().replace(/[.。・!\s]+$/u,'').replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96))
 if(/^[ぁ-んー]{2,12}$/.test(s))return s.replace(/^(ぷるる|じりり)[るりー]+$/,'$1')
}
function view(page,b,n,angle,pad){
 const c=createCanvas(n,n),g=c.getContext('2d')
 g.fillStyle='white';g.fillRect(0,0,n,n)
 g.translate(n/2,n/2);g.rotate(angle*Math.PI/180)
 const k=n/(Math.max(b.w,b.h)*(1+2*pad))
 g.scale(k,k);g.drawImage(page,-b.x-b.w/2,-b.y-b.h/2)
 return c
}
const read='Transcribe only the handwritten Japanese sound effect at the very center. Preserve dakuten and small kana. Ignore nearby dialogue. Reply with kana alone or NONE.'
export async function inspectEffects(page,blocks,story,id,opts,motion){
 if(!opts.autoEffects||!opts.session||opts.session.disabled)return
 const dictionary={...sounds,...motion}
 const area=page.width*page.height
 const candidates=blocks.filter(b=>b.extra&&!b.corrected&&!b.layout&&!b.truncated&&
   (b.on||dictionary[normalizeReading(b.jp)]||b.w*b.h>=.003*area)&&
   !blocks.some(a=>a!==b&&a.on&&overlap(a,b)))
 candidates.sort((a,b)=>Number(!!dictionary[normalizeReading(b.jp)])-Number(!!dictionary[normalizeReading(a.jp)])||b.w*b.h-a.w*a.h)
 for(const b of candidates.slice(0,8)){
   const original=normalizeReading(b.jp)
   if(b.on&&!dictionary[original])continue
   const votes=[original],views=[]
   for(const [size,angle,pad] of [[448,0,.14],[640,14,.32],[544,-14,.2]]){
     const {raw}=await focusRead(view(page,b,size,angle,pad),story,[id,b.x,b.y,b.w,b.h,size,angle,pad],opts,read)
     views.push({size,angle,pad,raw});votes.push(normalizeReading(raw))
     if(views.length===2&&votes[1]===votes[2]&&dictionary[votes[1]])break
   }
   b.effectViews=views
   const matches=[...new Set(votes.filter(k=>dictionary[k]&&votes.filter(s=>s===k).length>=2))]
   if(matches.length!==1||votes.some(k=>k&&k!==matches[0]&&(dictionary[k]||votes.filter(v=>v===k).length>=2))){
     b.on=false;continue
   }
   b.effectKana=matches[0]
   b.en=story.fx?.[b.jp]||dictionary[b.effectKana]
   b.on=true
 }
}
export async function proofEffects(page,bg,blocks,story,id,opts,strokes){
 if(!opts.autoEffects||!opts.session||opts.session.disabled)return
 for(const b of blocks.filter(b=>b.on&&(b.extra||b.sound)&&!b.corrected&&!b.manual)){
   const upright=b.en,originalBox=b.box,original={...b}
   const vertical=b.h>1.5*b.w&&((b.en.includes('\n')&&!b.layout)||b.sound)
   let accepted=false
   const trials=vertical?(b.sound?[0,2]:[0,1,2]):b.method==='caption'?[0]:[0,2]
   for(const pass of trials){
    if(pass===2){
      const px=page.getContext('2d').getImageData(0,0,page.width,page.height).data
      const spot=captionBox(px,page.width,page.height,b,blocks,opts.tracks,Math.min(page.width*.13,Math.max(b.en.length*page.width*.015,b.w*.7)),page.width*.034)
      if(!spot)break
      b.box=spot.box;b.angle=0;b.method='caption';b.reverse=spot.reverse;b.fill='keep';b.layout=true
    }else if(pass===1){
      b.angle=90;b.box={...originalBox,w:originalBox.h,h:originalBox.w}
      b.en=upright.replaceAll('\n','')
    }
    try{
     const sample=blocks.map(a=>({...a,flags:[]}))
     const result=compose(page,bg,sample,strokes)
     const draw=sample[blocks.indexOf(b)]
     if(draw.flags.length||!draw.fontPx)continue
     const r=pass===2?b.box:originalBox,d=Math.max(b.w,b.h,Math.abs(b.x+b.w/2-r.x)*2+r.w,Math.abs(b.y+b.h/2-r.y)*2+r.h)
     const frame={x:b.x+(b.w-d)/2,y:b.y+(b.h-d)/2,w:d,h:d}
     const c=createCanvas(896,448),g=c.getContext('2d')
     g.drawImage(view(page,frame,448,0,.38),0,0)
     g.drawImage(view(result,frame,448,0,.38),448,0)
     const key=createHash('sha256').update(c.toBuffer('image/png')).digest('hex')
     const prompt='Left is the original manga, right is a proposed edit. Read the English sound effect near the center on the right. Check its meaning against the Japanese sound on the left. Reject wrong sounds, broken lines in the artwork, unreadable English or partial erasure. If the edit is good, transcribe just the English letters you see. Otherwise reply FAIL.'
     const {raw}=await focusRead(c,story,[id,'proof',key],opts,prompt)
     b.effectProof=raw
     const norm=s=>s.toUpperCase().replace(/[\s.!]+/g,'')
     if(norm(raw)===norm(b.en)){accepted=true;break}
     continue
    }catch{b.flags.push('Effect proof unavailable')}
    b.on=false;break
   }
   if(!accepted){
     for(const k of Object.keys(b))if(!(k in original)&&k!=='effectProof')delete b[k]
     Object.assign(b,original,{on:false})
     if(!b.flags.some(f=>f.startsWith('Effect proof')))b.flags.push(b.effectProof?'Effect proof failed':'Effect did not fit')
   }
 }
}

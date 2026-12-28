// Separate offset text columns when a single OCR crop collapses into repetition.
export function stepped(b,D){
 if(b.extra||!b.truncated&&b.ocrScore>.7||Math.min(b.w,b.h)*D.s<70)return
 const rows=[]
 for(let y=b.y;y<b.y+b.h;y++){
   let l=Infinity,r=-1
   const start=Math.floor(y*D.s+D.oy)*1024
   for(let x=b.x;x<b.x+b.w;x++)if(D.seg[start+Math.floor(x*D.s+D.ox)]>.35){l=Math.min(l,x);r=x}
   if(r>=0)rows.push({y,l,r})
 }
 const bounds=a=>{
   const x=Math.min(...a.map(t=>t.l))
   return {x,y:a[0].y,w:Math.max(...a.map(t=>t.r))-x+1,h:a.at(-1).y-a[0].y+1,confidence:b.confidence,extra:false}
 }
 let best=0,pair
 for(let i=1;i<rows.length;i++){
   const gap=rows[i].y-rows[i-1].y
   if(gap*D.s<6||gap<=best)continue
   const a=bounds(rows.slice(0,i)),c=bounds(rows.slice(i))
   if(Math.min(a.h,c.h)<b.h*.24||Math.min(a.w,c.w)<b.w*.24||Math.max(a.w,c.w)>b.w*.74)continue
   if(Math.abs(a.x+a.w/2-c.x-c.w/2)<.33*b.w)continue
   pair=[a,c];best=gap
 }
 return pair
}
const syllables='a i u e o ka ki ku ke ko sa shi su se so ta chi tsu te to na ni nu ne no ha hi fu he ho ma mi mu me mo ya yu yo ra ri ru re ro wa wo n ga gi gu ge go za ji zu ze zo da ji zu de do ba bi bu be bo pa pi pu pe po'.split(' ')
const kana=[...'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ']
function roman(s){
 let name=''
 for(const ch of s){
   const part=syllables[kana.indexOf(ch)]
   if(!part)return
   name+=part
 }
 return name.charAt(0).toUpperCase()+name.slice(1)
}
export async function recoverText(page,D,vision){
 const tasks=[],apply=[]
 // A small mark can change one kana. Require two fresh readings and
 // an independent occurrence on the page before changing the source.
 const terms=b=>b.jp?.match(/[ァ-ヶ][ァ-ヶー]{3,}/g)||[]
 const plain=s=>s.normalize('NFD').replace(/[\u3099\u309a]/g,'')
 const names=D.blocks.filter(b=>!b.extra&&!b.truncated&&b.ocrScore>.94).flatMap(terms)
 for(const b of D.blocks){
   if(!b.extra&&!b.truncated&&Math.min(b.w,b.h)>20){
     for(const name of terms(b)){
       const variants=[...new Set(names.filter(t=>name!==t&&plain(name)===plain(t)))]
       if(variants.length!==1)continue
       const expected=b.jp.replace(name,variants[0])
       const crops=[-2,6].map(k=>({x:b.x-k,y:b.y-k,w:b.w+2*k,h:b.h+2*k}))
       if(crops.some(t=>t.x<0||t.y<0||t.x+t.w>page.width||t.y+t.h>page.height))continue
       tasks.push(...crops)
       apply.push(()=>{
         if(crops.every(t=>!t.truncated&&t.jp===expected&&t.ocrScore>.93)&&
            Math.max(...crops.map(t=>t.ocrScore))>b.ocrScore){
           b.rawOCR??=b.jp;b.jp=expected
         }
       })
     }
   }
   if(!b.extra&&b.truncated&&b.ocrScore>.72&&b.confidence>.85&&b.h>3*b.w&&/^[ぁ-龯]{2,}[ー.]{6,}$/.test(b.jp)){
     const check={x:b.x,y:b.y,w:b.w,h:Math.round(b.h*.7)}
     tasks.push(check)
     apply.push(()=>{
       const stem=s=>s.replace(/[ー.]+$/,'')
       if(stem(b.jp)===stem(check.jp)&&check.ocrScore>.7){
         b.rawOCR=b.jp;b.jp=stem(b.jp)+(b.jp.endsWith('.')?'...':'!');b.truncated=false
       }
     })
   }
   const pair=stepped(b,D)
   if(pair){
     tasks.push(...pair)
     apply.push(()=>{
       if(pair.every(a=>!a.truncated&&a.ocrScore>=.88&&/[\p{Script=Han}ぁ-んァ-ヶ]{3}/u.test(a.jp)))
         D.blocks.splice(D.blocks.indexOf(b),1,...pair)
     })
   }
   if(b.extra&&b.ocrScore>.96&&b.w>b.h*2.7&&b.h>page.height*.018&&(/[\p{Script=Han}ぁ-んァ-ヶ]{4}/u.test(b.jp)||/^[ァ-ヶー]{3,}\d+$/.test(b.jp))){
     const check={x:b.x,y:b.y+2,w:b.w,h:b.h-4}
     tasks.push(check)
     apply.push(()=>{
       if(check.jp===b.jp&&check.ocrScore>.94&&!check.truncated){
         b.extra=false;b.banner=true;b.confidence=check.ocrScore
       }
     })
   }
   // A vertical, quoted four kanji name may have a separate kana reading.
   if(b.extra||b.h<b.w*2.5||!/^「\p{Script=Han}{4}」$|^『\p{Script=Han}{4}』$/u.test(b.jp))continue
   const readings=[.27,.34].map(f=>[[.06,.88],[.10,.5],[.5,.9]].map(([a,d])=>{
     const w=Math.round(b.w*f)
     const crop={x:b.x+b.w-w,y:b.y+Math.round(b.h*a),w,h:Math.round(b.h*(d-a))}
     tasks.push(crop);return crop
   }))
   apply.push(()=>{
     const [full,left,right]=readings[0]
     if(readings.some(set=>set.some((p,i)=>p.truncated||p.ocrScore<.91||p.jp!==readings[0][i].jp)))return
     if(full.jp!==left.jp+right.jp||Math.min(left.jp.length,right.jp.length)<2)return
     const family=roman(left.jp),given=roman(right.jp)
     if(family&&given){b.ruby=full.jp;b.literal=given+' '+family}
   })
 }
 if(tasks.length)await vision.ocr(page,tasks)
 for(const run of apply)run()
}

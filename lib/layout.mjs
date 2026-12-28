import {balloonBox} from './balloons.mjs'
import {separateColumns} from './spacing.mjs'
import {whiteInterior} from './interior.mjs'
import {safeBox} from './cleanup.mjs'
import {createCanvas} from '@napi-rs/canvas'
import './lettering.js'
const measure=createCanvas(8,8).getContext('2d')
export function refineLayout(bg,blocks){
 const W=bg.width,H=bg.height,base=Math.min(3,Math.max(.65,Math.min(W,H)/1150))
 const p=bg.getContext('2d').getImageData(0,0,W,H).data
 const stacked=new Set()
 for(const a of blocks){
   if(!a.on||a.extra||a.layout||stacked.has(a))continue
   if(a.reverse&&a.angle===90&&a.en.split(/\s+/).length>=5&&!a.corrected){
     // A tall Japanese column can still hold upright English if the
     // surrounding pixels are dark. Keep shouts in their original style.
     const box=safeBox(p,W,H,a,blocks,(px,i)=>px[i]<40&&px[i+1]<40&&px[i+2]<40)
     const plain=globalThis.MangaLetter.fit(measure,{...a,box,style:'dialogue'},base)
     const adjacent=blocks.some(b=>{
       if(b===a||!b.on||!b.box)return false
       const {x,y,w,h}=b.box
       return Math.abs(x-box.x)*2<(b.angle===90?h:w)+box.w+8&&Math.abs(y-box.y)*2<(b.angle===90?w:h)+box.h+8
     })
     if(!adjacent&&plain.size>=18*base&&box.w>a.box.h){a.box=box;a.angle=0;a.style='dialogue'}
   }
   if(a.method==='LaMa'&&!a.reverse&&!a.angle&&!a.corrected&&a.en.length<=22&&a.h>2*a.w&&
      (/^[【「『]/.test(a.jp)||/[王帝姫卿長将]$/.test(a.jp))){
     // A short heading and its adjacent description can share their ink
     // footprint without spreading into surrounding art.
     const b=blocks.find(b=>b!==a&&b.on&&!b.extra&&!b.layout&&!b.corrected&&!b.reverse&&!b.angle&&
       b.method===a.method&&a.y===b.y&&a.h===b.h&&b.x+b.w===a.x)
     if(b){
       const gap=Math.min(14,a.h*.04),h=a.h-gap
       const box={x:b.x+(a.w+b.w)/2,w:a.w+b.w}
       const fit=(item,rect)=>globalThis.MangaLetter.fit(measure,{...item,box:rect},base).size
       let best=Math.min(fit(a,a.box),fit(b,b.box))
       for(const frac of [.25,.33,.41,.5]){
         const upper={...box,y:a.y+h*frac/2,h:h*frac}
         const lower={...box,y:a.y+gap+h*(1+frac)/2,h:h*(1-frac)}
         const score=Math.min(fit(a,upper),fit(b,lower))
         if(score>best){
           best=score;a.box=upper;b.box=lower
           stacked.add(a);stacked.add(b)
         }
       }
       if(stacked.has(a))continue
     }
   }
   if(a.method==='white'){
     // Japanese columns can share a balloon. English reads down the page.
     const b=blocks.find(b=>b!==a&&b.on&&!b.layout&&b.method==='white'&&a.y===b.y&&a.h===b.h&&b.x+b.w===a.x)
     if(!b)continue
     const pair={x:b.x,y:a.y,w:a.w+b.w,h:a.h}
     const box=safeBox(p,W,H,pair,blocks.filter(x=>x!==a&&x!==b))
     if(box.w<Math.max(a.box.w,b.box.w))continue
     const gap=Math.min(14,box.h*.04),h=box.h-gap
     const first=h*Math.max(.26,Math.min(.74,Math.pow(a.en.length,.75)/(Math.pow(a.en.length,.75)+Math.pow(b.en.length,.75))))
     const upper={...box,y:box.y-(box.h-first)/2,h:first},lower={...box,y:box.y+(gap+first)/2,h:h-first}
     const size=(x,r)=>globalThis.MangaLetter.fit(measure,{...x,box:r},base).size
     if(Math.min(size(a,upper),size(b,lower))>Math.min(size(a,a.box),size(b,b.box))){
       a.box=upper;b.box=lower;stacked.add(a);stacked.add(b)
     }
   }else if(a.method==='LaMa'&&!a.reverse){
     let count=0,light=0
     for(let y=a.y;y<a.y+a.h;y+=4)for(let x=a.x;x<a.x+a.w;x+=4){
       count++
       if(p[(y*W+x)*4]>234)light++
     }
     if(light>count*.65){
       const interior=whiteInterior(p,W,H,a)
       const room=interior&&!blocks.some(b=>b!==a&&b.on&&b.box&&
         Math.abs(interior.x-b.box.x)*2<interior.w+b.box.w&&Math.abs(interior.y-b.box.y)*2<interior.h+b.box.h)
       if(room&&light<=count*.82){a.box=interior;continue}
       if(light<=count*.82)continue
       const box=safeBox(p,W,H,a,blocks)
       if(box.w*box.h>=.5*a.w*a.h)a.box=box;else if(room)a.box=interior
     }else if(a.box.h>a.box.w*2.35&&a.en.length<45){
       const box={...a.box,w:a.box.h*.94,h:a.box.w*.91}
       const before=globalThis.MangaLetter.fit(measure,a,base)
       const after=globalThis.MangaLetter.fit(measure,{...a,box,style:'effect'},base)
       if(after.size>before.size*1.35){a.box=box;a.angle=90;a.style='effect'}
     }
   }
 }
 for(const a of blocks)if(!stacked.has(a))balloonBox(p,W,H,a,blocks,base)
 separateColumns(blocks,W,H,p)
}

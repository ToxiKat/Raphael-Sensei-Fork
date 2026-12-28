import {overlap} from './vision.mjs'
export function stitch(parts){
 let s=''
 for(const p of parts){
   let n=Math.min(3,p.length-1)
   while(n>0&&!s.endsWith(p.slice(0,n)))n--
   s+=p.slice(n)
 }
 return s
}
export async function margins(page,blocks,vision){
 const W=page.width,H=page.height
 const possible=blocks.filter(b=>b.extra&&b.w<=W*.025&&b.h>=2*b.w&&(b.x<W*.08||b.x+b.w>W*.92)).sort((a,b)=>a.y-b.y)
 for(const a of possible){
   const group=possible.filter(b=>Math.abs(a.x-b.x)<=a.w*.15&&Math.abs(a.w-b.w)<=a.w*.2)
   if(group.length<2||a!==group[0]||group.some((b,i)=>i&&b.y-group[i-1].y-group[i-1].h>6*a.w))continue
   const last=group.at(-1)
   let x=a.x,w=a.w-1,top=Math.max(0,a.y-a.w),end=Math.min(H,last.y+last.h+2*a.w)
   if(group.length===2){
     const rows=last.y+last.h-a.y
     const strip=page.getContext('2d').getImageData(a.x,a.y,a.w,rows).data
     const ink=[]
     for(let i=0;i<a.w;i++){
       let count=0
       for(let j=0;j<rows;j++)if(strip[4*(j*a.w+i)]<205)count++
       if(count>rows*.025&&count<rows*.83)ink.push(i)
     }
     if(!ink.length)continue
     x=a.x+ink[0]-2;w=ink.at(-1)-ink[0]+5
     if(x<0||x+w>W||w<a.w*.7||w>a.w*1.35)continue
     top=Math.max(0,a.y-24*w);end=Math.min(H,end+8*w)
   }
   const p=page.getContext('2d').getImageData(x,top,w,end-top).data
   const ink=y=>{for(let i=1;i<w-1;i++)if(p[4*((y-top)*w+i)]<205)return true}
   let y=top,h=end
   while(y<end&&!ink(y))y++
   if(group.length===2){
     h=last.y+last.h
     while(h<end&&ink(h))h++
   }
   while(h>y&&!ink(h-1))h--
   if(h-y<12*w||y===top||h===end)continue
   const rect={x,y,w,h:h-y}
   if(blocks.some(b=>!group.includes(b)&&overlap(b,rect)))continue
   let clean=true
   for(let j=y;j<h;j++)for(const i of [0,1,w-2,w-1])if(p[4*((j-top)*w+i)]<220)clean=false
   if(!clean)continue
   const count=Math.ceil(rect.h/(4.5*w)),step=Math.ceil(rect.h/count)
   const tiles=Array.from({length:count},(_,i)=>({x,y:y+1+i*step,w,h:Math.min(step,H-y-1-i*step)}))
   await vision.ocr(page,tiles)
   const jp=stitch(tiles.map(t=>t.jp)),ocrScore=Math.min(...tiles.map(t=>t.ocrScore))
   if(ocrScore<.78||tiles.some(t=>t.truncated||!t.jp)||!/[一-龯]/.test(jp)||jp.length<count*3)continue
   blocks.push({...rect,jp,ocrScore,extra:false,margin:true,tiles})
 }
}

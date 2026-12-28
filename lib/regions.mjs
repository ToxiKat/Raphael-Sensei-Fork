import {expand,overlap} from './vision.mjs'
// Group aligned fragments within a single dark balloon. Require a dark
// corridor between fragments so a white panel gutter breaks the chain.
export function joinFragments(blocks,page){
 const W=page.width,H=page.height,p=page.getContext('2d').getImageData(0,0,W,H).data
 const extras=blocks.filter(b=>b.extra).sort((a,b)=>a.y-b.y)
 const used=new Set(),merged=[]
 for(const start of extras){
   if(used.has(start))continue
   const group=[start],r={...start}
   for(const b of extras){
     if(used.has(b)||b.y<=r.y||Math.abs(b.x+b.w/2-r.x-r.w/2)>.28*Math.max(r.w,b.w))continue
     const gap=b.y-r.y-r.h
     if(gap<0||gap>Math.min(r.w,b.w)*1.8)continue
     let n=0,dark=0
     for(let y=r.y+r.h;y<b.y;y+=2)for(let x=b.x;x<b.x+b.w;x+=2){
       n++;if(p[4*(y*W+x)]<32)dark++
     }
     if(!n||dark/n<.91)continue
     group.push(b);r.w=Math.max(r.x+r.w,b.x+b.w)-Math.min(r.x,b.x)
     r.x=Math.min(r.x,b.x);r.h=b.y+b.h-r.y
   }
   if(group.length<3||r.h<4*r.w||blocks.some(b=>!b.extra&&overlap(b,r)))continue
   const edge=expand(r,4,W,H)
   let n=0,dark=0
   for(let y=edge.y;y<edge.y+edge.h;y+=3)for(const x of [edge.x,edge.x+edge.w-1]){
     n++;if(p[4*(y*W+x)]<32)dark++
   }
   if(dark/n<.91)continue
   group.forEach(b=>used.add(b));merged.push({...r,extra:false,joined:group.length})
 }
 for(const a of blocks){
   if(a.extra||a.h<4*a.w)continue
   const near=extras.filter(b=>!used.has(b)&&b.y+b.h<=a.y&&a.y-b.y-b.h<a.w*.32&&Math.abs(a.x-b.x)<a.w*.15&&Math.abs(a.w-b.w)<a.w*.2&&b.h<1.3*a.w)
   if(near.length===1){
     const b=near[0];a.h+=a.y-b.y;a.y=b.y;used.add(b)
   }
 }
 return [...blocks.filter(b=>!used.has(b)&&!b.extra),...merged,...extras.filter(b=>!used.has(b))]
}
// Seek a persistent blank vertical gutter between long adjacent columns.
export function columnSplit(b,D){
 if(b.extra||b.joined||b.h<b.w*1.25||b.w*D.s<70||b.h*D.s<130)return [b]
 const w=Math.round(b.w*D.s),h=Math.round(b.h*D.s)
 const x=Math.floor(b.x*D.s+D.ox),y=Math.floor(b.y*D.s+D.oy)
 let lo=0,hi=0,start=0
 for(let i=0;i<w;i++){
   let hits=0
   for(let j=0;j<h;j++)if(D.seg[(y+j)*1024+x+i]>.30)hits++
   if(hits>h*.015){
     if(i-start>hi-lo&&start>w*.24&&i<w*.76){lo=start;hi=i}
     start=i+1
   }
 }
 if(hi-lo<Math.max(5,w*.04))return [b]
 const mid=Math.round((lo+hi)/2/D.s)
 return [{...b,x:b.x+mid,w:b.w-mid},{...b,w:mid}]
}

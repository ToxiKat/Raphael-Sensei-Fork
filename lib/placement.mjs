import {overlap} from './vision.mjs'
const rect=(x,y,w,h)=>({x:x-w/2,y:y-h/2,w,h})
const footprint=b=>{
 const {x,y,w,h}=b.box
 return b.angle===90?rect(x,y,h+14,w+14):rect(x,y,w+14,h+14)
}
// Compare nearby space on all sides. Penalize edges, original lettering,
// neighbouring frames and the upper part of character detections.
export function captionBox(pixels,W,H,b,blocks,tracks,w,h){
 const frame=tracks?.panels.find(p=>overlap(p,b)>.7*b.w*b.h)
 const heads=(tracks?.people||[]).map(p=>({...p,h:Math.min(p.h*.45,p.w*.9)}))
 const locked=blocks.filter(a=>a!==b&&a.on&&a.box).map(footprint)
 const source=blocks.filter(a=>a!==b&&!a.on&&a.w&&a.h)
 const gap=Math.max(5,W*.006),cx=b.x+b.w/2,cy=b.y+b.h/2
 const dx=(b.w+w)/2+gap,dy=(b.h+h)/2+gap
 let best,score=Infinity
 function consider(x,y){
   if(frame){
     const x0=frame.x+gap*2.7+w/2,x1=frame.x+frame.w-gap*2.7-w/2
     if(x0>x1)return
     x=Math.max(x0,Math.min(x1,x))
   }
   const r=rect(x,y,w,h)
   if(r.x<gap||r.y<gap||r.x+w>W-gap||r.y+h>H-gap||locked.some(a=>overlap(r,a)))return
   if(frame&&(overlap(frame,r)<w*h*.99||r.y<frame.y+gap*1.6||r.y+h>frame.y+frame.h-gap*1.6))return
   const occluded=heads.reduce((s,a)=>s+overlap(r,a),0)
   if(occluded>.18*w*h)return
   let edges=0,mass=0,n=0
   for(let j=Math.floor(r.y);j<r.y+h;j+=3)for(let i=Math.floor(r.x);i<r.x+w;i+=3){
     const k=4*(i+W*j)
     edges+=Math.abs(pixels[k]-pixels[k+8])+Math.abs(pixels[k]-pixels[k+8*W])
     mass+=pixels[k];n++
   }
   const distance=Math.hypot(Math.max(0,Math.abs(x-cx)-b.w/2),Math.max(0,Math.abs(y-cy)-b.h/2))
   const cost=edges/n/255+distance/(w+h)*.27+
     (occluded*3+overlap(r,b)*1.5+source.reduce((s,a)=>s+overlap(r,a),0))/(w*h)
   if(cost<score){score=cost;best={box:{x,y,w,h},reverse:mass/n<100}}
 }
 for(const shift of [0,-.24,.24,-.46,.46,-.73,.73]){
   for(const sign of [1,-1]){
     consider(cx+shift*b.w,cy+dy*sign)
     consider(cx+sign*dx,cy+shift*b.h)
   }
 }
 // If the effect fills the frame, keep the caption close to its edge.
 if(!best){
   const initial=w,initialH=h
   for(const shrink of [1,.82,.68,.55]){
     w=initial*shrink;h=initialH*Math.sqrt(shrink)
     for(const shift of [.5,.25,0,-.25,-.5]){
       let y=cy+shift*(b.h-h)
       if(frame)y=Math.max(frame.y+gap*2+h/2,Math.min(frame.y+frame.h-gap*2-h/2,y))
       for(const dx of [0,.25,-.25,.5,-.5,.65,-.65])consider(cx+dx*(b.w-w),y)
     }
   }
 }
 return best
}

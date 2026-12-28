function extent(b){
 const {x,y,w,h}=b.box
 return b.angle===90?{x,y,w:h,h:w}:{x,y,w,h}
}
// Expanded white areas can draw two neighboring columns toward the same space.
// Prefer shifting a column back toward its ink if the background stays clear.
export function separateColumns(blocks,width,height,pixels){
 const gap=Math.max(4,Math.round(width*.009))
 const active=blocks.filter(b=>b.on&&b.box&&!b.layout&&!b.extra&&!b.corrected).sort((a,b)=>a.box.x-b.box.x)
 for(let i=0;i<active.length;i++)for(const b of active.slice(i+1)){
   const a=active[i],l=extent(a),r=extent(b)
   if(a.x+a.w>b.x||l.x>=r.x||Math.abs(l.y-r.y)>.45*(l.h+r.h))continue
   const missing=gap+l.x+l.w/2-r.x+r.w/2
   if(missing<=0||missing>.5*Math.min(l.w,r.w))continue
   for(const [item,box,sign] of [[a,l,-1],[b,r,1]]){
     const delta=missing/2,dx=delta*sign
     const x0=Math.floor(box.x+dx-box.w/2),x1=Math.ceil(box.x+dx+box.w/2)
     const y0=Math.floor(box.y-box.h/2),y1=Math.ceil(box.y+box.h/2)
     let white=pixels&&!item.reverse&&!item.angle&&x0>=0&&x1<=width&&y0>=0&&y1<=height&&sign*(item.x+item.w/2-box.x)>=delta
     for(let y=y0;white&&y<y1;y++)for(let x=x0;x<x1;x++)if(pixels[(y*width+x)*4]<220){white=false;break}
     if(white)item.box.x+=dx
     else{
       item.box.x+=dx/2
       item.box[item.angle===90?'h':'w']-=delta
     }
   }
 }
}

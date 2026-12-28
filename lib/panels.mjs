// A full width gutter can separate rows even when the frame is tilted.
// Keep the original reading order within each row and preserve stable IDs.
export function panelRows(page,blocks){
 const lines=blocks.filter(b=>!b.extra)
 if(lines.length<2||lines.every((b,i)=>!i||lines[i-1].y<=b.y))return []
 const W=page.width,H=page.height
 const p=page.getContext('2d').getImageData(0,0,W,H).data
 const band=Math.max(2,Math.round(W*.003)), reach=band*6
 const samples=Array.from({length:48},(_,i)=>Math.floor(W*(.1+.8*i/47)))
 const byY=[...lines].sort((a,b)=>a.y+a.h/2-b.y-b.h/2)
 const cuts=[]
 for(let j=1;j<byY.length;j++){
  const top=byY.slice(0,j),bottom=byY.slice(j)
  if(Math.max(...top.map(b=>lines.indexOf(b)))<j)continue
  let found=false
  for(let n=0;n<=32&&!found;n++){
   const slope=(n%2?-1:1)*Math.ceil(n/2)*.01
   const edge=b=>slope*(b.x+b.w/2-W/2)
   const start=Math.max(reach+Math.abs(slope)*W/2,...top.map(b=>b.y+b.h-edge(b)))
   const end=Math.min(H-reach-1-Math.abs(slope)*W/2,...bottom.map(b=>b.y-edge(b)))
   for(let y=start+band;y<=end-band;y+=band){
    let above=0,below=0,miss=0
    for(const x of samples){
     const at=4*(Math.round(y+slope*(x-W/2))*W+x)
     if([0,-band,band].some(d=>p[at+d*4*W]<240)){if(++miss>1)break;continue}
     for(let k=band+1;k<=reach;k++)if(p[at-k*4*W]<95){above++;break}
     for(let k=band+1;k<=reach;k++)if(p[at+k*4*W]<95){below++;break}
    }
    if(miss<=1&&above>=31&&below>=31){found=true;cuts.push(j);break}
   }
  }
 }
 if(!cuts.length)return []
 const order=b=>cuts.filter(k=>byY.indexOf(b)>=k).length
 return [...lines].sort((a,b)=>order(a)-order(b))
}

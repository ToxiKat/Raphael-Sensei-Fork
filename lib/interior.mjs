// Search for an inset blank rectangle in irregular or joined balloons.
// The histogram stack measures every maximal white rectangle in linear time.
export function whiteInterior(data,W,H,b){
 const left=Math.max(0,Math.floor(b.x-b.w*.1)),top=Math.max(0,Math.floor(b.y-b.h*.1))
 const right=Math.min(W,Math.ceil(b.x+b.w*1.1)),bottom=Math.min(H,Math.ceil(b.y+b.h*1.1))
 const heights=new Int32Array(right-left+1),stack=new Int32Array(heights.length)
 const pad=Math.max(4,Math.round(Math.min(b.w,b.h)*.03))
 let best=null,score=0,light=0
 for(let y=top;y<bottom;y++){
   let size=0
   for(let i=0;i<heights.length;i++){
     const x=left+i,at=4*(y*W+x)
     const white=x<right&&data[at]>234&&data[at+1]>234&&data[at+2]>234
     if(white&&x>=b.x&&x<b.x+b.w&&y>=b.y&&y<b.y+b.h)light++
     const value=heights[i]=white?heights[i]+1:0
     while(size&&heights[stack[size-1]]>value){
       const h=heights[stack[--size]],start=size?stack[size-1]+1:0,w=i-start
       if(w<Math.max(b.w*.36,pad*4)||h<Math.max(b.h*.35,pad*4))continue
       const cx=x-w/2,cy=y+1-h/2,dist=Math.hypot((cx-b.x)/b.w-.5,(cy-b.y)/b.h-.5)
       const rating=(w-pad*2)*(h-pad*2)/(1+dist)
       if(rating>score){score=rating;best={x:cx,y:cy,w:w-2*pad,h:h-2*pad}}
     }
     stack[size++]=i
   }
 }
 return light>.65*b.w*b.h&&score>.22*b.w*b.h?best:null
}

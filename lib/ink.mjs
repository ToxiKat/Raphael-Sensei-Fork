// Erase only enclosed ink components. Anything reaching the guard band
// can be part of a balloon outline or illustration and must survive.
export function removeInk(image,rect,black=false,pad=12){
 const {data:p,width:W,height:H}=image
 const x0=Math.max(0,rect.x-pad),y0=Math.max(0,rect.y-pad)
 const w=Math.min(W,rect.x+rect.w+pad)-x0,h=Math.min(H,rect.y+rect.h+pad)-y0
 const mask=new Uint8Array(w*h),queue=new Int32Array(w*h)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const k=((y+y0)*W+x+x0)*4
   mask[y*w+x]=black?p[k]>38:p[k]<217
 }
 let removed=0
 for(let i=0;i<mask.length;i++){
   if(!mask[i])continue
   let end=1,inside=false,edge=false
   queue[0]=i;mask[i]=0
   for(let j=0;j<end;j++){
     const n=queue[j],x=n%w,y=Math.floor(n/w)
     if(!x||!y||x===w-1||y===h-1){edge=true;continue}
     if(x+x0>=rect.x&&x+x0<rect.x+rect.w&&y+y0>=rect.y&&y+y0<rect.y+rect.h)inside=true
     for(let v=n-w;v<=n+w;v+=w)for(let k=v-1;k<=v+1;k++)if(mask[k]){
       queue[end++]=k;mask[k]=0
     }
   }
   if(edge||!inside)continue
   for(let j=0;j<end;j++){
     const n=queue[j],x=n%w+x0,y=Math.floor(n/w)+y0
     for(let r=y-1;r<=y+1;r++)for(let s=x-1;s<=x+1;s++){
       const k=(r*W+s)*4;p[k]=p[k+1]=p[k+2]=black?0:255
     }
   }
   removed+=end
 }
 return removed
}

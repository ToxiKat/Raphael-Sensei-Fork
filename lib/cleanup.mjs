import {tile} from './repair-process.mjs';
import {cache,digest} from './cache.mjs';
import {createCanvas} from '@napi-rs/canvas';
import {Tensor} from 'onnxruntime-node';
import {expand,clamp,planar,overlap} from './vision.mjs';

const inset=(r,n)=>({x:r.x+n,y:r.y+n,w:r.w-2*n,h:r.h-2*n});
const center=r=>[r.x+r.w/2,r.y+r.h/2];
const isWhite=(p,i)=>p[i]>238&&p[i+1]>238&&p[i+2]>238;
const isBlack=(p,i)=>p[i]<17&&p[i+1]<17&&p[i+2]<17;
function whiteness(p,W,r,ring=false,test=isWhite) {
  let total=0,k=0;
  for(let y=r.y;y<r.y+r.h;y++){
    const side=ring && y>r.y+1 && y<r.y+r.h-2;
    for(let x=r.x;x<r.x+r.w;x++){
      if(side&&x>r.x+1&&x<r.x+r.w-2){x=r.x+r.w-3;continue;}
      total++;k+=Number(test(p,4*(x+y*W)));
    }
  }
  return k/Math.max(1,total);
}
// Grow toward free white space without crossing an outline or a neighbouring block.
export function safeBox(p,W,H,b,all,test=isWhite){
  const [cx,cy]=center(b),X=Math.floor(cx);
  const maxW=Math.max(b.w*1.35,Math.min(b.w*4.4,b.h*1.9,W*.28));
  const maxH=Math.max(b.h*1.5,Math.min(b.w*1.5,b.h*3.6,H*.22));
  const others=all.filter(a=>a!==b&&a.erase);
  const pad=clamp(Math.round(Math.min(b.w,b.h)*.075),4,14);
  const left=clamp(Math.floor(cx-maxW*.68),0,X),right=clamp(Math.round(cx+maxW*.68),X,W-1);
  const low=Math.max(0,Math.floor(cy-maxH*.68)),high=Math.min(H-1,Math.ceil(cy+maxH*.68));
  const limits=[];
  for(let y=low;y<=high;y++){
    let L=X,R=X;
    while(L>left&&test(p,4*(y*W+L-1)))L--;
    while(R<right&&test(p,4*(y*W+R+1)))R++;
    for(const o of others){
      const r=o.erase;if(y<r.y||y>r.y+r.h)continue;
      if(r.x+r.w<X)L=Math.max(L,r.x+r.w+pad);
      else if(r.x>X)R=Math.min(R,r.x-pad);
      else {L=R=X;}
    }
    limits[y-low]=[L,R];
  }
  let best={x:cx,y:cy,w:b.w,h:b.h},score=0;
  const step=Math.max(2,Math.round(maxH/45));
  for(let offset of [0,-.045,.045,-.09,.09]) {
    const Y=Math.round(cy+offset*b.h);
    for(let half=Math.max(7,Math.floor(b.h*.25));half<=maxH/2;half+=step){
      if(Y-half<low||Y+half>high)break;
      let L=left,R=right;
      for(let y=Y-half;y<=Y+half;y++){
        const [l,r]=limits[y-low];L=Math.max(l,L);R=Math.min(r,R);
      }
      const w=Math.min(R-L-2*pad,maxW),h=half*2-2*pad;
      if(w<13||h<13)continue;
      const x=clamp(cx,L+pad+w/2,R-pad-w/2);
      const v=w*Math.pow(h,.79)/(1+Math.abs(x-cx)/w*.32+Math.abs(offset)*.65);
      if(v>score){best={x:Math.round(x),y:Y,w:Math.floor(w),h:Math.floor(h)};score=v;}
    }
  }
  return best;
}
function bitmap(r,D,threshold,radius){
  const {s,ox,oy,seg}=D;
  const map=new Uint8Array(r.w*r.h);
  for(let y=0;y<r.h;y++){
    let idx=clamp(Math.floor((y+r.y+.5)*s+oy),0,1023)*1024;
    for(let x=0;x<r.w;x++){
      let i=idx+clamp(Math.floor((x+r.x+.5)*s+ox),0,1023);
      if(seg[i]>threshold)map[y*r.w+x]=1;
    }
  }
  // Square dilation with sliding sums in two passes.
  const h=new Uint8Array(map.length);
  for(let y=0;y<r.h;y++){
    let sum=0;
    for(let x=-radius;x<r.w;x++){
      if(x+radius<r.w)sum+=map[y*r.w+x+radius];
      if(x>radius)sum-=map[y*r.w+x-radius-1];
      if(x>=0)h[y*r.w+x]=sum>0;
    }
  }
  for(let x=0;x<r.w;x++){
    let sum=0;
    for(let y=-radius;y<r.h;y++){
      if(y+radius<r.h)sum+=h[(y+radius)*r.w+x];
      if(y>radius)sum-=h[(y-radius-1)*r.w+x];
      if(y>=0)map[y*r.w+x]=sum>0;
    }
  }
  return map;
}
async function neuralFill(page,vision,patches,pixels){
  const W=page.width,H=page.height,A=512*512;
  // Small regions fit a 256 px tile at native resolution. Reserve
  // a full model input for larger regions.
  let batch=1;
  for(let start=0;start<patches.length;start+=batch){
    batch=vision.opts.profile==='quality'?Math.max(1,patches.slice(start,start+4).filter(({r})=>Math.max(r.w,r.h)*1.68+20<=256).length):4;
    const group=patches.slice(start,start+batch),S=group.length===1?512:256;
    const c=createCanvas(512,512),ctx=c.getContext('2d'),m=createCanvas(512,512),g=m.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,512,512);ctx.imageSmoothingQuality='high';
    const locations=group.map(({r,map,span},i)=>{
      const d=Math.min(W,H,Math.ceil(span*1.68+20));
      const u=Math.min(W,Math.max(d,r.w+12)),v=Math.min(H,Math.max(d,r.h+12));
      const a=clamp(Math.round(r.x+(r.w-u)/2),0,W-u),b=clamp(Math.round(r.y+(r.h-v)/2),0,H-v);
      const dx=(i%2)*S,dy=(i>>1)*S;
      ctx.drawImage(page,a,b,u,v,dx,dy,S,S);
      const local=createCanvas(r.w,r.h),lc=local.getContext('2d'),im=lc.createImageData(r.w,r.h);
      for(let j=0;j<map.length;j++)im.data[4*j+3]=255*map[j];lc.putImageData(im,0,0);
      g.drawImage(local,dx+(r.x-a)*S/u,dy+(r.y-b)*S/v,r.w*S/u,r.h*S/v);
      return {a,b,u,v,dx,dy};
    });
    const data=planar(ctx,512,512),mask=new Float32Array(A),alpha=g.getImageData(0,0,512,512).data;
    for(let i=0;i<A;i++)if(alpha[4*i+3]>16){mask[i]=1;data[i]=data[i+A]=data[i+2*A]=0;}
    const {output}=await tile(vision,{image:new Tensor('float32',data,[1,3,512,512]),mask:new Tensor('float32',mask,[1,1,512,512])});
    group.forEach(({r,map},i)=>{
      const {a,b,u,v,dx,dy}=locations[i];
      for(let y=0;y<r.h;y++)for(let x=0;x<r.w;x++)if(map[y*r.w+x]){
        const q=dx+clamp(Math.floor((r.x+x+.5-a)*S/u),0,S-1)+512*(dy+clamp(Math.floor((r.y+y+.5-b)*S/v),0,S-1));
        const p=4*((y+r.y)*W+x+r.x);
        for(let k=0;k<3;k++)pixels[p+k]=clamp(output.data[q+k*A]*255,0,255);
      }
    });
    output.dispose();
  }
}
export async function clean(page,D,vision,options){
  const W=page.width,H=page.height,blocks=D.blocks;
  const out=createCanvas(W,H),g=out.getContext('2d'),im=page.getContext('2d').getImageData(0,0,W,H),p=im.data;
  const patches=[],flat=[];
  for(const b of blocks){
    b.style=b.extra?'effect':'dialogue';b.scale=1;b.angle=0;b.fill='auto';
    const rad=clamp(Math.round(1.7/D.s),2,7);
    const r=expand(b,rad+2,W,H);b.erase=r;
    if(b.margin&&b.on){b.method='margin';b.erase={x:b.x,y:b.y,w:b.w,h:b.h};for(let y=b.y;y<b.y+b.h;y++)p.fill(255,4*(y*W+b.x),4*(y*W+b.x+b.w));continue;}
    if(!b.on&&!options.paintExtras){b.method='original';b.fill='keep';continue;}
    const dark=!b.extra && whiteness(p,W,r,false,isBlack)>.52 && whiteness(p,W,r,true,isBlack)>.973;
    const bright=!b.extra && whiteness(p,W,r)>.52 && whiteness(p,W,r,true)>.973;
    if(dark){
      // A sustained vowel is often a narrow white line excluded by segmentation.
      let end=r.y+r.h;
      for(let y=end;y<H&&b.h>2*b.w&&y<end+H*.55;y++){
        let first=r.w,last=-1,ink=0;
        for(let x=Math.floor(r.w*.18);x<r.w*.82;x++)if(p[4*(y*W+r.x+x)]>80){first=Math.min(first,x);last=x;ink++}
        if(!ink&&y-r.y-r.h<r.w*.28)continue;
        if(!ink||last-first>r.w*.23||Math.abs((last+first)/2-r.w/2)>r.w*.2)break;
        r.h=y-r.y+1;
      }
      if(r.h>b.h+rad*2+8)b.h=r.h-rad-2;
      b.method='black';b.reverse=true;flat.push({r:{...r,h:end-r.y},value:0});
      for(let y=r.y;y<r.y+r.h;y++)for(let x=r.x;x<r.x+r.w;x++){
        if(y>=end && Math.abs(x-r.x-r.w/2)>r.w*.32)continue;
        const i=4*(y*W+x);p[i]=p[i+1]=p[i+2]=0;
      }
    }else if(bright){
      b.method='white';flat.push({r,value:255});
      for(let y=r.y;y<r.y+r.h;y++)p.fill(255,4*(y*W+r.x),4*(y*W+r.x+r.w));
    }else{
      // On patterned art, furigana and white outlines extend past the
      // detected ink. Preserve the smaller radius near flat balloon rims.
      const rim=whiteness(p,W,r,true);
      const outlined=!b.extra&&rim<.60&&whiteness(p,W,r)>rim+.08&&whiteness(p,W,r,false,isBlack)<=.60;
      const radius=outlined?clamp(Math.round(4/D.s),rad,12):rad;
      if(radius>rad)Object.assign(r,expand(b,radius+2,W,H));
      const map=bitmap(r,D,b.extra ? .39 : .18,radius);
      if(!map.some(e=>e)){b.on=false;b.method='original';b.flags.push('No mask');continue;}
      if(b.extra&&!options.paintExtras&&!b.on){
        b.method='paint by hand'; b.fill='keep'; continue;
      }
      b.method='LaMa';b.outline=true;b.reverse=whiteness(p,W,r,false,isBlack)>.60;b.flags.push('Inspect background');patches.push({r,map,b});
    }
  }
  if(patches.length){
    try{
      // A neighbouring repair can extend into a balloon that has
      // already been cleared. Give verified flat fills the final say.
      const jobs=combinePatches(patches);
      // Use the same tile order for inference, serialization and replay.
      jobs.sort((a,b)=>Math.max(a.r.w,a.r.h)-Math.max(b.r.w,b.r.h));
      const store=options.cacheDir&&cache(options.cacheDir,'repair',[options.id,options.profile,jobs.map(({r,map,span})=>[r,span,digest(map)])],['models/lama-manga.onnx']);
      const saved=store?.get();
      if(!saved)await neuralFill(page,vision,jobs,p);
      if(store){
        const pixels=saved?Buffer.from(saved,'base64'):Buffer.allocUnsafe(jobs.reduce((s,j)=>s+j.map.length*3,0));
        let offset=0;
        for(const {r,map} of jobs)for(let i=0;i<map.length;i++)if(map[i]){
          const at=4*((r.y+Math.floor(i/r.w))*W+r.x+i%r.w);
          for(let k=0;k<3;k++){
            if(saved)p[at+k]=pixels[offset++];else pixels[offset++]=p[at+k];
          }
        }
        if(!saved)store.put(pixels.subarray(0,offset).toString('base64'));
      }
    }
    catch(e){
      console.warn('LaMa failed. Original backgrounds kept for review. '+e.message.slice(0,150));
      for(const {b} of patches){b.on=false;b.fill='keep';b.method='original';b.flags.push('LaMa failed');}
    }
  }
  restoreFlat(p,W,flat,patches)
  for(const b of blocks){
    let box;
    if(['black','white'].includes(b.method) && Math.min(b.w,b.h)>13)box=safeBox(p,W,H,b,blocks,b.reverse?isBlack:isWhite);
    else box={x:b.x+b.w/2,y:b.y+b.h/2,w:b.w,h:b.h};
    b.box=box;
  }
  g.putImageData(im,0,0);
  return out;
}
// Combine nearby masks when both still fit the larger patch's original
// sampling window. Only copy predictions back through the union of masks.
export function combinePatches(patches){
 const out=[]
 for(const patch of patches){
   const b=patch.r
   const span=Math.max(b.w,b.h)
   let found=false
   for(const a of out){
     const x=Math.min(a.r.x,b.x),y=Math.min(a.r.y,b.y)
     const w=Math.max(a.r.x+a.r.w,b.x+b.w)-x,h=Math.max(a.r.y+a.r.h,b.y+b.h)-y
     const limit=Math.max(a.span,span)
     if(Math.min(a.span,span)<limit*.65||Math.max(w,h)>limit*1.35)continue
     const map=new Uint8Array(w*h)
     for(const {r,map:m} of [a,patch])for(let j=0;j<r.h;j++)for(let i=0;i<r.w;i++)if(m[j*r.w+i])map[(j+r.y-y)*w+i+r.x-x]=1
     Object.assign(a,{r:{x,y,w,h},map,span:limit});found=true;break
   }
   if(!found)out.push({...patch,span})
 }
 return out
}


export function restoreFlat(p,W,flat,patches){
 for(const {r,value} of flat)for(const {r:b,map} of patches){
   if(!overlap(b,r))continue
   const x1=Math.min(b.x+b.w,r.x+r.w),y1=Math.min(b.y+b.h,r.y+r.h)
   for(let y=Math.max(b.y,r.y);y<y1;y++)for(let x=Math.max(b.x,r.x);x<x1;x++){
     if(!map[(y-b.y)*b.w+x-b.x])continue
     const offset=(y*W+x)*4
     p[offset]=p[offset+1]=p[offset+2]=value
   }
 }
}

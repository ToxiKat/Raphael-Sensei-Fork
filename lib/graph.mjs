// Preserve wire values and unknown fields. Only descend into known length
// delimited messages in a pinned local ONNX graph.
export function fields(bytes){
 let i=0
 function read(){
   let n=0,f=1
   while(i<bytes.length&&f<2**53){
     const x=bytes[i++]
     n+=(x&127)*f
     if(x<128)return n
     f*=128
   }
   throw Error('Invalid graph field')
 }
 const result=[]
 while(i<bytes.length){
   const start=i,tag=read(),type=tag%8,key=Math.floor(tag/8)
   const pos=i
   let data
   if(type===2){const n=read();data=bytes.subarray(i,i+n);i+=n}
   else if(type===0)read()
   else if(type===1)i+=8
   else if(type===5)i+=4
   else throw Error('Unsupported graph field')
   if(i>bytes.length)throw Error('Truncated graph')
   result.push({key,type,data:data||bytes.subarray(pos,i),raw:bytes.subarray(start,i)})
 }
 return result
}
export const get=(items,k)=>items.find(t=>t.key===k)?.data
export function record(k,data){
 const out=[]
 function put(n){
   while(n>=128){out.push(128+(n%128));n=Math.floor(n/128)}
   out.push(n)
 }
 put(k*8+2);put(data.length)
 return Buffer.concat([Buffer.from(out),data])
}

// Magi explicitly sets mask_ratio to zero for inference. The exported
// training graph instead selects 49 random patches. Reconnect all 196
// patches plus the CLS token. Do not edit the downloaded graph or weights.
export function fullCrop(bytes){
 const model=fields(bytes),graph=fields(get(model,7))
 let count=0,skip=false
 const parts=[]
 for(const field of graph){
   const {key,data,raw}=field
   if(key===13)continue // stale inferred shapes
   if(key===1){
     const node=fields(data),name=get(node,3)?.toString()
     if(name==='node_Concat_21')skip=true
     if(skip){count++;if(name==='node_gather')skip=false;continue}
     if(name==='node_cat'){
       parts.push(record(key,Buffer.concat(node.map(x=>{
         if(x.key!==1||x.data.toString()!=='gather')return x.raw
         count++;return record(1,Buffer.from('add_13'))
       }))))
       continue
     }
   }
   if(key===5){
     const items=fields(data),name=get(items,8).toString()
     if(name==='ge_1'||name==='val_84'){
       const mask=name==='ge_1',val=Buffer.alloc(8)
       val.writeBigInt64LE(197n)
       parts.push(record(key,Buffer.concat(items.map(x=>{
         if(mask&&x.key===1&&x.data.equals(Buffer.from([50]))){count++;return Buffer.from([8,197,1])}
         if(x.key!==9)return x.raw
         if(mask&&x.data.length!==50||!mask&&x.data.readBigInt64LE()!==50n)throw Error('Incorrect mask shape')
         count++;return record(9,mask?Buffer.alloc(197,1):val)
       }))))
       continue
     }
   }
   parts.push(raw)
 }
 if(count!==16||skip)throw Error('Unsupported Magi graph')
 return Buffer.concat(model.map(t=>t.key===7?record(7,Buffer.concat(parts)):t.raw))
}

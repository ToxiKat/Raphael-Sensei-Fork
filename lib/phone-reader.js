'use strict'
const $=id=>document.getElementById(id)
const token=location.hash.slice(1)||sessionStorage.getItem('session')
if(token)sessionStorage.setItem('session',token)
history.replaceState(null,'','/')
let books=[],pos=0,zoom=1,wide=false,request=0,src,listing=0
const paper=$('paper'),page=$('page')
const series=()=>books.find(b=>b.id===$('series').value)
const chapter=()=>series()?.chapters.find(c=>c.name===$('chapter').value)
const mark=()=>JSON.stringify([series().id,chapter().name])
function message(text){
 $('notice').textContent=$('warning').textContent=text
 $('warning').hidden=!text
}
const act=fn=>async()=>{try{message('');await fn()}catch(e){message(e.message||'Reconnect to the computer.')}}
async function api(url,body){
 const res=await fetch('/api/'+url,{headers:{Authorization:'Bearer '+token},method:body?'POST':'GET',body})
 if(!res.ok)throw Error((await res.json()).error)
 return url.startsWith('page/')?URL.createObjectURL(await res.blob()):res.json()
}
function select(name){
 const chapters=series()?.chapters||[]
 $('chapter').replaceChildren(...chapters.map(c=>new Option(c.name+' · '+c.pages.length,c.name)))
 if(chapters.some(c=>c.name===name))$('chapter').value=name
 $('read').disabled=!chapters.length
 if(!books.length)message('Create a series on the computer, then refresh.')
 else if(!chapters.length)message('Send a chapter to start translating.')
}
let covers=[]
function cards(){
 for(const url of covers)URL.revokeObjectURL(url)
 covers=[]
 $('covers').replaceChildren()
 const watch=new IntersectionObserver(entries=>{
   for(const e of entries)if(e.isIntersecting){
     const img=e.target
     watch.unobserve(img)
     api('page/'+img.dataset.id).then(url=>{
       if(!img.isConnected)return URL.revokeObjectURL(url)
       img.src=url;covers.push(url)
     }).catch(()=>img.alt='Refresh cover')
   }
 })
 for(const b of books){
   const btn=document.createElement('button'),img=new Image(),text=document.createElement('span')
   text.textContent=b.title;img.alt=''
   if(b.chapters.length){img.dataset.id=b.chapters[0].pages[0];watch.observe(img)}
   btn.append(img,text)
   btn.onclick=()=>{$('series').value=b.id;message('');select();window.scrollTo(0,0)}
   $('covers').append(btn)
 }
}
async function load(keep=false){
 const num=++listing,old=$('series').value,name=$('chapter').value,id=chapter()?.pages[pos]
 const result=await api('library')
 if(num!==listing)return
 if(keep&&!result.find(b=>b.id===old)?.chapters.some(c=>c.name===name))throw Error('Chapter unavailable. Return to the library.')
 books=result
 $('series').replaceChildren(...books.map(b=>new Option(b.title,b.id)))
 if(books.some(b=>b.id===old))$('series').value=old
 select(name)
 if(keep){
   const pages=chapter().pages,index=pages.indexOf(id)
   await show(index<0?Math.min(pos,pages.length-1):index,index>=0)
 }else cards()
}
function size(ratio=zoom,center=true){
 const cx=(paper.scrollLeft+paper.clientWidth/2)/page.width,cy=(paper.scrollTop+paper.clientHeight/2)/page.height
 zoom=Math.max(.5,Math.min(ratio,8))
 $('reader').style.setProperty('--toolbar',document.querySelector('nav').offsetHeight+'px')
 const fit=paper.clientHeight*page.naturalWidth/page.naturalHeight
 page.style.width=zoom*(wide?paper.clientWidth:Math.min(paper.clientWidth,fit))+'px'
 paper.scrollTo(center?cx*page.width-paper.clientWidth/2:0,center?cy*page.height-paper.clientHeight/2:0)
}
async function show(i,keep=false){
 const pages=chapter().pages,id=pages[i],n=++request
 if(!id)return
 const url=await api('page/'+id)
 const img=new Image()
 img.src=url
 try{await img.decode()}catch{URL.revokeObjectURL(url);throw Error('Page is still saving. Refresh shortly.')}
 if(n!==request){URL.revokeObjectURL(url);return}
 const x=paper.scrollLeft,y=paper.scrollTop
 pos=i
 $('library').hidden=true;$('reader').hidden=false
 $('count').textContent=(pos+1)+' / '+pages.length
 $('prev').disabled=!pos;$('next').disabled=pos===pages.length-1
 if(src)URL.revokeObjectURL(src)
 page.src=src=url
 await page.decode()
 if(n!==request)return
 size(zoom,false)
 if(keep)paper.scrollTo(x,y)
 localStorage.setItem(mark(),id)
}
$('series').onchange=act(()=>select())
$('refresh').onclick=act(()=>load())
$('reload').onclick=act(()=>load(true))
$('read').onclick=act(()=>show(Math.max(0,chapter().pages.indexOf(localStorage.getItem(mark())))))
$('next').onclick=act(()=>show(pos+1))
$('prev').onclick=act(()=>show(pos-1))
$('plus').onclick=()=>size(zoom*1.25)
$('minus').onclick=()=>size(zoom*.8)
$('fit').onclick=()=>{wide=true;size(1,false)}
$('reset').onclick=()=>{wide=false;size(1,false)}
window.onresize=()=>{if(!$('reader').hidden)size()}
$('back').onclick=act(async()=>{
 request++;listing++;$('reader').hidden=true;$('library').hidden=false
 wide=false;zoom=1
 if(src){URL.revokeObjectURL(src);src=null;page.removeAttribute('src')}
 await load()
})
async function jobs(){
 const rows=await api('jobs')
 $('jobs').replaceChildren(...rows.slice(0,6).map(j=>{
   const p=document.createElement('p');p.textContent=j.name+' · '+j.status;return p
 }))
}
$('send').onclick=act(async()=>{
 const items=Array.from($('files').files),book=$('series').value,mode=$('mode').value
 if(!items.length||!book)throw Error('Choose a series and at least one file.')
 $('send').disabled=true
 try{
   for(const file of items){
     message('Sending '+file.name)
     await api('translate?'+new URLSearchParams({book,mode,name:file.name}),file)
   }
   $('files').value='';message('Sent. Refresh to see saved pages.')
   await jobs()
 }finally{$('send').disabled=false}
})
act(async()=>{await load();await jobs()})()
setInterval(()=>{if(!document.hidden&&!$('library').hidden)jobs().catch(e=>message(e.message))},5000)

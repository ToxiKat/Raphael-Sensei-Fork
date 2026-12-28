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
let descending=false
$('order').onclick=()=>{
 descending=!descending
 $('order').textContent=descending?'Descending':'Ascending'
 select($('chapter').value)
}
function select(name){
 $('openSeries').hidden=!series()
 if(!series())return
 const chapters=[...(series()?.chapters||[])]
 if(descending)chapters.reverse()
 const shortName=c=>c.name.replace(/^.*[ _.-]((?:chapter|ch)[ _.-]*\d.*)$/i,'$1')
 const names=new Map()
 for(const c of chapters)names.set(shortName(c),1+(names.get(shortName(c))||0))
 const label=c=>names.get(shortName(c))===1?shortName(c):c.name
 $('chapter').replaceChildren(...chapters.map(c=>new Option(label(c)+' · '+c.pages.length+(c.pages.length===1?' page':' pages')+(c.duration?' · '+c.duration:''),c.name)))
 if(chapters.some(c=>c.name===name))$('chapter').value=name
 $('read').disabled=!chapters.length
 if(!books.length)message('Create your first series.')
 else if(!chapters.length)message('Send a chapter to start translating.')
}
let covers=[],coverWatch
function cards(){
 for(const url of covers)URL.revokeObjectURL(url)
 covers=[]
 $('covers').replaceChildren()
 coverWatch?.disconnect()
 const watch=coverWatch=new IntersectionObserver(entries=>{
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
   if(b.chapters.length)btn.append(img)
   else{
     const empty=document.createElement('div')
     empty.className='emptyCover'
     empty.textContent='No chapters yet'
     btn.append(empty)
   }
   btn.append(text)
   btn.onclick=()=>{$('series').value=b.id;message('');select();window.scrollTo(0,0)}
   $('covers').append(btn)
 }
}
let continuous=false,watchPages,stripWidth=0
function theme(light){
 document.body.classList.toggle('light',light)
 $('appearance').textContent=$('readerTheme').textContent=light?'Dark':'Light'
 localStorage.setItem('appearance',light?'light':'dark')
}
theme(localStorage.getItem('appearance')==='light')
$('appearance').onclick=$('readerTheme').onclick=()=>theme(!document.body.classList.contains('light'))
$('create').onclick=act(async()=>{
 const title=prompt('New series name')?.trim()
 if(!title)return
 const b=await api('series?'+new URLSearchParams({title}),new Blob([]))
 await load()
 $('series').value=b.id;select()
 document.querySelector('details').open=true
})
function updateCount(i){
 const pages=chapter().pages
 pos=i
 $('count').textContent=(pos+1)+' / '+pages.length
 $('prev').disabled=!pos;$('next').disabled=pos===pages.length-1
 localStorage.setItem(mark(),pages[pos])
}
function clearStrip(){
 watchPages?.disconnect()
 watchPages=null
 for(const img of paper.querySelectorAll('img[data-num]'))if(img.src)URL.revokeObjectURL(img.src)
 paper.replaceChildren(page)
 paper.classList.remove('strip')
}
function anchorAt(x,y){
 const el=continuous?paper.firstElementChild:page
 const r=el.getBoundingClientRect()
 return {x:(x-r.left)/r.width,y:(y-r.top)/r.width}
}
function restoreAnchor(a,x,y){
 const r=(continuous?paper.firstElementChild:page).getBoundingClientRect()
 paper.scrollBy(r.left+a.x*r.width-x,r.top+a.y*r.width-y)
}
function stripSize(value,keep=true){
 if(!paper.children[pos])return
 const offset=(paper.scrollTop-paper.children[pos].offsetTop)/(stripWidth||1)
 const cx=(paper.scrollLeft+paper.clientWidth/2-Math.max(0,(paper.clientWidth-stripWidth)/2))/(stripWidth||1)
 $('reader').style.setProperty('--toolbar',document.querySelector('nav').offsetHeight+'px')
 zoom=Math.max(.5,Math.min(6,value))
 stripWidth=paper.clientWidth*zoom
 paper.style.setProperty('--strip-width',stripWidth+'px')
 paper.scrollTo(keep?cx*stripWidth-paper.clientWidth/2:0,paper.children[pos].offsetTop+(keep?offset*stripWidth:0))
}
function buildStrip(index,keep){
 const x=paper.scrollLeft,anchor=paper.children[pos],offset=keep&&anchor?paper.scrollTop-anchor.offsetTop:0
 const {pages,ratios}=chapter()
 request++
 clearStrip()
 paper.classList.add('strip')
 const observer=watchPages=new IntersectionObserver(entries=>{
   for(const entry of entries){
     const img=entry.target
     if(!entry.isIntersecting){
       img.dataset.live=''
       if(img.src){URL.revokeObjectURL(img.src);img.removeAttribute('src')}
       continue
     }
     if(img.dataset.live)continue
     img.dataset.live='1'
     api('page/'+pages[+img.dataset.num]).then(url=>{
       if(watchPages!==observer||!img.dataset.live||!img.isConnected||img.src)URL.revokeObjectURL(url)
       else img.src=url
     }).catch(e=>{if(observer===watchPages)message(e.message)})
   }
 },{root:paper,rootMargin:Math.ceil(Math.max(paper.clientHeight,paper.clientWidth*1.6))+'px 0px'})
 paper.replaceChildren(...pages.map((id,i)=>{
   const img=new Image()
   img.dataset.num=i;img.alt='Page '+(i+1);img.style.aspectRatio=String(ratios[i])
   observer.observe(img)
   return img
 }))
 updateCount(index)
 stripSize(zoom,false)
 if(keep)paper.scrollTo(x,paper.children[index].offsetTop+offset)
}
paper.onscroll=()=>{
 if(!continuous||!watchPages||!chapter())return
 let i=0
 while(i+1<paper.children.length&&paper.children[i+1].offsetTop<=paper.scrollTop+1)i++
 if(paper.scrollTop>0&&paper.scrollTop+paper.clientHeight>=paper.scrollHeight-1)i=paper.children.length-1
 if(i!==pos)updateCount(i)
}
$('strip').onclick=act(async()=>{
 continuous=!continuous;zoom=1;wide=false
 $('fit').hidden=continuous
 $('strip').textContent=continuous?'Single page':'Continuous'
 if(continuous)buildStrip(pos,false)
 else {clearStrip();await show(pos)}
})
const options=$('options')
document.addEventListener('click',e=>{
 if(!e.target.closest('#options summary'))options.open=false
})
let start,pinch
function pair(t){
 const [a,b]=t
 return {x:(a.clientX+b.clientX)/2,y:(a.clientY+b.clientY)/2,d:Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))}
}
function magnify(value,x,y,a=anchorAt(x,y)){
 if(!continuous&&!page.naturalWidth)return
 size(value,false)
 restoreAnchor(a,x,y)
}
paper.addEventListener('wheel',e=>{
 if(e.shiftKey)return
 e.preventDefault()
 magnify(zoom*Math.exp(-Math.max(-.4,Math.min(.4,e.deltaY*(e.deltaMode?0.06:.002)))),e.clientX,e.clientY)
},{passive:false})
paper.addEventListener('touchmove',e=>{
 if(!pinch||e.touches.length!==2)return
 if(e.cancelable)e.preventDefault()
 const t=pair(e.touches)
 magnify(pinch.zoom*t.d/pinch.d,t.x,t.y,pinch.anchor)
},{passive:false})
paper.addEventListener('touchstart',e=>{
 if(e.touches.length===2){
   const t=pair(e.touches)
   pinch={zoom,d:t.d,anchor:anchorAt(t.x,t.y)}
   if(e.cancelable)e.preventDefault()
 }
 start=!continuous&&e.touches.length===1&&paper.scrollWidth<=paper.clientWidth+1?e.touches[0]:null
},{passive:false})
paper.addEventListener('touchcancel',()=>pinch=start=null)
paper.addEventListener('touchend',e=>{
 pinch=null
 if(!start||continuous)return
 const x=e.changedTouches[0].clientX-start.clientX,y=e.changedTouches[0].clientY-start.clientY
 start=null
 if(Math.abs(x)>Math.max(45,paper.clientWidth*.1)&&Math.abs(x)>Math.abs(y)*1.6){
   const next=pos+(x<0?1:-1)
   if(!chapter().pages[next])return
   page.animate([{transform:'translateX('+(-Math.sign(x)*15)+'%)',opacity:.65},{transform:'none',opacity:1}],{duration:180})
   act(()=>show(next))()
 }
},{passive:true})


async function load(keep=false){
 const num=++listing,old=$('series').value,name=$('chapter').value,id=chapter()?.pages[pos]
 const result=await api('library')
 if(num!==listing)return
 if(keep&&!result.find(b=>b.id===old)?.chapters.some(c=>c.name===name))throw Error('Chapter unavailable. Return to the library.')
 books=result
 $('series').replaceChildren(new Option('Choose a series',''),...books.map(b=>new Option(b.title,b.id)))
 if(books.some(b=>b.id===old))$('series').value=old
 select(name)
 if(keep){
   const pages=chapter().pages,index=pages.indexOf(id)
   if(continuous)return buildStrip(index<0?Math.min(pos,pages.length-1):index,index>=0)
   await show(index<0?Math.min(pos,pages.length-1):index,index>=0)
 }else cards()
}
function size(ratio=zoom,center=true){
 if(continuous)return stripSize(ratio,center)
 const cx=(paper.scrollLeft+paper.clientWidth/2)/page.width,cy=(paper.scrollTop+paper.clientHeight/2)/page.height
 zoom=Math.max(.5,Math.min(ratio,8))
 $('reader').style.setProperty('--toolbar',document.querySelector('nav').offsetHeight+'px')
 const fit=paper.clientHeight*page.naturalWidth/page.naturalHeight
 page.style.width=zoom*(wide?paper.clientWidth:Math.min(paper.clientWidth,fit))+'px'
 paper.classList.toggle('pannable',page.width>paper.clientWidth+1)
 paper.scrollTo(center?cx*page.width-paper.clientWidth/2:0,center?cy*page.height-paper.clientHeight/2:0)
}
async function show(i,keep=false){
 if(continuous){
   if(!chapter().pages[i])return
   updateCount(i);paper.scrollTo(0,paper.children[i].offsetTop);return
 }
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
$('fit').onclick=()=>{wide=true;size(1,false)}
$('reset').onclick=()=>{wide=false;size(1,false)}
window.onresize=()=>{if(!$('reader').hidden)size()}
$('back').onclick=act(async()=>{
 continuous=false;$('fit').hidden=false;clearStrip();$('strip').textContent='Continuous'
 request++;listing++;$('reader').hidden=true;$('library').hidden=false
 wide=false;zoom=1
 if(src){URL.revokeObjectURL(src);src=null;page.removeAttribute('src')}
 await load()
})
async function jobs(){
 const rows=await api('jobs')
 $('jobs').replaceChildren(...rows.slice(0,6).map(j=>{
   const p=document.createElement('p');p.textContent=j.name+' · '+j.status+(j.elapsed?' in '+j.elapsed:'');return p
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

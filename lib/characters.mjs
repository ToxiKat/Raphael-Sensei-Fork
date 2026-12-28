import {overlap} from './vision.mjs'
const area=a=>a.w*a.h
const round=x=>+x.toFixed(3)
const inside=(b,p)=>overlap(b,p)/area(b)
function panel(b,panels){
 const hits=panels.filter(p=>inside(b,p)>.72)
 return hits.length===1?hits[0]:undefined
}
// Keep column order within a frame. Only exchange complete neighbouring
// panels with a common top and bottom, never an inset or a spanning caption.
export function panelOrder(blocks,panels){
 const entries=blocks.filter(b=>!b.extra)
 const at=entries.map(b=>panel(b,panels))
 const reordered=[...entries]
 for(let i=0;i<at.length;){
   const a=at[i]
   if(!a){i++;continue}
   let end=i+1
   while(end<at.length){
     const b=at[end]
     if(!b||Math.abs(a.y-b.y)>.16*Math.min(a.h,b.h)||Math.min(a.h,b.h)<.72*Math.max(a.h,b.h))break
     if(at.slice(i,end).some(p=>p!==b&&overlap(p,b)>.1*Math.min(area(p),area(b))))break
     end++
   }
   const row=entries.slice(i,end).sort((l,r)=>panel(r,panels).x-panel(l,panels).x)
   reordered.splice(i,row.length,...row)
   i=end
 }
 const order=entries.map(b=>b.order)
 reordered.forEach((b,j)=>b.order=order[j])
 blocks.sort((a,b)=>a.order-b.order)
}
const spoken=b=>b.on&&!b.extra&&!b.margin&&b.jp&&!b.dictionaryId&&!/^[【「]|^[ぁ-んァ-ヶー]{1,3}$/.test(b.jp)
const unique=items=>[...new Set(items)]
const stable=s=>/^[A-Z][A-Za-z'’-]{1,26}(?: [A-Z][A-Za-z'’-]{1,26}){0,2}$/.test(s)
const norm=s=>s.normalize('NFKC').trim()
// Japanese direct address is evidence about the listener. It supplies
// no evidence that the speaker bears this name.
export function address(jp,names){
 const line=norm(jp).replace(/^[「『….\s]+/,'').replace(/くー+ん(?=[!！?？.…]|$)/,'くん')
 const matched=Object.entries(names).filter(([key,en])=>{
   const name=norm(key)
   if(!stable(en)||!/^[ァ-ヺー一-龯ぁ-ん]{2,18}$/.test(name)||!line.startsWith(name))return false
   return /^(?:さん|さま|様|くん|君|ちゃん|殿|先輩|先生)?(?:[,、!！?？…]|貴方|あなた|お前|君[はが]|$)/.test(line.slice(name.length))
 })
 if(matched.length===1)return matched[0][1]
}
export function localizeAddress(b,names,keep=false){
 if(!b.on||b.extra||b.corrected||b.approved||!b.jp||!b.en)return
 // A printed name reading supplies both components in the preferred order.
 // Only reorder exact pairs in a label. Leave other people's names alone.
 if(!b.sourceEdited&&b.nameReadings&&b.ruby){
   for(const [key,value] of Object.entries(b.nameReadings)){
     const full=names[key]||value
     if(!b.jp.startsWith(key)||!stable(full)||full.split(' ').length!==2)continue
     const reversed=full.split(' ').reverse().join(' ')
     if(b.en.startsWith(reversed)&&/^(?:,|$)/.test(b.en.slice(reversed.length))){
       b.en=full+b.en.slice(reversed.length).replace(/,$/,'')
     }
   }
 }
 // In a request, the person marked with に is the intended actor.
 // Check for a contradictory English source before retaining "from".
 if(!keep&&!b.sourceEdited&&b.ocrScore>=.94){
   const reversed=b.en.match(/\byou(?:['’]d| would| could| to) take over from ([A-Z][a-z]+)(?=[?!.…]*$)/)
   if(reversed&&Object.entries(names).some(([key,value])=>{
     if(value!==reversed[1]||!/^[ぁ-龯ー]{2,18}$/.test(key)||b.jp.includes(key+'から'))return false
     return new RegExp(key+'(?:さん|くん|君|ちゃん|様)に引き継いで(?:ほしい|欲しい|もらいたい)').test(b.jp)
   }))b.en=b.en.replace('take over from '+reversed[1],'take over, '+reversed[1])
 }
 const name=address(b.jp,names)
 if(!name)return
 b.addressee=name
 const m=b.en.match(/^((?:[“"‘']|\.{3}|…)*)(?:(?:Mr|Miss|Ms|Mrs)\.?\s+)?([A-Z][a-zA-Z'’-]{1,25})(?=[!?,…]|$)/)
 if(!m||/^(?:No|Yes|You|Hey|Why|Wait|Oh|Hi|Hello|Sir|What|Please|Stop|Look|Now|Help|Thanks|Thank|Sorry|Well|So|Okay|Right|Yeah|How|Great|Listen|Master|Lord|Lady|Brother|Sister|Father|Mother)$/.test(m[2]))return
 if(m[2]!==name&&m[2][0].replace('R','L')!==name[0].replace('R','L'))return
 if(keep||m[2]===name)return
 b.nameBefore=m[0]
 b.en=m[1]+name+b.en.slice(m[0].length)
}
function localGroups(s){
 const {people,panels,affinity}=s
 const groups=people.map((_,i)=>i),by=people.map(p=>panel(p,panels))
 const edges=[]
 for(let i=0;i<people.length;i++)for(let j=0;j<i;j++){
   if((affinity[i][j]>=.95||affinity[i][j]>=.88&&dot(unit(people[i]),unit(people[j]))>=.91)&&by[i]&&by[j]&&by[i]!==by[j])edges.push([i,j,affinity[i][j]])
 }
 for(const [i,j] of edges.sort((a,b)=>b[2]-a[2])){
   const a=groups[i],b=groups[j]
   if(a===b||groups.some((g,x)=>g===a&&groups.some((h,y)=>h===b&&by[x]===by[y])))continue
   groups.forEach((g,x)=>{if(g===a||g===b)groups[x]=Math.min(a,b)})
 }
 return groups
}
function candidates(b,s){
 const p=panel(b,s.panels)
 if(!p)return []
 const regions=s.texts.filter(t=>t.links&&inside(t,p)>.7&&overlap(t,b)>.55*Math.min(area(t),area(b))&&overlap(t,b)>.15*area(t))
 if(!regions.length)return []
 return s.people.flatMap((person,i)=>{
   if(panel(person,s.panels)!==p)return []
   return [{i,score:round(regions.reduce((a,t)=>a+t.links[i],0)/regions.length),speech:Math.max(...regions.map(t=>t.dialog))}]
 }).sort((a,b)=>b.score-a.score)
}
const unit=p=>{
 const bytes=Buffer.from(p.appearance,'base64')
 const v=new Float32Array(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))
 const length=Math.hypot(...v)
 return v.map(t=>t/length)
}
const dot=(a,b)=>a.reduce((r,x,i)=>r+x*b[i],0)
const vote=(map,key,name)=>{
 if(!map.has(key))map.set(key,new Set())
 map.get(key).add(name)
}
const only=set=>set?.size===1?[...set][0]:undefined
const personKey=(id,j)=>id.slice(0,12)+'/'+j
export function trackPage({id,det:{blocks},tracks:s},names){
 if(!s)return
 const groups=localGroups(s),votes=new Map(),assign=new Map()
 for(const b of blocks.filter(spoken)){
   const list=candidates(b,s)
   const [top,other]=list
   if(!top)continue
   const listener=address(b.jp,names)
   // Exclude the explicitly addressed person in a two person panel.
   if(listener&&list.length===2&&top.score>=.91&&top.score-other.score>=.16)vote(votes,groups[other.i],listener)
   if(b.speaker&&top.score>=.9&&top.score-(other?.score||0)>=.16&&stable(b.speaker)&&b.speaker!==listener)vote(votes,groups[top.i],b.speaker)
   assign.set(b,{list,listener})
 }
 const cast=s.people.map((p,j)=>({key:personKey(id,groups[j]),rect:[p.x,p.y,p.w,p.h],v:unit(p),name:only(votes.get(groups[j])),source:votes.has(groups[j])?'local':undefined}))
 for(const [b,{list,listener}] of assign){
   const options=list.filter(c=>!listener||cast[c.i].name!==listener)
   const [top,other]=options
   if(!top||top.score<.8||top.score-(other?.score||0)<.115)continue
   if(top.score<.84&&!s.texts.some(t=>t.links?.[top.i]>=.88&&overlap(t,panel(b,s.panels))>.7*area(t)))continue
   b.person={index:top.i,score:top.score,speech:top.speech}
 }
 for(const [b,{list,listener}] of assign){
   if(b.person||listener||list.length<2)continue
   const frame=panel(b,s.panels)
   const prev=blocks[blocks.indexOf(b)-1]
   if(!prev?.person||!prev.jp||panel(prev,s.panels)!==frame||/[?？]$/.test(prev.jp))continue
   const alternative=list.find(t=>t.i===prev.person.index)
   if(!alternative||alternative.score<.88||list[0].score-alternative.score>.06)continue
   // Keep this possible continuation separate until the independent
   // reviewer agrees on the role and form of address.
   b.continuation={index:alternative.i,score:alternative.score,previous:prev.index}
 }
 return cast
}
// Cross page matches use local anchors only. A propagated match is never
// a new example. A competing name or a close alternative prevents a link.
export function connectCast(pages,prior=[]){
 const anchors=[...prior,...pages.flatMap(p=>p.cast||[])].filter(c=>c.name&&c.source==='local')
 for(const p of pages){
   if(!p.cast)continue
   const votes=new Map(),evidence=new Map()
   for(const c of p.cast){
     if(c.name||c.source)continue
     const ranked=anchors.filter(a=>!a.key.startsWith(p.id.slice(0,12)+'/')).map(a=>({a,value:dot(a.v,c.v)})).sort((a,b)=>b.value-a.value)
     const best=ranked[0]
     if(!best||(best.value<.9&&ranked.filter(t=>t.a.name===best.a.name&&t.value>=.885).length<2)||ranked.some(t=>t.a.name!==best.a.name&&t.value>best.value-.055))continue
     const rival=p.cast.some(t=>t.key!==c.key&&dot(t.v,best.a.v)>best.value-.024)
     if(!rival){
       vote(votes,c.key,best.a.name)
       if(!evidence.has(c.key)||best.value>evidence.get(c.key).value)evidence.set(c.key,best)
     }
   }
   for(const c of p.cast){
     const name=only(votes.get(c.key))
     if(!name||c.name||c.source||[...votes].some(([k,v])=>k!==c.key&&v.has(name))||p.cast.some(t=>t.key!==c.key&&t.name===name))continue
     c.name=name;c.source='appearance'
     c.match=evidence.get(c.key).a.key;c.similarity=round(evidence.get(c.key).value)
   }
 }
}
export function storedAnchors(previous,model,folder){
 const anchors=[]
 for(const p of previous.slice(-48).reverse()){
   const known=p.scene?.portraits?.filter(c=>c.source==='local'&&c.name)
   if(!known?.length)continue
   const s=model.store(folder,p.id).get()
   for(const a of known){
     const region=s?.people[a.index]
     if(region&&[region.x,region.y,region.w,region.h].join()===a.rect.join())anchors.push({...a,v:unit(region)})
   }
   if(anchors.length>=64)break
 }
 return anchors
}
export function applyCast(blocks,scene,cast,known){
 if(!scene)return
 if(cast)scene.portraits=cast.map(({v,...c},index)=>({...c,index}))
 const support=new Map(),roles=new Map(),labels=new Map()
 for(const b of blocks){
   if(!b.continuation||!b.speaker||b.corrected||known.has(b.index))continue
   const prev=blocks.find(a=>a.index===b.continuation.previous)
   if(!prev?.addressee||prev.speaker!==b.speaker||!/^you\b/i.test(b.en)||/\bI\b/.test(b.en))continue
   b.person={...b.continuation,speech:prev.person.speech}
 }
 for(const b of blocks){
   const portrait=cast?.[b.person?.index]
   if(!portrait||b.margin||b.extra||!b.on||b.flags.includes('Conflicting speaker turns'))continue
   support.set(portrait.key,(support.get(portrait.key)||0)+1)
   if(b.speaker&&!/^(?:speaker|unknown|narrator)$/i.test(b.speaker))vote(labels,portrait.key,b.speaker)
   if(b.speaker&&portrait.name&&b.person.score>=.93&&b.speaker!=='Speaker')vote(roles,b.speaker,portrait.name)
 }
 for(const b of blocks){
   if(known.has(b.index)||b.approved||b.corrected||!b.on||b.extra)continue
   const portrait=cast?.[b.person?.index]
   let speaker=b.speaker
   const conflict=b.flags.includes('Conflicting speaker turns')
   const motion=b.dictionaryId&&/^[ぁ-んァ-ヶー]{2,4}$/.test(b.jp)
   if(motion||b.margin||/^(?:speaker|unknown|narrator|speaker or \?)$/i.test(speaker||''))speaker=undefined
   if(motion||b.margin)delete b.person
   else if(portrait&&!(conflict&&/^(?:はい|うん)/.test(b.jp))){
     const multi=support.get(portrait.key)>=2
     const supported=b.person.speech>=.4||b.person.score>=.94||conflict&&b.person.score>=.89||multi||portrait.name&&b.person.score>=.89
     if(supported){
       b.speakerId=portrait.match||portrait.key
       if(portrait.name&&portrait.name!==b.addressee)speaker=portrait.name
       if(!speaker&&only(labels.get(portrait.key)))speaker=only(labels.get(portrait.key))
       if(!speaker&&(b.person.speech>=.28||multi))speaker='Character '+(cast.findIndex(c=>c.key===portrait.key)+1)
     }
   }else if(conflict)delete b.person
   if(!portrait&&speaker&&only(roles.get(speaker))&&blocks.every(q=>q.speaker!==speaker||!q.person||cast?.[q.person.index]?.name===only(roles.get(speaker))))speaker=only(roles.get(speaker))
   if(speaker===b.addressee)speaker=undefined
   if(b.speaker!==speaker){
     if(b.speaker)b.speakerSuggestion=b.speaker
     if(speaker)b.speaker=speaker
     else delete b.speaker
   }
 }
 // Identical role labels can refer to different people in the same scene.
 const rolesByKey=new Map()
 for(const b of blocks)if(b.speakerId&&b.speaker&&/^(?:(?:young|older|little) )?(?:woman|man|boy|girl|male|female|character)$/i.test(b.speaker))vote(rolesByKey,b.speaker,b.speakerId)
 for(const b of blocks){
   const keys=rolesByKey.get(b.speaker)
   if(keys?.size>1&&b.speakerId&&!known.has(b.index)&&!b.approved&&!b.corrected)b.speaker+=' '+([...keys].indexOf(b.speakerId)+1)
 }
}

export function characterHistory(pages){
 const index=new Map(),addresses=[]
 for(const {id,scene,lines} of pages){
   for(const p of scene?.portraits||[]){
     if(!p.name)continue
     if(!index.has(p.name))index.set(p.name,{name:p.name,observations:[]})
     const list=index.get(p.name).observations
     if(!list.some(e=>e.id===id&&e.key===p.key))
       list.push({id,key:p.key,source:p.source,match:p.match,similarity:p.similarity})
   }
   for(const b of lines||[])if(b.addressee&&b.addressee!==b.speaker){
     addresses.push({id,index:b.index,from:b.speakerId||b.speaker||null,to:b.addressee})
   }
 }
 return {portraits:[...index.values()],addresses}
}

const firstPerson=s=>unique(s.match(/俺|僕|わたくし|わたし|あたし|おれ|ぼく|私|拙者|わし/g)||[])
// A first person pronoun alone cannot identify a narrator. Keep only
// named, independently linked examples. Scope them to this chapter.
export function voiceExamples(group){
 const refs=[]
 for(const p of group)for(const b of p.det.blocks){
   const c=p.cast?.[b.person?.index]
   if(!c?.name||b.person.score<.92||b.extra||!b.on||/[「」『』]|(?:俺|僕|私)(?:たち|達|ら)/.test(b.jp))continue
   const pronouns=firstPerson(b.jp)
   if(pronouns.length===1&&/\b(?:I|me|my|mine)\b/i.test(b.en))refs.push({voice:pronouns[0],name:c.name,page:p.id,chapter:p.chapter})
 }
 return refs
}
export function recoverTurns(current,examples,known){
 const {id,chapter,cast,tracks,det:{blocks}}=current
 if(!cast||!tracks)return
 const lines=blocks.filter(b=>b.on&&!b.extra&&!b.margin&&b.jp)
 const editable=b=>!b.corrected&&!b.approved&&!known.has(b.index)&&!b.flags.includes('Conflicting speaker turns')
 // The reviewer may give a role on each line and omit it in its cast.
 // Require two detections in distinct frames and matching local context.
 for(let i=0;i<lines.length;){
   const role=lines[i].roleCandidate
   if(!role){i++;continue}
   let end=i+1
   while(end<lines.length&&lines[end].roleCandidate===role)end++
   const run=lines.slice(i,end)
   i=end
   const views=new Set(),hits=[]
   for(const b of run){
     const pair=candidates(b,tracks)
     if(!pair.length||pair[0].score<.75||pair[0].score-(pair[1]?.score||0)<.1)continue
     const best=pair[0]
     hits.push(best);views.add(panel(b,tracks.panels))
   }
   if(views.size<2||!hits.some(h=>h.score>=.88)||hits.some(h=>cast[h.i].name)||run.some(b=>!editable(b)||b.speaker&&!/^Character \d+$/.test(b.speaker)))continue
   for(const b of run){
     const pair=candidates(b,tracks)
     if(!pair.length||pair[0].score<.75||cast[pair[0].i].name)continue
     b.speaker=role;b.speakerEvidence='Repeated role and panel matches'
   }
 }
 // A monologue followed by a visibly attributed line from the same
 // reviewer role can use a corroborating first person form on another page.
 for(const frame of tracks.panels){
   const run=lines.filter(b=>panel(b,tracks.panels)===frame)
   if(run.length<2||run.some(b=>!editable(b)||b.speaker||!b.speakerSuggestion||b.addressee||/[?!？！「」『』]/.test(b.jp)||b.person?.speech>.25))continue
   if(!run.every(b=>b.speakerSuggestion===run[0].speakerSuggestion))continue
   const next=lines[lines.indexOf(run.at(-1))+1]
   if(!next?.speaker||next.speakerSuggestion!==run[0].speakerSuggestion||!next.speakerId||!cast.some(c=>c.name===next.speaker))continue
   const jp=run.map(b=>b.jp).join(' ')
   const pronouns=firstPerson(jp)
   if(pronouns.length!==1||/(?:俺|僕|私)(?:たち|達|ら)/.test(jp)||!run.some(b=>/\b(?:I|me|my|mine)\b/i.test(b.en)))continue
   const refs=examples.filter(t=>t.page!==id&&t.chapter===chapter&&t.voice===pronouns[0])
   if(!refs.length||!refs.every(t=>t.name===next.speaker))continue
   for(const b of run){
     b.speaker=next.speaker;b.speakerId=next.speakerId
     b.speakerEvidence='First person form, adjacent speaker and chapter example'
     b.voiceExample=refs[0].page
     if(b.person){b.regionSuggestion=b.person;delete b.person}
   }
 }
}

// Learn from an isolated title and the named subject that follows it.
// A plural group in an earlier draft can be a mistranslated individual.
// Require a second context with the same kana and two close spellings.
const folded=s=>s.toLowerCase().replace(/-/g,'').replace(/r/g,'l').replace(/([b-df-hj-np-tv-z])\1+/g,'$1')
function close(a,b){
 a=folded(a);b=folded(b)
 if(a.length<5||b.length<5||a[0]!==b[0]||a.slice(-3)!==b.slice(-3))return false
 let row=Array.from({length:b.length+1},(_,i)=>i)
 for(const x of a){
   const next=[row[0]+1]
   for(let j=0;j<b.length;j++)next.push(Math.min(row[j+1]+1,next[j]+1,row[j]+Number(x!==b[j])))
   row=next
 }
 return row.at(-1)<=2
}
const tokens=b=>b.jp.normalize('NFKC').match(/[ァ-ヶ][ァ-ヶー・]{2,}/g)||[]
const subject=/^([ァ-ヶ][ァ-ヶー]{3,})(?:に(?:は)?|は|が|を|と)?[.…!！]*$/
export function inferTerms(pages,protectedTerms){
 const lines=pages.flatMap(p=>p.det.blocks.filter(b=>b.on&&!b.extra&&b.jp&&b.en))
 const hints=[]
 // Match recurring surnames to independent drafts from different panels.
 // Require two spellings which differ only by a voicing convention.
 const readings=new Map(),kanaEvidence=new Map()
 for(const b of lines){
   if(b.corrected||b.approved||b.sourceEdited||!(b.ocrScore>=.90))continue
   const words=b.en.match(/\b[A-Z][a-z]{4,}\b/g)||[]
   const kana=tokens(b)
   if(b.ocrScore>=.94&&kana.length===1&&words.length===1&&!protectedTerms[kana[0]]){
     const key=kana[0]
     if(!kanaEvidence.has(key))kanaEvidence.set(key,[])
     kanaEvidence.get(key).push(words[0])
   }
   const key=b.jp.match(/(?:^|[.…、]|でも)([一-龯]{2})(?=ごとき|相手|討伐|だよ|さん|くん|君|ちゃん|様|殿)/)?.[1]
   if(!key||protectedTerms[key])continue
   const names=words
   if(names.length!==1)continue
   if(!readings.has(key))readings.set(key,[])
   readings.get(key).push({name:names[0],strong:b.ocrScore>=.94})
 }
 for(const [key,examples] of readings){
   const words=examples.map(e=>e.name)
   const variants=[...new Set(words)]
   if(variants.length!==2||words.length<3||variants[0].replace(/tsu/g,'zu')!==variants[1].replace(/tsu/g,'zu'))continue
   // An explicit phonetic spelling can disambiguate a voiced surname.
   // Require two independent repetitions and a matching draft in kanji.
   const anchors=new Set()
   for(const [kana,seen] of kanaEvidence){
     if(seen.length<2||new Set(seen).size!==1||!variants.includes(seen[0]))continue
     if(/[ヅズ]/.test(kana)&&/zu/.test(seen[0])||/ツ/.test(kana)&&/tsu/.test(seen[0]))anchors.add(seen[0])
   }
   if(anchors.size===1&&examples.filter(e=>e.strong).length>=2){
     hints.push({kanji:true,key,name:[...anchors][0],variants});continue
   }
   if(examples.some(e=>!e.strong))continue
   const n=words.filter(w=>w===variants[0]).length
   if(n*2!==words.length)hints.push({kanji:true,key,name:variants[Number(n*2<words.length)],variants})
 }
 for(const [i,b] of lines.entries()){
   const prev=lines[i-1]
   if(!prev||!/(?:王|姫|皇帝|公爵|隊長|将軍|女王|侯爵|伯爵|国王)[.…]*$/.test(prev.jp)||prev.jp.length>10)continue
   const key=b.jp.normalize('NFKC').match(subject)?.[1]
   const candidate=b.en.match(/^([A-Z][a-z]{3,})[.…!]*$/)?.[1]
   if(!key||!candidate||Object.hasOwn(protectedTerms,key)||b.corrected||b.approved)continue
   const examples=lines.filter(t=>t!==b&&tokens(t).includes(key))
   if(!examples.length||examples.some(t=>t.corrected||t.approved))continue
   const variants=[...new Set(examples.flatMap(t=>t.en.match(/\b[A-Z][a-z]{1,10}-[A-Z][a-z]{1,10}\b/g)||[]).filter(n=>close(n,candidate)))]
   if(variants.length!==1)continue
   const [compound]=variants
   const name=compound.slice(0,1)+compound.slice(1).toLowerCase().replace('-','')
   const evidence=lines.filter(t=>t.en.includes(candidate)&&tokens(t).some(s=>s.length===key.length&&[...s].filter((c,i)=>c!==key[i]).length<=1))
   if(!evidence.some(t=>t.en.includes(candidate+' is ')||t.en.includes(candidate+' was ')))continue
   hints.push({key,name,variants:[candidate,compound]})
 }
 return hints.filter(h=>!hints.some(t=>h.key===t.key&&h.name!==t.name))
}
export function useTerms(blocks,hints,protectedTerms){
 for(const b of blocks){
   if(!b.on||b.extra||!b.jp||b.corrected||b.approved||Object.keys(protectedTerms).some(k=>b.jp.includes(k)))continue
   for(const {key,name,variants,kanji} of hints){
     if(kanji){
       if(!b.jp.includes(key)||b.sourceEdited)continue
       const draft=b.draft||b.en
       const old=variants.find(w=>new RegExp('\\b'+w+'\\b').test(draft))
       if(!old)continue
       if(!b.en.includes(old)&&!b.en.includes(name)&&b.proposal===b.en&&
          !/[ぁ-龯]/.test(draft)&&draft.split(/\s+/).length<=8){
         b.en=draft;b.flags.push('Reviewer changed name')
       }
       b.en=b.en.replace(new RegExp('\\b'+old+'\\b','g'),name)
       continue
     }
     if(!tokens(b).some(t=>t.length===key.length&&[...t].filter((c,i)=>c!==key[i]).length<=1))continue
     const before=b.en
     for(const v of variants)b.en=b.en.replace(new RegExp('\\b'+v+'\\b','g'),name)
     if(b.en===before)continue
     b.flags.push('Inferred spelling and number')
     // Keep gender unknown. Restrict changes to regular count nouns
     // followed by a relative clause with no second explicit subject.
     if(!/たち|達|らは|らが|一族|種族/.test(b.jp)){
       const plural=new RegExp('\\b[Tt]he '+name+' are ([a-z]{3,})s(?= (?:who|whose|that|with)\\b)')
       const pluralReading=plural.test(b.en)
       b.en=b.en.replace(plural,(old,n)=>{
         if(/(?:ie|s|x|z|ch|sh)$/.test(n))return old
         return name+' is '+(/^[aeiou]/.test(n)?'an ':'a ')+n
       })
       if(pluralReading&&b.en.includes(name+' is ')){
         b.en=b.en.replace(/(\b(?:who|that) )([a-z]+)(?= (?:the|a|an|their|our|my|your|his|her)\b)/,(full,lead,v)=>{
           if(/^(?:can|could|may|might|will|would|must|shall|should|did|had|was|is)$|(?:ed|ing)$/.test(v))return full
           if(v==='have')return lead+'has'
           if(v==='are'||v==='were')return lead+(v==='are'?'is':'was')
           return lead+(v.match(/[^aeiou]y$/)?v.slice(0,-1)+'ies':v+(/(?:s|sh|ch|x|z|o)$/.test(v)?'es':'s'))
         })
       }
       if(/群れ|集団|組織/.test(b.jp)&&b.en.includes(name+' is '))
         b.en=b.en.replace(/\btheir (pack|herd|flock|team|organization|school|colony|group|swarm)s\b/,'their $1')
     }
   }
 }
}

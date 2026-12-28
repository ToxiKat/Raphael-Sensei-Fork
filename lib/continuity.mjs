// Compare titles across print variants without modifying OCR or glossary keys.
const oldForms={惡:'悪',國:'国',學:'学',體:'体',靈:'霊',劍:'剣',戰:'戦',龍:'竜',氣:'気',當:'当',將:'将',團:'団',會:'会',樂:'楽',眞:'真',獸:'獣',傳:'伝',實:'実',廣:'広'}
const normalize=s=>s.normalize('NFKC').replace(/[一-龯]/g,c=>oldForms[c]||c)
const titles=s=>normalize(s).match(/[一-龯]{1,6}(?:王|姫|帝|殿|長|将軍|公爵|侯爵|侯|卿|騎士)/g)||[]
const label=s=>(s.match(/\b[A-Z][a-z]+(?: [A-Z][a-z]+){1,4}\b/g)||[]).map(t=>t.replace(/^(?:The|That|Your|Our|His|Her|Their|Even) /,''))
export function keepTitle(b,history){
 const jp=titles(b.jp),english=label(b.en)
 if(jp.length!==1||english.length!==1)return
 const name=english[0],parts=name.split(' ')
 if(parts.length<3)return
 const prior=new Set()
 for(const a of history){
   if(!a.jp||!a.en||titles(a.jp).join()!==jp[0])continue
   const words=label(a.en)
   if(words.length!==1)continue
   const v=words[0].split(' ')
   if(v[0]===parts[0]&&v.at(-1)===parts.at(-1))prior.add(words[0])
 }
 if(prior.size!==1||prior.has(name))return
 const [chosen]=prior
 if(chosen.split(' ').length>=parts.length)return
 b.en=b.en.replace(name,chosen)
 b.flags.push('Inferred title')
}
// A named technique can be introduced alone, then reused inside a
// sentence. If review replaced it with a pronoun, keep the marked draft
// and use the unambiguous series wording. Never import another book's data.
export function keepNamedTerm(b,history){
 if(!b.draft||!b.proposal||!/\b(?:this|that|it)\b/i.test(b.en))return
 const jp=[...b.jp.matchAll(/【([^【】]{2,18})】/g)]
 const draft=[...b.draft.matchAll(/【([a-z][a-z' -]{1,60})】/ig)]
 if(jp.length!==1||draft.length!==1)return
 const earlier=history.filter(a=>a.jp===jp[0][1]&&a.en).map(a=>a.en.replace(/[!?.…]+$/,''))
 const terms=[...new Set(earlier)]
 if(terms.length!==1||!/^[A-Z][a-zA-Z'-]*(?: [A-Z][a-zA-Z'-]*){0,4}$/.test(terms[0]))return
 if([draft[0][1],terms[0]].some(t=>b.en.toLowerCase().includes(t.toLowerCase())))return
 if(/[0-9]/.test(b.en)&&b.en.match(/\d+/g).some(n=>!b.draft.includes(n)))return
 b.en=b.draft.replace(draft[0][0],terms[0])
 b.flags.push('Restored named term')
}
export function keepObject(prev,b){
 // Do not accept a rewrite that dropped the only reference to a plural
 // object while making the conditional passive. Retain the fuller draft.
 if(!prev||!b.draft||!/(?:たち|達|全員|皆|群れ|全部|すべて)/.test(prev.jp)||!/させ(?:られ|る|た|ない)/.test(b.jp))return
 const verb=b.en.match(/\b(revive|resurrect|restore|reanimate|regenerate)[!.?…]*$/i)
 if(verb&&/^if \w+(?:ed|en)\b/i.test(b.en)&&!(/\bthem\b/i.test(b.en))&&
   /^if .+\bthem\b[^,]*,/i.test(b.draft)&&b.draft.toLowerCase().includes(verb[1].toLowerCase())){
   b.en=b.draft
   b.flags.push('Reviewer lost object')
 }
}
export function naturalPhrasing(b){
 // Keep interruptions, ranges and compounds intact. Separate a parenthesis
 // or a short conversational lead-in so the letterer can wrap its words.
 b.en=b.en.replace(/([a-z])\u2014((?:including|even|especially|like|such as)\b[^\u2014.!?]+)\u2014(?=[a-z])/gi,'$1, $2, ')
   .replace(/^(yes|no|yeah|nope|okay|sure|well)\u2014(?=[A-Za-z])/i,'$1, ')
   .replace(/([a-z])\u2014(?=[a-z]{3,}ing\b)/g,'$1, ')
 // Avoid treating an agent's intent as a definition of a word.
 if(/「[^「」]{1,10}」の(?:真意|意図|狙い)/.test(b.jp)&&!/(?:言葉|発言|台詞|意味|文字|文言)/.test(b.jp)){
   b.en=b.en.replace(/\b(?:the )?(?:real|true|actual) meaning of [‘'"“]([A-Za-z]+(?: [A-Za-z]+){0,2})([,.;]?)['’”"]/gi,(_,name,mark)=>{
     b.flags.push('Check implied agent')
     return 'what '+name.replace(/\b[a-z]/g,c=>c.toUpperCase())+' is after'+mark
   })
 }
 if(/灰に/.test(b.jp))b.en=b.en.replace(/\b(to|into) (?:proper|thorough|complete) (?:ashes|ash)\b/gi,'$1 ash')
 if(/魔法/.test(b.jp))b.en=b.en.replace(/\ba magic (that|which)\b/gi,'a spell $1')
 if(/一筋縄/.test(b.jp))b.en=b.en.replace(/\b(?:definitely true|certain) that (\S+) is no easy (?:threat|opponent)/gi,'clear that $1 is no pushover')
}
export function bridge(prev,b){
 if(!prev||!b||prev.speaker&&b.speaker&&prev.speaker!==b.speaker)return
 // A stranded object and the imperative that follows are one utterance.
 const demonstrative=prev.jp.match(/^(これ|それ|あれ)を[.…。]*$/)?.[1]
 const verb=b.en.match(/^(?:please )?(use|take|read|open|eat|drink|wear|hold|keep|carry|try|bring|hide|buy|watch|grab|catch|throw|destroy|protect|save|return|give|send|bring back) (this|that|it)[!.…]*$/i)
 if(demonstrative&&verb&&/なさい|てくれ|ください|てね/.test(b.jp)&&/^(?:this|that)[. …]*$/i.test(prev.en)){
   const word=prev.en.match(/^[a-z]+/i)[0].toLowerCase()
   if(verb[2].toLowerCase()!==word&&verb[2].toLowerCase()!=='it')return
   prev.en=word[0].toUpperCase()+word.slice(1)+'...'
   b.en='...'+b.en.replace(/\b(this|that)\b/i,'it').replace(/^[A-Z]/,c=>c.toLowerCase()).replace(/[.…]*$/,'').replace(/([^!])$/,'$1.')
 }
 // Require a plural antecedent in both languages and a missing direct
 // object. In a causative the affected group differs from the subject.
 if(/(?:たち|達|ら|全員|皆|群れ|全部|すべて)/.test(prev.jp)&&/させ(?:られ|る|た|ない)/.test(b.jp)&&
   /\b(?!with\b|without\b|by\b|from\b|for\b|to\b|about\b|near\b|of\b|on\b|at\b)\w+ them\b.+\b(?:can’t|can't|cannot|won’t|won't|unable to|able to)\b/i.test(b.en)){
   b.en=b.en.replace(/\b(revive|resurrect|restore|reanimate|regenerate)(?=\s+(?:(?:so|as|that) )?(?:easily|quickly)[.!?,…]|[.!?…]$)/i,'$1 them')
 }
}

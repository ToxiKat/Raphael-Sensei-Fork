// Run with the extracted English JMdict Simplified JSON as the first argument.
import fs from 'node:fs'
const db=JSON.parse(fs.readFileSync(process.argv[2],'utf8'))
const entries={}
for(const w of db.words){
 const common=w.kanji.some(k=>k.common)||w.kana.some(k=>k.common)
 for(const s of w.sense){
   if(!common&&!s.misc.includes('on-mim')&&!s.misc.includes('derog'))continue
   const words=s.gloss.map(g=>g.text).filter(x=>/^[a-z]+$/i.test(x))
   if(!words.length)continue
   for(const k of w.kana){
     if(k.text.length>8||s.appliesToKana&&!s.appliesToKana.includes('*')&&!s.appliesToKana.includes(k.text))continue
     const hits=words.filter(x=>/^(brat|punk|bastard|idiot|fool|coward|scoundrel|moron|wretch|jerk|loser|weakling|worm|traitor|imbecile|liar|thief|human|beast|demon|devil|animal|mortal|villain|monster|trembling|jiggling|wobbling|shivering|squeezing|shaking|nodding|sparkling|dripping|panting|sobbing|rattling|thumping|pounding|tapping|clapping)$/.test(x))
     if(!hits.length)continue
     if(!s.misc.includes('on-mim')&&(!common||w.sense[0]!==s))continue
     ;(entries[k.text]??=[]).push([w.id,s.misc.includes('on-mim')?'sound':'call',hits])
   }
 }
}
fs.writeFileSync(new URL('lexicon.json',import.meta.url),JSON.stringify({source:'JMdict via JMdict Simplified, selected short glosses grouped by reading. © Electronic Dictionary Research and Development Group. CC BY-SA 4.0. https://www.edrdg.org/edrdg/licence.html',version:db.version,date:db.dictDate,entries},null,1))

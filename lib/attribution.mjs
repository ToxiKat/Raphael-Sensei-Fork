// Keep contradictory model names out of later prompts. A speaker may refer
// to themself in the third person, so retain the suggestion for inspection.
export function checkAttribution(blocks,scene,known){
 if(scene?.summary&&blocks.some(b=>{
   if(!b.independent||!b.proposal||b.proposal===b.en)return false
   const old=b.proposal.match(/\b[a-z]+ (?:him|her|it)\b/i)?.[0].toLowerCase()
   return old&&!b.en.toLowerCase().includes(old)&&scene.summary.toLowerCase().includes(old)
 })){
   scene.unverifiedSummary=scene.summary;scene.summary=''
 }
 if(!scene?.cast?.length)return
 // A response to an explicit question or group command contradicts a
 // repeated speaker. Preserve the alternatives without teaching the next page
 // a guessed name. Keep confirmed names intact.
 const dialogue=blocks.filter(b=>b.on&&!b.extra&&b.jp)
 for(const [i,b] of dialogue.entries()){
   const prev=dialogue[i-1]
   if(!prev||!b.speaker||b.speaker!==prev.speaker||!/^(?:はい|いいえ|いや[、!！]|うん[、!！])/.test(b.jp))continue
   const question=/[?？]\s*$/.test(prev.en)&&/(?:か|[?？])[?？。!！]*$/.test(prev.jp)
   const command=/(?:みんな|皆|全員|お前ら|諸君)/.test(prev.jp)&&/(?:くれ|なさい|ください|しろ|せよ)[!！。]*$/.test(prev.jp)
   if(!question&&!command)continue
   for(const line of question?[prev,b]:[b]){
     if(known.has(line.index)||line.corrected)continue
     line.speakerSuggestion=line.speaker;delete line.speaker
     line.flags.push('Conflicting speaker turns')
   }
   if(/\b(?:says|shouts|replies|answers|responds|yells)\b.{0,30}\b(?:yes|no|okay|sure)\b/i.test(scene.summary)){
     scene.unverifiedSummary=scene.summary;scene.summary=''
   }
 }
 const rejected=new Set()
 for(const b of blocks){
   const name=b.speaker
   if(!name||known.has(b.index)||b.corrected||!/^[A-Z][a-z]{2,}(?: [A-Z][a-z]{2,})?$/.test(name))continue
   const ref=new RegExp('(?:\\b(?:on|against|from|defeat|save|kill|rescue|help|ask|tell|find|meet|thank|protect|fight|called)\\s+|^)(?:Mr\\.? |Ms\\.? )?'+name+'(?=\\b)','i')
   if(ref.test(b.en)&&!new RegExp('^'+name+' (?:here|speaking|reporting)\\b','i').test(b.en))rejected.add(name)
 }
 if(!rejected.size)return
 for(const b of blocks){
   if(!rejected.has(b.speaker)||known.has(b.index)||b.corrected)continue
   b.speakerSuggestion=b.speaker;delete b.speaker
   b.flags.push('Speaker name also used for another person')
 }
 scene.uncertainNames=[...rejected]
 scene.cast=scene.cast.filter(([name])=>!rejected.has(name))
 scene.links=scene.links.filter(([a,,b])=>!rejected.has(a)&&!rejected.has(b))
 if([...rejected].some(name=>scene.summary?.includes(name))){
   scene.unverifiedSummary=scene.summary
   scene.summary=''
 }
}

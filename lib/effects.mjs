// A small, editable vocabulary. Ambiguous sound effects remain off until reviewed.
export function effects(blocks,dict,options){
  const words={'ピー':'BEEP','ピッ':'BEEP','ピピッ':'BEEP BEEP','ドキ':'THUMP','ドキッ':'THUMP','ドキドキ':'THUMP THUMP','コンコン':'KNOCK KNOCK','カチッ':'CLICK','ガチャ':'CLACK','ガチャン':'CLANG','ドン':'BOOM','ゴゴゴ':'RUMBLE','バン':'BANG','パチパチ':'CLAP CLAP','ザー':'SHHH','しーん':'SILENCE',...dict};
  for(const b of blocks){
    if(!b.extra||b.corrected)continue;
    const k=b.jp.normalize('NFKC').replace(/[。!\s.]+$/g,'');
    if(Object.hasOwn(words,k)){
      b.en=words[k];b.on=!!options.autoEffects&&!b.truncated&&b.ocrScore>.86&&b.w>=12;
      if(b.on)b.flags.push('Check effect');
    }
  }
}

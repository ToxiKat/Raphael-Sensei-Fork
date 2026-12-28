export function duration(ms){
  if(ms<60000)return Math.max(.1,Math.floor(ms/100)/10)+' sec'
  const minutes=Math.floor(ms/60000),seconds=Math.floor(ms/1000)%60
  const hours=Math.floor(minutes/60),days=Math.floor(hours/24)
  return [days&&days+' d',hours%24&&hours%24+' hr',minutes%60&&minutes%60+' min',!hours&&seconds&&seconds+' sec'].filter(Boolean).join(' ')
}

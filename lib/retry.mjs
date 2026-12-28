export function reviewWithRetry(run){
  const first=run()
  if(first.status!=='failed'||!first.error?.includes('ETIMEDOUT'))return first
  console.warn('Visual review timed out. Retrying once before advancing the story.')
  return {...run(),previousFailure:first.error}
}

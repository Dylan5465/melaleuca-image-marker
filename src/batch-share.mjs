// Files are already rendered before a click; no encoding or awaiting here.
export function supportsFiles(files,nav=globalThis.navigator,secure=globalThis.isSecureContext) {
  if(!secure||!files.length||files.some(file=>!file||file.type!=='image/png')||typeof nav?.canShare!=='function'||typeof nav.share!=='function')return false;
  try{return nav.canShare({files})===true;}catch{return false;}
}

export function planFileBatches(files,limit=10,nav=globalThis.navigator,secure=globalThis.isSecureContext) {
  // Probe the whole selection even when the user prefers smaller batches.
  const wholeSupported=supportsFiles(files,nav,secure);
  if(!files.length)return {groups:[],wholeSupported};
  const size=Math.max(1,Math.min(10,Math.floor(Number(limit)||10)));
  const groups=[];
  for(let offset=0;offset<files.length;) {
    let count=Math.min(size,files.length-offset);
    while(count>0&&!supportsFiles(files.slice(offset,offset+count),nav,secure))count--;
    if(!count)return {groups:[],wholeSupported,unsupported:true};
    groups.push(files.slice(offset,offset+count));offset+=count;
  }
  return {groups,wholeSupported};
}

export function shareFiles(files,nav=globalThis.navigator,secure=globalThis.isSecureContext) {
  if(!supportsFiles(files,nav,secure))return Promise.resolve('unsupported');
  try{return Promise.resolve(nav.share({files})).then(()=> 'handed-off',error=>error?.name==='AbortError'?'cancelled':'failed');}
  catch(error){return Promise.resolve(error?.name==='AbortError'?'cancelled':'failed');}
}

export function readyForBatch(job) {
  return !job.removed&&!job.queued&&job.resultConfirmed===true&&Boolean(job.resultFile)&&job.resultRevision===job.revision;
}

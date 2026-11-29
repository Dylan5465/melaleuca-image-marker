export function supportsFileShare(file,nav=globalThis.navigator,secure=globalThis.isSecureContext) {
  if(!secure||!file||typeof nav?.share!=='function'||typeof nav.canShare!=='function')return false;
  try{return nav.canShare({files:[file]})===true;}catch{return false;}
}

// Invoke synchronously from the click. The PNG File is prepared beforehand.
export function shareImageFile(file,nav=globalThis.navigator,secure=globalThis.isSecureContext) {
  if(!supportsFileShare(file,nav,secure))return Promise.resolve('unsupported');
  try {
    return Promise.resolve(nav.share({files:[file]})).then(()=> 'handed-off',error=>error?.name==='AbortError'?'cancelled':'failed');
  } catch(error) {return Promise.resolve(error?.name==='AbortError'?'cancelled':'failed');}
}

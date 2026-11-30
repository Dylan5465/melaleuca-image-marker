let workerPromise;let workerInstance;let retireOnReady=false;
let engineLanguage='chi_tra';
let reportProgress=()=>{};let cancelActive;
const abortError=()=>new DOMException('辨識已暫停','AbortError');
function getWorker() {
  retireOnReady=false;
  if(!workerPromise) {
    const pending=globalThis.Tesseract.createWorker(['chi_tra'],1,{
      workerPath:new URL('../vendor/tesseract/worker.min.js',import.meta.url).href,
      corePath:new URL('../vendor/core/',import.meta.url).href,
      langPath:new URL('../vendor/lang/',import.meta.url).href,
      workerBlobURL:false,cacheMethod:'none',
      logger:message=>reportProgress({status:message.status,progress:message.progress||0}),
    }).then(worker=>{
      if(retireOnReady){worker.terminate();if(workerPromise===pending)workerPromise=undefined;throw abortError();}
      workerInstance=worker;engineLanguage='chi_tra';return worker;
    }).catch(error=>{if(workerPromise===pending){workerPromise=undefined;workerInstance=undefined;}throw error;});
    workerPromise=pending;
  }
  return workerPromise;
}
export function parametersForMode(mode='layout') {
  const numeric=['number','number-word','single-number'].includes(mode);
  return {tessedit_pageseg_mode:mode==='single-number'?'10':['number-word','digits-word'].includes(mode)?'8':['number','digits-text','name-line'].includes(mode)?'7':mode==='name'?'6':'11',
    tessedit_char_whitelist:numeric?'0123456789.,':'',
    classify_bln_numeric_mode:numeric?'1':'0',
    preserve_interword_spaces:'1',user_defined_dpi:mode==='layout'?'150':'300'};
}
export async function recognizeImage(canvas,onProgress=()=>{},{mode='layout',language=['number','number-word','single-number','digits-text','digits-word'].includes(mode)?'eng':'chi_tra'}={}) {
  reportProgress=onProgress;
  let cancelled=false;let rejectCancellation;let timer;
  const cancellation=new Promise((resolve,reject)=>{rejectCancellation=reject;});
  const cancel=()=>{cancelled=true;rejectCancellation(abortError());};
  cancelActive=cancel;
  const work=(async()=>{
    const worker=await getWorker();if(cancelled)throw abortError();
    // One worker at a time: switching trained data avoids keeping two WASM
    // engines in iPhone memory. Names use chi_tra; numbers use eng separately.
    if(engineLanguage!==language){await worker.reinitialize([language],1);if(cancelled)throw abortError();engineLanguage=language;}
    // Reset whitelist and numeric mode every call: one image's number OCR must
    // never prevent Chinese names from being recognized on the next image.
    await worker.setParameters(parametersForMode(mode));
    if(cancelled)throw abortError();
    return (await worker.recognize(canvas,{}, {text:true,blocks:true})).data;
  })();
  timer=setTimeout(()=>{cancelled=true;rejectCancellation(new Error('辨識逾時，您仍可填入欄位製作圖片。'));stopOCR();},120000);
  try{return await Promise.race([work,cancellation]);}
  finally{clearTimeout(timer);if(cancelActive===cancel)cancelActive=undefined;}
}
export function cancelOCR() {
  cancelActive?.();
  if(workerInstance){workerInstance.terminate();workerInstance=undefined;workerPromise=undefined;}
}
export async function stopOCR() {
  if(workerInstance){const worker=workerInstance;workerInstance=undefined;workerPromise=undefined;await worker.terminate();}
  else retireOnReady=true; // Never block manual composition on an engine download.
}

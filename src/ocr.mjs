let workerPromise;let workerInstance;let retireOnReady=false;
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
      workerInstance=worker;return worker;
    }).catch(error=>{if(workerPromise===pending){workerPromise=undefined;workerInstance=undefined;}throw error;});
    workerPromise=pending;
  }
  return workerPromise;
}
export async function recognizeImage(canvas,onProgress=()=>{}) {
  reportProgress=onProgress;
  let cancelled=false;let rejectCancellation;let timer;
  const cancellation=new Promise((resolve,reject)=>{rejectCancellation=reject;});
  const cancel=()=>{cancelled=true;rejectCancellation(abortError());};
  cancelActive=cancel;
  const work=(async()=>{
    const worker=await getWorker();if(cancelled)throw abortError();
    await worker.setParameters({tessedit_pageseg_mode:'11',preserve_interword_spaces:'1',user_defined_dpi:'150'});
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

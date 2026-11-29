let workerPromise;
let reportProgress=()=>{};
export async function recognizeImage(canvas,onProgress=()=>{}) {
  reportProgress=onProgress;
  if (!workerPromise) {
    workerPromise=globalThis.Tesseract.createWorker(['chi_tra','eng'],1,{
      workerPath:new URL('../vendor/tesseract/worker.min.js',import.meta.url).href,
      corePath:new URL('../vendor/core/',import.meta.url).href,
      langPath:new URL('../vendor/lang/',import.meta.url).href,
      workerBlobURL:false,cacheMethod:'none',
      logger:message=>reportProgress({status:message.status,progress:message.progress||0}),
    }).catch(error=>{workerPromise=undefined;throw error;});
  }
  const worker=await workerPromise;
  await worker.setParameters({tessedit_pageseg_mode:'11',preserve_interword_spaces:'1',user_defined_dpi:'150'});
  const result=await worker.recognize(canvas,{}, {text:true,blocks:true});
  return result.data;
}
export async function stopOCR() {
  const promise=workerPromise;workerPromise=undefined;
  if(promise) {try {await (await promise).terminate();} catch { /* No private error logging. */ }}
}

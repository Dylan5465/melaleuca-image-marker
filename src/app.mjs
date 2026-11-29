import {recognizeImage,cancelOCR,stopOCR} from './ocr.mjs?v=1.0.1';
import {suggestFields,combineReadings,validateFields} from './recognition.mjs?v=1.0.1';
import {renderMarkedImage} from './render.mjs';
import {supportsFileShare,shareImageFile} from './share.mjs';

const picker=document.querySelector('#image-input');const cards=document.querySelector('#cards');
const status=document.querySelector('#global-status');const makeAll=document.querySelector('#make-all');
const recognizeAll=document.querySelector('#recognize-all');
const jobs=[];const renders=[];let running=false;let composing=false;let currentOCR;let nextId=1;
const liveJobs=()=>jobs.filter(job=>!job.removed);
const action=(job,text)=>{if(!job.removed)job.element.querySelector('.action-status').textContent=text;};

export async function loadImage(url) {
  const img=new Image();img.decoding='async';
  const loaded=new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('圖片無法開啟。請改選 PNG 或 JPG。'));});
  img.src=url;await loaded;
  if(!img.naturalWidth||!img.naturalHeight)throw new Error('圖片沒有有效尺寸。');
  return img;
}
picker.addEventListener('change',()=>{
  for(const file of picker.files)addImage(file);
  picker.value='';runQueue();
});
recognizeAll.addEventListener('click',()=>{
  for(const job of liveJobs()){job.done=false;job.manualConfirmed=false;job.element.dataset.ocrState='pending';}
  runQueue();
});
makeAll.addEventListener('click',()=>{
  let queued=0;let missing=0;
  for(const job of liveJobs())if(enqueueRender(job,false))queued++;else missing++;
  status.textContent=queued?`已安排製作 ${queued} 張。${missing?`另有 ${missing} 張欄位需要補上。`:''}`:'仍有欄位未辨識清楚，請先核對留白欄位。';
  if(queued&&currentOCR)cancelOCR();
  runQueue();
});
function addImage(file) {
  if(!file.type.startsWith('image/')){status.textContent='請選擇圖片檔案。';return;}
  const id=nextId++;const element=document.querySelector('#card-template').content.firstElementChild.cloneNode(true);
  const job={id,file,element,url:URL.createObjectURL(file),removed:false,dirtyName:false,dirtyPoints:false,revision:0,boxes:[],done:false,manualConfirmed:false,queued:false};
  jobs.push(job);element.dataset.id=id;element.dataset.ocrState='pending';
  element.querySelector('h2').textContent=`圖片 ${id}`;element.querySelector('.source-thumb').src=job.url;
  const name=element.querySelector('.name-input');const points=element.querySelector('.points-input');
  name.id=`name-${id}`;points.id=`points-${id}`;
  name.addEventListener('input',()=>{job.dirtyName=true;invalidate(job);});
  points.addEventListener('input',()=>{job.dirtyPoints=true;invalidate(job);});
  element.querySelector('.remove').addEventListener('click',()=>{
    job.removed=true;if(currentOCR===job)cancelOCR();
    element.remove();URL.revokeObjectURL(job.url);if(job.resultURL)URL.revokeObjectURL(job.resultURL);
    job.file=null;job.resultBlob=null;job.resultFile=null;element.replaceChildren();updateButtons();
  });
  element.querySelector('.retry').addEventListener('click',()=>{job.done=false;job.manualConfirmed=false;job.element.dataset.ocrState='pending';runQueue();});
  element.querySelector('.make').addEventListener('click',()=>{if(enqueueRender(job,true))runQueue();});
  element.querySelector('.share').addEventListener('click',()=>shareImage(job));
  cards.append(element);updateButtons();
}
function invalidate(job) {
  job.revision++;
  if(job.resultURL)URL.revokeObjectURL(job.resultURL);
  job.resultURL=null;job.resultFile=null;job.resultBlob=null;
  job.element.querySelector('.result-image').removeAttribute('src');job.element.querySelector('.save').removeAttribute('href');
  job.element.querySelector('.result').hidden=true;
}
function enqueueRender(job,interrupt,automatic=false) {
  if(job.removed||job.queued)return false;
  const fields=validateFields(job.element.querySelector('.name-input').value,job.element.querySelector('.points-input').value);
  if(fields.error){action(job,fields.error);return false;}
  job.queued=true;
  if(!automatic){job.manualConfirmed=true;job.done=true;}
  renders.push({job,fields,revision:job.revision,automatic});
  action(job,automatic?'已自動辨識，正在製作成品…':'已收到，正在安排製作，不必等待其他圖片辨識。');
  if(interrupt&&currentOCR)cancelOCR();
  updateButtons();return true;
}
async function runQueue() {
  if(running)return;running=true;updateButtons();
  try {
    while(true) {
      const task=renders.shift();
      if(task){await performRender(task);continue;}
      const job=jobs.find(j=>!j.done&&!j.removed);if(!job)break;
      await processOCR(job);
    }
  } finally {
    await stopOCR();running=false;updateButtons();
    const completed=liveJobs().filter(job=>job.resultFile).length;
    status.textContent=`全部處理完成。已產生 ${completed} 張成品${liveJobs().length-completed?`，另有 ${liveJobs().length-completed} 張需要確認欄位`:''}。`;
    if(renders.length||jobs.some(job=>!job.done&&!job.removed))runQueue();
  }
}
async function processOCR(job) {
  job.done=true;currentOCR=job;job.element.dataset.ocrState='working';
  const el=job.element;const message=el.querySelector('.card-status');const bar=el.querySelector('progress');
  el.querySelector('.retry').hidden=true;
  status.textContent=`正在自動辨識整批：圖片 ${job.id}。辨識明確的圖片會自動製作。`;
  message.textContent='準備繁體中文辨識引擎…首次需要下載本站程式與模型。';
  let canvas;
  try {
    const img=await loadImage(job.url);if(job.removed||job.manualConfirmed)return;
    if(renders.length){job.done=false;el.dataset.ocrState='pending';return;}
    const scale=Math.min(2,Math.max(1,1080/img.naturalWidth),1800/img.naturalWidth,8000/img.naturalHeight,Math.sqrt(8000000/(img.naturalWidth*img.naturalHeight)));
    canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext('2d');if(!ctx)throw new Error('裝置暫時無法辨識圖片。');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const data=await recognizeImage(canvas,progress=>{
      if(job.removed||job.manualConfirmed)return;
      const recognizing=progress.status==='recognizing text';
      message.textContent=recognizing?`自動辨識中 ${Math.round(progress.progress*100)}%`:'準備本機 OCR 引擎與模型…';
      bar.value=recognizing?progress.progress:0;
    });
    if(job.removed||job.manualConfirmed)return;
    let result=suggestFields(data,{width:canvas.width,height:canvas.height,profile:true});
    job.boxes=(data.blocks||[]).flatMap(b=>b.paragraphs?.flatMap(p=>p.lines||[])||[]).filter(line=>line.bbox).map(line=>({x0:line.bbox.x0/scale,x1:line.bbox.x1/scale,y0:line.bbox.y0/scale,y1:line.bbox.y1/scale}));
    if(!result.automatic&&!result.ambiguousName&&!result.ambiguousPoints) {
      const retryScale=Math.min(2,1800/img.naturalWidth,8000/img.naturalHeight,Math.sqrt(8000000/(img.naturalWidth*img.naturalHeight)));
      if(Math.abs(retryScale-scale)>.1) {
        message.textContent='正在放大重讀姓名與點數…';
        canvas.width=Math.max(1,Math.round(img.naturalWidth*retryScale));canvas.height=Math.max(1,Math.round(img.naturalHeight*retryScale));
        ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
        const retry=await recognizeImage(canvas,progress=>{if(!job.removed&&!job.manualConfirmed&&progress.status==='recognizing text')bar.value=progress.progress;});
        if(job.removed||job.manualConfirmed)return;
        result=combineReadings(result,suggestFields(retry,{width:canvas.width,height:canvas.height,profile:true}));
      }
    }
    const name=el.querySelector('.name-input');const points=el.querySelector('.points-input');
    if((!job.dirtyName&&name.value!==result.name)||(!job.dirtyPoints&&points.value!==result.points))invalidate(job);
    if(!job.dirtyName)name.value=result.name;if(!job.dirtyPoints)points.value=result.points;
    el.querySelector('.raw-text').textContent=result.raw||'沒有辨識到文字。';
    message.textContent=result.automatic?'姓名與點數辨識明確，將自動產圖。':'尚有欄位不明確，請核對；不會猜測姓名或點數。';
    bar.value=1;el.dataset.ocrState='done';
    if(result.automatic&&!job.dirtyName&&!job.dirtyPoints)enqueueRender(job,false,true);
  }catch(error) {
    if(job.removed)return;
    if(error?.name==='AbortError') {
      job.done=job.manualConfirmed;
      message.textContent=job.manualConfirmed?'已使用您確認的欄位製作。':'先製作已確認的圖片，稍後自動繼續辨識這張。';
      el.dataset.ocrState=job.manualConfirmed?'manual':'pending';
    }else{
      message.textContent='本張無法完成辨識；其他圖片會繼續。可補上欄位後直接製作。';
      el.querySelector('.raw-text').textContent='本次 OCR 未完成，沒有可確認的辨識結果。';
      el.dataset.ocrState='failed';await stopOCR();
    }
  }finally{
    if(canvas){canvas.width=1;canvas.height=1;}
    currentOCR=null;
    if(!job.removed){if(job.manualConfirmed)el.dataset.ocrState='manual';el.querySelector('.retry').hidden=false;}
  }
}
function updateButtons() {
  const live=liveJobs();document.querySelector('#empty-state').hidden=live.length>0;document.querySelector('#batch-actions').hidden=!live.length;
  makeAll.disabled=composing;recognizeAll.disabled=running||composing;
  recognizeAll.textContent=running?'正在自動處理全部':'重新辨識全部';
  for(const job of live){job.element.querySelector('.make').disabled=composing||job.queued;job.element.querySelector('.retry').disabled=running;}
}
async function performRender({job,fields,revision,automatic}) {
  if(job.removed){job.queued=false;return;}
  composing=true;updateButtons();action(job,'正在本機合成完整圖片…');
  try {
    const img=await loadImage(job.url);if(job.removed)return;
    const result=await renderMarkedImage(img,{...fields,boxes:job.boxes});
    if(job.removed||job.revision!==revision){action(job,'欄位已更新，請再次按製作圖片。');return;}
    if(job.resultURL)URL.revokeObjectURL(job.resultURL);
    job.resultBlob=result.blob;job.resultURL=URL.createObjectURL(result.blob);
    job.resultFile=new File([result.blob],`melaleuca-marked-${job.id}.png`,{type:'image/png'});
    job.element.querySelector('.result-image').src=job.resultURL;
    const save=job.element.querySelector('.save');save.href=job.resultURL;save.download=job.resultFile.name;
    job.element.querySelector('.result').hidden=false;
    const share=job.element.querySelector('.share');share.hidden=false;share.disabled=!supportsFileShare(job.resultFile);
    job.element.querySelector('.save-hint').textContent=share.disabled?'此瀏覽器暫不支援圖片檔分享，請先儲存，再從相簿分享到 LINE。':'點「分享圖片」在系統選單選 LINE。儲存若開啟圖片，可長按或選「儲存影像」。';
    action(job,`${automatic?'已自動製作':'已製作'} ${result.width} × ${result.height} PNG。${result.scaled?'整張等比例縮小，沒有裁切。':'原圖完整保留。'}請核對成品後儲存或分享。`);
  }catch(error){action(job,error.message||'無法製作圖片，請重試。');}
  finally{job.queued=false;composing=false;updateButtons();}
}
async function shareImage(job) {
  if(!job.resultFile||job.removed)return;
  const button=job.element.querySelector('.share');button.disabled=true;
  const result=await shareImageFile(job.resultFile);if(job.removed)return;
  const messages={'handed-off':'圖片已交給系統分享，請在您選擇的 LINE 對話核對是否收到。',cancelled:'已取消分享，成品仍可儲存或再次分享。',unsupported:'不支援圖片檔分享，請先儲存再從相簿分享。',failed:'分享未完成。可重試，或先儲存再分享。'};
  job.element.querySelector('.save-hint').textContent=messages[result];button.disabled=!supportsFileShare(job.resultFile);
}

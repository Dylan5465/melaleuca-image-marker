import {cancelOCR,stopOCR} from './ocr.mjs?v=1.0.2';
import {recognizeProfile} from './profile-ocr.mjs?v=1.0.4';
import {retainFields,validateFields} from './recognition.mjs?v=1.0.4';
import {renderMarkedImage} from './render.mjs?v=1.0.2';
import {supportsFileShare,shareImageFile} from './share.mjs?v=1.0.2';
import {planFileBatches,shareFiles,readyForBatch} from './batch-share.mjs?v=1.0.5';

const picker=document.querySelector('#image-input');const cards=document.querySelector('#cards');
const status=document.querySelector('#global-status');const makeAll=document.querySelector('#make-all');
const recognizeAll=document.querySelector('#recognize-all');
const jobs=[];const renders=[];let running=false;let composing=false;let currentOCR;let nextId=1;
const liveJobs=()=>jobs.filter(job=>!job.removed);
const action=(job,text)=>{if(!job.removed)job.element.querySelector('.action-status').textContent=text;};
const batchSize=document.querySelector('#batch-size');const batchStatus=document.querySelector('#batch-status');
const shareAll=document.querySelector('#share-all');const saveAll=document.querySelector('#save-all');
let batchSession=null;let batchBusy=false;
const selectedJobs=()=>liveJobs().filter(job=>readyForBatch(job)&&job.element.querySelector('.select-result').checked);
const selectionKey=()=>`${batchSize.value}:${selectedJobs().map(job=>`${job.id}/${job.revision}`).join(',')}`;
function resetBatch() {
  if(batchSession)batchStatus.textContent='選取、成品或分批設定已更新。請重新開始，並核對先前已交給系統的圖片，避免重複。';
  batchSession=null;
}
for(const [id,checked] of [['select-all',true],['select-none',false]])document.querySelector(`#${id}`).addEventListener('click',()=>{
  for(const job of liveJobs())job.element.querySelector('.select-result').checked=checked&&readyForBatch(job);
  resetBatch();updateButtons();
});
batchSize.addEventListener('change',()=>{resetBatch();updateButtons();});
shareAll.addEventListener('click',()=>startBatch('share'));
saveAll.addEventListener('click',()=>startBatch('save'));
const viewer=document.querySelector('#image-viewer');const viewerImage=document.querySelector('#viewer-image');
document.querySelector('#close-viewer').addEventListener('click',()=>viewer.close());
viewer.addEventListener('close',()=>viewerImage.removeAttribute('src'));
viewer.addEventListener('click',event=>{if(event.target===viewer)viewer.close();});
function preview(job,original) {
  const url=original?job.url:job.resultURL;if(job.removed||!url)return;
  document.querySelector('#viewer-title').textContent=`圖片 ${job.id} · ${original?'原始圖片':'紅字成品'}`;
  viewerImage.src=url;viewer.showModal();
}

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
  for(const job of liveJobs()){invalidate(job);job.done=false;job.manualConfirmed=false;job.element.dataset.ocrState='pending';}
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
  const job={id,file,element,url:URL.createObjectURL(file),removed:false,dirtyName:false,dirtyPoints:false,revision:0,boxes:[],reading:{},done:false,manualConfirmed:false,queued:false};
  jobs.push(job);element.dataset.id=id;element.dataset.ocrState='pending';
  element.querySelector('.card-title').textContent=`圖片 ${id}`;
  const source=element.querySelector('.source-thumb');source.addEventListener('load',()=>{element.style.setProperty('--image-ratio',`${source.naturalWidth}/${source.naturalHeight}`);});source.src=job.url;
  element.querySelector('.source-zoom').addEventListener('click',()=>preview(job,true));
  element.querySelector('.result').addEventListener('click',()=>preview(job,false));
  element.querySelector('.select-result').addEventListener('change',()=>{resetBatch();updateButtons();});
  const name=element.querySelector('.name-input');const points=element.querySelector('.points-input');
  name.id=`name-${id}`;points.id=`points-${id}`;
  name.addEventListener('input',()=>{job.dirtyName=true;name.removeAttribute('aria-invalid');invalidate(job);});
  points.addEventListener('input',()=>{job.dirtyPoints=true;points.removeAttribute('aria-invalid');invalidate(job);});
  element.querySelector('.remove').addEventListener('click',()=>{
    if(viewer.open&&(viewerImage.src===job.url||viewerImage.src===job.resultURL))viewer.close();
    job.removed=true;if(currentOCR===job)cancelOCR();
    element.remove();URL.revokeObjectURL(job.url);if(job.resultURL)URL.revokeObjectURL(job.resultURL);
    job.file=null;job.resultBlob=null;job.resultFile=null;element.replaceChildren();updateButtons();
  });
  element.querySelector('.retry').addEventListener('click',()=>{invalidate(job);job.done=false;job.manualConfirmed=false;job.element.dataset.ocrState='pending';runQueue();});
  element.querySelector('.make').addEventListener('click',()=>{if(enqueueRender(job,true))runQueue();});
  element.querySelector('.share').addEventListener('click',()=>shareImage(job));
  cards.append(element);updateButtons();
}
function invalidate(job) {
  if(viewer.open&&viewerImage.src===job.resultURL)viewer.close();
  job.revision++;
  if(job.resultURL)URL.revokeObjectURL(job.resultURL);
  job.resultURL=null;job.resultFile=null;job.resultBlob=null;
  job.element.querySelector('.result-image').removeAttribute('src');job.element.querySelector('.save').removeAttribute('href');
  job.element.querySelector('.result').hidden=true;
  job.element.querySelector('.result-placeholder').hidden=false;job.element.querySelector('.output-actions').hidden=true;
  job.element.querySelector('.select-result').checked=false;job.resultConfirmed=false;
  job.element.querySelector('.edit-details').open=true;
  updateButtons();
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
  bar.hidden=false;
  el.querySelector('.retry').hidden=true;
  status.textContent=`正在自動辨識整批：圖片 ${job.id}。辨識明確的圖片會自動製作。`;
  message.textContent='準備繁體中文辨識引擎…首次需要下載本站程式與模型。';
  try {
    const img=await loadImage(job.url);if(job.removed||job.manualConfirmed)return;
    if(renders.length){job.done=false;el.dataset.ocrState='pending';return;}
    const apply=reading=>{
      if(job.removed||job.manualConfirmed)return;
      job.reading=retainFields(job.reading,reading);
      const name=el.querySelector('.name-input');const points=el.querySelector('.points-input');
      const nextName=job.reading.name||name.value,nextPoints=job.reading.points||points.value;
      if((!job.dirtyName&&name.value!==nextName)||(!job.dirtyPoints&&points.value!==nextPoints))invalidate(job);
      if(!job.dirtyName)name.value=nextName;if(!job.dirtyPoints)points.value=nextPoints;
      name.setAttribute('aria-invalid',String(!job.dirtyName&&(!job.reading.name||job.reading.nameConfidence<85||Boolean(job.reading.ambiguousName))));
      points.setAttribute('aria-invalid',String(!job.dirtyPoints&&(!job.reading.points||job.reading.pointsConfidence<85||Boolean(job.reading.ambiguousPoints))));
      if(reading.raw)el.querySelector('.raw-text').textContent=reading.raw;
    };
    await recognizeProfile(img,progress=>{
      if(job.removed||job.manualConfirmed)return;
      const recognizing=progress.status==='recognizing text';
      message.textContent=`${progress.stage}…${recognizing?` ${Math.round(progress.progress*100)}%`:''}`;
      bar.value=recognizing?progress.progress:0;
    },apply,{isCancelled:()=>job.removed||job.manualConfirmed});
    if(job.removed||job.manualConfirmed)return;
    const unclear=[];
    if(!job.reading.name||job.reading.nameConfidence<85||job.reading.ambiguousName)unclear.push(job.reading.name?'姓名候選':'姓名');
    if(!job.reading.points||job.reading.pointsConfidence<85||job.reading.ambiguousPoints)unclear.push('本月訂貨點數');
    const automatic=job.reading.automatic&&!job.dirtyName&&!job.dirtyPoints;
    message.textContent=automatic?'完整姓名與本月訂貨點數辨識明確，將自動產圖。':unclear.length?`請核對${unclear.join('、')}；其他已辨識欄位會保留。`:'已保留您的修改，請製作圖片。';
    bar.value=1;el.dataset.ocrState='done';
    if(automatic)enqueueRender(job,false,true);
  }catch(error) {
    if(job.removed)return;
    if(error?.name==='AbortError') {
      job.done=job.manualConfirmed;
      message.textContent=job.manualConfirmed?'已使用您確認的欄位製作。':'先製作已確認的圖片，稍後自動繼續辨識這張。';
      el.dataset.ocrState=job.manualConfirmed?'manual':'pending';
    }else{
      message.textContent='本張無法完成辨識；其他圖片會繼續。可補上欄位後直接製作。';
      el.querySelector('.raw-text').textContent+='\n本次區域辨識未完成，已辨識的欄位保留。';
      el.dataset.ocrState='failed';await stopOCR();
    }
  }finally{
    currentOCR=null;
    if(!job.removed){if(job.manualConfirmed)el.dataset.ocrState='manual';el.querySelector('.retry').hidden=false;}
  }
}
function updateButtons() {
  const live=liveJobs();document.querySelector('#empty-state').hidden=live.length>0;document.querySelector('#batch-actions').hidden=!live.length;
  makeAll.disabled=composing;recognizeAll.disabled=running||composing;
  recognizeAll.textContent=running?'正在自動處理全部':'重新辨識全部';
  const completed=live.filter(readyForBatch);
  for(const job of live){
    job.element.querySelector('.make').disabled=composing||job.queued;job.element.querySelector('.retry').disabled=running;
    job.element.querySelector('.select-result').disabled=!readyForBatch(job);
    if(job.resultFile)job.element.querySelector('.share').disabled=batchBusy||!supportsFileShare(job.resultFile);
  }
  document.querySelector('#upload-count').textContent=live.length;
  document.querySelector('#complete-count').textContent=completed.length;
  document.querySelector('#review-count').textContent=live.filter(job=>!readyForBatch(job)&&job.done&&!job.queued&&['done','manual','failed'].includes(job.element.dataset.ocrState)).length;
  const selected=selectedJobs();document.querySelector('#selected-count').textContent=`已選 ${selected.length} 張`;
  if(batchSession&&batchSession.key!==selectionKey())resetBatch();
  const plan=planFileBatches(selected.map(job=>job.resultFile),batchSize.value);
  shareAll.disabled=saveAll.disabled=batchBusy||!selected.length||plan.unsupported===true;
  for(const [button,mode,verb] of [[shareAll,'share','分享'],[saveAll,'save','儲存']]){
    const current=batchSession?.mode===mode?batchSession:null;
    button.textContent=batchBusy?'系統選單處理中…':current&&current.index<current.groups.length?`${verb}下一批（${current.groups[current.index].length} 張）`:`${current?'重新':''}${verb}${selected.length===completed.length?'全部':'選取'}（${selected.length} 張）`;
  }
  document.querySelector('#batch-hint').textContent=plan.unsupported?'此瀏覽器不支援這批 PNG 檔案分享或批次儲存。請減少勾選圖片，或使用每張圖片的「儲存圖片」。':`預計 ${plan.groups.length} 批，每批最多 ${batchSize.value} 張。每批須點擊一次；若 LINE 無法接收，改選每批 5 張或 1 張。儲存請在系統選單選「儲存影像／儲存至檔案」。`;
  if(!running&&!composing)status.textContent=live.length?`目前 ${live.length} 張圖片，已產生 ${completed.length} 張成品，${document.querySelector('#review-count').textContent} 張待修正。`:'選圖後自動辨識整批並產圖。只有不明確的欄位需要確認。';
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
    job.resultRevision=revision;job.resultConfirmed=automatic||job.manualConfirmed;
    job.element.querySelector('.result-image').src=job.resultURL;
    const save=job.element.querySelector('.save');save.href=job.resultURL;save.download=job.resultFile.name;
    job.element.querySelector('.result').hidden=false;
    job.element.querySelector('.result-placeholder').hidden=true;job.element.querySelector('.output-actions').hidden=false;
    job.element.querySelector('.select-result').checked=true;
    job.element.querySelector('.edit-details').open=false;job.element.querySelector('.raw-details').open=false;
    job.element.querySelector('progress').hidden=true;
    const share=job.element.querySelector('.share');share.hidden=false;share.disabled=!supportsFileShare(job.resultFile);
    job.element.querySelector('.save-hint').textContent=share.disabled?'此瀏覽器暫不支援圖片檔分享，請先儲存，再從相簿分享到 LINE。':'點「分享圖片」在系統選單選 LINE。儲存若開啟圖片，可長按或選「儲存影像」。';
    action(job,`${automatic?'已自動製作':'已製作'} ${result.width} × ${result.height} PNG。${result.scaled?'整張等比例縮小，沒有裁切。':'原圖完整保留。'}請核對成品後儲存或分享。`);
  }catch(error){action(job,error.message||'無法製作圖片，請重試。');}
  finally{job.queued=false;composing=false;updateButtons();}
}
async function shareImage(job) {
  if(!readyForBatch(job)||batchBusy)return;
  const button=job.element.querySelector('.share');button.disabled=true;
  const result=await shareImageFile(job.resultFile);if(job.removed)return;
  const messages={'handed-off':'圖片已交給系統分享，請在您選擇的 LINE 對話核對是否收到。',cancelled:'已取消分享，成品仍可儲存或再次分享。',unsupported:'不支援圖片檔分享，請先儲存再從相簿分享。',failed:'分享未完成。可重試，或先儲存再分享。'};
  job.element.querySelector('.save-hint').textContent=messages[result];button.disabled=!supportsFileShare(job.resultFile);
}

function startBatch(mode) {
  if(batchBusy)return;
  const selected=selectedJobs();if(!selected.length)return;
  const key=selectionKey();
  if(!batchSession||batchSession.mode!==mode||batchSession.key!==key||batchSession.index>=batchSession.groups.length){
    const plan=planFileBatches(selected.map(job=>job.resultFile),batchSize.value);
    if(plan.unsupported){batchStatus.textContent='不支援這批圖片檔案。請減少勾選張數，或逐張儲存。';return;}
    batchSession={...plan,key,mode,index:0,total:selected.length};
  }
  const session=batchSession;const group=session.groups[session.index];
  // Keep the actual share call in this user click, with the prebuilt PNG Files.
  batchBusy=true;updateButtons();
  const pending=shareFiles(group);
  pending.then(result=>{
    batchBusy=false;
    if(batchSession!==session){batchStatus.textContent='選取或成品已變更。本批可能已交給系統，請核對後重新選取。';updateButtons();return;}
    if(result==='handed-off'){
      session.index++;
      const count=session.groups.slice(0,session.index).reduce((n,files)=>n+files.length,0);
      batchStatus.textContent=`已將第 ${session.index}/${session.groups.length} 批交給系統（共 ${count}/${session.total} 張）。${session.index<session.groups.length?'請點下一批繼續。':''}${mode==='save'?'請在系統選單選擇儲存位置並核對；工具無法確認已儲存。':'請在 LINE 對話核對收圖；交給系統不代表全部傳送成功。'}`;
    }else{
      batchStatus.textContent=result==='cancelled'?'已取消本批，沒有標記成已交給系統。可重試本批。':'本批分享未完成，沒有標記成功。請改選每批 5 張或 1 張，或逐張儲存。';
    }
    updateButtons();
  });
}

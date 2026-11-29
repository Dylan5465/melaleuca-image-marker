import {recognizeImage,stopOCR} from './ocr.mjs';
import {suggestFields,validateFields} from './recognition.mjs';
import {renderMarkedImage} from './render.mjs';
import {supportsFileShare,shareImageFile} from './share.mjs';

const picker=document.querySelector('#image-input');
const cards=document.querySelector('#cards');
const status=document.querySelector('#global-status');
const jobs=[];let running=false;let composing=false;let nextId=1;

export async function loadImage(url) {
  const img=new Image();img.decoding='async';img.src=url;
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('圖片無法開啟。請改選 PNG 或 JPG；HEIC 支援依瀏覽器而定。'));});
  if(!img.naturalWidth||!img.naturalHeight) throw new Error('圖片沒有有效尺寸。');
  return img;
}

picker.addEventListener('change',()=>{
  for(const file of picker.files) addImage(file);
  picker.value='';
  runQueue();
});

function addImage(file) {
  if(!file.type.startsWith('image/')) {status.textContent='請選擇圖片檔案。';return;}
  const id=nextId++;
  const element=document.querySelector('#card-template').content.firstElementChild.cloneNode(true);
  const job={id,file,element,url:URL.createObjectURL(file),removed:false,dirtyName:false,dirtyPoints:false,revision:0,boxes:[]};
  jobs.push(job);element.dataset.id=id;
  element.querySelector('h2').textContent=`圖片 ${id}`;
  element.querySelector('.source-thumb').src=job.url;
  const name=element.querySelector('.name-input');const points=element.querySelector('.points-input');
  name.id=`name-${id}`;points.id=`points-${id}`;
  name.addEventListener('input',()=>{job.dirtyName=true;invalidate(job);});
  points.addEventListener('input',()=>{job.dirtyPoints=true;invalidate(job);});
  element.querySelector('.remove').addEventListener('click',()=>{
    job.removed=true;element.remove();URL.revokeObjectURL(job.url);if(job.resultURL)URL.revokeObjectURL(job.resultURL);
    job.file=null;job.resultBlob=null;job.resultFile=null;element.replaceChildren();
    document.querySelector('#empty-state').hidden=jobs.some(j=>!j.removed);
  });
  element.querySelector('.retry').addEventListener('click',()=>{job.done=false;runQueue();});
  element.querySelector('.make').addEventListener('click',()=>makeImage(job));
  element.querySelector('.share').addEventListener('click',()=>shareImage(job));
  cards.append(element);document.querySelector('#empty-state').hidden=true;
}

function invalidate(job) {
  job.revision++;
  if(job.resultURL)URL.revokeObjectURL(job.resultURL);
  job.resultURL=null;job.resultFile=null;job.resultBlob=null;
  job.element.querySelector('.result-image').removeAttribute('src');
  job.element.querySelector('.save').removeAttribute('href');
  job.element.querySelector('.result').hidden=true;
}

async function runQueue() {
  if(running)return;running=true;
  updateMakeButtons();
  try {
    for(const job of jobs) {
      if(job.done||job.removed)continue;
      job.done=true;
      const el=job.element;const message=el.querySelector('.card-status');const bar=el.querySelector('progress');
      el.querySelector('.retry').hidden=true;
      status.textContent=`正在本機辨識圖片 ${job.id}，請保持這個分頁開啟。`;
      message.textContent='準備繁體中文辨識引擎…首次開啟需要下載程式與模型。';
      let canvas;
      try {
        const img=await loadImage(job.url);if(job.removed)continue;
        const scale=Math.min(1,1800/img.naturalWidth,8000/img.naturalHeight,Math.sqrt(8000000/(img.naturalWidth*img.naturalHeight)));
        canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
        const ctx=canvas.getContext('2d');if(!ctx)throw new Error('此裝置暫時無法處理圖片，請重新整理後重試。');
        ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
        const data=await recognizeImage(canvas,progress=>{
          if(job.removed)return;
          const recognizing=progress.status==='recognizing text';
          message.textContent=recognizing?`本機辨識中 ${Math.round(progress.progress*100)}%`:'準備本機 OCR 引擎與語言模型…';
          bar.value=recognizing?progress.progress:0;
        });
        if(job.removed)continue;
        const result=suggestFields(data);
        job.boxes=(data.blocks||[]).flatMap(b=>b.paragraphs?.flatMap(p=>p.lines||[])||[]).filter(line=>line.bbox).map(line=>({x0:line.bbox.x0/scale,x1:line.bbox.x1/scale,y0:line.bbox.y0/scale,y1:line.bbox.y1/scale}));
        invalidate(job);
        if(!job.dirtyName)el.querySelector('.name-input').value=result.name;
        if(!job.dirtyPoints)el.querySelector('.points-input').value=result.points;
        el.querySelector('.raw-text').textContent=result.raw||'沒有辨識到文字。';
        message.textContent=result.name&&result.points?'已找到姓名與本月點數，請核對後製作。':'辨識完成；未能確定的欄位已留白，請手動確認或補上。';
        bar.value=1;
      } catch {
        if(job.removed)continue;
        message.textContent='無法完成辨識。可直接手動填寫姓名與本月點數，或重試辨識。';
        el.querySelector('.raw-text').textContent='本次 OCR 未完成，沒有可確認的辨識結果。';
        await stopOCR();
      } finally {
        if(canvas){canvas.width=1;canvas.height=1;}
        if(!job.removed)el.querySelector('.retry').hidden=false;
      }
    }
  } finally {
    await stopOCR();running=false;updateMakeButtons();
    status.textContent='辨識已完成。請逐張核對姓名與本月點數；圖片只留在這個分頁。';
    if(jobs.some(job=>!job.done&&!job.removed))runQueue();
  }
}

function updateMakeButtons() {
  for(const job of jobs)if(!job.removed)job.element.querySelector('.make').disabled=running||composing;
}

async function makeImage(job) {
  if(composing||job.removed)return;
  const el=job.element;const message=el.querySelector('.card-status');
  const fields=validateFields(el.querySelector('.name-input').value,el.querySelector('.points-input').value);
  if(fields.error){message.textContent=fields.error;return;}
  const revision=job.revision;
  composing=true;updateMakeButtons();message.textContent='正在手機內合成完整圖片…';
  try {
    const img=await loadImage(job.url);
    if(job.removed)return;
    const result=await renderMarkedImage(img,{...fields,boxes:job.boxes});
    if(job.removed||job.revision!==revision){if(!job.removed)message.textContent='欄位已更新，請再次按製作圖片。';return;}
    if(job.resultURL)URL.revokeObjectURL(job.resultURL);
    job.resultBlob=result.blob;job.resultURL=URL.createObjectURL(result.blob);
    job.resultFile=new File([result.blob],`melaleuca-marked-${job.id}.png`,{type:'image/png'});
    el.querySelector('.result-image').src=job.resultURL;
    const save=el.querySelector('.save');save.href=job.resultURL;save.download=`melaleuca-marked-${job.id}.png`;
    el.querySelector('.result').hidden=false;
    const share=el.querySelector('.share');share.hidden=false;share.disabled=!supportsFileShare(job.resultFile);
    el.querySelector('.save-hint').textContent=share.disabled?'此瀏覽器暫不支援圖片檔分享，請先儲存圖片，再從相簿分享到 LINE。':'點「分享圖片」後在系統選單選 LINE。儲存若開啟圖片，可長按或從系統分享選單選「儲存影像」。';
    message.textContent=`已製作 ${result.width} × ${result.height} PNG。${result.scaled?'超大圖片已等比例縮小，整張內容完整保留。':'原圖尺寸與內容完整保留。'}請預覽紅字位置後儲存。`;
  } catch(error) {if(!job.removed)message.textContent=error.message||'無法製作圖片，請重試。';}
  finally {composing=false;updateMakeButtons();}
}

async function shareImage(job) {
  if(!job.resultFile||job.removed)return;
  const button=job.element.querySelector('.share');button.disabled=true;
  const result=await shareImageFile(job.resultFile);
  if(job.removed)return;
  const messages={
    'handed-off':'圖片已交給系統分享。是否已送達，請在您選擇的 LINE 對話核對。',
    cancelled:'已取消分享，成品仍可儲存或再次分享。',
    unsupported:'此瀏覽器不支援圖片檔分享，請先儲存圖片，再從相簿分享到 LINE。',
    failed:'這次分享未完成。可重試，或先儲存圖片再從相簿分享。',
  };
  job.element.querySelector('.save-hint').textContent=messages[result];
  button.disabled=!supportsFileShare(job.resultFile);
}

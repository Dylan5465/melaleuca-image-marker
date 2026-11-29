import {recognizeImage,stopOCR} from './ocr.mjs';
import {suggestFields} from './recognition.mjs';

const picker=document.querySelector('#image-input');
const cards=document.querySelector('#cards');
const status=document.querySelector('#global-status');
const jobs=[];let running=false;let nextId=1;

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
  const job={id,file,element,url:URL.createObjectURL(file),removed:false,dirtyName:false,dirtyPoints:false};
  jobs.push(job);element.dataset.id=id;
  element.querySelector('h2').textContent=`圖片 ${id}`;
  element.querySelector('.source-thumb').src=job.url;
  const name=element.querySelector('.name-input');const points=element.querySelector('.points-input');
  name.id=`name-${id}`;points.id=`points-${id}`;
  name.addEventListener('input',()=>{job.dirtyName=true;invalidate(job);});
  points.addEventListener('input',()=>{job.dirtyPoints=true;invalidate(job);});
  element.querySelector('.remove').addEventListener('click',()=>{
    job.removed=true;element.remove();URL.revokeObjectURL(job.url);if(job.resultURL)URL.revokeObjectURL(job.resultURL);
    document.querySelector('#empty-state').hidden=jobs.some(j=>!j.removed);
  });
  element.querySelector('.retry').addEventListener('click',()=>{job.done=false;runQueue();});
  element.querySelector('.make').addEventListener('click',()=>makeImage(job));
  cards.append(element);document.querySelector('#empty-state').hidden=true;
}

function invalidate(job) {
  if(job.resultURL)URL.revokeObjectURL(job.resultURL);
  job.resultURL=null;job.resultFile=null;
  job.element.querySelector('.result').hidden=true;
}

async function runQueue() {
  if(running)return;running=true;
  try {
    for(const job of jobs) {
      if(job.done||job.removed)continue;
      job.done=true;
      const el=job.element;const message=el.querySelector('.card-status');const bar=el.querySelector('progress');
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
        if(!job.removed){el.querySelector('.retry').hidden=false;el.querySelector('.make').disabled=false;}
      }
    }
  } finally {running=false;status.textContent='辨識已完成。請逐張核對姓名與本月點數；圖片只留在這個分頁。';}
}

async function makeImage(job) {
  job.element.querySelector('.card-status').textContent='圖片合成功能正在準備。';
}

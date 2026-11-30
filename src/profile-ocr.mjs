import {recognizeImage} from './ocr.mjs?v=1.0.2';
import {ocrLines,readNameRegion,readNumberRegion,resolveNumberReadings,suggestFields,resolveNameReadings} from './recognition.mjs?v=1.0.3';
import {findAnchors,accountPointsSearch,numberBelowLabel,detectAvatar,profileNameRegions,isolateBlackNameInk,cropImage,remapData} from './regions.mjs?v=1.0.3';

// Full-page OCR locates anchors only. Name and monthly points are read from
// independent enlarged crops; digits are never taken from a general page scan.
export async function recognizeProfile(img,onProgress=()=>{},onPartial=()=>{},{isCancelled=()=>false}={}) {
  const width=img.naturalWidth,height=img.naturalHeight;const canvases=new Set();const raw=[];
  const result={name:'',points:'',nameConfidence:0,pointsConfidence:0,ambiguousName:false,ambiguousPoints:false};
  const check=()=>{if(isCancelled())throw new DOMException('已暫停辨識','AbortError');};
  const emit=()=>{check();const reading={...result,automatic:Boolean(result.name&&result.points&&result.nameConfidence>=85&&result.pointsConfidence>=85&&!result.ambiguousName&&!result.ambiguousPoints),raw:raw.join('\n\n')};onPartial(reading);return reading;};
  async function read(canvas,stage,mode='layout') {
    check();onProgress({stage,status:'preparing',progress:0});
    const data=await recognizeImage(canvas,p=>onProgress({...p,stage}),{mode});check();
    raw.push(`── ${stage} ──\n${String(data.text??'')}`);return data;
  }
  async function crop(rect,stage,mode,{scale=3,grayscale=false,native=false}={}) {
    const region=cropImage(img,rect,{scale,grayscale,native});canvases.add(region.canvas);
    try{return {data:await read(region.canvas,stage,mode),transform:region};}
    finally{region.canvas.width=1;region.canvas.height=1;canvases.delete(region.canvas);}
  }
  function layoutRegion(data,rect) {
    const lines=ocrLines(data).filter(line=>line.bbox&&line.bbox.x0>=rect.x0&&line.bbox.x1<=rect.x1&&line.bbox.y0>=rect.y0&&line.bbox.y1<=rect.y1);
    return {text:lines.map(line=>line.text).join('\n'),blocks:[{paragraphs:[{lines}]}]};
  }
  try {
    const scale=Math.min(1,1080/width,6500/height,Math.sqrt(5000000/(width*height)));
    const layout=document.createElement('canvas');canvases.add(layout);layout.width=Math.max(1,Math.round(width*scale));layout.height=Math.max(1,Math.round(height*scale));
    const ctx=layout.getContext('2d');if(!ctx)throw new Error('無法讀取圖片版面。');ctx.fillStyle='#fff';ctx.fillRect(0,0,layout.width,layout.height);ctx.drawImage(img,0,0,layout.width,layout.height);
    const data=remapData(await read(layout,'定位頭像、綠色身分標籤與黑色姓名'),scale);
    let anchors=findAnchors(data,width,height);
    const avatarCanvas=document.createElement('canvas');canvases.add(avatarCanvas);
    const avatarScale=Math.min(1,480/width);avatarCanvas.width=Math.round(width*avatarScale);
    avatarCanvas.height=Math.max(1,Math.round(Math.min(height,anchors.account?.y0??width*1.55)*avatarScale));
    const avatarCtx=avatarCanvas.getContext('2d',{willReadFrequently:true});
    let avatar=null;let nameRegions={rects:[],rows:1};
    if(avatarCtx){avatarCtx.drawImage(img,0,0,width,avatarCanvas.height/avatarScale,0,0,avatarCanvas.width,avatarCanvas.height);
      const pixels=avatarCtx.getImageData(0,0,avatarCanvas.width,avatarCanvas.height);
      const detected=detectAvatar(pixels,avatarCanvas.height);
      if(detected)avatar={x0:detected.x0/avatarScale,y0:detected.y0/avatarScale,x1:detected.x1/avatarScale,y1:detected.y1/avatarScale};
      nameRegions=profileNameRegions(pixels,anchors,avatar);}
    avatarCanvas.width=1;avatarCanvas.height=1;canvases.delete(avatarCanvas);
    // A label's lower edge and black row geometry choose the crop. A green
    // title is never a name, even if its OCR confidence is 100.
    if(nameRegions.rects.length) {
      try {
        let selected={name:'',nameConfidence:0,ambiguousName:false};
        for(const nameRect of nameRegions.rects){
          const baselineData=layoutRegion(data,nameRect),baseline=readNameRegion(baselineData),attempts=[];
          const mode=nameRegions.rows>1?'name':'name-line';
          for(const zoom of [1,2]){
            const {data:nameData}=await crop(nameRect,`身分標籤下方黑色姓名 ×${zoom}`,mode,{scale:zoom,native:zoom===1});
            const named=readNameRegion(nameData),explicit=suggestFields(nameData);
            if(explicit.name===named.name)named.nameConfidence=Math.max(named.nameConfidence,explicit.nameConfidence);
            attempts.push(named);
          }
          let resolved=resolveNameReadings(attempts,baseline);
          if(!resolved.name||resolved.ambiguousName){
            const rowHeight=Math.max(0,...ocrLines(baselineData).filter(line=>line.bbox).map(line=>line.bbox.y1-line.bbox.y0));
            if(rowHeight>0){
              const region=cropImage(img,nameRect,{scale:2});canvases.add(region.canvas);
              const ink=isolateBlackNameInk(region.canvas);canvases.add(ink);
              for(const targetHeight of [48,32]){
                const normalized=document.createElement('canvas');canvases.add(normalized);const ratio=Math.min(1,targetHeight/(rowHeight*region.scale));
                normalized.width=Math.max(1,Math.round(ink.width*ratio));normalized.height=Math.max(1,Math.round(ink.height*ratio));
                const nc=normalized.getContext('2d');if(!nc)throw new Error('姓名區域無法正規化。');nc.drawImage(ink,0,0,normalized.width,normalized.height);
                attempts.push(readNameRegion(await read(normalized,`黑色姓名隔離與字高校正 ${targetHeight}`,mode)));resolved=resolveNameReadings(attempts,baseline);
                normalized.width=normalized.height=1;canvases.delete(normalized);
                if(resolved.name&&!resolved.ambiguousName&&resolved.nameConfidence>=85)break;
              }
              region.canvas.width=region.canvas.height=ink.width=ink.height=1;canvases.delete(region.canvas);canvases.delete(ink);
            }
          }
          selected=resolved;
          if(resolved.name&&!resolved.ambiguousName&&resolved.nameConfidence>=85)break;
        }
        Object.assign(result,selected);emit();
      }catch(error){if(error.name==='AbortError')throw error;raw.push('黑色姓名區域未完成，保留其他已辨識欄位。');emit();}
    }else{raw.push('未找到身分標籤下方可靠的黑色姓名列；只保留姓名欄供人工修正。');emit();}

    // Search the upper-right account block if the small full-page label was
    // unreadable. This pass confirms the monthly label before number-only OCR.
    if(!anchors.monthly.length) {
      const search=accountPointsSearch(anchors);
      if(search){try{const {data:labelData,transform}=await crop(search,'帳戶資訊右上方欄位','layout',{scale:2});
        const local=findAnchors(remapData(labelData,transform.scale,transform.offset),width,height);
        anchors={...anchors,monthly:local.monthly,lines:[...anchors.lines,...local.lines]};
      }catch(error){if(error.name==='AbortError')throw error;raw.push('本月訂貨點數標題未讀清楚。');}}
    }
    if(anchors.monthly.length===1) {
      // Local search and layout may contain the same number; de-duplicate by
      // physical box, not by numeric value (two real values remain ambiguous).
      const lines=anchors.lines.filter((line,i,all)=>!all.slice(0,i).some(a=>Math.abs(a.bbox.x0-line.bbox.x0)+Math.abs(a.bbox.y0-line.bbox.y0)<8));
      const located=numberBelowLabel(anchors.monthly[0],lines,width,height);
      if(located.rect&&!located.ambiguous) {
        try {
          const {data:plain}=await crop(located.rect,'本月訂貨點數數字區域','digits-text',{scale:3,grayscale:true});
          const first=readNumberRegion(plain);
          const baseline=readNumberRegion(layoutRegion(data,located.rect));
          const {data:digits}=await crop(located.rect,'本月訂貨點數專用數字 OCR','number',{scale:4,grayscale:true});
          const readings=[first,baseline,readNumberRegion(digits)];
          let resolved=resolveNumberReadings(readings,String(plain.text??''));
          if(!resolved.points||resolved.ambiguousPoints)for(const zoom of [2,3]){
            const {data:word}=await crop(located.rect,`數字區域獨立重讀 ×${zoom}`,'number-word',{scale:zoom,grayscale:true});
            readings.push(readNumberRegion(word));resolved=resolveNumberReadings(readings,String(plain.text??''));
            if(resolved.points&&!resolved.ambiguousPoints)break;
          }
          if(!resolved.points||resolved.ambiguousPoints){
            const {data:unrestricted}=await crop(located.rect,'數字區域未限制字元複核','digits-word',{scale:2,grayscale:true});
            readings.push(readNumberRegion(unrestricted));resolved=resolveNumberReadings(readings,String(plain.text??''));
          }
          // The unrestricted crop guards against dates, amounts, tasks or other
          // text being stripped down into a plausible number by a whitelist.
          Object.assign(result,resolved);emit();
        }catch(error){if(error.name==='AbortError')throw error;raw.push('點數區域未完成，姓名辨識結果保留。');emit();}
      }else{result.ambiguousPoints=true;raw.push('點數標題下方有多個數字候選，需人工核對。');emit();}
    }else{result.ambiguousPoints=anchors.monthly.length>1;raw.push('未可靠定位唯一的本月訂貨點數欄位，沒有採用其他任務、金額或日期。');emit();}
    return emit();
  }finally{for(const canvas of canvases){canvas.width=1;canvas.height=1;}}
}

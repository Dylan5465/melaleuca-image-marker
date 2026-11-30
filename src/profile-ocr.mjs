import {recognizeImage} from './ocr.mjs?v=1.0.2';
import {ocrLines,readNameRegion,readNumberRegion,resolveNumberReadings,suggestFields,resolveNameReadings} from './recognition.mjs?v=1.0.4';
import {findAnchors,accountPointsSearch,numberBelowLabel,detectAvatar,profileNameRegions,isolateBlackNameInk,trimNameWhitespace,cropImage,remapData} from './regions.mjs?v=1.0.4';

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
  async function crop(rect,stage,mode,{scale=3,grayscale=false,native=false,nameTrim=false}={}) {
    const region=cropImage(img,rect,{scale,grayscale,native});canvases.add(region.canvas);
    const trimmed=nameTrim?trimNameWhitespace(region.canvas):{canvas:region.canvas,offset:{x0:0,y0:0},ink:null};
    const working=trimmed.canvas;canvases.add(working);
    const offset={x0:region.offset.x0+trimmed.offset.x0/region.scale,y0:region.offset.y0+trimmed.offset.y0/region.scale};
    const info={sourceRect:rect,scale:region.scale,ocrSize:[working.width,working.height],inkRect:trimmed.ink&&{
      x0:region.offset.x0+trimmed.ink.x0/region.scale,y0:region.offset.y0+trimmed.ink.y0/region.scale,
      x1:region.offset.x0+trimmed.ink.x1/region.scale,y1:region.offset.y0+trimmed.ink.y1/region.scale}};
    try{return {data:await read(working,stage,mode),transform:{...region,offset},info};}
    finally{for(const c of new Set([region.canvas,working])){c.width=1;c.height=1;canvases.delete(c);}}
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
    avatarCanvas.height=Math.max(1,Math.round(Math.min(height,Math.max(height*.38,anchors.account?.y0??width*1.55))*avatarScale));
    const avatarCtx=avatarCanvas.getContext('2d',{willReadFrequently:true});
    let namePixels=null;let avatarTried=false;
    let nameRegions={rects:[],candidates:[],rows:1,diagnostics:[]};
    if(avatarCtx){avatarCtx.drawImage(img,0,0,width,avatarCanvas.height/avatarScale,0,0,avatarCanvas.width,avatarCanvas.height);
      namePixels=avatarCtx.getImageData(0,0,avatarCanvas.width,avatarCanvas.height);
      // Fixed layout / white-black geometry works before and without an avatar.
      nameRegions=profileNameRegions(namePixels,anchors,null);}
    avatarCanvas.width=1;avatarCanvas.height=1;canvases.delete(avatarCanvas);
    const plans=[...(nameRegions.candidates||[])];
    const appendAvatarFallback=()=>{
      if(avatarTried||!namePixels)return;avatarTried=true;
      const detected=detectAvatar(namePixels,namePixels.height);
      const avatar=detected&&{x0:detected.x0/avatarScale,y0:detected.y0/avatarScale,x1:detected.x1/avatarScale,y1:detected.y1/avatarScale};
      const extra=profileNameRegions(namePixels,anchors,avatar);
      raw.push(`姓名定位備援 ${JSON.stringify({strategy:'expanded_avatar',avatar,diagnostics:extra.diagnostics})}`);
      for(const plan of extra.candidates||[])if(plans.length<6&&!plans.some(p=>JSON.stringify(p.rect)===JSON.stringify(plan.rect)))plans.push(plan);
    };
    raw.push(`姓名定位 ${JSON.stringify(nameRegions.diagnostics)}`);
    if(!plans.length)appendAvatarFallback();
    if(plans.length) {
      let selected={name:'',nameConfidence:0,ambiguousName:false};let selectedRect;
      try {
        const compact=text=>String(text||'').replace(/\s/g,'');
        const sameRow=(a,b)=>Math.abs((a.y0+a.y1-b.y0-b.y1)/2)<Math.max(a.y1-a.y0,b.y1-b.y0)*.75;
        for(let index=0;index<plans.length;index++){
          const plan=plans[index],nameRect=plan.rect;
          const baselineData=layoutRegion(data,nameRect),baseline=readNameRegion(baselineData),attempts=[];
          const mode=plan.rows>1?'name':'name-line';
          raw.push(`姓名原頁候選 ${JSON.stringify({strategy:plan.evidence,rect:nameRect,candidate:baseline.name,confidence:baseline.nameConfidence,reason:baseline.reason||'candidate'})}`);
          for(const zoom of [1,2]){
            const {data:nameData,info}=await crop(nameRect,`姓名區域 ×${zoom}`,mode,{scale:zoom,native:zoom===1,nameTrim:true});
            const named=readNameRegion(nameData),explicit=suggestFields(nameData);
            if(explicit.name===named.name)named.nameConfidence=Math.max(named.nameConfidence,explicit.nameConfidence);
            attempts.push(named);
            if(!selected.name&&named.name&&named.nameConfidence>=50&&!named.ambiguousName){selected={...named,ambiguousName:true,reason:'pending_confirmation'};selectedRect=nameRect;}
            raw.push(`姓名 OCR 候選 ${JSON.stringify({...info,strategy:plan.evidence,mode,candidate:named.name,confidence:named.nameConfidence,ocrConfidence:nameData.confidence,reason:named.reason||'candidate'})}`);
          }
          let resolved=resolveNameReadings(attempts,baseline);
          if(!resolved.name||resolved.ambiguousName){
            const rowHeight=Math.max(0,...ocrLines(baselineData).filter(line=>line.bbox).map(line=>line.bbox.y1-line.bbox.y0));
            if(rowHeight>0){
              const region=cropImage(img,nameRect,{scale:2});canvases.add(region.canvas);
              const trimmed=trimNameWhitespace(region.canvas);canvases.add(trimmed.canvas);
              const ink=isolateBlackNameInk(trimmed.canvas);canvases.add(ink);
              for(const targetHeight of [48,32]){
                const normalized=document.createElement('canvas');canvases.add(normalized);const ratio=Math.min(1,targetHeight/(rowHeight*region.scale));
                normalized.width=Math.max(1,Math.round(ink.width*ratio));normalized.height=Math.max(1,Math.round(ink.height*ratio));
                const nc=normalized.getContext('2d');if(!nc)throw new Error('姓名區域無法正規化。');nc.drawImage(ink,0,0,normalized.width,normalized.height);
                const named=readNameRegion(await read(normalized,`黑色姓名字高校正 ${targetHeight}`,mode));attempts.push(named);resolved=resolveNameReadings(attempts,baseline);
                raw.push(`姓名校正候選 ${JSON.stringify({strategy:plan.evidence,rect:nameRect,targetHeight,candidate:named.name,confidence:named.nameConfidence,reason:resolved.reason})}`);
                normalized.width=normalized.height=1;canvases.delete(normalized);
                if(resolved.name&&!resolved.ambiguousName&&resolved.nameConfidence>=85)break;
              }
              for(const c of new Set([region.canvas,trimmed.canvas,ink])){c.width=c.height=1;canvases.delete(c);}
            }
          }
          raw.push(`姓名判定 ${JSON.stringify({strategy:plan.evidence,rect:nameRect,candidate:resolved.name,confidence:resolved.nameConfidence,accepted:!resolved.ambiguousName&&resolved.nameConfidence>=85,reason:resolved.reason})}`);
          if(resolved.name){
            if(selected.name&&compact(selected.name)!==compact(resolved.name)&&!sameRow(selectedRect,nameRect))selected={...selected,ambiguousName:true,reason:'conflicting_locations'};
            else if(!selected.name||!resolved.ambiguousName||resolved.nameConfidence>=selected.nameConfidence){selected=resolved;selectedRect=nameRect;}
          }
          if(selected.name&&!selected.ambiguousName&&selected.nameConfidence>=85)break;
          if(index===plans.length-1)appendAvatarFallback();
        }
        raw.push(`姓名最終結果 ${JSON.stringify({candidate:selected.name,confidence:selected.nameConfidence,accepted:!selected.ambiguousName&&selected.nameConfidence>=85,reason:selected.reason||'no_candidate',rect:selectedRect})}`);
        Object.assign(result,selected);emit();
      }catch(error){if(error.name==='AbortError')throw error;Object.assign(result,selected);raw.push('姓名區域未完成，已讀出的候選及其他欄位保留。');emit();}
    }else{raw.push('未找到可靠的姓名區域，姓名欄供人工修正。');emit();}
    namePixels=null;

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

import {ocrLines,monthlyLabel,normalizePoints,isPlausibleName,isIdentityLabel,isInterfaceLabel} from './recognition.mjs?v=1.0.4';
const key=text=>String(text).normalize('NFKC').replace(/\s/g,'').replaceAll('：',':');
const union=boxes=>({x0:Math.min(...boxes.map(b=>b.x0)),y0:Math.min(...boxes.map(b=>b.y0)),x1:Math.max(...boxes.map(b=>b.x1)),y1:Math.max(...boxes.map(b=>b.y1))});
export function boundRect(box,width,height,pad=0) {
  const x0=Math.max(0,Math.floor(box.x0-pad)),y0=Math.max(0,Math.floor(box.y0-pad));
  const x1=Math.min(width,Math.ceil(box.x1+pad)),y1=Math.min(height,Math.ceil(box.y1+pad));
  return x1>x0&&y1>y0?{x0,y0,x1,y1}:null;
}
function spanBox(line,pattern) {
  const words=(line.words||[]).filter(word=>word.bbox);
  const text=words.length?words.map(word=>key(word.text)).join(''):key(line.text);
  const match=text.match(pattern);if(!match||!line.bbox)return null;
  if(!words.length)return line.bbox;
  let offset=0;const covered=[];
  for(const word of words){const end=offset+key(word.text).length;if(end>match.index&&offset<match.index+match[0].length)covered.push(word.bbox);offset=end;}
  return covered.length?union(covered):line.bbox;
}
export function findAnchors(data,width,height) {
  const lines=ocrLines(data).filter(line=>line.bbox);
  const monthly=[];const accounts=[];const names=[];
  for(let i=0;i<lines.length;i++) {
    const line=lines[i];if(line.confidence<50)continue;
    const pointBox=spanBox(line,monthlyLabel);if(pointBox)monthly.push(pointBox);
    const account=spanBox(line,/帳戶資訊/u);if(account)accounts.push(account);
    if(/^(?:會員|顧客|客戶)?姓名:?/.test(key(line.text)))names.push(line.bbox);
    // Labels may wrap on narrow iPhones. Join only vertically adjacent pieces
    // in the same column, never arbitrary text elsewhere in the screenshot.
    if(!pointBox&&i+1<lines.length){const next=lines[i+1];const a=line.bbox,b=next.bbox;
      if(b.y0>=a.y0&&b.y0-a.y1<Math.max(a.y1-a.y0,b.y1-b.y0)*1.5&&
        Math.max(a.x0,b.x0)<Math.min(a.x1,b.x1)&&monthlyLabel.test(key(line.text)+key(next.text)))monthly.push(union([a,b]));
    }
  }
  const unique=boxes=>boxes.filter((b,i)=>!boxes.slice(0,i).some(a=>Math.abs(a.x0-b.x0)+Math.abs(a.y0-b.y0)<4));
  return {lines,monthly:unique(monthly),account:accounts.length===1?accounts[0]:null,names:unique(names),width,height};
}
export function accountPointsSearch(anchors) {
  const {account,width,height}=anchors;if(!account)return null;
  return boundRect({x0:width*.4,y0:account.y0-width*.10,x1:width*.98,y1:account.y1+width*.38},width,height);
}
export function numberBelowLabel(label,lines,width,height) {
  const lh=Math.max(8,label.y1-label.y0),center=(label.x0+label.x1)/2;
  const below=lines.filter(line=>line.bbox&&normalizePoints(line.text)!==null&&
    line.bbox.y0>=label.y1-lh*.15&&line.bbox.y0<label.y1+Math.max(lh*4,width*.18)&&
    Math.abs((line.bbox.x0+line.bbox.x1)/2-center)<Math.max((label.x1-label.x0)*.6,width*.075));
  if(below.length>1)return {rect:null,ambiguous:true};
  if(below.length===1)return {rect:boundRect(below[0].bbox,width,height,Math.max(5,lh*.3)),ambiguous:false};
  return {rect:boundRect({x0:Math.max(width*.4,label.x0-width*.025),x1:Math.min(width*.99,label.x1+width*.025),
    y0:label.y1+lh*.10,y1:label.y1+Math.max(lh*3.2,width*.13)},width,height),ambiguous:false};
}

// Detect a circular profile image against a uniform surround. This is a local
// pixel heuristic, not facial recognition. Uncertain circles are not accepted.
export function detectAvatar({data,width,height},accountTop=height*.65) {
  const minR=Math.max(10,Math.round(width*.04)),maxR=Math.round(width*.30);
  const yLimit=Math.min(height,accountTop,width*1.55);const step=Math.max(4,Math.round(width/110));
  const samples=32;const angles=Array.from({length:samples},(_,i)=>[Math.cos(i*Math.PI*2/samples),Math.sin(i*Math.PI*2/samples)]);
  const color=(x,y)=>{const i=(Math.round(y)*width+Math.round(x))*4;return [data[i],data[i+1],data[i+2]];};
  const candidates=[];
  for(let r=minR;r<=maxR;r+=step)for(let y=Math.ceil(r*1.12)+step;y+r*1.12<yLimit;y+=step)for(let x=Math.ceil(r*1.12)+step;x+r*1.12<width;x+=step) {
    let total=0,contrastCount=0;const outside=[];
    for(const [dx,dy] of angles){const a=color(x+dx*r*.88,y+dy*r*.88),b=color(x+dx*r*1.12,y+dy*r*1.12);
      const delta=a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/3;total+=delta;if(delta>22)contrastCount++;outside.push((b[0]+b[1]+b[2])/3);}
    if(contrastCount<samples*.72)continue;
    const mean=outside.reduce((a,b)=>a+b,0)/samples;
    const variance=outside.reduce((sum,v)=>sum+(v-mean)**2,0)/samples;
    const score=total/samples-Math.sqrt(variance)*1.8;
    if(score>30)candidates.push({x,y,r,score});
  }
  candidates.sort((a,b)=>b.score-a.score);
  if(!candidates.length)return null;
  const best=candidates[0];
  const rival=candidates.find(c=>Math.hypot(c.x-best.x,c.y-best.y)>best.r*1.5);
  if(rival&&rival.score>best.score*.85)return null;
  return {x0:best.x-best.r,y0:best.y-best.r,x1:best.x+best.r,y1:best.y+best.r};
}
export function nameUnderAvatar(avatar,width,height,account) {
  if(!avatar)return null;
  return boundRect({x0:width*.02,x1:width*.98,
    y0:avatar.y1+width*.008,y1:Math.min(account?.y0??height,avatar.y1+width*.20)},width,height);
}
export function prominentNameRegion(anchors) {
  const {lines,width,height,account}=anchors;
  // This is location evidence, not an OCR acceptance threshold. A weak page
  // reading may still locate text for a fresh, higher-quality region OCR.
  const candidates=lines.filter(line=>isPlausibleName(line.text)&&
    line.bbox.y0>height*.12&&line.bbox.y1<Math.min(account?.y0??height,height*.55)&&
    Math.abs((line.bbox.x0+line.bbox.x1)/2-width/2)<width*.24&&line.bbox.y1-line.bbox.y0>=width*.025);
  if(!candidates.length)return null;
  const score=line=>(line.bbox.y1-line.bbox.y0)-Math.abs((line.bbox.y0+line.bbox.y1)/2-height*.305)/height*width*.5;
  candidates.sort((a,b)=>score(b)-score(a));
  const first=candidates[0],h=first.bbox.y1-first.bbox.y0;
  const group=candidates.filter(line=>Math.abs((line.bbox.y1-line.bbox.y0)-h)<h*.35&&
    (line===first||Math.min(Math.abs(line.bbox.y0-first.bbox.y1),Math.abs(first.bbox.y0-line.bbox.y1))<h*.8));
  if(group.length>2)return null;
  const b=union(group.map(line=>line.bbox));
  return boundRect({x0:width*.02,x1:width*.98,y0:b.y0-h*.35,y1:Math.min(account?.y0??height,b.y1+h*.7)},width,height);
}
export const isGreenLabelPixel=(r,g,b)=>g>=75&&g-r>18&&g-Math.max(r,b)>Math.max(18,g*.25);
const isBlackPixel=(r,g,b)=>Math.max(r,g,b)<150&&Math.max(r,g,b)-Math.min(r,g,b)<65&&!isGreenLabelPixel(r,g,b);
function colorBands(pixels,predicate,top,bottom,joinGap) {
  const {data,width,height}=pixels;const bands=[];let band;
  const gap=joinGap??Math.max(1,Math.round(width*.005));
  for(let y=Math.max(0,Math.floor(top));y<Math.min(height,Math.ceil(bottom));y++) {
    let count=0,left=width,right=-1;
    for(let x=0;x<width;x++){const i=(y*width+x)*4;if(predicate(data[i],data[i+1],data[i+2])){count++;left=Math.min(left,x);right=Math.max(right,x);}}
    if(count<Math.max(2,width*.004))continue;
    if(!band||y-band.y1>gap){band={x0:left,y0:y,x1:right+1,y1:y+1,ink:count};bands.push(band);}
    else{band.x0=Math.min(band.x0,left);band.x1=Math.max(band.x1,right+1);band.y1=y+1;band.ink+=count;}
  }
  return bands;
}
// Coordinates are located on an analysis copy, then projected back to the
// original image. OCR never reads the UI preview/thumbnail.
function anchoredProfileNameRegions(pixels,anchors,avatar=null) {
  const {width,height}=pixels,factor=anchors.width/width;
  const small=b=>b&&({x0:b.x0/factor,y0:b.y0/factor,x1:b.x1/factor,y1:b.y1/factor});
  const lines=anchors.lines.map(line=>({...line,bbox:small(line.bbox)}));
  const circle=small(avatar),account=small(anchors.account),limit=Math.min(height,account?.y0??height);
  const center=circle?(circle.x0+circle.x1)/2:width/2;
  const roleLines=lines.filter(line=>isIdentityLabel(line.text)&&line.bbox.y1<limit&&(!circle||line.bbox.y0>=circle.y1-width*.02));
  const green=colorBands(pixels,isGreenLabelPixel,circle?.y1??0,limit).filter(b=>{
    const h=b.y1-b.y0,w=b.x1-b.x0;
    const role=roleLines.some(line=>line.bbox.y0<b.y1+3&&line.bbox.y1>b.y0-3);
    if(lines.some(line=>isInterfaceLabel(line.text)&&!isIdentityLabel(line.text)&&line.bbox.y0<b.y1+3&&line.bbox.y1>b.y0-3))return false;
    return h>=width*.01&&h<=width*.10&&w>=width*(role ? .035 : .08)&&w<=width*.75&&w/h>=(role?1.5:3)&&Math.abs((b.x0+b.x1)/2-center)<width*.24;
  });
  green.sort((a,b)=>{
    const near=box=>roleLines.some(line=>line.bbox.y0<box.y1+3&&line.bbox.y1>box.y0-3)?0:1;
    return near(a)-near(b)||a.y0-b.y0;
  });
  const badge=green[0]||roleLines[0]?.bbox;
  let top=badge?badge.y1+Math.max(1,width*.003):circle?circle.y1+width*.006:0;
  let bottom=Math.min(limit,top+width*.24);
  if(!badge&&!circle){
    let fallback;
    if(anchors.names.length===1)fallback=anchors.names[0];else fallback=prominentNameRegion(anchors);
    if(!fallback)return {rects:[],badge:null,evidence:'missing'};
    const box=small(fallback);top=Math.max(0,box.y0-width*.01);bottom=Math.min(limit,box.y1+width*.035);
  }
  const nonName=line=>isInterfaceLabel(line.text)||/^\d+(?:[.,]\d+)?$/.test(key(line.text))||/^(?:任務|(?:已)?解鎖徽章|聯絡方式|連結至聯絡人)(?:\s|[:：\d]|$)/u.test(line.text);
  const black=colorBands(pixels,isBlackPixel,top,bottom,Math.ceil(width*.012)).filter(b=>{
    const h=b.y1-b.y0,w=b.x1-b.x0;
    if(h<Math.max(width*.02,badge?(badge.y1-badge.y0)*.72:0)||w<width*.07||Math.abs((b.x0+b.x1)/2-width/2)>width*.24)return false;
    return !lines.some(line=>nonName(line)&&line.bbox.y0<b.y1&&line.bbox.y1>b.y0);
  });
  if(!black.length)return {rects:[],badge:badge&&{...badge},evidence:badge?'badge-no-black-name':'missing-black-name'};
  const chosen=[black[0]];
  for(const next of black.slice(1)){
    const last=chosen.at(-1),h=last.y1-last.y0;
    if(next.y0-last.y1>h*.8||Math.abs((next.y1-next.y0)-h)>h*.35)break;
    chosen.push(next);
  }
  const first=chosen[0],last=chosen.at(-1),pad=Math.max(2,(first.y1-first.y0)*.18);
  const stop=lines.filter(line=>nonName(line)&&line.bbox.y0>=last.y1).reduce((min,line)=>Math.min(min,line.bbox.y0),bottom);
  const rect=boundRect({x0:0,y0:(first.y0-pad)*factor,x1:anchors.width,y1:Math.min(last.y1+pad,stop)*factor},anchors.width,anchors.height);
  // The alternate is still below the same label and above task/contact rows.
  // It recovers glyphs at a tight crop edge, not a different UI text block.
  const expanded=rect&&boundRect({...rect,y0:Math.max(top*factor,rect.y0-pad*factor),y1:Math.min(stop*factor,rect.y1+pad*factor)},anchors.width,anchors.height);
  const rects=[rect,expanded].filter(Boolean).filter((r,i,all)=>!all.slice(0,i).some(a=>a.y0===r.y0&&a.y1===r.y1));
  return {rects,rows:chosen.length,badge:badge&&{...badge},evidence:badge?'badge-bottom+black-row':'avatar-or-explicit+black-row'};
}
function nonNameLine(line) {
  return isInterfaceLabel(line.text)||/^\d+(?:[.,]\d+)?$/.test(key(line.text))||/^(?:任務|(?:已)?解鎖徽章|聯絡方式|連結至聯絡人)(?:\s|[:：\d]|$)/u.test(line.text);
}
// A member's centered name may exist without a badge or a detectable avatar.
// Ratios locate the layout only; pixels/geometry choose text, never an answer.
export function fixedProfileNameRegions(pixels,anchors) {
  const {data,width,height}=pixels,factor=anchors.width/width;
  const top=anchors.height*.25/factor,bottom=Math.min(height,anchors.height*.36/factor);
  const search={x0:0,y0:top*factor,x1:anchors.width,y1:bottom*factor};
  const lines=anchors.lines.map(line=>({...line,bbox:{x0:line.bbox.x0/factor,y0:line.bbox.y0/factor,x1:line.bbox.x1/factor,y1:line.bbox.y1/factor}}));
  const rejected=[];
  const bands=colorBands(pixels,isBlackPixel,top,bottom,Math.ceil(width*.012)).filter(b=>{
    const h=b.y1-b.y0,w=b.x1-b.x0;let reason;
    if(b.y0<=top+1||b.y1>=bottom-1)reason='clipped_search_edge';
    else if(h<width*.02||h>width*.15||w<width*.07||w>width*.94)reason='not_name_typography';
    else if(Math.abs((b.x0+b.x1)/2-width/2)>width*.15)reason='not_centered';
    else if(lines.some(line=>nonNameLine(line)&&line.bbox.y0<b.y1&&line.bbox.y1>b.y0))reason='interface_or_numeric_row';
    let white=0,total=0;
    const margin=Math.max(3,Math.round(h*.4));
    for(let y=b.y0;y<b.y1;y++)for(const range of [[b.x0-margin*2,b.x0-margin],[b.x1+margin,b.x1+margin*2]])for(let x=Math.max(0,Math.floor(range[0]));x<Math.min(width,Math.ceil(range[1]));x++){
      const i=(y*width+x)*4,r=data[i],g=data[i+1],blue=data[i+2];total++;
      if(Math.min(r,g,blue)>220&&Math.max(r,g,blue)-Math.min(r,g,blue)<25)white++;
    }
    if(!reason&&(!total||white/total<.75))reason='not_white_background';
    if(reason){rejected.push({rect:{x0:b.x0*factor,y0:b.y0*factor,x1:b.x1*factor,y1:b.y1*factor},reason});return false;}
    return true;
  });
  bands.sort((a,b)=>Math.abs((a.y0+a.y1)/2-(top+bottom)/2)-Math.abs((b.y0+b.y1)/2-(top+bottom)/2));
  const candidates=[];
  for(const seed of bands){
    const rows=bands.filter(b=>Math.abs((b.y1-b.y0)-(seed.y1-seed.y0))<(seed.y1-seed.y0)*.4&&
      (b===seed||Math.min(Math.abs(b.y0-seed.y1),Math.abs(seed.y0-b.y1))<(seed.y1-seed.y0)*.8)).sort((a,b)=>a.y0-b.y0);
    const b=union(rows),pad=Math.max(4,(seed.y1-seed.y0)*.3);
    const rect=boundRect({x0:(b.x0-pad)*factor,y0:(b.y0-pad)*factor,x1:(b.x1+pad)*factor,y1:(b.y1+pad)*factor},anchors.width,anchors.height);
    if(rect&&!candidates.some(c=>c.rect.x0===rect.x0&&c.rect.y0===rect.y0&&c.rect.x1===rect.x1&&c.rect.y1===rect.y1))candidates.push({rect,rows:rows.length,evidence:'fixed-25-36-white-black-centered'});
  }
  return {candidates,diagnostic:{strategy:'fixed_profile_band',search,candidateCount:candidates.length,rejected}};
}
export function profileNameRegions(pixels,anchors,avatar=null) {
  const fixed=fixedProfileNameRegions(pixels,anchors),anchored=anchoredProfileNameRegions(pixels,anchors,avatar);
  const candidates=[...fixed.candidates,...anchored.rects.map(rect=>({rect,rows:anchored.rows||1,evidence:anchored.evidence}))]
    .filter((c,i,all)=>!all.slice(0,i).some(a=>JSON.stringify(a.rect)===JSON.stringify(c.rect)));
  return {rects:candidates.map(c=>c.rect),candidates,rows:candidates[0]?.rows||1,badge:anchored.badge,evidence:candidates[0]?.evidence||'missing',
    diagnostics:[fixed.diagnostic,{strategy:'badge_avatar_or_prominent',candidateCount:anchored.rects.length,evidence:anchored.evidence}]};
}
// Remove only exterior whitespace from a name crop. All black components,
// both names, and the original spaces between them stay in the same image.
export function trimNameWhitespace(canvas) {
  const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw new Error('姓名裁切無法讀取。');
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);let left=canvas.width,top=canvas.height,right=-1,bottom=-1;
  for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){const i=(y*canvas.width+x)*4;if(isBlackPixel(pixels.data[i],pixels.data[i+1],pixels.data[i+2])){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}}
  if(right<left)return {canvas,offset:{x0:0,y0:0},ink:null};
  const border=12,result=document.createElement('canvas');result.width=right-left+1+border*2;result.height=bottom-top+1+border*2;
  const out=result.getContext('2d');if(!out)throw new Error('姓名空白無法整理。');out.fillStyle='#fff';out.fillRect(0,0,result.width,result.height);
  out.drawImage(canvas,left,top,right-left+1,bottom-top+1,border,border,right-left+1,bottom-top+1);
  return {canvas:result,offset:{x0:left-border,y0:top-border},ink:{x0:left,y0:top,x1:right+1,y1:bottom+1}};
}
export function isolateBlackNameInk(canvas) {
  const copy=document.createElement('canvas');copy.width=canvas.width;copy.height=canvas.height;
  const ctx=copy.getContext('2d',{willReadFrequently:true});if(!ctx)throw new Error('姓名區域無法分離文字。');ctx.drawImage(canvas,0,0);
  const pixels=ctx.getImageData(0,0,copy.width,copy.height);
  for(let i=0;i<pixels.data.length;i+=4){const [r,g,b]=pixels.data.subarray(i,i+3);
    const value=isBlackPixel(r,g,b)?(r+g+b)/3:255;pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=value;pixels.data[i+3]=255;}
  ctx.putImageData(pixels,0,0);return copy;
}
export function cropImage(img,rect,{scale=3,grayscale=false,native=false}={}) {
  const w=rect.x1-rect.x0,h=rect.y1-rect.y0;
  const factor=Math.min(scale,4,8192/w,8192/h,Math.sqrt(6000000/(w*h)));
  if(factor<(native?1:2))throw new Error('辨識區域過大，請人工核對這個欄位。');
  const padding=24;let canvas=document.createElement('canvas');
  canvas.width=Math.ceil(w*factor)+padding*2;canvas.height=Math.ceil(h*factor)+padding*2;
  const ctx=canvas.getContext('2d',{willReadFrequently:grayscale});if(!ctx)throw new Error('無法建立區域辨識圖片。');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  ctx.drawImage(img,rect.x0,rect.y0,w,h,padding,padding,w*factor,h*factor);
  const offset={x0:rect.x0-padding/factor,y0:rect.y0-padding/factor};
  if(grayscale){const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
    let left=canvas.width,top=canvas.height,right=-1,bottom=-1;
    for(let i=0;i<pixels.data.length;i+=4){const g=pixels.data[i]*.2126+pixels.data[i+1]*.7152+pixels.data[i+2]*.0722;
      const value=Math.max(0,Math.min(255,(g-128)*1.6+128));pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=value;
      if(value<224){const x=(i/4)%canvas.width,y=Math.floor(i/4/canvas.width);left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}}
    ctx.putImageData(pixels,0,0);
    // Excess white around a single digit can make Tesseract report an empty
    // page. Trim only the exterior blank margin; include ALL ink, decimal dots
    // and any unexpected text, which the unrestricted OCR guard will reject.
    if(right>=left&&bottom>=top){
      const border=12,trimmed=document.createElement('canvas');trimmed.width=right-left+1+border*2;trimmed.height=bottom-top+1+border*2;
      const tc=trimmed.getContext('2d');if(!tc)throw new Error('無法整理數字區域。');tc.fillStyle='#fff';tc.fillRect(0,0,trimmed.width,trimmed.height);
      tc.drawImage(canvas,left,top,right-left+1,bottom-top+1,border,border,right-left+1,bottom-top+1);
      offset.x0+=(left-border)/factor;offset.y0+=(top-border)/factor;canvas.width=canvas.height=1;canvas=trimmed;
    }
  }
  return {canvas,scale:factor,offset};
}
export function remapData(data,scale,offset={x0:0,y0:0}) {
  const box=b=>b&&({x0:b.x0/scale+offset.x0,y0:b.y0/scale+offset.y0,x1:b.x1/scale+offset.x0,y1:b.y1/scale+offset.y0});
  return {...data,blocks:data.blocks?.map(b=>({...b,bbox:box(b.bbox),paragraphs:b.paragraphs?.map(p=>({...p,bbox:box(p.bbox),lines:p.lines?.map(l=>({...l,bbox:box(l.bbox),words:l.words?.map(w=>({...w,bbox:box(w.bbox)}))}))}))}))};
}

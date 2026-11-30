// Conservative candidates. Clear single-member matches can render automatically;
// ambiguous or unreadable fields stay empty for confirmation.
export const monthlyLabel=/(?:本月份|當月份|本月|當月)(?:購買|購物|訂貨|訂購|訂單|消費|個人)?(?:總)?(?:點數|點)/u;
const identityLabels=new Set(['獨立事業代表','優惠顧客','產品推廣','總監','資深總監','高級總監','執行總監','企業總監','資深企業總監']);
const interfaceLabels=new Set([...identityLabels,'聯絡方式','連結至聯絡人','個人帳戶','基本資料','帳戶資訊','聯絡資料',
  '姓名','名稱','會員姓名','顧客姓名','會員','顧客','會員編號','顧客編號','點數','本月點數','本月訂貨點數',
  '電話','手機','性別','購物','訂購','訂貨','消費','日期','總計','合計','任務','解鎖徽章','已解鎖徽章','任務及解鎖徽章',
  '美樂家','選單','首頁','返回','搜尋','我的親推會員']);
const labelKey=text=>String(text??'').normalize('NFKC').replace(/\s/g,'').replace(/[:：]$/u,'');
const rankLabel=/^(?:(?:[一二三四五六七八九十\d]+星|資深|高級|執行|企業|資深企業|銅|銀|金|白金|鑽石))?(?:總監|經理)$/u;
export const isIdentityLabel=text=>identityLabels.has(labelKey(text))||rankLabel.test(labelKey(text));
export const isInterfaceLabel=text=>interfaceLabels.has(labelKey(text))||isIdentityLabel(text);
export function isPlausibleName(text) {
  const value=String(text).trim();
  const embeddedLabel=[...interfaceLabels].some(label=>label.length>=4&&labelKey(value).includes(label));
  return value.length<=40&&/^[\p{L}\p{M}·・\p{Zs}]{2,40}$/u.test(value)&&
    (value.match(/\p{L}/gu)||[]).length>=2&&
    !embeddedLabel&&!isInterfaceLabel(value)&&!value.split(/\s+/u).some(isInterfaceLabel);
}
export function ocrLines(data) {
  const lines=data.blocks?.flatMap(b=>b.paragraphs?.flatMap(p=>p.lines||[])||[])||[];
  return (lines.length?lines:String(data.text??'').split(/\r?\n/).map(text=>({text,confidence:data.confidence??0})))
    .map(line=>({...line,text:String(line.text).trim(),confidence:line.confidence??data.confidence??0})).filter(line=>line.text);
}
export function readNameRegion(data) {
  const lines=ocrLines(data);
  const values=lines.map(line=>({...line,text:line.text.replace(/^(?:姓\s*名|名\s*稱)\s*[:：]?\s*/u,'')})).filter(line=>!isInterfaceLabel(line.text));
  // A crop is one profile's complete name, including a second name. No surname
  // lists, character replacement, whitespace collapsing or partial-name picks.
  if(!values.length||values.length>2||values.some(line=>!isPlausibleName(line.text)))return {name:'',nameConfidence:0,ambiguousName:values.length>0,
    reason:!values.length?(lines.length?'interface_only':'no_text'):values.length>2?'too_many_lines':'invalid_name_text'};
  if(values.length===2&&values.every(line=>line.bbox)) {
    const [a,b]=values.map(line=>line.bbox);const unit=Math.max(a.y1-a.y0,b.y1-b.y0);
    if(b.y0-a.y1>unit*.8||Math.abs((a.x0+a.x1-b.x0-b.x1)/2)>Math.max(a.x1-a.x0,b.x1-b.x0)*.6)return {name:'',nameConfidence:0,ambiguousName:true,reason:'separate_text_blocks'};
  }
  return {name:values.map(line=>line.text).join(' '),nameConfidence:Math.min(...values.map(line=>line.confidence)),ambiguousName:false};
}
export function resolveNameReadings(readings,baseline={}) {
  const compact=value=>String(value??'').replace(/\s/g,'');
  const possible=readings.filter(r=>isPlausibleName(r.name)&&r.nameConfidence>=50&&!r.ambiguousName);
  if(!possible.length&&isPlausibleName(baseline.name)&&baseline.nameConfidence>=50&&!baseline.ambiguousName)possible.push({...baseline,source:'page_candidate_for_review'});
  const best=[...possible].sort((a,b)=>b.nameConfidence-a.nameConfidence)[0];
  const review=reason=>({name:best?.name||'',nameConfidence:best?.nameConfidence||0,ambiguousName:Boolean(best),reason,
    candidates:possible.map(r=>({name:r.name,confidence:r.nameConfidence}))});
  const groups=new Map();
  for(const reading of readings){if(!isPlausibleName(reading.name)||reading.nameConfidence<70||reading.ambiguousName)continue;
    const k=compact(reading.name),group=groups.get(k)||[];group.push(reading);groups.set(k,group);}
  const strong=[...groups].filter(([,g])=>g.some(r=>r.nameConfidence>=85));
  if(strong.length>1)return {...review('conflicting_readings'),ambiguousName:true};
  const candidates=[...groups].filter(([k,g])=>{
    const matches=isPlausibleName(baseline.name)&&compact(baseline.name)===k&&baseline.nameConfidence>=85&&!baseline.ambiguousName;
    return (g.length>=2&&g.some(r=>r.nameConfidence>=85))||matches;
  });
  if(candidates.length!==1||strong.some(([k])=>k!==candidates[0]?.[0]))return review(!possible.length?'no_valid_candidate':Math.max(...possible.map(r=>r.nameConfidence))<85?'low_confidence':'insufficient_agreement');
  const [k,group]=candidates[0];
  // Select an actual crop reading. Never synthesize text or collapse spaces;
  // prefer a reading that retained the separation of a dual name.
  const chosen=group.find(r=>/\p{Zs}/u.test(r.name))||group[0];
  const matches=compact(baseline.name)===k&&!baseline.ambiguousName;
  return {name:chosen.name,nameConfidence:Math.max(...group.map(r=>r.nameConfidence),matches?baseline.nameConfidence||0:0),ambiguousName:false,reason:'confirmed',
    candidates:possible.map(r=>({name:r.name,confidence:r.nameConfidence})),baselineConfidence:matches?baseline.nameConfidence||0:0};
}
export function readNumberRegion(data) {
  const lines=ocrLines(data);
  if(lines.length!==1)return {points:'',pointsConfidence:0,ambiguousPoints:lines.length>1};
  if(/\d[\p{Zs}\t]+\d/u.test(lines[0].text))return {points:'',pointsConfidence:0,ambiguousPoints:true};
  const points=normalizePoints(lines[0].text);
  return {points:points??'',pointsConfidence:points===null?0:lines[0].confidence,ambiguousPoints:points===null};
}
export function resolveNumberReadings(readings,unrestrictedText='') {
  const noise=String(unrestrictedText).replace(/點數|點/gu,'');
  const forbidden=/\p{Script=Han}|[a-z]{2,}|[$＄¥￥€£/%\-]|\d[\p{Zs}\t]+\d|\d\s*\n\s*\d/iu.test(noise);
  if(forbidden)return {points:'',pointsConfidence:0,ambiguousPoints:true};
  const groups=new Map();
  for(const reading of readings){if(reading.points&&reading.pointsConfidence>=70){const group=groups.get(reading.points)||[];group.push(reading.pointsConfidence);groups.set(reading.points,group);}}
  if(groups.size!==1)return {points:'',pointsConfidence:0,ambiguousPoints:groups.size>1};
  const [[points,scores]]=groups;
  return {points,pointsConfidence:Math.max(...scores),ambiguousPoints:scores.length<2||Math.max(...scores)<85};
}
export function normalizePoints(value) {
  let text=String(value??'').normalize('NFKC').replace(/\s/g,'').replace(/(?:點數|點)$/u,'');
  if (!/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/.test(text)) return null;
  text=text.replaceAll(',','');
  const number=Number(text);
  if (!Number.isFinite(number)||number<0||number>100000000) return null;
  return text.replace(/^0+(?=\d)/,'').replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'');
}

export function validateFields(name,points) {
  if (/[\r\n\x00-\x1f<>]/.test(String(name??''))) return {error:'請填入單行姓名，不包含特殊控制字元。'};
  const clean=String(name??'').trim();
  if (!clean||clean.length>40||/[\r\n\x00-\x1f<>]/.test(clean)) return {error:'請填入正確姓名（最多 40 字）。'};
  if(isInterfaceLabel(clean))return {error:'這是身分或介面標籤，請核對下方的完整姓名。'};
  const normalized=normalizePoints(points);
  if (normalized===null) return {error:'請填入有效的本月點數，例如 35、35.5 或 0。'};
  return {name:clean,points:normalized};
}

export function suggestFields(data,{width=0,height=0,profile=false}={}) {
  const raw=String(data.text??'');
  const lines=data.blocks?.flatMap(b=>b.paragraphs?.flatMap(p=>p.lines||[])||[])||[];
  const source=(lines.length?lines:raw.split(/\r?\n/).map(text=>({text,confidence:data.confidence??0})))
    .map(line=>({...line,text:String(line.text).trim(),key:String(line.text).normalize('NFKC').replace(/\s/g,'').replaceAll('：',':'),confidence:line.confidence??data.confidence??0})).filter(line=>line.text);
  const names=new Map();const monthly=new Map();const generic=new Map();
  // Punctuation/label confidence must not dilute a clearly recognized value.
  // Use only OCR words overlapping that value; never increase missing scores.
  const valueConfidence=(line,value)=>{
    if(!line.words?.length)return line.confidence;
    const compact=text=>String(text).normalize('NFKC').replace(/\s/g,'').replaceAll('：',':');
    const joined=line.words.map(word=>compact(word.text)).join('');
    const start=joined.indexOf(compact(value));value=compact(value);if(start<0)return line.confidence;
    let offset=0,total=0,weight=0;
    for(const word of line.words){const length=compact(word.text).length;
      const overlap=Math.max(0,Math.min(offset+length,start+value.length)-Math.max(offset,start));
      total+=overlap*(word.confidence??line.confidence);weight+=overlap;offset+=length;
    }
    return weight?total/weight:line.confidence;
  };
  const add=(map,value,line)=>{if(map===names&&!isPlausibleName(value))return;if(value)map.set(value,Math.max(map.get(value)||0,valueConfidence(line,value)));};
  const validName=isPlausibleName;
  const numeric=text=>normalizePoints(text.replace(/^(?:[:：])/,'').replace(/點$/,''));
  function nearby(label,index,predicate) {
    const b=label.bbox;
    const found=[];
    for(let i=0;i<source.length;i++) {
      const candidate=source[i];if(i===index||candidate.confidence<80||!predicate(candidate.text))continue;
      const c=candidate.bbox;
      if(b&&c) {
        const bh=Math.max(1,b.y1-b.y0),ch=Math.max(1,c.y1-c.y0),unit=Math.max(bh,ch);
        const dy=Math.abs((b.y0+b.y1-c.y0-c.y1)/2);
        const dx=Math.abs((b.x0+b.x1-c.x0-c.x1)/2);
        const sameRow=dy<unit*.8&&c.x0>=b.x1-4&&c.x0-b.x1<Math.max(width*.42,unit*8);
        const sameColumn=dy<unit*3&&dx<Math.max((b.x1-b.x0)/2,(c.x1-c.x0)/2,unit*1.5);
        if(sameRow||sameColumn)found.push({candidate,score:sameRow?dy/unit+(c.x0-b.x1)/Math.max(width,unit*8):dy/unit+dx/unit});
      } else if(Math.abs(i-index)===1)found.push({candidate,score:1});
    }
    found.sort((a,b)=>a.score-b.score);
    if(!found.length)return [];
    return found.filter(item=>item.score-found[0].score<.35).map(item=>item.candidate);
  }
  for(let i=0;i<source.length;i++) {
    const line=source[i];if(line.confidence<70)continue;
    const name=line.text.match(/^(?:(?:會員|顧客|客戶)\s*)?(?:姓\s*名|名\s*稱)\s*[:：]?\s*(.+)$/u);
    if(name&&validName(name[1].trim()))add(names,name[1].trim(),line);
    if(/^(?:會員|顧客|客戶)?姓名:?$/.test(line.key))for(const n of nearby(line,i,validName))add(names,n.text,{confidence:Math.min(line.confidence,n.confidence)});
    if(profile&&/^姓名:?(?:本月)?點數:?$/.test(line.key)) {
      for(const n of source.slice(i+1,i+4)) {
        if(n.confidence<80)continue;
        const pair=n.text.match(/^([\p{L}\p{M}·・\s]{2,40}?)[:：]?\s*([\d,]+(?:\.\d{1,2})?)(?:點)?$/u);
        if(pair){add(names,pair[1].trim(),n);add(generic,normalizePoints(pair[2]),n);}
      }
      for(const n of nearby(line,i,validName))add(names,n.text,n);
      for(const n of nearby(line,i,text=>numeric(text)!==null))add(generic,numeric(n.text),n);
    }
    const label=line.key.match(monthlyLabel);
    const genericLabel=line.key.match(/^(?:點數|點)(?=:|\d|$)/u);
    if(!label&&!genericLabel)continue;
    const matched=label||genericLabel;
    const tail=line.key.slice(matched.index+matched[0].length).replace(/^:/,'');
    const set=label?monthly:generic;
    const value=numeric(tail);
    if(value!==null)add(set,value,line);
    else if(!tail)for(const n of nearby(line,i,text=>numeric(text)!==null))add(set,numeric(n.text),{confidence:Math.min(line.confidence,n.confidence)});
  }
  if(profile&&!names.size&&height) {
    const heights=source.filter(line=>line.bbox).map(line=>line.bbox.y1-line.bbox.y0).sort((a,b)=>a-b);
    const median=heights[Math.floor(heights.length/2)]||0;
    const candidates=source.filter(line=>line.confidence>=88&&line.bbox&&line.bbox.y0<height*.4&&
      validName(line.text)&&
      line.bbox.y1-line.bbox.y0>=median*1.15);
    // A second plausible prominent name makes this a multi-person image.
    if(candidates.length===1)add(names,candidates[0].text,candidates[0]);
    else if(candidates.length>1)for(const n of candidates)add(names,n.text,n);
  }
  // User-confirmed template: a single-member page headed 姓名 / 點數.
  // Generic points are accepted only when unique, with a unique name, and no
  // explicitly labelled different period/order value competing in the image.
  const conflictingPeriod=/(?:上月|前月|年度|累計|歷史|訂單點數|購買點數)/u.test(raw.replace(/\s/g,''));
  const profileGeneric=profile&&names.size===1&&generic.size===1&&!conflictingPeriod;
  const chosen=monthly.size?monthly:profileGeneric?generic:new Map();
  const name=names.size===1?[...names.keys()][0]:'';
  const points=chosen.size===1?[...chosen.keys()][0]:'';
  const automatic=Boolean(name&&points&&(names.get(name)||0)>=85&&(chosen.get(points)||0)>=85);
  return {name,points,automatic,needsReview:!automatic,ambiguousName:names.size>1,
    nameConfidence:names.get(name)||0,pointsConfidence:chosen.get(points)||0,
    ambiguousPoints:monthly.size>1||(!monthly.size&&(generic.size>1||(profile&&generic.size>0&&conflictingPeriod))),genericPointsFound:generic.size>0,raw};
}

// Two real OCR passes at different sizes: retain agreement and each field's
// measured confidence. Disagreement/ambiguity always requires confirmation.
export function combineReadings(first,second) {
  if(first.name&&!isPlausibleName(first.name))first={...first,name:'',nameConfidence:0};
  if(second.name&&!isPlausibleName(second.name))second={...second,name:'',nameConfidence:0};
  const conflictName=Boolean(first.name&&second.name&&first.name!==second.name);
  const conflictPoints=Boolean(first.points&&second.points&&first.points!==second.points);
  const ambiguousName=first.ambiguousName||second.ambiguousName||conflictName;
  const ambiguousPoints=first.ambiguousPoints||second.ambiguousPoints||conflictPoints;
  const name=ambiguousName?'':first.name||second.name;
  const points=ambiguousPoints?'':first.points||second.points;
  const nameConfidence=Math.max(first.name===name?first.nameConfidence:0,second.name===name?second.nameConfidence:0);
  const pointsConfidence=Math.max(first.points===points?first.pointsConfidence:0,second.points===points?second.pointsConfidence:0);
  const automatic=Boolean(name&&points&&!ambiguousName&&!ambiguousPoints&&nameConfidence>=85&&pointsConfidence>=85);
  return {name,points,nameConfidence,pointsConfidence,automatic,needsReview:!automatic,ambiguousName,ambiguousPoints,
    raw:`${first.raw}\n── 放大重讀 ──\n${second.raw}`};
}

export function retainFields(previous,incoming) {
  const result={...previous};
  if(result.name&&!isPlausibleName(result.name)){result.name='';result.nameConfidence=0;}
  if(incoming.name&&!isPlausibleName(incoming.name))incoming={...incoming,name:'',nameConfidence:0};
  for(const field of ['name','points']) {
    const title=field[0].toUpperCase()+field.slice(1),score=`${field}Confidence`,ambiguous=`ambiguous${title}`;
    if(incoming[ambiguous])result[ambiguous]=true;
    if(!incoming[field])continue;
    if(result[field]&&result[field]!==incoming[field]&&(result[score]||0)>=85){result[ambiguous]=true;continue;}
    if(!result[field]||(incoming[score]||0)>=(result[score]||0)){
      result[field]=incoming[field];result[score]=incoming[score]||0;result[ambiguous]=Boolean(incoming[ambiguous]);
    }
  }
  result.automatic=Boolean(result.name&&result.points&&result.nameConfidence>=85&&result.pointsConfidence>=85&&!result.ambiguousName&&!result.ambiguousPoints);
  return result;
}

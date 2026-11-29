// Conservative candidates. Clear single-member matches can render automatically;
// ambiguous or unreadable fields stay empty for confirmation.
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
  const clean=String(name??'').trim().replace(/\s+/g,' ');
  if (!clean||clean.length>40||/[\r\n\x00-\x1f<>]/.test(clean)) return {error:'請填入正確姓名（最多 40 字）。'};
  const normalized=normalizePoints(points);
  if (normalized===null) return {error:'請填入有效的本月點數，例如 35、35.5 或 0。'};
  return {name:clean,points:normalized};
}

export function suggestFields(data,{width=0,height=0,profile=false}={}) {
  const raw=String(data.text??'');
  const lines=data.blocks?.flatMap(b=>b.paragraphs?.flatMap(p=>p.lines||[])||[])||[];
  const source=(lines.length?lines:raw.split(/\r?\n/).map(text=>({text,confidence:data.confidence??0})))
    .map(line=>({...line,text:String(line.text).normalize('NFKC').replace(/\s/g,'').replaceAll('：',':'),confidence:line.confidence??data.confidence??0})).filter(line=>line.text);
  const names=new Map();const monthly=new Map();const generic=new Map();
  // Punctuation/label confidence must not dilute a clearly recognized value.
  // Use only OCR words overlapping that value; never increase missing scores.
  const valueConfidence=(line,value)=>{
    if(!line.words?.length)return line.confidence;
    const compact=text=>String(text).normalize('NFKC').replace(/\s/g,'').replaceAll('：',':');
    const joined=line.words.map(word=>compact(word.text)).join('');
    const start=joined.indexOf(value);if(start<0)return line.confidence;
    let offset=0,total=0,weight=0;
    for(const word of line.words){const length=compact(word.text).length;
      const overlap=Math.max(0,Math.min(offset+length,start+value.length)-Math.max(offset,start));
      total+=overlap*(word.confidence??line.confidence);weight+=overlap;offset+=length;
    }
    return weight?total/weight:line.confidence;
  };
  const add=(map,value,line)=>{if(value)map.set(value,Math.max(map.get(value)||0,valueConfidence(line,value)));};
  const validName=text=>/^[\p{Script=Han}·]{2,8}$/u.test(text)&&!/姓名|名稱|點數|資料|顧客|會員|電話|手機|聯絡|性別|購物|訂購|消費|日期|總計|合計/u.test(text);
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
    const name=line.text.match(/^(?:會員|顧客|客戶)?(?:姓名|名稱):?([\p{Script=Han}·]{2,8})$/u);
    if(name&&validName(name[1]))add(names,name[1],line);
    if(/^(?:會員|顧客|客戶)?姓名:?$/.test(line.text))for(const n of nearby(line,i,validName))add(names,n.text,{confidence:Math.min(line.confidence,n.confidence)});
    if(profile&&/^姓名:?(?:本月)?點數:?$/.test(line.text)) {
      for(const n of source.slice(i+1,i+4)) {
        if(n.confidence<80)continue;
        const pair=n.text.match(/^([\p{Script=Han}·]{2,8}):?([\d,]+(?:\.\d{1,2})?)(?:點)?$/u);
        if(pair){add(names,pair[1],n);add(generic,normalizePoints(pair[2]),n);}
      }
      for(const n of nearby(line,i,validName))add(names,n.text,n);
      for(const n of nearby(line,i,text=>numeric(text)!==null))add(generic,numeric(n.text),n);
    }
    const monthlyLabel=/(?:本月|當月|本月份|當月份)(?:購買|購物|訂購|訂單|消費|個人)?(?:總)?(?:點數|點)/u;
    const label=line.text.match(monthlyLabel);
    const genericLabel=line.text.match(/^(?:點數|點)(?=:|\d|$)/u);
    if(!label&&!genericLabel)continue;
    const matched=label||genericLabel;
    const tail=line.text.slice(matched.index+matched[0].length).replace(/^:/,'');
    const set=label?monthly:generic;
    const value=numeric(tail);
    if(value!==null)add(set,value,line);
    else if(!tail)for(const n of nearby(line,i,text=>numeric(text)!==null))add(set,numeric(n.text),{confidence:Math.min(line.confidence,n.confidence)});
  }
  if(profile&&!names.size&&height) {
    const surnames='王李張劉陳楊黃趙吳周徐孫馬朱胡郭何林高羅鄭梁謝宋唐許韓馮鄧曹彭曾蕭田董袁潘于蔣蔡余杜葉程蘇魏呂丁任沈姚盧姜崔鍾譚陸汪范金石廖賈夏韋傅方白鄒孟熊秦邱江尹薛閻段雷侯龍史陶黎賀顧毛郝龔邵萬錢嚴賴覃洪武莫孔向湯莊游涂簡紀連翁施詹柯戴';
    const heights=source.filter(line=>line.bbox).map(line=>line.bbox.y1-line.bbox.y0).sort((a,b)=>a-b);
    const median=heights[Math.floor(heights.length/2)]||0;
    const candidates=source.filter(line=>line.confidence>=88&&line.bbox&&line.bbox.y0<height*.4&&
      /^[\p{Script=Han}]{2,4}$/u.test(line.text)&&surnames.includes(line.text[0])&&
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

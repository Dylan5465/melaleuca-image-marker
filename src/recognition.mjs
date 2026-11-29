// Conservative candidates only. The user must confirm before rendering.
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

export function suggestFields(data) {
  const raw=String(data.text??'');
  const lines=data.blocks?.flatMap(b=>b.paragraphs?.flatMap(p=>p.lines||[])||[])||[];
  const source=lines.length?lines:raw.split(/\r?\n/).map(text=>({text,confidence:data.confidence??0}));
  const names=new Set();const monthly=new Set();const generic=new Set();
  for (const line of source) {
    if ((line.confidence??data.confidence??0)<70) continue;
    const text=String(line.text).normalize('NFKC').replace(/\s/g,'');
    const name=text.match(/^(?:會員|顧客|客戶)?姓名[:：]?([\p{Script=Han}·]{2,8})$/u);
    if (name) names.add(name[1]);
    const current=text.match(/^(?:本月|當月)(?:購買)?(?:點數|購物點數|點)[:：]?([\d,]+(?:\.\d{1,2})?)(?:點)?$/u);
    const other=text.match(/^(?:購買)?點數[:：]?([\d,]+(?:\.\d{1,2})?)(?:點)?$/u);
    const value=normalizePoints(current?.[1]??other?.[1]??'');
    if (value!==null) (current?monthly:generic).add(value);
  }
  // An unqualified '點數' can refer to an order or another month: never prefill it.
  return {name:names.size===1?[...names][0]:'',points:monthly.size===1?[...monthly][0]:'',
    needsReview:true,ambiguousName:names.size>1,ambiguousPoints:monthly.size>1,
    genericPointsFound:generic.size>0,raw};
}

export function fitCanvasSize(width,height) {
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1)throw new Error('無效的圖片尺寸。');
  const scale=Math.min(1,16384/width,16384/height,Math.sqrt(16777216/(width*height)));
  return {width:Math.max(1,Math.floor(width*scale)),height:Math.max(1,Math.floor(height*scale)),scaled:scale<1};
}

export function overlayLayout(ctx,width,height,name,points,boxes=[]) {
  const lines=[`姓名：${name}`,`本月點數：${points}點`];
  let font=Math.max(1,Math.floor(Math.min(width*.105,height*.19)));
  const fontString=size=>`900 ${size}px -apple-system, "PingFang TC", "Noto Sans TC", sans-serif`;
  ctx.font=fontString(font);
  const longest=Math.max(...lines.map(line=>ctx.measureText(line).width));
  if(longest>width*.9)font=Math.max(1,Math.floor(font*width*.9/longest));
  const gap=font*1.35;const blockHeight=font+gap;
  const candidates=[.43,.35,.5,.56].map(fraction=>Math.max(blockHeight/2+4,Math.min(height-blockHeight/2-4,height*fraction)));
  let center=candidates[0];let lowest=Infinity;
  for(const y of candidates) {
    const top=y-blockHeight/2;const bottom=y+blockHeight/2;
    const overlap=boxes.reduce((sum,b)=>sum+Math.max(0,Math.min(bottom,b.y1)-Math.max(top,b.y0))*Math.max(0,Math.min(width*.95,b.x1)-Math.max(width*.05,b.x0)),0);
    // Prefer the upper middle when two regions contain equally little OCR text.
    const score=overlap+Math.abs(y-height*.43)*width*.015;
    if(score<lowest){lowest=score;center=y;}
  }
  return {lines,font,fontString:fontString(font),gap,center,top:center-blockHeight/2,bottom:center+blockHeight/2};
}

export async function renderMarkedImage(img,{name,points,boxes=[]}) {
  const size=fitCanvasSize(img.naturalWidth,img.naturalHeight);
  const canvas=document.createElement('canvas');canvas.width=size.width;canvas.height=size.height;
  try {
    const ctx=canvas.getContext('2d');if(!ctx)throw new Error('裝置記憶體不足，請一次處理較少圖片。');
    ctx.drawImage(img,0,0,size.width,size.height);
    const scaledBoxes=boxes.map(b=>({x0:b.x0*size.width/img.naturalWidth,x1:b.x1*size.width/img.naturalWidth,y0:b.y0*size.height/img.naturalHeight,y1:b.y1*size.height/img.naturalHeight}));
    const layout=overlayLayout(ctx,size.width,size.height,name,points,scaledBoxes);
    ctx.font=layout.fontString;ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillStyle='#ff0000';ctx.strokeStyle='rgba(255,255,255,0.96)';
    ctx.lineWidth=Math.max(1,layout.font*.07);ctx.lineJoin='round';
    layout.lines.forEach((line,i)=>{
      const y=layout.center+(i-.5)*layout.gap;
      ctx.strokeText(line,size.width/2,y);ctx.fillText(line,size.width/2,y);
    });
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!blob||!blob.size)throw new Error('無法產生完整圖片，請減少同時處理的圖片後重試。');
    return {blob,...size,layout};
  } finally {canvas.width=1;canvas.height=1;}
}

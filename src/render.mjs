export function fitCanvasSize(width,height) {
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1)throw new Error('無效的圖片尺寸。');
  const scale=Math.min(1,16384/width,16384/height,Math.sqrt(16777216/(width*height)));
  return {width:Math.max(1,Math.floor(width*scale)),height:Math.max(1,Math.floor(height*scale)),scaled:scale<1};
}

export function overlayLayout(ctx,width,height,name,points) {
  const lines=[`${points}點`,name];
  let font=Math.max(1,Math.floor(Math.min(width*.17,height*.16)));
  const fontString=size=>`900 ${size}px -apple-system, "PingFang TC", "Noto Sans TC", sans-serif`;
  ctx.font=fontString(font);
  const longest=Math.max(...lines.map(line=>ctx.measureText(line).width));
  if(longest>width*.9)font=Math.max(1,Math.floor(font*width*.9/longest));
  const gap=font*1.35;const blockHeight=font+gap;
  // Fixed format: points at the upper middle, complete name immediately below.
  const firstY=Math.max(font/2+4,Math.min(height*.38,height-font/2-gap-4));
  const center=firstY+gap/2;
  return {lines,font,fontString:fontString(font),gap,center,top:firstY-font/2,bottom:firstY+gap+font/2};
}

export async function renderMarkedImage(img,{name,points}) {
  const size=fitCanvasSize(img.naturalWidth,img.naturalHeight);
  const canvas=document.createElement('canvas');canvas.width=size.width;canvas.height=size.height;
  try {
    const ctx=canvas.getContext('2d');if(!ctx)throw new Error('裝置記憶體不足，請一次處理較少圖片。');
    ctx.drawImage(img,0,0,size.width,size.height);
    const layout=overlayLayout(ctx,size.width,size.height,name,points);
    ctx.font=layout.fontString;ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillStyle='#FF0000';ctx.strokeStyle='rgba(255,255,255,0.96)';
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

// Generated fixtures exercise implementation only. These are NOT original
// Melaleuca screenshots and do not establish real-customer OCR acceptance.
import assert from 'node:assert/strict';
const engines=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const engine=process.env.BROWSER_ENGINE||'chromium';
const browser=await engines[engine].launch(engine==='chromium'?{executablePath:process.env.CHROMIUM_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true}:{headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
const origin=process.env.TEST_ORIGIN||'http://127.0.0.1:4178';const errors=[];
await context.route('**/*',route=>{
  const r=route.request();assert.equal(new URL(r.url()).origin,new URL(origin).origin);assert.equal(r.method(),'GET');return route.continue();
});
try {
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));await page.goto(origin);
  const cases=[
    {width:750,height:1334,name:'王小明',points:'0'},
    {width:1170,height:2532,name:'王小明 陳小美',points:'35'},
    {width:1290,height:2796,name:'王小明',points:'35.5'},
    {width:1242,height:2688,name:'王小明 陳小美',points:'38'},
    {width:1080,height:1920,name:'王小明',points:'100'},
    {width:1170,height:2532,name:'王小明 陳小美',points:'',noPoints:true},
    {width:1290,height:2796,name:'',points:'38',noName:true},
  ];
  const files=await page.evaluate(cases=>cases.map(item=>{
    const {width:w,height:h}=item;const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const x=canvas.getContext('2d');
    x.fillStyle='#fff';x.fillRect(0,0,w,h);
    x.fillStyle='#176d43';if(!item.noName){x.beginPath();x.arc(w*.5,w*.278,w*.089,0,Math.PI*2);x.fill();}
    x.fillStyle='#153829';x.textAlign='center';x.font=`bold ${w*.0593}px "PingFang TC", sans-serif`;
    if(!item.noName)x.fillText(item.name,w*.5,w*.463);
    x.font=`${w*.0333}px "PingFang TC", sans-serif`;x.textAlign='left';x.fillText('帳戶資訊',w*.074,w*.741);
    x.textAlign='center';if(!item.noPoints)x.fillText('本月訂貨點數',w*.75,w*.741);
    x.font=`bold ${w*.0704}px "PingFang TC", sans-serif`;if(!item.noPoints)x.fillText(item.points,w*.75,w*.861);
    x.textAlign='left';x.font=`${w*.0296}px "PingFang TC", sans-serif`;x.fillText('任務 7',w*.074,w*.87);
    x.fillText('消費金額 9999',w*.074,w*1.037);x.fillText('日期 2026/11/30',w*.074,w*1.111);
    x.fillText('虛構測試版面，非正式截圖',w*.074,w*1.278);
    return canvas.toDataURL().split(',')[1];
  }),cases);
  await page.locator('#image-input').setInputFiles(files.map((png,i)=>({name:`fictional-profile-${i}.png`,mimeType:'image/png',buffer:Buffer.from(png,'base64')})));
  await page.waitForFunction(()=>document.querySelector('#global-status')?.textContent.startsWith('全部處理完成'),{},{timeout:300000});
  const failures=[];
  for(let i=0;i<cases.length;i++) {
    const card=page.locator('.image-card').nth(i),item=cases[i];
    const actual={name:await card.locator('.name-input').inputValue(),points:await card.locator('.points-input').inputValue(),produced:await card.locator('.result').isVisible()};
    console.log(`GENERATED case ${i} ${item.width}x${item.height}:`,JSON.stringify(actual));
    if(actual.name!==item.name||actual.points!==item.points)console.log('Generated debug OCR:',await card.locator('.raw-text').textContent());
    if(actual.name!==item.name||actual.points!==item.points||actual.produced!==Boolean(!item.noName&&!item.noPoints))failures.push(i);
    if(actual.produced){const size=await card.locator('.result-image').evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight];});assert.deepEqual(size,[item.width,item.height]);}
  }
  assert.deepEqual(failures,[],'Generated profile cases failed');
  // The complete name stays intact on manual edits; only deficient fields need correction.
  const partial=page.locator('.image-card').nth(5);await partial.locator('.points-input').fill('38');await partial.locator('.make').click();await partial.locator('.result').waitFor({state:'visible'});
  assert.equal(await partial.locator('.name-input').inputValue(),cases[5].name);
  const crop=await page.evaluate(async()=>{
    const {cropImage}=await import('./src/regions.mjs?v=1.0.2');const c=document.createElement('canvas');c.width=200;c.height=100;const ctx=c.getContext('2d');ctx.fillStyle='#246e3c';ctx.fillRect(0,0,200,100);
    const {canvas,scale}=cropImage(c,{x0:20,y0:10,x1:100,y1:60},{scale:4,grayscale:true});const rgb=canvas.getContext('2d').getImageData(30,30,1,1).data;return {scale,rgb:[...rgb],original:[...ctx.getImageData(30,30,1,1).data]};
  });
  assert.ok(crop.scale>=2&&crop.scale<=4);assert.equal(crop.rgb[0],crop.rgb[1]);assert.equal(crop.rgb[1],crop.rgb[2]);assert.notDeepEqual(crop.rgb,crop.original);
  assert.deepEqual(errors,[]);
  console.log(`PASS ${engine}: generated single/dual names, 0/35/35.5/38/100, five sizes, independent partial fields, auto PNG, preserved dimensions, 2–4x/grayscale/contrast and GET-only traffic.`);
  console.log('Real original screenshots: NOT_AVAILABLE. iPhone/LINE acceptance: PENDING.');
}finally{await context.close();await browser.close();}

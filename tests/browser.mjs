// Real browser + real local Tesseract engine, using generated fictional input.
// Never put user screenshots or OCR output in test fixtures or logs.
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const engines=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const engine=process.env.BROWSER_ENGINE||'chromium';
const browser=await engines[engine].launch(engine==='chromium'?{executablePath:process.env.CHROMIUM_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true}:{headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
await context.addInitScript(()=>{
  Object.defineProperty(navigator,'canShare',{configurable:true,value:({files})=>files?.[0] instanceof File&&files[0].type==='image/png'});
  Object.defineProperty(navigator,'share',{configurable:true,value:payload=>{
    window.shareProbe={keys:Object.keys(payload),type:payload.files[0].type,size:payload.files[0].size,active:navigator.userActivation.isActive};
    return window.cancelShare?Promise.reject(new DOMException('cancelled','AbortError')):Promise.resolve();
  }});
});
const origin=process.env.TEST_ORIGIN||'http://127.0.0.1:4178';
const requests=[];const errors=[];
await context.route('**/*',route=>{
  const r=route.request();requests.push({url:r.url(),method:r.method()});
  if(new URL(r.url()).origin!==new URL(origin).origin||!['GET','HEAD'].includes(r.method())) return route.abort();
  return route.continue();
});
const page=await context.newPage();
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
try {
  await page.goto(origin);
  const data=await page.evaluate(()=>['王小美','林小明'].map((name,index)=>{
    const c=document.createElement('canvas');c.width=1080;c.height=1500;const x=c.getContext('2d');
    x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.fillStyle='#176d43';
    x.beginPath();x.arc(540,300,96,0,Math.PI*2);x.fill();
    x.fillStyle='#153829';x.textAlign='center';x.font='bold 64px "PingFang TC", sans-serif';x.fillText(name,540,500);
    x.textAlign='left';x.font='36px "PingFang TC", sans-serif';x.fillText('帳戶資訊',80,800);
    x.textAlign='center';x.fillText('本月訂貨點數',810,800);
    x.font='bold 76px "PingFang TC", sans-serif';x.fillText(index===0?'35.5':'0',810,930);
    x.font='32px "PingFang TC", sans-serif';x.textAlign='left';x.fillText('任務 7',80,940);
    x.fillText('消費金額 9999',80,1120);x.fillText('日期 2026/11/30',80,1200);
    x.fillText('虛構區域 OCR 測試，非正式截圖',80,1380);
    return c.toDataURL('image/png').split(',')[1];
  }));
  await mkdir('private',{recursive:true});
  const buffer=Buffer.from(data[0],'base64');await writeFile('private/fictional-input.png',buffer);
  await writeFile('private/fictional-zero-input.png',Buffer.from(data[1],'base64'));
  await page.locator('#image-input').setInputFiles(data.map((d,i)=>({name:`fictional-${i}.png`,mimeType:'image/png',buffer:Buffer.from(d,'base64')})));
  await page.waitForFunction(()=>document.querySelector('#global-status')?.textContent.startsWith('全部處理完成'),{},{timeout:240000});
  assert.equal(await page.locator('.image-card').count(),2);
  const first=page.locator('.image-card').nth(0);const second=page.locator('.image-card').nth(1);
  const raw=await first.locator('.raw-text').textContent();
  const fields={name:await first.locator('.name-input').inputValue(),points:await first.locator('.points-input').inputValue()};
  console.log('OCR fixture result:',JSON.stringify({fields,raw}));
  if(await second.locator('.points-input').inputValue()!=='0')console.log('Generated second OCR:',await second.locator('.raw-text').textContent());
  assert.equal(fields.name,'王小美');assert.equal(fields.points,'35.5');
  assert.equal(await second.locator('.name-input').inputValue(),'林小明');assert.equal(await second.locator('.points-input').inputValue(),'0');
  assert.equal(await first.locator('.result').isVisible(),true);assert.equal(await second.locator('.result').isVisible(),true);
  console.log('PASS both clear images produced automatically after one multi-file selection, without per-image typing or clicking.');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(requests.every(r=>new URL(r.url).origin===new URL(origin).origin&&r.method==='GET'),true);
  console.log(`PASS ${engine} actual Traditional Chinese OCR execution, expected names/points (including 本月訂貨點數 label and isolated region OCR), editable fields, 390px layout, same-origin GET-only traffic.`);
  await page.locator('.batch-repair>summary').click();await page.locator('#make-all').click();
  await first.locator('.result').waitFor({state:'visible'});
  const pixels=await first.locator('.result-image').evaluate(async img=>{
    if(!img.complete)await new Promise(resolve=>img.onload=resolve);
    const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
    const x=c.getContext('2d');x.drawImage(img,0,0);const rgba=x.getImageData(0,0,c.width,c.height).data;
    let red=0;for(let i=0;i<rgba.length;i+=4)if(rgba[i]>220&&rgba[i+1]<60&&rgba[i+2]<60)red++;
    return {width:c.width,height:c.height,red,topLeft:[...rgba.slice(0,4)],bottomRight:[...rgba.slice(-4)]};
  });
  assert.equal(pixels.width,1080);assert.equal(pixels.height,1500);assert.ok(pixels.red>1000);
  assert.deepEqual(pixels.topLeft,[255,255,255,255]);assert.deepEqual(pixels.bottomRight,[255,255,255,255]);
  const [download]=await Promise.all([page.waitForEvent('download'),first.locator('.save').click()]);
  await download.saveAs('private/fictional-output.png');
  const png=await readFile('private/fictional-output.png');
  assert.equal(png.subarray(1,4).toString(),'PNG');assert.equal(png.readUInt32BE(16),1080);assert.equal(png.readUInt32BE(20),1500);
  await second.locator('.edit-details>summary').click();await second.locator('.make').click();await second.locator('.result').waitFor({state:'visible'});
  assert.notEqual(await first.locator('.save').getAttribute('href'),await second.locator('.save').getAttribute('href'));
  await first.locator('.edit-details>summary').click();await first.locator('.name-input').fill('陳小美');
  assert.equal(await first.locator('.result').isVisible(),false);assert.equal(await second.locator('.result').isVisible(),true);
  await first.locator('.make').click();await first.locator('.result').waitFor({state:'visible'});
  console.log('PASS real PNG composition, original dimensions/corners, red pixels, download, manual edit invalidation and rebuild.');
  await first.locator('.share').click();
  const shared=await page.evaluate(()=>window.shareProbe);
  assert.deepEqual(shared.keys,['files']);assert.equal(shared.type,'image/png');assert.ok(shared.size>1000);assert.equal(shared.active,true);
  await page.evaluate(()=>window.cancelShare=true);await first.locator('.share').click();
  await page.waitForFunction(()=>document.querySelector('.image-card .save-hint')?.textContent.includes('已取消分享'));
  assert.equal(await first.locator('.result').isVisible(),true);
  await page.evaluate(()=>Object.defineProperty(navigator,'canShare',{value:()=>false}));
  await first.locator('.edit-details>summary').click();await first.locator('.make').click();await first.locator('.share').waitFor({state:'visible'});
  await page.waitForFunction(()=>document.querySelector('.image-card .save-hint')?.textContent.includes('不支援圖片檔分享'));
  assert.equal(await first.locator('.share').isDisabled(),true);
  assert.match(await first.locator('.save-hint').textContent(),/不支援圖片檔分享/);
  assert.ok(await first.locator('.save').getAttribute('href'));
  console.log('PASS two-image isolation, 0 points, PNG File share in user activation, cancellation, and unsupported share download fallback. Actual iPhone/LINE: NOT_RUN.');
  assert.equal(requests.every(r=>new URL(r.url).origin===new URL(origin).origin&&['GET','HEAD'].includes(r.method)),true);
  await page.screenshot({path:'private/phase-b-mobile.png',fullPage:true});
  if(errors.length)console.log('Browser errors:',JSON.stringify(errors));
}finally {await context.close();await browser.close();}

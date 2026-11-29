// Real browser + real local Tesseract engine, using generated fictional input.
// Never put user screenshots or OCR output in test fixtures or logs.
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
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
  const data=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=1080;c.height=1500;const x=c.getContext('2d');
    x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.fillStyle='#153829';
    x.font='bold 64px "PingFang TC", sans-serif';
    x.fillText('姓名：王小美',90,250);x.fillText('本月點數：35.5點',90,420);
    x.font='36px "PingFang TC", sans-serif';x.fillText('這是虛構的開發驗證圖片',90,600);
    return c.toDataURL('image/png').split(',')[1];
  });
  await mkdir('private',{recursive:true});
  const buffer=Buffer.from(data,'base64');await writeFile('private/fictional-input.png',buffer);
  await page.locator('#image-input').setInputFiles({name:'fictional.png',mimeType:'image/png',buffer});
  await page.waitForFunction(()=>document.querySelector('.make')?.disabled===false,{},{timeout:120000});
  const raw=await page.locator('.raw-text').textContent();
  const fields={name:await page.locator('.name-input').inputValue(),points:await page.locator('.points-input').inputValue()};
  console.log('OCR fixture result:',JSON.stringify({fields,raw}));
  assert.equal(fields.name,'王小美');assert.equal(fields.points,'35.5');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(requests.every(r=>new URL(r.url).origin===new URL(origin).origin&&r.method==='GET'),true);
  console.log('PASS actual Traditional Chinese OCR, editable fields, 390px layout, same-origin GET-only traffic.');
  await page.locator('.make').click();
  await page.locator('.result').waitFor({state:'visible'});
  const pixels=await page.locator('.result-image').evaluate(async img=>{
    if(!img.complete)await new Promise(resolve=>img.onload=resolve);
    const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
    const x=c.getContext('2d');x.drawImage(img,0,0);const rgba=x.getImageData(0,0,c.width,c.height).data;
    let red=0;for(let i=0;i<rgba.length;i+=4)if(rgba[i]>220&&rgba[i+1]<60&&rgba[i+2]<60)red++;
    return {width:c.width,height:c.height,red,topLeft:[...rgba.slice(0,4)],bottomRight:[...rgba.slice(-4)]};
  });
  assert.equal(pixels.width,1080);assert.equal(pixels.height,1500);assert.ok(pixels.red>1000);
  assert.deepEqual(pixels.topLeft,[255,255,255,255]);assert.deepEqual(pixels.bottomRight,[255,255,255,255]);
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('.save').click()]);
  await download.saveAs('private/fictional-output.png');
  const png=await readFile('private/fictional-output.png');
  assert.equal(png.subarray(1,4).toString(),'PNG');assert.equal(png.readUInt32BE(16),1080);assert.equal(png.readUInt32BE(20),1500);
  await page.locator('.name-input').fill('林小明');
  assert.equal(await page.locator('.result').isVisible(),false);
  await page.locator('.make').click();await page.locator('.result').waitFor({state:'visible'});
  console.log('PASS real PNG composition, original dimensions/corners, red pixels, download, manual edit invalidation and rebuild.');
  await page.screenshot({path:'private/phase-b-mobile.png',fullPage:true});
  if(errors.length)console.log('Browser errors:',JSON.stringify(errors));
}finally {await context.close();await browser.close();}

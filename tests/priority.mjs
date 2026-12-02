// Regression: manual confirmation must not wait for a pending OCR model download.
// Fictional canvas input only. No network uploads, user screenshots or private data.
import assert from 'node:assert/strict';
const engines=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const engine=process.env.BROWSER_ENGINE||'chromium';
const browser=await engines[engine].launch(engine==='chromium'?{executablePath:process.env.CHROMIUM_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true}:{headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
const origin=process.env.TEST_ORIGIN||'http://127.0.0.1:4178';
let releaseModel,modelStarted;
const hold=new Promise(resolve=>releaseModel=resolve);
const requested=new Promise(resolve=>modelStarted=resolve);
const errors=[];
await context.route('**/*',async route=>{
  const request=route.request();
  assert.equal(new URL(request.url()).origin,new URL(origin).origin);
  assert.equal(request.method(),'GET');
  if(request.url().includes('.traineddata.gz')){modelStarted();await hold;}
  await route.continue();
});
try {
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin);
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=720;c.height=1000;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,720,1000);x.fillStyle='black';x.font='bold 48px sans-serif';x.fillText('虛構測試圖片',50,200);return c.toDataURL().split(',')[1];});
  await page.locator('#image-input').setInputFiles([0,1].map(i=>({name:`fictional-priority-${i}.png`,mimeType:'image/png',buffer:Buffer.from(png,'base64')})));
  await Promise.race([requested,new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(new Error('Model download never started')),30000);t.unref();})]);
  const cards=page.locator('.image-card');
  for(let i=0;i<2;i++){await cards.nth(i).locator('.name-input').fill(i?'林小明':'王小美');await cards.nth(i).locator('.points-input').fill(i?'0':'35.5');}
  assert.equal(await cards.first().locator('.make').isEnabled(),true);
  await page.locator('.batch-repair>summary').click();const start=Date.now();await page.locator('#make-all').click();
  await page.waitForFunction(()=>[...document.querySelectorAll('.result')].every(el=>!el.hidden),{},{timeout:5000});
  console.log(`PASS ${engine}: two confirmed PNGs produced in ${Date.now()-start}ms while OCR model download remained blocked; no per-card make clicks.`);
  const outputs=await cards.locator('.result-image').evaluateAll(images=>images.map(img=>img.src));
  releaseModel();
  await page.waitForFunction(()=>document.querySelector('#global-status').textContent.startsWith('全部處理完成'));
  await page.waitForTimeout(1500);
  assert.deepEqual(await cards.locator('.result-image').evaluateAll(images=>images.map(img=>img.src)),outputs);
  assert.equal(await cards.first().locator('.name-input').inputValue(),'王小美');
  assert.equal(await cards.nth(1).locator('.points-input').inputValue(),'0');
  assert.deepEqual(errors,[]);
  console.log('PASS late OCR initialization does not overwrite manually confirmed fields/results; no uncaught page errors.');
} finally {releaseModel();await context.close();await browser.close();}

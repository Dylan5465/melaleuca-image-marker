// UI regression uses an explicitly stubbed recognizer and the unchanged real PNG renderer.
// This suite does not claim real OCR accuracy or actual iPhone/LINE delivery.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const engines=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const engine=process.env.BROWSER_ENGINE||'chromium';
const browser=await engines[engine].launch(engine==='chromium'?{executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true}:{headless:true});
const origin=process.env.TEST_ORIGIN||'http://127.0.0.1:4178';const summaries=[];
try{for(const count of [1,5,10,20]){
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});const errors=[];let uploads=0;
 await context.addInitScript(()=>{
  window.__shareCalls=[];window.__canShareCounts=[];window.__maxShare=10;window.__shareOutcome='ok';
  Object.defineProperty(navigator,'canShare',{configurable:true,value:({files})=>{window.__canShareCounts.push(files.length);return files.length>0&&files.length<=window.__maxShare&&files.every(f=>f instanceof File&&f.type==='image/png');}});
  Object.defineProperty(navigator,'share',{configurable:true,value:payload=>{window.__shareCalls.push({keys:Object.keys(payload),names:payload.files.map(f=>f.name),sizes:payload.files.map(f=>f.size),active:navigator.userActivation.isActive});if(window.__shareOutcome!=='ok')return Promise.reject(new DOMException('fixture',window.__shareOutcome));return Promise.resolve();}});
 });
 await context.route('**/*',route=>{
  const request=route.request(),url=new URL(request.url());if(url.origin!==new URL(origin).origin||request.method()!=='GET'){uploads++;return route.abort();}
  if(url.pathname.endsWith('/src/profile-ocr.mjs'))return route.fulfill({contentType:'text/javascript',body:`export async function recognizeProfile(img,progress,apply){progress({stage:'UI fixture only',status:'recognizing text',progress:1});const unclear=Boolean(window.__uncertainNext);window.__uncertainNext=false;apply({name:unclear?'':'王小美',points:'35.5',nameConfidence:unclear?0:99,pointsConfidence:99,automatic:!unclear,raw:'Fictional UI fixture; not real OCR'});}`});
  return route.continue();
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(origin);
 const data=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=360;c.height=780;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,360,780);x.fillStyle='black';x.font='24px sans-serif';x.fillText('虛構介面測試',30,100);return c.toDataURL().split(',')[1];});
 const input=i=>({name:`fictional-ui-${i}.png`,mimeType:'image/png',buffer:Buffer.from(data,'base64')});
 await page.locator('#image-input').setInputFiles(Array.from({length:count},(_,i)=>input(i)));
 await page.waitForFunction(n=>document.querySelector('#complete-count').textContent===String(n),count);
 assert.equal(await page.locator('#upload-count').textContent(),String(count));assert.equal(await page.locator('#review-count').textContent(),'0');
 assert.equal(await page.locator('.select-result:checked').count(),count);
 assert.equal(await page.locator('.edit-details[open]').count(),0);
 const cards=page.locator('.image-card'),first=cards.first();
 for(const width of [320,375,390,430]){
  await page.setViewportSize({width,height:844});
  const layout=await cards.evaluateAll(els=>els.map(el=>{const a=el.querySelector('.source-thumb').getBoundingClientRect(),b=el.querySelector('.result-image').getBoundingClientRect();return {sameHeight:Math.abs(a.height-b.height)<1,sameWidth:Math.abs(a.width-b.width)<1,alongside:a.right<=b.left,ratio:Math.abs(a.width/a.height-360/780)<.01};}));
  assert.ok(layout.every(x=>x.sameHeight&&x.sameWidth&&x.alongside&&x.ratio));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 }
 for(const selector of ['.source-zoom','.result']){
  await first.locator(selector).click();assert.equal(await page.locator('#image-viewer').isVisible(),true);
  const viewer=await page.locator('#image-viewer').boundingBox();assert.ok(Math.abs(viewer.width-430)<1);assert.ok(Math.abs(viewer.height-844)<1);
  await page.locator('#close-viewer').click();assert.equal(await page.locator('#image-viewer').isVisible(),false);
 }
 await page.locator('#select-none').click();assert.equal(await page.locator('#share-all').isDisabled(),true);
 await page.locator('#select-all').click();assert.equal(await page.locator('.select-result:checked').count(),count);
 if(count>1){await cards.nth(1).locator('.select-result').uncheck();assert.match(await page.locator('#selected-count').textContent(),new RegExp(String(count-1)));await page.locator('#select-all').click();}
 // One actual system-share invocation per click; never an automatic next share.
 const expectedBatches=Math.ceil(count/10);
 for(let i=0;i<expectedBatches;i++){
  await page.locator('#share-all').click();await page.waitForFunction(n=>window.__shareCalls.length===n,i+1);
  await page.waitForFunction(()=>!document.querySelector('#share-all').disabled);
  assert.equal(await page.evaluate(()=>window.__shareCalls.length),i+1);
 }
 let calls=await page.evaluate(()=>window.__shareCalls);
 assert.deepEqual(calls.flatMap(c=>c.names),Array.from({length:count},(_,i)=>`melaleuca-marked-${i+1}.png`));
 assert.ok(calls.every(c=>c.active&&c.keys.length===1&&c.keys[0]==='files'&&c.sizes.every(n=>n>1000)));
 assert.equal(await page.evaluate(n=>window.__canShareCounts.includes(n),count),true);
 assert.match(await page.locator('#batch-status').textContent(),/不代表全部傳送成功/);
 // Batch save uses the system sheet with the exact same independent PNG files.
 await page.locator('#save-all').click();await page.waitForFunction(n=>window.__shareCalls.length===n,expectedBatches+1);
 await page.waitForFunction(()=>!document.querySelector('#save-all').disabled);
 assert.match(await page.locator('#batch-status').textContent(),/工具無法確認已儲存/);
 // Cancelling/failing a batch keeps its index unchanged and permits a retry.
 await page.locator('#batch-size').selectOption('5');await page.evaluate(()=>window.__shareOutcome='AbortError');
 await page.locator('#share-all').click();await page.waitForFunction(()=>document.querySelector('#batch-status').textContent.includes('已取消本批'));
 assert.match(await page.locator('#share-all').textContent(),/下一批/);
 await page.evaluate(()=>window.__shareOutcome='NotAllowedError');await page.locator('#share-all').click();
 await page.waitForFunction(()=>document.querySelector('#batch-status').textContent.includes('沒有標記成功'));
 await page.evaluate(()=>{window.__shareOutcome='ok';window.__maxShare=1;});await page.locator('#batch-size').selectOption('1');
 await page.locator('#share-all').click();await page.waitForFunction(()=>!document.querySelector('#share-all').disabled);
 assert.equal((await page.evaluate(()=>window.__shareCalls.at(-1))).names.length,1);
 // Editing any field invalidates its result and excludes it immediately.
 await first.locator('.edit-details>summary').click();await first.locator('.name-input').fill('林小明');
 assert.equal(await first.locator('.result').isVisible(),false);assert.equal(await first.locator('.select-result').isChecked(),false);assert.equal(await first.locator('.select-result').isDisabled(),true);
 assert.equal(await page.locator('#complete-count').textContent(),String(count-1));
 await first.locator('.make').click();await first.locator('.result').waitFor({state:'visible'});
 await page.waitForFunction(n=>document.querySelector('#complete-count').textContent===String(n),count);
 assert.equal(await first.locator('.edit-details').getAttribute('open'),null);
 // A genuinely unresolved job in the stub cannot join either batch operation.
 await page.evaluate(()=>window.__uncertainNext=true);await page.locator('#image-input').setInputFiles(input(count));
 await page.waitForFunction(()=>document.querySelector('#review-count').textContent==='1');
 const uncertain=cards.last();assert.equal(await uncertain.locator('.edit-details').getAttribute('open'),'');
 assert.equal(await uncertain.locator('.select-result').isDisabled(),true);assert.equal(await page.locator('#complete-count').textContent(),String(count));
 await page.locator('#select-all').click();assert.equal(await page.locator('.select-result:checked').count(),count);
 // Unsupported multi/single sharing leaves per-image real PNG download available.
 await page.evaluate(()=>window.__maxShare=0);await page.locator('#select-none').click();await page.locator('#select-all').click();
 assert.equal(await page.locator('#save-all').isDisabled(),true);assert.match(await page.locator('#batch-hint').textContent(),/逐|每張/);
 const [download]=await Promise.all([page.waitForEvent('download'),first.locator('.save').click()]);assert.match(download.suggestedFilename(),/\.png$/);
 await uncertain.locator('.remove').click();assert.equal(await page.locator('#upload-count').textContent(),String(count));assert.match(await page.locator('#global-status').textContent(),/0 張待修正/);
 assert.equal(uploads,0);assert.deepEqual(errors,[]);
 if(count===20){await mkdir('private',{recursive:true});await first.scrollIntoViewIfNeeded();await page.screenshot({path:`private/v105-ui-${engine}.png`,fullPage:false});}
 summaries.push({count,portraitWidths:[320,375,390,430],comparison:true,fullScreen:true,defaultSelection:true,batchShareCalls:expectedBatches,maxBatch:10,pngFilesAndActivation:true,batchSaveViaSystemSheet:true,cancellationAndRetry:true,smallerBatchFallback:true,staleAndUncertainExcluded:true,individualDownload:true,noOverflow:true,externalUploads:uploads});
 await context.close();
 }}finally{await browser.close();}
await mkdir('checkpoints',{recursive:true});await writeFile(`checkpoints/v1.0.5-ui-${engine}.json`,JSON.stringify({engine,recognizer:'STUBBED_UI_ONLY',renderer:'UNCHANGED_REAL_PNG',systemShare:'TEST_DOUBLE',actualIPhoneAndLine:'NOT_RUN',summaries},null,2)+'\n');
console.log(JSON.stringify({engine,passedCounts:summaries.map(x=>x.count),portraitWidths:[320,375,390,430],realOCR:false,actualIPhoneLine:'NOT_RUN'}));

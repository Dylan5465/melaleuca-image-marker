import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const manifest=JSON.parse(await readFile(new URL('../vendor/manifest.json',import.meta.url),'utf8'));
for(const file of manifest.files) {
  const data=await readFile(new URL('../vendor/'+file.path,import.meta.url));
  assert.equal(data.length,file.bytes);assert.equal(createHash('sha256').update(data).digest('hex'),file.sha256);
}
for(const file of await readdir(new URL('../src/',import.meta.url))) {
  const source=await readFile(new URL('../src/'+file,import.meta.url),'utf8');
  assert.doesNotMatch(source,/https?:\/\/|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|indexedDB|console\.|\.innerHTML\s*=/);
}
const ocr=await readFile(new URL('../src/ocr.mjs',import.meta.url),'utf8');
assert.match(ocr,/workerPath:new URL\('\.\.\/vendor/);assert.match(ocr,/langPath:new URL\('\.\.\/vendor/);assert.match(ocr,/cacheMethod:'none'/);
console.log('PASS static asset integrity, same-origin OCR paths, no app uploads/storage/HTML injection/logging.');

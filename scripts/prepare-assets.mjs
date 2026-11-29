import {mkdir,copyFile,readdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const root=fileURLToPath(new URL('..',import.meta.url));
const vendor=join(root,'vendor');
await Promise.all(['tesseract','core','lang','licenses'].map(dir=>mkdir(join(vendor,dir),{recursive:true})));
for(const file of ['tesseract.min.js','worker.min.js','tesseract.min.js.LICENSE.txt','worker.min.js.LICENSE.txt']) {
  await copyFile(join(root,'node_modules/tesseract.js/dist',file),join(vendor,'tesseract',file));
}
for(const file of await readdir(join(root,'node_modules/tesseract.js-core'))) {
  if(file.endsWith('.wasm.js')) await copyFile(join(root,'node_modules/tesseract.js-core',file),join(vendor,'core',file));
}
for(const lang of ['chi_tra','eng']) {
  await copyFile(join(root,`node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`),join(vendor,'lang',`${lang}.traineddata.gz`));
  await copyFile(join(root,`node_modules/@tesseract.js-data/${lang}/package.json`),join(vendor,'licenses',`${lang}-package.json`));
}
await copyFile(join(root,'node_modules/tesseract.js/LICENSE.md'),join(vendor,'licenses','tesseract-Apache-2.0.txt'));
await copyFile(join(root,'node_modules/tesseract.js-core/LICENSE'),join(vendor,'licenses','core-license.txt'));
const entries=[];
for(const dir of ['tesseract','core','lang','licenses']) for(const name of await readdir(join(vendor,dir))) {
  const content=await readFile(join(vendor,dir,name));
  entries.push({path:`${dir}/${name}`,bytes:content.length,sha256:createHash('sha256').update(content).digest('hex')});
}
await writeFile(join(vendor,'manifest.json'),JSON.stringify({tesseract:'7.0.0',data:'1.0.0',files:entries},null,2)+'\n');
console.log('Prepared same-origin OCR code, WASM and chi_tra/eng models.');

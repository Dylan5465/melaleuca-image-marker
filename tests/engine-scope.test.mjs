import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
test('V1.0.5 preserves all six V1.0.4 OCR, recognition, rendering and single-image sharing modules exactly',async()=>{
  const lock=JSON.parse(await readFile(new URL('./v104-engine-lock.json',import.meta.url),'utf8'));
  for(const [path,hash] of Object.entries(lock.sha256)){
    const bytes=await readFile(new URL('../'+path,import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),hash,path+' must remain unchanged');
  }
});

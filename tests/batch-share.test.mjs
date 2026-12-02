import test from 'node:test';
import assert from 'node:assert/strict';
import {supportsFiles,planFileBatches,shareFiles,readyForBatch} from '../src/batch-share.mjs';
const files=n=>Array.from({length:n},(_,i)=>new File([`fixture ${i}`],`test-${i}.png`,{type:'image/png'}));
test('1/5/10/20 prepared PNGs are probed as a whole and shared in at most ten-file batches',async()=>{
  for(const count of [1,5,10,20]){
    const source=files(count),probes=[];let sent;
    const nav={canShare:payload=>{assert.deepEqual(Object.keys(payload),['files']);probes.push(payload.files);return true;},share:payload=>{sent=payload;return Promise.resolve();}};
    const plan=planFileBatches(source,10,nav,true);
    assert.equal(probes[0],source);assert.equal(plan.wholeSupported,true);
    assert.deepEqual(plan.groups.flat(),source);assert.equal(plan.groups.length,Math.ceil(count/10));
    for(const group of plan.groups){const p=shareFiles(group,nav,true);assert.equal(sent.files,group);assert.deepEqual(Object.keys(sent),['files']);assert.equal(await p,'handed-off');}
  }
});
test('a failing whole selection falls back without dropping files; unsupported singles never report a partial plan',()=>{
  const source=files(20);const nav={canShare:({files})=>files.length<=3,share(){}};
  const plan=planFileBatches(source,10,nav,true);assert.equal(plan.wholeSupported,false);
  assert.deepEqual(plan.groups.flat(),source);assert.ok(plan.groups.every(g=>g.length<=3));
  const bad={canShare:({files})=>!files.includes(source[7]),share(){}};
  assert.deepEqual(planFileBatches(source,10,bad,true).groups,[]);
  assert.equal(planFileBatches(source,10,bad,true).unsupported,true);
  assert.equal(supportsFiles(source,nav,false),false);
});
test('manual smaller batches, cancellation, throws and rejection never imply successful receipt',async()=>{
  const source=files(10),nav={canShare:()=>true,share:()=>Promise.resolve()};
  assert.deepEqual(planFileBatches(source,5,nav,true).groups.map(g=>g.length),[5,5]);
  assert.equal(planFileBatches(source,1,nav,true).groups.length,10);
  for(const [name,result] of [['AbortError','cancelled'],['NotAllowedError','failed']]){
    assert.equal(await shareFiles(source,{...nav,share:()=>Promise.reject({name})},true),result);
    assert.equal(await shareFiles(source,{...nav,share:()=>{throw {name};}},true),result);
  }
  assert.equal(await shareFiles(source,{},true),'unsupported');
});
test('only complete confirmed current revisions qualify; queued, uncertain, removed and edited images are excluded',()=>{
  const job={resultFile:files(1)[0],revision:3,resultRevision:3,resultConfirmed:true};
  assert.equal(readyForBatch(job),true);
  for(const patch of [{removed:true},{queued:true},{resultConfirmed:false},{resultFile:null},{revision:4}])assert.equal(readyForBatch({...job,...patch}),false);
});

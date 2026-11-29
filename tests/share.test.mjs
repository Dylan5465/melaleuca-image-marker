import test from 'node:test';
import assert from 'node:assert/strict';
import {supportsFileShare,shareImageFile} from '../src/share.mjs';
test('share sends a prepared PNG File synchronously, without a URL',async()=>{
  const file=new File(['fictional'],'marked.png',{type:'image/png'});let called=false;
  const nav={canShare:({files})=>files[0]===file,share:payload=>{called=true;assert.deepEqual(Object.keys(payload),['files']);assert.equal(payload.files[0],file);return Promise.resolve();}};
  const pending=shareImageFile(file,nav,true);assert.equal(called,true);assert.equal(await pending,'handed-off');
});
test('unsupported, insecure, cancelled and failed sharing preserve a download fallback',async()=>{
  const file=new File(['fictional'],'marked.png',{type:'image/png'});
  assert.equal(supportsFileShare(file,{},true),false);
  assert.equal(await shareImageFile(file,{},true),'unsupported');
  assert.equal(supportsFileShare(file,{share(){},canShare:()=>true},false),false);
  for(const [name,expected]of [['AbortError','cancelled'],['NotAllowedError','failed']]) {
    assert.equal(await shareImageFile(file,{canShare:()=>true,share:()=>Promise.reject({name})},true),expected);
  }
});

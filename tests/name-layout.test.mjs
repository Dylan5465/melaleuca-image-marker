import test from 'node:test';
import assert from 'node:assert/strict';
import {fixedProfileNameRegions,profileNameRegions,detectAvatar,prominentNameRegion} from '../src/regions.mjs';
import {resolveNameReadings,retainFields,readNameRegion} from '../src/recognition.mjs';
function fixedPixels(w,h,dual=false,footer=false){
 const width=320,height=Math.ceil(h/w*width),factor=w/width,data=new Uint8ClampedArray(width*height*4).fill(255);
 const paint=(x0,y0,x1,y1,color)=>{for(let y=Math.floor(y0);y<Math.ceil(y1);y++)for(let x=Math.floor(x0);x<Math.ceil(x1);x++){const i=(y*width+x)*4;data[i]=color[0];data[i+1]=color[1];data[i+2]=color[2];}};
 const y0=h*.301/factor,y1=h*.321/factor;
 if(dual){paint(width*.26,y0,width*.46,y1,[20,20,20]);paint(width*.54,y0,width*.74,y1,[20,20,20]);}
 else paint(width*.42,y0,width*.58,y1,[20,20,20]);
 if(footer)paint(width*.04,h*.44/factor,width*.96,h*.48/factor,[25,130,60]);
 return {pixels:{data,width,height},anchors:{width:w,height:h,lines:[],names:[],account:null}};
}
test('25–36% white/black centered names work without badge, avatar, account label or successful page OCR',()=>{
 for(const [w,h] of [[1284,2778],[870,1882],[1170,2532]])for(const dual of [false,true]){
  const {pixels,anchors}=fixedPixels(w,h,dual);const found=profileNameRegions(pixels,anchors);
  assert.equal(found.evidence,'fixed-25-36-white-black-centered');
  const r=found.rects[0];assert.ok(r.y0<h*.301&&r.y1>h*.321);assert.ok(r.y0>h*.25&&r.y1<h*.36);
  assert.ok(r.x1-r.x0<w*.8,'exterior horizontal whitespace is removed');
  if(dual){assert.ok(r.x0<w*.26&&r.x1>w*.74,'both name components remain in one crop');}
 }
});
test('a large green action panel below the name cannot redirect the primary crop',()=>{
 const {pixels,anchors}=fixedPixels(870,1882,true,true);const found=profileNameRegions(pixels,anchors);
 assert.ok(found.rects.length);assert.ok(found.rects.every(r=>r.y1<1882*.36));
});
test('prominent fallback includes the earlier header name and works without account anchor',()=>{
 const line=(text,y0,y1,confidence)=>({text,confidence,bbox:{x0:350,y0,x1:520,y1}});
 const a={width:870,height:1882,lines:[line('王小美',566,604,60),line('任務進行狀態',732,754,95)],names:[],account:{x0:67,y0:1280,x1:178,y1:1324}};
 for(const account of [a.account,null]){const r=prominentNameRegion({...a,account});assert.ok(r.y0<566&&r.y1>604);assert.ok(r.y1<732);}
});
test('avatar fallback supports circles larger than the former 12.5% radius limit',()=>{
 const width=160,height=300,data=new Uint8ClampedArray(width*height*4).fill(255);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)if((x-80)**2+(y-90)**2<32**2){const i=(y*width+x)*4;data[i]=80;data[i+1]=100;data[i+2]=120;}
 const found=detectAvatar({data,width,height},height);assert.ok(found);assert.ok((found.x1-found.x0)/2>width*.125);
});
test('a reliable 84-score candidate is visible for review without lowering automatic acceptance',()=>{
 const r={name:'王小明  陳小美',nameConfidence:84,ambiguousName:false};
 const found=resolveNameReadings([r,r],r);assert.equal(found.name,r.name);assert.equal(found.nameConfidence,84);assert.equal(found.ambiguousName,true);assert.equal(found.reason,'low_confidence');
 const merged=retainFields({points:'35',pointsConfidence:96},found);assert.equal(merged.points,'35');assert.equal(merged.name,r.name);assert.equal(merged.automatic,false);
 const pageOnly=resolveNameReadings([],{name:'王小明',nameConfidence:80});assert.equal(pageOnly.name,'王小明');assert.equal(pageOnly.ambiguousName,true);
});
test('rejection reasons distinguish no text, a role label, invalid text and conflicting OCR',()=>{
 assert.equal(readNameRegion({text:'',confidence:0}).reason,'no_text');
 assert.equal(readNameRegion({text:'獨立事業代表',confidence:100}).reason,'interface_only');
 assert.equal(readNameRegion({text:'王小明 123',confidence:90}).reason,'invalid_name_text');
 const found=resolveNameReadings([{name:'王小明',nameConfidence:95},{name:'王小華',nameConfidence:96}]);
 assert.equal(found.reason,'conflicting_readings');assert.equal(found.ambiguousName,true);
});

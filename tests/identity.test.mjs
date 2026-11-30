import test from 'node:test';
import assert from 'node:assert/strict';
import {isPlausibleName,isInterfaceLabel,readNameRegion,suggestFields,combineReadings,retainFields,validateFields,resolveNameReadings} from '../src/recognition.mjs';
import {profileNameRegions,isGreenLabelPixel} from '../src/regions.mjs';
const labels=['獨立事業代表','優惠顧客','產品推廣','總監','聯絡方式','連結至聯絡人','個人帳戶','基本資料'];
test('100% identity/interface labels cannot pass any name candidate or fallback path',()=>{
  for(const label of labels){
    assert.equal(isPlausibleName(label),false);assert.equal(isInterfaceLabel(label),true);
    assert.equal(readNameRegion({text:label,confidence:100}).name,'');
    assert.equal(suggestFields({text:`姓名：${label}\n本月訂貨點數：36`,confidence:100},{profile:true}).name,'');
    assert.equal(suggestFields({text:`姓名 點數\n${label} 36`,confidence:100},{profile:true}).name,'');
    assert.equal(combineReadings({name:label,nameConfidence:100,points:'36',pointsConfidence:96},{name:label,nameConfidence:100,points:'36',pointsConfidence:96}).name,'');
    assert.equal(Boolean(retainFields({},{name:label,nameConfidence:100,points:'36',pointsConfidence:96}).name),false);
    assert.ok(validateFields(label,'36').error);
  }
});
test('complete label lines are excluded while actual single/dual names retain all characters and spaces',()=>{
  const name='王小明  陳小美';
  assert.equal(readNameRegion({text:`獨立事業代表\n${name}`,confidence:100}).name,name);
  assert.equal(readNameRegion({text:'獨立事業代表\n王小明\n陳小美',confidence:100}).name,'王小明 陳小美');
  assert.equal(isPlausibleName('獨立事業代表王小明'),false);
  assert.equal(isPlausibleName('二星總監'),false);
  for(const value of ['林總文','林總監','林聯華','王基本','龔𠮷璟','龔鈺慈 陳小美'])assert.equal(isPlausibleName(value),true);
  assert.equal(readNameRegion({text:'獨立事業代表 王小明',confidence:100}).name,'');
});
test('actual cropped name readings can recover after a label, without a fixed surname list',()=>{
  const good={name:'龔鈺慈  陳小美',nameConfidence:96,ambiguousName:false};
  const label={name:'獨立事業代表',nameConfidence:100};
  assert.equal(resolveNameReadings([label,good,good],label).name,good.name);
  assert.equal(resolveNameReadings([good,{...good,name:'龔鈺慈 陳小華'}],{}).ambiguousName,true);
  assert.equal(resolveNameReadings([good],{}).ambiguousName,true);
  assert.equal(retainFields({points:'36',pointsConfidence:96},label).points,'36');
});
function pixelsAndAnchors(withName=true){
  const width=400,height=600,data=new Uint8ClampedArray(width*height*4);
  for(let i=0;i<data.length;i+=4){data[i]=235;data[i+1]=225;data[i+2]=246;data[i+3]=255;}
  const rect=(x0,y0,x1,y1,color)=>{for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=(y*width+x)*4;data[i]=color[0];data[i+1]=color[1];data[i+2]=color[2];}};
  rect(110,190,290,210,[25,130,70]);if(withName)rect(115,240,285,270,[20,20,20]);rect(120,330,280,355,[20,20,20]);
  const line=(text,y0,y1,confidence=100)=>({text,confidence,bbox:{x0:110,y0,x1:290,y1}});
  const lines=[line('獨立事業代表',190,210),...(withName?[line('王小明',240,270,40)]:[]),line('7',330,355)];
  return {pixels:{data,width,height},anchors:{width,height,lines,names:[],account:{x0:20,y0:490,x1:150,y1:520}},avatar:{x0:160,y0:40,x1:240,y1:120}};
}
test('green label bottom + centered black row override label confidence and stop before task numbers',()=>{
  const {pixels,anchors,avatar}=pixelsAndAnchors();const found=profileNameRegions(pixels,anchors,avatar);
  assert.equal(found.evidence,'badge-bottom+black-row');assert.ok(found.rects.length);
  for(const rect of found.rects){assert.ok(rect.y0>210);assert.ok(rect.y0<240&&rect.y1>270);assert.ok(rect.y1<330);}
});
test('a colored label without a black name leaves only the name field unresolved',()=>{
  const {pixels,anchors,avatar}=pixelsAndAnchors(false);assert.deepEqual(profileNameRegions(pixels,anchors,avatar).rects,[]);
});
test('antialiasing on dark text is not a green identity label',()=>{
  assert.equal(isGreenLabelPixel(60,90,76),false);
  assert.equal(isGreenLabelPixel(21,56,41),false);
  assert.equal(isGreenLabelPixel(24,123,67),true);
});
test('a green contact control is not a member identity anchor',()=>{
  const {pixels,anchors,avatar}=pixelsAndAnchors();anchors.lines[0].text='聯絡方式';
  assert.notEqual(profileNameRegions(pixels,anchors,avatar).evidence,'badge-bottom+black-row');
});

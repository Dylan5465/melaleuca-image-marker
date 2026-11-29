import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePoints,validateFields,suggestFields,combineReadings} from '../src/recognition.mjs';

test('points accept zero, decimal and valid comma groups without rounding',()=>{
  assert.equal(normalizePoints('０'), '0');
  assert.equal(normalizePoints('35.50點'),'35.5');
  assert.equal(normalizePoints('1,234.25'),'1234.25');
  for(const text of ['1,2','-1','1e3','35..5','','NaN','23/11','2026-11-30','1.234']) assert.equal(normalizePoints(text),null);
});
test('high confidence unambiguous labels can render automatically',()=>{
  const value=suggestFields({text:'姓名：王小美\n本月點數：35.5點',confidence:95});
  assert.equal(value.name,'王小美');assert.equal(value.points,'35.5');assert.equal(value.automatic,true);
});
test('single-member 姓名 / 點數 template supports inline, separate and table headings',()=>{
  for(const text of ['姓名：王小美\n點數：35.5','姓名\n王小美\n點數\n35.5','姓名 點數\n王小美 35.5','姓名：王小美\n本月訂購點數\n35.5']) {
    const result=suggestFields({text,confidence:95},{profile:true});
    assert.equal(result.name,'王小美');assert.equal(result.points,'35.5');assert.equal(result.automatic,true);
  }
});
test('prominent unlabelled profile name and nearby header number are recognized spatially',()=>{
  const line=(text,confidence,bbox)=>({text,confidence,bbox});
  const data={text:'王小美\n35.5\n點數\n測試畫面',blocks:[{paragraphs:[{lines:[
    line('王小美',96,{x0:80,y0:120,x1:400,y1:210}),
    line('35.5',96,{x0:500,y0:230,x1:650,y1:300}),
    line('點數',96,{x0:500,y0:310,x1:600,y1:340}),
    line('測試畫面',96,{x0:80,y0:800,x1:300,y1:820}),
  ]}]}]};
  const result=suggestFields(data,{width:1080,height:1500,profile:true});
  assert.equal(result.name,'王小美');assert.equal(result.points,'35.5');assert.equal(result.automatic,true);
});
test('multiple people, competing values and insufficient confidence still prevent automatic output',()=>{
  const conflict=suggestFields({text:'姓名 點數\n王小美 35\n林小明 40',confidence:98},{profile:true});
  assert.equal(conflict.automatic,false);assert.equal(conflict.name,'');assert.equal(conflict.points,'');
  assert.equal(suggestFields({text:'姓名王小美\n點數35\n上月點數50',confidence:95},{profile:true}).automatic,false);
  assert.equal(suggestFields({text:'姓名王小美\n本月點數35',confidence:75},{profile:true}).automatic,false);
});
test('value word scores exclude punctuation but cannot inherit high label confidence',()=>{
  const data=confidence=>({text:'姓名：王小美\n本月點數：35',blocks:[{paragraphs:[{lines:[
    {text:'姓名:王小美',confidence:78,words:[{text:'姓名:',confidence:63},{text:'王',confidence},{text:'小美',confidence:96}]},
    {text:'本月點數:35',confidence:95},
  ]}]}]});
  assert.equal(suggestFields(data(71)).automatic,true);
  assert.equal(suggestFields(data(20)).automatic,false);
});
test('two sizes may confirm matching fields; disagreements or two weak readings never auto-render',()=>{
  const first={name:'王小美',points:'35.5',nameConfidence:90,pointsConfidence:75,raw:'first'};
  const second={...first,nameConfidence:80,pointsConfidence:90,raw:'second'};
  assert.equal(combineReadings(first,second).automatic,true);
  assert.equal(combineReadings(first,{...second,name:'王小華'}).automatic,false);
  assert.equal(combineReadings(first,{...second,points:'355'}).points,'');
  assert.equal(combineReadings(first,{...second,ambiguousPoints:true}).automatic,false);
  assert.equal(combineReadings({...first,nameConfidence:70},second).automatic,false);
});
test('conflicting or low confidence candidates never silently win',()=>{
  const value=suggestFields({text:'姓名：王小美\n姓名：林小明\n本月點數：35\n本月點數：40',confidence:95});
  assert.equal(value.name,'');assert.equal(value.points,'');assert.equal(value.ambiguousPoints,true);
  assert.equal(suggestFields({text:'姓名：王小美\n本月點數：35',confidence:25}).name,'');
});
test('order/date/previous-month numbers cannot be inferred as current monthly points',()=>{
  for(const text of ['訂單點數：45','點數：45','上月點數：45','購買日期：2026-11-30','總金額：3599','王小美']) {
    const value=suggestFields({text,confidence:99});assert.equal(value.points,'');assert.equal(value.name,'');
  }
});
test('manual fields validate before composition',()=>{
  assert.deepEqual(validateFields(' 王小美 ','35.00'),{name:'王小美',points:'35'});
  assert.ok(validateFields('','35').error);assert.ok(validateFields('王\n小美','35').error);
  assert.ok(validateFields('<script>','35').error);assert.ok(validateFields('王小美','錯誤').error);
});

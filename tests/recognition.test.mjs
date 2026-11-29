import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePoints,validateFields,suggestFields} from '../src/recognition.mjs';

test('points accept zero, decimal and valid comma groups without rounding',()=>{
  assert.equal(normalizePoints('０'), '0');
  assert.equal(normalizePoints('35.50點'),'35.5');
  assert.equal(normalizePoints('1,234.25'),'1234.25');
  for(const text of ['1,2','-1','1e3','35..5','','NaN','23/11','2026-11-30','1.234']) assert.equal(normalizePoints(text),null);
});
test('unambiguous explicit labels are suggestions requiring confirmation',()=>{
  const value=suggestFields({text:'姓名：王小美\n本月點數：35.5點',confidence:95});
  assert.equal(value.name,'王小美');assert.equal(value.points,'35.5');assert.equal(value.needsReview,true);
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

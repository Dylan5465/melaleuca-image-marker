import test from 'node:test';
import assert from 'node:assert/strict';
import {findAnchors,accountPointsSearch,numberBelowLabel,detectAvatar,nameUnderAvatar,boundRect} from '../src/regions.mjs';
import {parametersForMode} from '../src/ocr.mjs';
const line=(text,x0,y0,x1,y1)=>({text,confidence:96,bbox:{x0,y0,x1,y1}});
const data=lines=>({blocks:[{paragraphs:[{lines}]}]});
test('monthly label anchors its own below/right value; tasks, amounts and dates are outside the crop',()=>{
  const lines=[line('帳戶資訊',30,500,180,535),line('本月訂貨點數',600,500,900,535),line('38',720,560,800,620),line('任務 7',30,560,180,620),line('9999',100,800,250,850),line('2026/11/30',600,900,900,930)];
  const anchors=findAnchors(data(lines),1080,2340);assert.equal(anchors.monthly.length,1);
  const {rect,ambiguous}=numberBelowLabel(anchors.monthly[0],lines,1080,2340);
  assert.equal(ambiguous,false);assert.ok(rect.x0>600&&rect.y1<700);
  const search=accountPointsSearch(anchors);assert.ok(search.x0>=1080*.4&&search.y0<500&&search.y1>600);
  assert.equal(numberBelowLabel(anchors.monthly[0],[...lines,line('100',710,640,810,675)],1080,2340).ambiguous,true);
});
test('narrow-screen wrapped monthly label joins only adjacent same-column pieces',()=>{
  const correct=findAnchors(data([line('本月訂貨',600,500,850,530),line('點數',650,535,750,565)]),1080,2340);
  assert.equal(correct.monthly.length,1);
  assert.equal(findAnchors(data([line('本月訂貨',50,500,250,530),line('點數',650,535,750,565)]),1080,2340).monthly.length,0);
});
test('a year beside the heading cannot replace the number underneath it',()=>{
  const label={x0:600,y0:500,x1:850,y1:535};
  const neighbor={...line('2026',870,500,970,535),words:[line('2026',870,500,970,535)]};
  const found=numberBelowLabel(label,[neighbor,line('38',700,560,780,620)],1080,2340);
  assert.ok(found.rect.y0>535);assert.ok(found.rect.y1<700);
});
test('name crop lies directly below detected avatar, spanning full width for dual names and clipping before account data',()=>{
  const avatar={x0:400,y0:200,x1:600,y1:400};const rect=nameUnderAvatar(avatar,1080,2340,{y0:580});
  assert.ok(rect.x0<100&&rect.x1>900);assert.ok(rect.y0>400&&rect.y1<=580);
  assert.equal(nameUnderAvatar(null,1080,2340),null);
  assert.equal(boundRect({x0:5,y0:10,x1:0,y1:0},100,100),null);
});
test('pixel avatar detector rejects a blank image and finds a single circle without a name list',()=>{
  const width=160,height=200;const pixels=new Uint8ClampedArray(width*height*4).fill(255);
  assert.equal(detectAvatar({data:pixels,width,height},height),null);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)if((x-80)**2+(y-60)**2<18**2){const i=(y*width+x)*4;pixels[i]=20;pixels[i+1]=110;pixels[i+2]=60;}
  const avatar=detectAvatar({data:pixels,width,height},height);
  assert.ok(avatar);assert.ok(Math.abs((avatar.x0+avatar.x1)/2-80)<6);
});
test('number mode restricts digits and every subsequent name call restores Chinese/space recognition',()=>{
  assert.equal(parametersForMode('number').tessedit_pageseg_mode,'7');
  assert.equal(parametersForMode('single-number').tessedit_pageseg_mode,'10');
  assert.equal(parametersForMode('number').tessedit_char_whitelist,'0123456789.,');
  assert.equal(parametersForMode('name').tessedit_char_whitelist,'');
  assert.equal(parametersForMode('name').classify_bln_numeric_mode,'0');
  assert.equal(parametersForMode('name').preserve_interword_spaces,'1');
});

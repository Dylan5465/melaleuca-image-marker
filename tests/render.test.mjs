import test from 'node:test';
import assert from 'node:assert/strict';
import {fitCanvasSize,overlayLayout} from '../src/render.mjs';
test('normal images preserve dimensions; very long images preserve full aspect ratio within mobile limits',()=>{
  assert.deepEqual(fitCanvasSize(1080,1500),{width:1080,height:1500,scaled:false});
  const size=fitCanvasSize(1284,30000);
  assert.ok(size.width*size.height<=16777216);assert.ok(size.height<=16384);
  assert.ok(Math.abs(size.width/size.height-1284/30000)<1/size.height);
});
test('overlay has exactly two centered lines and avoids a covered middle text region',()=>{
  const ctx={measureText:text=>({width:text.length*70})};
  const layout=overlayLayout(ctx,1080,1500,'王小美','35.5',[{x0:0,x1:1080,y0:550,y1:780}]);
  assert.deepEqual(layout.lines,['姓名：王小美','本月點數：35.5點']);
  assert.ok(layout.font>50);assert.ok(layout.top>=0&&layout.bottom<=1500);
  const overlap=(top,bottom)=>Math.max(0,Math.min(bottom,780)-Math.max(top,550));
  const half=(layout.bottom-layout.top)/2;
  assert.ok(overlap(layout.top,layout.bottom)<overlap(645-half,645+half));
});

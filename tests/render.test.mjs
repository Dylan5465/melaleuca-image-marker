import test from 'node:test';
import assert from 'node:assert/strict';
import {fitCanvasSize,overlayLayout} from '../src/render.mjs';
test('normal images preserve dimensions; very long images preserve full aspect ratio within mobile limits',()=>{
  assert.deepEqual(fitCanvasSize(1080,1500),{width:1080,height:1500,scaled:false});
  const size=fitCanvasSize(1284,30000);
  assert.ok(size.width*size.height<=16777216);assert.ok(size.height<=16384);
  assert.ok(Math.abs(size.width/size.height-1284/30000)<1/size.height);
});
test('fixed overlay is points first, complete spaced name below, with no added labels',()=>{
  const ctx={measureText:text=>({width:text.length*70})};
  const layout=overlayLayout(ctx,1080,1500,'王小明  陳小美','38');
  assert.deepEqual(layout.lines,['38點','王小明  陳小美']);
  assert.ok(layout.font>100);assert.ok(layout.top>=0&&layout.bottom<=1500);
  const firstY=layout.center-layout.gap/2;assert.equal(firstY,1500*.38);
  assert.ok(layout.center+layout.gap/2>firstY);
});

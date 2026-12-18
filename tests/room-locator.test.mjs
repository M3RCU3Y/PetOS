import {test} from "node:test";
import assert from "node:assert/strict";
import {roomMarkerPoint} from "../src/app/roomLocator.ts";
test("locator translates only the currently renderable Room area, not elsewhere",()=>{
  const room={x:-800,y:120,width:680,height:560},surface={width:320,height:560};
  assert.deepEqual(roomMarkerPoint({x:-760.2,y:630.8},room,surface),{x:39,y:510});
  assert.deepEqual(roomMarkerPoint({x:-480.01,y:679.99},room,surface),{x:319,y:559});
  assert.equal(roomMarkerPoint({x:-479,y:630},room,surface),null);
  assert.equal(roomMarkerPoint({x:-810,y:630},room,surface),null);
  assert.equal(roomMarkerPoint({x:-760,y:680},room,surface),null);
  assert.equal(roomMarkerPoint({x:-760,y:100},room,surface),null);
  assert.equal(roomMarkerPoint({x:Infinity,y:630},room,surface),null);
  assert.equal(roomMarkerPoint({x:-760,y:630},room,{width:0,height:0}),null);
});

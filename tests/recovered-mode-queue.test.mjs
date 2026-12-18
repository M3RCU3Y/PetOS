import test from "node:test";
import assert from "node:assert/strict";
import {ModeQueue} from "../src/app/modeQueue.ts";
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
const tick=()=>new Promise(r=>setImmediate(r));

test("hung show bounds each request; late completion only sends owned Hide",async()=>{
  const show=deferred(),calls=[];
  const queue=new ModeQueue(mode=>{calls.push(mode);return show.promise;},async()=>calls.push("owned hide"),20);
  assert.equal(await queue.request("overlay"),"unknown");
  assert.equal(await queue.request("room"),"blocked");
  assert.deepEqual(calls,["overlay"]);
  show.resolve();await tick();
  assert.deepEqual(calls,["overlay","owned hide"]);
});
test("Hide fences stale commands; newest explicit intent goes after cleanup",async()=>{
  const show=deferred(),hide=deferred(),calls=[];
  const queue=new ModeQueue(async mode=>{calls.push(mode);if(mode==="overlay")await show.promise;},()=>{calls.push("owned hide");return hide.promise;},150);
  const obsolete=queue.request("overlay");
  queue.hidden();
  const older=queue.request("interact"),latest=queue.request("room");
  assert.equal(await older,"superseded");
  show.resolve();assert.equal(await obsolete,"superseded");
  assert.deepEqual(calls,["overlay","owned hide"]);
  hide.resolve();assert.equal(await latest,"applied");
  assert.deepEqual(calls,["overlay","owned hide","room"]);
});
test("failed owned Hide refuses a queued show; explicit retry can recover",async()=>{
  let attempts=0;const show=deferred(),calls=[];
  const queue=new ModeQueue(async m=>{calls.push(m);if(m==="overlay")await show.promise;},async()=>{
    calls.push("owned hide");if(++attempts===1)throw new Error("denied");
  },150);
  const obsolete=queue.request("overlay");
  queue.hidden();
  const unsafe=queue.request("interact");
  show.resolve();assert.equal(await obsolete,"superseded");
  assert.equal(await unsafe,"blocked");
  assert.equal(await queue.request("room"),"applied");
  assert.deepEqual(calls,["overlay","owned hide","owned hide","room"]);
});

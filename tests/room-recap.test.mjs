import {test} from "node:test";
import assert from "node:assert/strict";
import {roomRecap} from "../dist/src/core/roomRecap.js";
import {localDay} from "../dist/src/core/moments.js";
test("a recap reads today's observed events, deduplicates them and never invents outcomes",()=>{
  const now=new Date(2026,11,17,10).getTime(),day=localDay(now);
  const m=(kind,note,atMs=now-5)=>({kind,note,atMs});
  const memory=[m("sleep","Settled down to sleep",now-86400000),m("play","Heading to the yarn"),
    m("play","Tapped the yarn"),m("play","Tapped the yarn"),m("petting","Enjoyed a gentle brushing"),
    m("play","Caught three paper fish",now+1),m("discovery","Unknown imported text")];
  const pet={dailyMoment:{kind:"water",day}};
  const before=structuredClone({pet,memory});
  assert.deepEqual(roomRecap(pet,memory,now).map(r=>r.text),["Enjoyed a brush","Tapped the yarn","You put out water"]);
  assert.deepEqual({pet,memory},before);
  assert.deepEqual(roomRecap({dailyMoment:{kind:"play",day}},[m("play","Heading to the yarn")],now),[]);
  assert.deepEqual(roomRecap(pet,memory,now+86400000),[]);
});

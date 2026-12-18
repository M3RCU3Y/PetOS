import test from "node:test";
import assert from "node:assert/strict";
import {describeSoundPreferences,quietHoursActive} from "../dist/src/app/quietHours.js";

const at=(hour,minute=0)=>new Date(2026,11,17,hour,minute);
test("quiet hours use local clock boundaries, including midnight, and can be disabled independently",()=>{
  assert.deepEqual([[21,59],[22,0],[23,59],[0,0],[7,59],[8,0]].map(([h,m])=>quietHoursActive(true,at(h,m))),
    [false,true,true,true,true,false]);
  assert.equal(quietHoursActive(false,at(2)),false);
});

test("manual mute and zero volume are still visible while the scheduled gate is active",()=>{
  assert.deepEqual(describeSoundPreferences(false,.7,true,at(1)),{
    status:"Muted manually. Quiet hours active now.",label:"Enable sounds (quiet hours still apply)",silent:true
  });
  const zero=describeSoundPreferences(true,0,true,at(8));
  assert.equal(zero.status,"Volume is zero. Quiet hours scheduled.");
  assert.equal(zero.silent,true);
  assert.equal(describeSoundPreferences(true,.7,true,at(8)).silent,false);
});

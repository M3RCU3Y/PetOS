import {test} from "node:test";
import assert from "node:assert/strict";
import {Pet} from "../dist/src/core/pet.js";
import {calmDesktop} from "../dist/src/core/world.js";
import {STARTERS} from "../dist/src/core/companions.js";
import {strokeCue} from "../dist/src/app/strokeCue.js";

const now=1_800_000_000_000;
const make=(name)=>{
  const starter=STARTERS.find(p=>p.name===name);
  const p=new Pet({id:"renamed-fixture",name:"No name dependency",species:"cat",nowMs:now-3000,personality:starter.personality});
  Object.assign(p.state,{behavior:"sit"});
  Object.assign(p.state.body,{grounded:true,held:false,velocity:{x:0,y:0}});
  Object.assign(p.state.affect,{valence:.62,stress:.12});
  return p;
};
test("a real accepted stroke layers two temperaments without changing care or persisting the pose",()=>{
  for(const [name,kind] of [["Leo","lean"],["Sora","restful"]]){
    const pet=make(name),s=pet.state;
    assert.equal(strokeCue(s,now,false),undefined);
    pet.receivePetting(calmDesktop(now),.55);
    const snapshot=structuredClone(s);
    assert.equal(strokeCue(s,now+400,false).kind,kind);
    assert.deepEqual(strokeCue(s,now+200,true),{kind,amount:1});
    assert.deepEqual(strokeCue(s,now+950,true),{kind,amount:1});
    assert.equal(strokeCue(s,now+1100,false),undefined);
    assert.deepEqual(s,snapshot);
    const saved=pet.save();
    assert.equal(saved.state.strokeSeenMs,undefined);
    assert.equal(saved.state.lastPettingMs,now);
    assert.equal(strokeCue(Pet.fromSave(saved).state,now+400,true),undefined);
  }
});

test("meals, active kneading, learned greetings, motion and later interactions take precedence",()=>{
  const pet=make("Leo"),s=pet.state;
  pet.receivePetting(calmDesktop(now),.55);
  for(const override of [
    {behavior:"sleep"},{behavior:"play_toy"},{behavior:"eat"},{kneadingSinceMs:now},
    {greetingSinceMs:now,learnedGreeting:"wave"},{nookPhase:"sniff"},{lastInteractionMs:now+1},
    {body:{...s.body,held:true}},{body:{...s.body,velocity:{x:8,y:0}}}
  ])assert.equal(strokeCue({...s,...override},now+400,true),undefined);
  const curious=make("Pepper");
  curious.receivePetting(calmDesktop(now),.55);
  assert.equal(strokeCue(curious.state,now+400,true),undefined);
});

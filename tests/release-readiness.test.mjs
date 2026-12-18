import {test} from "node:test";
import assert from "node:assert/strict";
import {FurnitureSpaces} from "../dist/src/app/layout.js";
import {Pet} from "../dist/src/core/pet.js";
import {PetOSSimulation} from "../dist/src/core/simulation.js";
import {LEO,TEMPERAMENTS} from "../dist/src/core/companions.js";
import {localDay,roomMoment,rememberMoment} from "../dist/src/core/moments.js";
import {BrowserPersistence,DEFAULT_SETTINGS,normalizeWorld} from "../dist/src/core/persistence.js";

const day0=new Date(2026,11,16,23,53).getTime();
const day1=new Date(2026,11,17,0,4).getTime();
const make=()=>new Pet({id:"unchanging-leo",name:"Leo",species:"cat",nowMs:day0,personality:TEMPERAMENTS.Playful});
const fixture=()=>{
  const sim=new PetOSSimulation(),pet=make();sim.addPet(pet,LEO);
  return {version:1,settings:{...DEFAULT_SETTINGS},pets:sim.records(),objects:[]};
};
function localStore(t,seed={}){
  const data=new Map(Object.entries(seed));
  const orig=globalThis.localStorage;
  globalThis.localStorage={getItem:key=>data.get(key)??null,
    setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
  t.after(()=>{if(orig===undefined)delete globalThis.localStorage;else globalThis.localStorage=orig;});
  return data;
}

test("local day rollover never penalizes or retroactively ages a pet",()=>{
  const pet=make(),need={...pet.state.drives};
  assert.equal(localDay(day0),"2026-12-16");
  assert.equal(roomMoment(pet.state,day0,false,false).action,"pet");
  rememberMoment(pet.state,"hello",day0);
  assert.match(roomMoment(pet.state,day0,false,false).text,/That’s plenty/);
  const restored=Pet.fromSave(pet.save());
  assert.deepEqual(restored.state.dailyMoment,{day:"2026-12-16",kind:"hello"});
  assert.equal(roomMoment(restored.state,day1,false,false).action,"pet");
  assert.deepEqual(restored.state.drives,need);
  assert.equal(restored.state.id,pet.state.id);
});

test("sleeping and paused cats are not nudged, and a real need can outrank a recent hello",()=>{
  const {state}=make();
  rememberMoment(state,"hello",day0);
  state.drives.thirst=.63;
  assert.equal(roomMoment(state,day0,false,false).action,"water");
  assert.equal(roomMoment(state,day0,true,false).action,undefined);
  assert.equal(roomMoment(state,day0,false,true).action,undefined);
  state.behavior="drink";
  assert.match(roomMoment(state,day0,false,false).text,/found their bowl/);
});

test("interrupted play offers a fresh explicit retry without recording a play moment",()=>{
  const {state}=make();
  rememberMoment(state,"hello",day0);
  Object.assign(state.drives,{hunger:.05,thirst:.05,fatigue:.05});
  assert.match(roomMoment(state,day0,false,false,()=>"busy","approaching").text,/heading to the yarn/);
  const paused=roomMoment(state,day0,false,true,()=>"ready","paused");
  assert.match(paused.text,/stopped when you paused/);
  assert.equal(paused.action,undefined);
  assert.equal(roomMoment(state,day0,false,false,()=>"ready","paused").button,"Try play again");
  assert.equal(roomMoment(state,day0,false,false,()=>"unavailable","interrupted").action,"habitat");
  assert.equal(roomMoment(state,day0,false,false,()=>"busy","interrupted").action,undefined);
  assert.equal(state.dailyMoment.kind,"hello");
  state.drives.thirst=.72;
  assert.equal(roomMoment(state,day0,false,false,()=>"ready","paused").action,"water");
});

test("undo reverts only the last identity and trait edit, keeping care and learning",()=>{
  const sim=new PetOSSimulation(),pet=make();
  sim.addPet(pet,LEO);
  assert.equal(sim.editPet(pet.state.id,pet.state.name,LEO,{}),false);
  assert.equal(sim.canUndoPetEdit(pet.state.id),false);
  const base=pet.state.personality.curiosity;
  assert.equal(sim.editPet(pet.state.id,"Sunny",{...LEO,ears:"folded"},{curiosity:.51}),true);
  pet.state.personality.curiosity+=.015;
  pet.state.drives.hunger=.12;
  rememberMoment(pet.state,"food",day0);
  assert.equal(sim.undoPetEdit(pet.state.id),true);
  assert.equal(pet.state.name,"Leo");
  assert.equal(sim.appearances.get(pet.state.id).ears,"upright");
  assert.equal(pet.state.drives.hunger,.12);
  assert.equal(pet.state.dailyMoment.kind,"food");
  assert.ok(Math.abs(base+.015-pet.state.personality.curiosity)<1e-10);
  assert.equal(sim.records().length,1);
  assert.equal(sim.canUndoPetEdit(pet.state.id),false);
});

test("an old save keeps every ID, and a deliberately empty home stays empty",()=>{
  const old=fixture();delete old.settings.welcomeSeen;
  const restored=normalizeWorld(old);
  assert.equal(restored.pets[0].save.state.id,"unchanging-leo");
  assert.equal(restored.settings.welcomeSeen,true);
  assert.equal(normalizeWorld({...old,pets:[]}).pets.length,0);
});

test("a newer primary save never falls back to the older backup or gets overwritten",t=>{
  const future=JSON.stringify({version:12,pets:[{format:"later"}],objects:[]});
  const good=JSON.stringify(fixture());
  const stored=localStore(t,{"primary":future,"backup":good});
  const store=new BrowserPersistence("primary","backup");
  assert.deepEqual(store.inspect(),{kind:"blocked",reason:"future"});
  assert.equal(store.save(fixture()),false);
  assert.equal(store.import(good),false);
  store.clear();
  assert.equal(stored.get("primary"),future);
  assert.equal(stored.get("backup"),good);
});

test("recovers a verified backup and preserves damaged primary bytes without clobbering the backup",t=>{
  const good=JSON.stringify(fixture()),bad='{"damaged":';
  const stored=localStore(t,{"primary":bad,"backup":good});
  const store=new BrowserPersistence("primary","backup"),result=store.inspect();
  assert.ok(result.kind==="ready"&&result.recovered);
  assert.equal(stored.get("primary"),bad);
  assert.equal(store.save(result.state),true);
  assert.equal(stored.get("primary:recovery"),bad);
  assert.equal(stored.get("backup"),good);
  assert.equal(store.load().pets[0].save.state.id,"unchanging-leo");
});

test("two invalid copies are protected, not mistaken for an intentionally empty house",t=>{
  const stored=localStore(t,{"primary":'{"pets":[]}',"backup":"null"});
  const store=new BrowserPersistence("primary","backup");
  assert.deepEqual(store.inspect(),{kind:"blocked",reason:"damaged"});
  assert.equal(store.save(fixture()),false);
  assert.equal(stored.get("primary"),'{"pets":[]}');
});


test("desktop decoration never moves or replaces the saved loft furniture",()=>{
  const initial={x:0,y:0,width:1200,height:670};
  const closet={id:"leo-bed",kind:"bed",position:{x:320,y:670},radius:38};
  const active=[closet];
  const spaces=new FurnitureSpaces(active,[initial]);
  assert.equal(spaces.entered(false),true);
  assert.deepEqual(active,[]);
  spaces.position([{x:-1920,y:120,width:1360,height:768}],1);
  active.push({id:"temporary-water",kind:"bowl",contents:"water",position:{x:-1700,y:888},radius:18});
  spaces.position([{x:0,y:0,width:960,height:720}],1);
  assert.deepEqual(spaces.savedObjects(),[closet]);
  assert.deepEqual(closet.position,{x:320,y:670});
  assert.equal(spaces.entered(true),true);
  assert.deepEqual(active,[closet]);
  assert.equal(spaces.position([initial],1),false);
  assert.equal(spaces.entered(false),true);
  assert.equal(active[0].id,"temporary-water");
  assert.deepEqual(spaces.savedObjects(),[closet]);
});

test("first hello and room activity prompts never invent yarn, sleep, or a completed visit",()=>{
  const now=Date.now();
  const pet=new Pet({id:"welcome-miso",name:"Miso",species:"cat",nowMs:now,personality:{playfulness:.95}});
  pet.state.drives.play=.92;
  assert.match(roomMoment(pet.state,now,false,false,()=>"unavailable").text,/just moved in/);
  assert.equal(roomMoment(pet.state,now,false,false,()=>"unavailable").action,"pet");
  const later=now+90_001;
  pet.state.nookPhase="approach";
  assert.doesNotMatch(roomMoment(pet.state,later,true,false).text,/dozing|sleeping/);
  delete pet.state.nookPhase;
  assert.equal(roomMoment(pet.state,later,false,false,()=>"unavailable").action,"habitat");
  assert.equal(roomMoment(pet.state,later,false,false,()=>"ready").action,"play");
  assert.equal(roomMoment(pet.state,later,false,false,()=>"busy").action,undefined);
  assert.notEqual(roomMoment(pet.state,later,false,false).action,"play");
  rememberMoment(pet.state,"hello",now);
  assert.match(roomMoment(pet.state,now,false,false,()=>"unavailable").text,/said hello to Miso/);
});

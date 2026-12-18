import test from "node:test";
import assert from "node:assert/strict";
import { Pet } from "../dist/src/core/pet.js";
import { PetOSSimulation } from "../dist/src/core/simulation.js";
import { calmDesktop } from "../dist/src/core/world.js";
import { fitHabitat } from "../dist/src/app/layout.js";
import { rooftop } from "../dist/src/app/bridge.js";

const noon = new Date(2026, 11, 12, 12).getTime();
const create = (species="cat")=>new Pet({id:"native",name:"Pepper",species,nowMs:noon,x:300,y:1040});
const frame = (nowMs, extras={}) => ({
  ...calmDesktop(nowMs),cursorPosition:{x:1000,y:0},cursorSpeed:0,cursorButtons:0,...extras
});

test("a patrol picks a reachable destination and moves without a cursor or fake window",()=>{
  const pet=create(), sim=new PetOSSimulation();
  sim.addPet(pet);
  const morning=new Date(2026,11,12,8).getTime();
  for(const offset of [0,6500,15000])sim.tick(frame(morning+offset));
  assert.equal(pet.state.behavior,"walk");
  const target=pet.state.body.target;
  assert.ok(target && target.x>0 && target.x<1920);
  for(let i=1;i<=40;i++)sim.tick(frame(morning+15000+i*16));
  assert.deepEqual(pet.state.body.target,target);
  assert.ok(Math.abs(pet.state.body.position.x-300)>25);
});

test("feeding follows the bowl and only satisfies hunger at contact",()=>{
  const pet=create(),sim=new PetOSSimulation();
  sim.addPet(pet);
  const bowl={id:"dish",kind:"bowl",contents:"food",position:{x:680,y:1040},radius:18};
  sim.addObject(bowl);
  pet.invite("eat",noon,5000,bowl.id);
  for(let i=0;i<30;i++)sim.tick(frame(noon+i*16));
  assert.ok(pet.state.drives.hunger>=.12);
  bowl.position.x=pet.state.body.position.x+24;
  for(let i=30;i<105;i++)sim.tick(frame(noon+i*16));
  assert.ok(pet.state.drives.hunger<.10);
});

test("focus work settles pets, direct care interrupts it, then quiet resumes",()=>{
  const pet=create(),sim=new PetOSSimulation();
  sim.addPet(pet);
  const focusAt = ms=>sim.tick(frame(noon+ms,{focusWork:true}));
  focusAt(10);
  assert.equal(pet.state.behavior,"sit");
  pet.invite("groom",noon+20,2500);
  focusAt(150);
  assert.equal(pet.state.behavior,"groom");
  focusAt(3000);
  assert.equal(pet.state.behavior,"sit");
});

test("removing an invited toy releases the pet's target",()=>{
  const pet=create(),sim=new PetOSSimulation();
  sim.addPet(pet);
  sim.addObject({id:"yarn",kind:"ball",radius:12,position:{x:500,y:1040}});
  pet.invite("play_toy",noon,8000,"yarn");
  sim.tick(frame(noon+100));
  assert.equal(pet.state.behaviorTargetId,"yarn");
  sim.removeObject("yarn");
  sim.tick(frame(noon+200));
  assert.notEqual(pet.state.behaviorTargetId,"yarn");
});

test("a stroke pauses roaming, but never cancels a grooming session or nap",()=>{
  const pet=create(),sim=new PetOSSimulation();
  sim.addPet(pet);
  pet.state.behavior="walk";
  pet.receivePetting(calmDesktop(noon+1));
  sim.tick(frame(noon+80));
  assert.equal(pet.state.behavior,"sit");
  assert.equal(pet.state.lastPettingMs,noon+1);
  pet.invite("groom",noon+200,2200);
  pet.receivePetting(calmDesktop(noon+300));
  sim.tick(frame(noon+400));
  assert.equal(pet.state.behavior,"groom");
  const nap=create();nap.state.behavior="sleep";
  nap.receivePetting(calmDesktop(noon+500));
  assert.equal(nap.state.lastPettingMs,undefined);
});

test("the walking surface clears the taskbar on short and tall screens",()=>{
  assert.equal(rooftop(720),648);
  assert.equal(rooftop(400),346);
  assert.equal(rooftop(1000),900);
});

test("hidden and restored viewports preserve spacing, ground level and shelf height",()=>{
  const body=create().state.body;
  body.position={x:300,y:648};body.surfaceId="taskbar:browser";
  const items=[{radius:12,position:{x:600,y:648}},{radius:18,position:{x:900,y:324}}];
  const desktop={width:1200,height:720},mobile={width:400,height:800};
  fitHabitat([body],items,desktop,{width:1,height:0});
  assert.deepEqual(body.position,{x:300,y:648});
  assert.equal(items[0].position.x,600);
  fitHabitat([body],items,desktop,mobile);
  assert.deepEqual(body.position,{x:100,y:720});
  assert.equal(body.surfaceId,null);
  assert.deepEqual(items[1].position,{x:300,y:360});
  fitHabitat([body],items,mobile,desktop);
  assert.deepEqual(items[0].position,{x:600,y:648});
});

test("legacy layouts clamped to the left edge recover without replacing pets or furniture",()=>{
  const bodies=[create().state.body,create().state.body];
  for(const b of bodies)b.position.x=42;
  const items=[11,25,38].map(radius=>({radius,position:{x:radius,y:0}}));
  fitHabitat(bodies,items,undefined,{width:1200,height:720});
  assert.deepEqual(items.map(o=>o.position.x),[300,600,900]);
  assert.deepEqual(bodies.map(b=>b.position.x),[300,900]);
});

test("native saves send the installed SQL plugin's query and values arguments",async()=>{
  const {openPetosDb,saveStateToDb,loadStateFromDb}=await import("../dist/src/app/sqlbridge.js");
  const calls=[];
  globalThis.window={__TAURI__:{core:{invoke:async(command,args)=>{
    calls.push(command);
    assert.equal(args.db,"sqlite:petos.db");
    if(command==="plugin:sql|load")return args.db;
    assert.equal(typeof args.query,"string");
    assert.equal(Array.isArray(args.values),true);
    return command==="plugin:sql|execute"?[1,0]:[];
  }}}};
  try {
    const db=await openPetosDb();
    assert.ok(db);
    await saveStateToDb(db,{version:1,saveSequence:1,pets:[{save:create().save(),appearance:{coat:"#ffa352",accent:"#ffefc9",eye:"#709c74",scale:1}}],objects:[],settings:{}});
    assert.equal(await loadStateFromDb(db),null);
    assert.equal(calls.filter(c=>c==="plugin:sql|select").length,4);
  }finally{delete globalThis.window;}
});

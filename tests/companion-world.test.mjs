import {test} from "node:test";
import assert from "node:assert/strict";
import {Pet} from "../dist/src/core/pet.js";
import {PetPhysics} from "../dist/src/core/physics.js";
import {PetOSSimulation} from "../dist/src/core/simulation.js";
import {browserArea,reflowDesktop,sameLayout} from "../dist/src/app/layout.js";
import {calmDesktop} from "../dist/src/core/world.js";
import {careSpot,rollYarn,edgePadding,companionScale,spaceAnchors} from "../dist/src/core/habitat.js";
import {photoBounds,loadGallery,storeGallery} from "../dist/src/app/photography.js";
import {friendship,recentMoments,memoryLabel} from "../dist/src/app/social.js";
import {thoughtCue} from "../dist/src/app/thoughts.js";
import {catPalette} from "../dist/src/app/pixelCat.js";
import {focusAction,focusAt,minutes} from "../dist/src/core/focus.js";
import {BrowserPersistence,DEFAULT_SETTINGS} from "../dist/src/core/persistence.js";

const noon=new Date(2026,11,12,12).getTime();
const make=(id="pip",x=500)=>new Pet({id,name:id,species:"cat",nowMs:noon,x,y:1040});
const frame=(nowMs,dtMs=16)=>({...calmDesktop(nowMs),dtMs,cursorPosition:{x:0,y:0},cursorSpeed:0,cursorButtons:0});

test("photo framing stays inside the viewport even on a left-hand monitor",()=>{
  const area={x:-1500,y:-200,width:2400,height:1200};
  const left=photoBounds(area,{x:-1490,y:-50});
  assert.equal(left.x,0);assert.equal(left.width,244);
  const bottom=photoBounds(area,{x:899,y:991});
  assert.equal(bottom.x+bottom.width,2400);assert.equal(bottom.y+bottom.height,1200);
  assert.deepEqual(photoBounds(area),{x:0,y:0,width:2400,height:1200});
});

test("the local photo album ignores external URLs and reports unavailable storage",()=>{
  const data=new Map();
  globalThis.localStorage={getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)};
  try{
    const valid="data:image/jpeg;base64,YQ==";
    assert.ok(storeGallery([valid,"https://example.invalid"]));
    assert.deepEqual(loadGallery(),[valid]);
    assert.ok(storeGallery(Array(8).fill(valid)));assert.equal(loadGallery().length,6);
    localStorage.setItem=()=>{throw Error("quota");};
    assert.equal(storeGallery([valid]),false);assert.equal(loadGallery().length,6);
  }finally{delete globalThis.localStorage;}
});

test("resting neighbours spread without moving isolated pets or crossing places",()=>{
  assert.deepEqual(spaceAnchors([80,200,200,520],50,550,80),[80,160,240,520]);
  assert.deepEqual(spaceAnchors([125,125,125],50,180,80),[50,115,180]);
  const sim=new PetOSSimulation();
  for(const id of ["pip","dot","kit"])sim.addPet(make(id,300));
  for(let i=0;i<180;i++)sim.tick({...frame(noon+i*16),focusWork:true});
  const [a,b,c]=[...sim.pets.values()].map(p=>p.state.body.position.x);
  assert.ok(b-a>80&&c-b>80);
});

test("a focus session remembers its exact position across pause, reload and missed cycles",()=>{
  const s={...DEFAULT_SETTINGS,focusWorkMinutes:1,focusBreakMinutes:2};
  assert.equal(focusAt(s,noon).phase,"idle");
  focusAction(s,"start",noon);
  assert.equal(focusAt(s,noon+59999).text,"00:01");
  assert.equal(focusAt(s,noon+60000).phase,"break");
  focusAction(s,"pause",noon+63000);
  const loaded=JSON.parse(JSON.stringify(s));
  assert.equal(focusAt(loaded,noon+200000).text,"01:57");
  focusAction(loaded,"resume",noon+200000);
  assert.equal(focusAt(loaded,noon+316999).text,"00:01");
  assert.equal(focusAt(loaded,noon+317000).phase,"work");
  assert.equal(focusAt(loaded,noon+317000+180000*9).text,"01:00");
  focusAction(loaded,"stop",noon+600000);
  assert.equal(focusAt(loaded,noon+700000).phase,"idle");
  assert.equal(minutes(140,120,25),120);assert.equal(minutes(NaN,60,5),5);
});

test("a fast fall cannot skip the first window crossed in a frame",()=>{
  const p=make(),world=calmDesktop(noon);
  world.surfaces.push({id:"ledge",kind:"window",walkY:1017,rect:{x:450,y:1017,width:150,height:20},comfort:0});
  const b=p.state.body;
  b.position.y=1000;b.velocity.y=890;b.grounded=false;
  new PetPhysics().update(p.state,world,50);
  assert.equal(b.surfaceId,"ledge");
  assert.equal(b.position.y,1017);
});

test("food and water find clear space even against either side of the desktop",()=>{
  for(const x of [62,125,160,260]){
    const origin={x,y:300},first=careSpot(origin,true,0,320,[]);
    const second=careSpot(origin,true,0,320,[{kind:"bowl",position:first,radius:18}]);
    assert.ok(Math.abs(first.x-second.x)>=40);
    for(const p of [first,second]){
      assert.ok(p.x>=20&&p.x<=300);
      assert.equal(p.y,300);
      assert.ok(Math.abs(p.x-x)>=35);
    }
  }
});

test("yarn decelerates over the same distance at 30, 60 and 144 Hz, with a soft rebound",()=>{
  for(const fps of [30,60,144]){
    let m={x:170,v:185},bounce={x:275,v:185};
    for(let i=0;i<fps;i++){
      m=rollYarn(m.x,m.v,1/fps,20,300);
      bounce=rollYarn(bounce.x,bounce.v,1/fps,20,300);
      assert.ok(bounce.x<=300);
      if(i===Math.floor(fps*.25))assert.ok(bounce.v<0);
    }
    assert.ok(Math.abs(m.x-170-185**2/436)<.001);
    assert.equal(m.v,0);
    assert.ok(bounce.x>260 && bounce.x<300);
  }
});

test("the same paw tap does not accumulate rewards per frame and dragging stops the yarn",()=>{
  for(const fps of [30,60]){
    const sim=new PetOSSimulation(),p=make();
    sim.addPet(p);
    const ball={id:"yarn",kind:"ball",radius:11,position:{x:536,y:1040}};
    sim.addObject(ball);p.invite("play_toy",noon,8000,ball.id);
    for(let i=0;i<fps*.5;i++)sim.tick(frame(noon+1000*i/fps,1000/fps));
    assert.ok(ball.position.x>590 && ball.position.x<610);
    assert.ok(Math.abs(p.memory.preferenceForToy(ball.id)-.012)<1e-6,"one tap, allowing for normal memory decay");
    const lastX=ball.position.x;
    for(let i=0;i<2*fps;i++)sim.tick({...frame(noon+500+1000*i/fps,1000/fps),heldObjectId:ball.id});
    assert.equal(ball.position.x,lastX);
  }
});

test("both sides of a continuous greeting receive one relationship update",()=>{
  const a=make("Pip",500),b=make("Kit",590),sim=new PetOSSimulation();
  for(const [pet,peer] of [[a,b],[b,a]]){
    pet.state.behavior="greet_pet";pet.state.behaviorTargetId=peer.state.id;
    pet.tick=()=>({behavior:"greet_pet",targetId:peer.state.id,reason:"test",score:1,allScores:[]});
    sim.addPet(pet);
  }
  for(let i=0;i<90;i++)sim.tick(frame(noon+i*16));
  assert.equal(a.memory.relate("Kit").familiarity,.03);
  assert.equal(b.memory.relate("Pip").familiarity,.03);
  assert.equal(friendship(a.memory.relationshipWith("Kit")),"Warming up");
  assert.equal(memoryLabel(a.memory.recent()[0],"Kit"),"Said hello to Kit");
});

test("memories keep chronological order and only coalesce repeated events from one pet",()=>{
  const group=recentMoments([0,5,400,402,406].map((at,i)=>({atMs:at*1000,message:"Rest",petId:i===3?"b":"a"})));
  assert.deepEqual(group.map(m=>m.atMs),[406000,402000,5000]);
  const cat=make().state;
  cat.drives.thirst=.9;assert.equal(thoughtCue(cat),"thirst");
  cat.affect.stress=.8;assert.equal(thoughtCue(cat),"stress");
});

test("a custom cat's accent changes its bib and narrow screens leave room for tails",()=>{
  const a={art:"custom",coat:"#777777",accent:"#fffaaa",eye:"#55cc99",scale:1};
  for(const markings of ["tabby","uniform","tuxedo"]){
    assert.notEqual(catPalette({...a,markings})[9],catPalette({...a,markings,accent:"#aaffff"})[9]);
  }
  assert.ok(companionScale(320,4)<companionScale(1100,4));
  assert.ok(edgePadding(1000,3)>=60);
});

test("the desktop taskbar moves a bed and its sleeping kitten together on a left-hand screen",()=>{
  const displays=[{x:0,y:0,width:1920,height:1040},{x:-1280,y:-120,width:1280,height:800}];
  const rooftop=displays.map(r=>({...r,height:r.height-47}));
  const bed={kind:"bed",radius:38,position:{x:-125,y:680}};
  const ball={kind:"ball",radius:11,position:{x:1070,y:1040}};
  const pot={kind:"plant",radius:20,position:{x:130,y:300}};
  const body=make().state.body;
  body.position={x:-125,y:668};
  body.surfaceId="object:bed";
  const shift=(before,after)=>reflowDesktop([body],[bed,ball,pot],before,after,1);
  assert.equal(sameLayout(displays,rooftop),false);
  shift(displays,rooftop);
  assert.equal(body.position.y,621);
  assert.equal(body.surfaceId,null);
  assert.equal(bed.position.y-body.position.y,12);
  assert.equal(ball.position.y,993);
  assert.equal(pot.position.y,300);
  shift(rooftop,structuredClone(rooftop));
  assert.equal(ball.position.y,993);
  shift(rooftop,displays);
  assert.deepEqual(body.position,{x:-125,y:668});
  assert.deepEqual(ball.position,{x:1070,y:1040});
  shift(displays,[browserArea({width:960,height:650})]);
  assert.ok(body.position.x>0&&body.position.x<960);
  assert.equal(bed.position.y-body.position.y,12);
  assert.equal(ball.position.y,585);
});

test("a large cat gives a neighbour space on a stroll but can cross for water",()=>{
  const s=make().state,world=calmDesktop(noon),physics=new PetPhysics();
  const b=s.body;
  world.currentSurface=world.surfaces[0];
  world.petScale=1.5;
  world.nearbyPets.push({id:"buddy",position:{x:680,y:1040},species:"cat",behavior:"sit",relationship:.5,distance:180});
  b.surfaceId=world.currentSurface.id;
  b.target={x:970,y:1040};
  s.behavior="walk";
  const step=()=>{world.nowMs+=16;physics.update(s,world,16);};
  for(let i=0;i<150;i++)step();
  assert.ok(b.position.x>520&&b.position.x<=680-96*1.5,b.position.x);
  s.behavior="drink";
  s.behaviorTargetId="water";
  world.objects.push({id:"water",radius:18,kind:"bowl",contents:"water",position:{x:800,y:1040}});
  for(let i=0;i<400;i++)step();
  assert.ok(Math.abs(b.position.x-764)<5,b.position.x);
});

test("companions hop onto an open cushion and stay put at 20, 30 and 60 fps",()=>{
  for(const species of ["cat","dog","rabbit","bird"])for(const dt of [50,33,16]){
    const p=new Pet({id:"p",name:"Pip",species,x:500,y:1040,nowMs:noon});
    const sim=new PetOSSimulation();
    sim.addPet(p);
    sim.addObject({id:"bed",radius:38,kind:"bed",position:{x:680,y:1040}});
    p.nap(noon);
    let resting=null,highest=1040;
    for(let i=0;i<5200;i+=dt){
      sim.tick(frame(noon+i,dt));
      const b=p.state.body;
      highest=Math.min(highest,b.position.y);
      if(p.state.behavior==="sleep"){
        resting??=b.position.x;
        assert.equal(b.surfaceId,"object:bed",species);
        assert.equal(b.position.x,resting);
        assert.equal(b.position.y,1028);
      }
    }
    assert.ok(resting!==null&&Math.abs(resting-680)<9,species+" at "+dt);
    assert.ok(highest<1028&&highest>=1018,species+" top "+highest);
    p.wakeUp(calmDesktop(noon+5300));
    assert.equal(p.napping,false);
    assert.equal(p.state.behavior,"stretch");
  }
});

test("a pet can nap where it is if a friend already occupies the bed",()=>{
  const p=make(),friend=make("dot",685),sim=new PetOSSimulation();
  sim.addPet(p);sim.addPet(friend);
  sim.addObject({id:"bed",radius:38,kind:"bed",position:{x:680,y:1040}});
  p.nap(noon);
  sim.tick(frame(noon+16));
  assert.equal(p.state.behavior,"sleep");
  assert.equal(p.state.body.position.x,500);
  p.invite("groom",noon+100,1000);
  sim.tick(frame(noon+116));
  assert.equal(p.napping,false);
  assert.equal(p.state.behavior,"groom");
});

test("a second stroke starts kneading and further strokes keep the same rhythm",()=>{
  const p=make(),sim=new PetOSSimulation();sim.addPet(p);
  p.receivePetting(calmDesktop(noon+10));
  assert.equal(p.state.kneadingSinceMs,undefined);
  sim.tick(frame(noon+50));
  p.receivePetting(calmDesktop(noon+600));
  p.receivePetting(calmDesktop(noon+740));
  assert.equal(p.state.kneadingSinceMs,noon+600);
  sim.tick(frame(noon+2550));
  assert.equal(p.state.behavior,"sit");
});

test("backups restore scene, layout and charms and reject malformed worlds before writing",()=>{
  const data=new Map();
  globalThis.localStorage={getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)};
  try{
    const sim=new PetOSSimulation(),p=make();
    sim.addPet(p,{art:"custom",markings:"calico",charm:"bow",eye:"#a58c5a",coat:"#fff2ca",accent:"#4b3a44",scale:1});
    const areas=[{x:0,y:0,width:1680,height:950}];
    const state={version:1,pets:sim.records(),objects:[],areas,settings:{...DEFAULT_SETTINGS,scene:"sunset",petSize:3,cortexApiKey:"private-test"}};
    const source=new BrowserPersistence("src","b1"),dest=new BrowserPersistence("dst","b2");
    source.save(state);
    const backup=source.export();
    assert.ok(!backup.includes("private-test"));
    dest.save({...state,settings:{...DEFAULT_SETTINGS,cortexApiKey:"local-test",privacyLevel:0}});
    for(const bad of [{},{version:5,pets:[],objects:[]},{pets:[null],objects:[]},{pets:[],objects:[{id:"bad"}]},
      {pets:[...state.pets,...state.pets],objects:[]}]){
      const before=data.get("dst");
      assert.equal(dest.import(JSON.stringify(bad)),false);
      assert.equal(data.get("dst"),before);
    }
    const raw=JSON.parse(backup);
    Object.assign(raw.settings,{cortexApiKey:"ignored-test",cortexProvider:"ollama"});
    assert.equal(dest.import(JSON.stringify(raw)),true);
    const restored=dest.load();
    assert.deepEqual(restored.areas,areas);
    assert.equal(restored.settings.scene,"sunset");
    assert.equal(restored.settings.petSize,3);
    assert.equal(restored.pets[0].appearance.charm,"bow");
    assert.equal(restored.settings.cortexProvider,"off");
    assert.equal(restored.settings.cortexApiKey,"local-test");
    assert.equal(restored.settings.privacyLevel,0);
  }finally{delete globalThis.localStorage;}
});

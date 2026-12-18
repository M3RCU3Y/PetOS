import {test} from "node:test";
import assert from "node:assert/strict";
import {Pet} from "../dist/src/core/pet.js";
import {PetPhysics} from "../dist/src/core/physics.js";
import {PetOSSimulation} from "../dist/src/core/simulation.js";
import {browserArea,reflowDesktop,sameLayout} from "../dist/src/app/layout.js";
import {buildWorldForPet,calmDesktop,surfacesFromDesktop} from "../dist/src/core/world.js";
import {careSpot,compactStarterRoom,objectSize,rollYarn,edgePadding,companionScale,spaceAnchors} from "../dist/src/core/habitat.js";
import {photoBounds} from "../dist/src/app/photography.js";
import {parseGallery} from "../dist/src/app/gallery.js";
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

test("the local photo album rejects external URLs rather than rewriting an unknown album",()=>{
  const valid="data:image/jpeg;base64,YQ==";
  const parsed=parseGallery(JSON.stringify([valid,valid]));
  assert.deepEqual(parsed.photos.map(p=>p.src),[valid,valid]);
  assert.notEqual(parsed.photos[0].id,parsed.photos[1].id);
  assert.equal(parseGallery(JSON.stringify([valid,"https://example.invalid"])),null);
  assert.equal(parseGallery(JSON.stringify(Array(8).fill(valid))),null);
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
    assert.equal(restored.areas,undefined);
    assert.deepEqual(restored.viewport,{width:1680,height:950});
    assert.equal(restored.settings.scene,"sunset");
    assert.equal(restored.settings.petSize,3);
    assert.equal(restored.pets[0].appearance.charm,"bow");
    assert.equal(restored.settings.cortexProvider,"off");
    assert.equal(restored.settings.cortexApiKey,"local-test");
    assert.equal(restored.settings.privacyLevel,0);
  }finally{delete globalThis.localStorage;}
});

test("Care selects reachable free yarn without moving or interrupting another cat's choice",()=>{
  const sim=new PetOSSimulation(),leo=make("Leo",500),sora=make("Sora",850);
  const protectedBall={id:"sora-ball",kind:"ball",radius:11,ownerPetId:"Sora",position:{x:543,y:1040}};
  const remote={id:"other-display",kind:"ball",radius:11,position:{x:2100,y:1040}};
  const free={id:"free-yarn",kind:"ball",radius:11,position:{x:585,y:1040}};
  for(const pet of [leo,sora])sim.addPet(pet);
  for(const toy of [protectedBall,remote,free])sim.addObject(toy);
  const work=frame(noon).monitors[0].workArea;
  for(let i=0;i<12;i++)sim.tick(frame(noon+i*16));
  sora.invite("play_toy",noon+200,6500,protectedBall.id);
  assert.equal(sim.playOpportunity("Leo",work,noon+220,free.id),"unavailable");
  assert.equal(sim.playOpportunity("Leo",work,noon+220),"ready");
  assert.equal(leo.attentionTarget,undefined,"reading suggestions does not reserve toys or start an invite");
  assert.equal(sim.invitePlay("Leo",work,noon+220,free.id),"unavailable");
  assert.equal(sim.invitePlay("Leo",work,noon+220),"approaching");
  assert.equal(leo.attentionTarget,free.id);
  assert.equal(sora.attentionTarget,protectedBall.id);
  assert.equal(free.position.x,585);
  let touched=false;
  for(let i=15;i<270;i++){
    const update=sim.tick(frame(noon+i*16));
    if(update.invitedContacts.includes("Leo")){
      assert.ok(update.toyContacts.includes("Leo"));touched=true;break;
    }
  }
  assert.equal(touched,true);
});

test("an interrupted invite cannot become a late paw contact",()=>{
  const sim=new PetOSSimulation(),leo=make("Leo",500);
  sim.addPet(leo);
  const ball={id:"free",kind:"ball",radius:11,position:{x:720,y:1040}};
  sim.addObject(ball);
  for(let i=0;i<12;i++)sim.tick(frame(noon+i*16));
  assert.equal(sim.invitePlay("Leo",frame(noon).monitors[0].workArea,noon+220),"approaching");
  const interrupted=sim.tick({...frame(noon+240),heldObjectId:ball.id});
  assert.deepEqual(interrupted.playMisses,["Leo"]);
  assert.deepEqual(interrupted.invitedContacts,[]);
  assert.deepEqual(interrupted.toyContacts,[]);
  assert.equal(ball.position.x,720);
  assert.equal(leo.attentionTarget,undefined);
});

test("an actual yarn entry is bounded without overwriting prior memories across save/restore",()=>{
  const leo=make("Leo");leo.recordYarnTap(noon);
  leo.recordYarnTap(noon+200);
  const restored=Pet.fromSave(leo.save());
  restored.recordYarnTap(noon+299999);
  assert.deepEqual(restored.memory.recent("play").map(m=>m.atMs),[noon]);
  restored.recordYarnTap(noon+300000);
  assert.deepEqual(restored.memory.recent("play").map(m=>m.atMs),[noon,noon+300000]);
});

function furnitureScout(){
  const sim=new PetOSSimulation(),pepper=make("Pepper",515),other=make("Sora",780);
  pepper.state.personality.curiosity=.96;pepper.state.personality.boldness=.69;
  for(const pet of [pepper,other]){
    sim.addPet(pet);pet.state.behavior="sit";
    Object.assign(pet.state.body,{grounded:true,surfaceId:"taskbar:primary"});
  }
  sim.tick(frame(noon));
  return {sim,pepper,other,work:frame(noon).monitors[0].workArea};
}
test("new furniture earns a single investigation only after real arrival of the curious cat",()=>{
  const {sim,pepper,other,work}=furnitureScout();
  const furniture={id:"new-perch",kind:"perch",radius:16,position:{x:650,y:1040}};
  sim.addObject(furniture);sim.offerFurniture(furniture,work,noon+20);
  const start=pepper.state.body.position.x;
  assert.deepEqual(sim.tick(frame(noon+32)).furnitureVisits,[]);
  const visits=[];
  for(let i=3;i<250;i++)visits.push(...sim.tick(frame(noon+i*16)).furnitureVisits);
  assert.deepEqual(visits,[{petId:"Pepper",kind:"perch"}]);
  assert.ok(pepper.state.body.position.x-start>30);
  assert.equal(other.state.furnitureSeenMs,undefined);
  assert.ok(Pet.fromSave(pepper.save()).state.furnitureSeenMs===undefined);
  sim.offerFurniture(furniture,work,noon+4100);
  assert.ok(!pepper.visitingFurniture(furniture.id));
});
test("rest, restore, movement and background cannot fabricate a new furniture visit",()=>{
  const {sim,pepper,work}=furnitureScout();
  const item={id:"restored",kind:"box",radius:34,position:{x:650,y:1040}};
  sim.addObject(item);
  assert.deepEqual(sim.tick(frame(noon+16)).furnitureVisits,[]);
  pepper.nap(noon+24);
  sim.offerFurniture(item,work,noon+30);
  assert.ok(!pepper.visitingFurniture(item.id));
  pepper.wakeUp(frame(noon+35));pepper.state.behavior="sit";
  const fresh={...item,id:"fresh",position:{...item.position}};
  sim.addObject(fresh);sim.offerFurniture(fresh,work,noon+40);
  fresh.position.x+=25;
  assert.deepEqual(sim.tick(frame(noon+45)).furnitureVisits,[]);
  assert.ok(!pepper.visitingFurniture(fresh.id));
  const foreground={...item,id:"background",position:{...item.position}};
  pepper.state.behavior="sit";sim.addObject(foreground);sim.offerFurniture(foreground,work,noon+50);
  sim.cancelFurnitureVisit();
  for(let i=4;i<130;i++)assert.deepEqual(sim.tick(frame(noon+i*16)).furnitureVisits,[]);
});

test("a learned Call greeting adds no care reward and cannot override a nap",()=>{
  const leo=make("Renamed Leo");
  Object.assign(leo.state.personality,{playfulness:.91,boldness:.72,patience:.39});
  Object.assign(leo.state.body,{grounded:true,velocity:{x:0,y:0}});
  leo.state.behavior="sit";
  const {bond,drives,lastInteractionMs}=leo.state;
  assert.equal(leo.teachGreeting(noon),true);
  assert.equal(leo.state.learnedGreeting,"wave");
  assert.equal(leo.teachGreeting(noon+10),false);
  assert.equal(leo.answerGreeting(noon+20),false);
  assert.equal(leo.answerGreeting(noon+1500),true);
  assert.deepEqual(leo.state.drives,drives);
  assert.equal(leo.state.bond,bond);
  assert.equal(leo.state.lastInteractionMs,lastInteractionMs);
  assert.equal(leo.save().memories.length,0);
  assert.equal(leo.save().state.greetingSinceMs,undefined);
  leo.nap(noon+1600);
  assert.equal(leo.answerGreeting(noon+2000),false);
  assert.equal(leo.napping,true);
  assert.equal(Pet.fromSave(leo.save()).state.learnedGreeting,"wave");
});

function nookFixture(peerX){
  const cat=make("Leo",490),sim=new PetOSSimulation(),bed={id:"nook-bed",kind:"bed",radius:38,position:{x:635,y:1040}};
  sim.addPet(cat);cat.state.behavior="sit";cat.memory.reinforceObject(bed.id,.42);
  if(peerX!==undefined){const peer=make("Sora",peerX);peer.nap(noon);sim.addPet(peer);}
  sim.addObject(bed);
  for(let i=0;i<8;i++)sim.tick(frame(noon+i*16));
  const start=frame(noon+160);
  const world=buildWorldForPet({...start,surfaces:surfacesFromDesktop(start.monitors,[],sim.objects),objects:sim.objects},cat.state,
    [...sim.pets.values()].map(p=>p.state));
  return {cat,sim,bed,world};
}
test("a favorite nook reaches and checks the existing bed before it settles in for real",()=>{
  const {cat,sim,bed,world}=nookFixture();
  assert.equal(cat.startNook(world),true);
  const phases=new Set();
  for(let i=11;i<455;i++){
    sim.tick(frame(noon+i*16));
    if(cat.state.nookPhase)phases.add(cat.state.nookPhase);
    if(cat.state.nookPhase==="rest")break;
  }
  assert.deepEqual([...phases],["approach","sniff","settle","rest"]);
  assert.equal(cat.state.body.surfaceId,"object:"+bed.id);
  assert.equal(cat.state.behavior,"sleep");
  assert.equal(cat.memory.recent("sleep",100).filter(m=>m.note==="Settled in the favorite nook").length,1);
  const loaded=Pet.fromSave(cat.save());
  assert.equal(loaded.state.nookPhase,undefined);
  assert.ok(!loaded.nookResult);
});
test("blocked, edited and interrupted favorite nooks never mark a false rest",()=>{
  const blocked=nookFixture(645);
  assert.equal(blocked.cat.startNook(blocked.world),false);
  assert.equal(blocked.cat.nookResult,"blocked");
  const busy=nookFixture();
  busy.cat.invite("eat",busy.world.nowMs,4000,"active-meal");
  assert.equal(busy.cat.startNook(busy.world),false);
  assert.equal(busy.cat.nookResult,"busy");
  assert.equal(busy.cat.attentionTarget,"active-meal");
  const moved=nookFixture();
  assert.equal(moved.cat.startNook(moved.world),true);
  moved.bed.position.x+=18;
  moved.sim.tick(frame(noon+180));
  assert.equal(moved.cat.nookResult,"blocked");
  assert.equal(moved.cat.state.nookPhase,undefined);
  assert.ok(!moved.cat.memory.recent("sleep").some(m=>m.note.includes("favorite nook")));
  const interrupted=nookFixture();
  assert.equal(interrupted.cat.startNook(interrupted.world),true);
  interrupted.cat.clearNook();
  for(let i=12;i<160;i++)interrupted.sim.tick(frame(noon+i*16));
  assert.equal(interrupted.cat.nookResult,"interrupted");
  assert.ok(!interrupted.cat.memory.recent("sleep").some(m=>m.note.includes("favorite nook")));
});

test("compact new rooms place one free yarn and one bed in separate safe lanes on the same floor",()=>{
  for(const width of [320,360,440,639]){
    const area={x:-850,y:45,width,height:540},result=compactStarterRoom(area);
    assert.ok(result);
    const {pets,props}=result;
    assert.equal(pets.length,3);
    assert.deepEqual(props.map(o=>o.kind),["bed","ball"]);
    const ball=props[1],leo=pets[0];
    assert.equal(ball.ownerPetId,undefined);
    assert.ok(ball.position.x-leo.x>40&&ball.position.x-leo.x<130);
    const floor=[...pets.map(p=>({p,half:26})),...props.map(o=>({p:o.position,half:objectSize(o).half}))].sort((a,b)=>a.p.x-b.p.x);
    floor.forEach(({p,half},i)=>{
      assert.equal(p.y,area.y+area.height);
      assert.ok(p.x-half>=area.x+8&&p.x+half<=area.x+area.width-8);
      if(i)assert.ok(p.x-half>=floor[i-1].p.x+floor[i-1].half+2);
    });
  }
  assert.equal(compactStarterRoom({x:0,y:0,width:319,height:400}),null);
  assert.equal(compactStarterRoom({x:0,y:0,width:360,height:179}),null);
  assert.equal(compactStarterRoom({x:0,y:0,width:640,height:400}),null);
});

test("a settled ball becomes available again without moving or replacing it",()=>{
  const sim=new PetOSSimulation(),leo=make("Leo",500);
  const yarn={id:"one-yarn",kind:"ball",radius:11,position:{x:536,y:1040}};
  sim.addPet(leo);sim.addObject(yarn);
  sim.tick(frame(noon));
  const area=frame(noon).monitors[0].workArea;
  assert.equal(sim.invitePlay("Leo",area,noon+10),"approaching");
  let contact=0;
  for(let i=1;i<130;i++){
    const at=noon+i*16;
    if(sim.tick(frame(at)).invitedContacts.includes("Leo")){contact=at;break;}
  }
  assert.ok(contact>0);
  leo.cancelPlayInvite(yarn.id);
  assert.equal(sim.playOpportunity("Leo",area,contact+20),"unavailable");
  leo.state.behavior="sit";leo.state.behaviorTargetId=null;
  leo.tick=()=>({behavior:"sit",reason:"settled test pet",score:1,allScores:[]});
  for(let i=1;i<210;i++)sim.tick(frame(contact+i*16));
  assert.equal(sim.playOpportunity("Leo",area,contact+3360),"ready");
  assert.equal(sim.objects[0],yarn);
});

test("a deliberate care handoff releases only that cat's yarn reservation",()=>{
  const sim=new PetOSSimulation(),leo=make("Leo",500),sora=make("Sora",850);
  for(const cat of [leo,sora])sim.addPet(cat);
  for(const [id,x] of [["Leo",620],["Sora",980]])sim.addObject({id,kind:"ball",radius:11,ownerPetId:id,position:{x,y:1040}});
  const area=frame(noon).monitors[0].workArea;
  for(const cat of [leo,sora])assert.equal(sim.invitePlay(cat.state.id,area,noon+10),"approaching");
  assert.equal(sim.cancelPlayInvite("Leo"),true);
  assert.equal(sim.cancelPlayInvite("Leo"),false);
  assert.equal(leo.attentionTarget,undefined);
  assert.equal(sora.attentionTarget,"Sora");
  assert.equal(sim.hasPlayInvite("Sora"),true);
  const result=sim.tick(frame(noon+26));
  assert.ok(!result.playMisses.includes("Leo"));
  assert.ok(!result.invitedContacts.includes("Leo"));
});

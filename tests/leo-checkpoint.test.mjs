import { test } from "node:test";
import assert from "node:assert/strict";
import { LEO, STARTERS } from "../dist/src/core/companions.js";
import { earFlickEnvelope, poseFor } from "../dist/src/app/pixelCat.js";
import { drawCatPixels } from "../dist/src/app/catDrawing.js";
import { mapWorkArea } from "../dist/src/app/bridge.js";
import { displayScale } from "../dist/src/core/habitat.js";
import { companionPixelUnit } from "../dist/src/app/renderer.js";
import { FishChase, FISH_GOAL } from "../dist/src/core/fishChase.js";
import { Pet } from "../dist/src/core/pet.js";

test("Leo's silhouette has two upright tips; a flick moves only the near tip", () => {
  const base=poseFor("sit",0,0,false);
  const still=drawCatPixels(LEO,base);
  const flick=drawCatPixels(LEO,{...base,flick:1});
  const top=Array.from({length:40},(_,j)=>Array.from(still.slice(j*64,(j+1)*64)));
  assert.ok(top.some(row=>row.slice(8,32).some(Boolean) &&
    row.slice(32,56).some(Boolean) && !row[31] && !row[32]));
  const changed=[...still.keys()].filter(i=>still[i]!==flick[i]);
  assert.ok(changed.length>3 && changed.length<70);
  assert.ok(changed.every(i=>i%64<32),"far ear and forehead do not move");
  assert.ok(new Set(changed.map(i=>Math.floor(i/64))).size<=9,"the ear base stays rooted");
  assert.deepEqual([0,.3,.5,1].map(earFlickEnvelope),[0,1,1,0]);
});

test("desktop viewport normalizes left-hand mixed-DPI coordinates without metadata", () => {
  const area={x:-1920,y:30,width:1920,height:1040};
  const ledge={x:-2030,y:350,width:1000,height:400};
  const mapped=mapWorkArea({area,scale:1.25,ledge,cursor:[-1600,40],fullscreen:false},1.25);
  assert.deepEqual(mapped.monitors[0].rect,{x:0,y:0,width:1536,height:832});
  assert.equal(mapped.monitors[0].workArea.height,831.2);
  assert.deepEqual(mapped.cursor,{x:256,y:8});
  assert.deepEqual(mapped.windows[0].rect,{x:0,y:256,width:712,height:320});
  assert.equal(mapped.windows[0].title,"");
  assert.equal(mapped.foreground_app,null);
  const full=mapWorkArea({area,scale:1.25,ledge,cursor:null,fullscreen:true},1.25);
  assert.equal(full.user_activity,"fullscreen");
  assert.deepEqual(full.windows,[]);
});

test("editor and desktop use the same integer coat pixel size at fractional DPR", () => {
  for(const dpr of [1,1.25,1.5,1.75,2])
    for(const size of [1,2,3]){
      const scale=displayScale(1366,3,size,dpr);
      const unit=companionPixelUnit(LEO.scale*scale,dpr);
      assert.equal(unit,Math.round(size*dpr));
    }
});

function toy(cat){
  const pet=new Pet({id:cat.name,name:cat.name,species:"cat",nowMs:1,x:320,y:630,personality:cat.personality});
  return {pet,game:new FishChase(pet,false)};
}
const lane={width:1024,fit:1,count:3};

test("the same toss gives Leo a chase and Sora a gentle stationary catch", () => {
  const leo=toy(STARTERS[0]),sora=toy(STARTERS[1]);
  assert.equal(leo.game.toss(100,lane,810),true);
  assert.equal(sora.game.toss(100,lane,810),true);
  assert.equal(leo.game.gentle,false);
  assert.equal(sora.game.gentle,true);
  for(let i=1;i<=7;i++){
    assert.equal(leo.game.tick(100+i*100,100),false);
    assert.equal(sora.game.tick(100+i*100,100),false);
  }
  assert.equal(leo.game.phase,"dash");
  assert.equal(sora.game.phase,"hover");
  assert.equal(sora.game.tick(900,100),true);
  assert.equal(sora.pet.state.body.position.x,320);
  assert.equal(sora.game.tick(1000,100),false,"one catch is not scored every tick");
  assert.equal(sora.game.caught,1);
});

test("three gentle catches produce a diary milestone, not a saved toy", () => {
  const {pet,game}=toy(STARTERS[1]);
  let now=100,catchCount=0;
  for(let i=0;i<FISH_GOAL;i++){
    assert.equal(game.toss(now,lane),true);
    for(let f=0;f<16;f++){
      now+=100;
      if(game.tick(now,100))catchCount++;
    }
  }
  assert.equal(catchCount,FISH_GOAL);
  assert.equal(game.phase,"finished");
  assert.ok(pet.save().memories.some(entry=>entry.note==="Caught three paper fish"));
  game.cancel(now);
  assert.equal(game.visible,false);
});

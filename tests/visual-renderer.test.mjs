import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { drawIllustratedCat as drawBaseCat } from "../dist/src/app/illustratedCat.js";
import { drawIllustratedCat as drawCozyCat } from "../dist/src/app/cozyCatRaster.js";
import { drawIllustratedCat as drawMotionCat } from "../dist/src/app/catMotion.js";
import { drawPetEffects } from "../dist/src/app/renderer.js";
import { LEO } from "../dist/src/core/companions.js";
import { Pet } from "../dist/src/core/pet.js";
import { catArtTime } from "../dist/src/app/catCadence.js";

const root=join(import.meta.dirname,"..");
const source=(...parts)=>readFileSync(join(root,...parts),"utf8");

test("illustrated cat renderers are part of the compiled app",()=>{
  assert.equal(typeof drawBaseCat,"function");
  assert.equal(typeof drawCozyCat,"function");
  assert.equal(typeof drawMotionCat,"function");
  assert.equal(typeof catArtTime,"function");
});

test("legacy cadence remains available; default cats use continuous rig time",()=>{
  const idle={id:"cadence-idle",behavior:"idle",body:{velocity:{x:0,y:0},grounded:true}};
  const walk={id:"cadence-walk",behavior:"walk",body:{velocity:{x:75,y:0},grounded:true}};
  const run={id:"cadence-run",behavior:"run",body:{velocity:{x:240,y:0},grounded:true}};
  const countFrames=p=>new Set(Array.from({length:1000},(_,t)=>catArtTime(p,t))).size;
  assert.ok(countFrames(idle)>=8&&countFrames(idle)<=9);
  assert.ok(countFrames(walk)>=10&&countFrames(walk)<=11);
  assert.ok(countFrames(run)>=12&&countFrames(run)<=13);
  assert.notEqual(catArtTime(idle,1234),catArtTime({...idle,id:"cadence-idle-b"},1234));
  const cadence=source("src","app","catCadence.ts"),motion=source("src","app","catMotion.ts"),renderer=source("src","app","renderer.ts");
  assert.match(cadence,/art-clock/);
  assert.match(cadence,/return 8/);
  assert.match(motion,/artT=t/);
  assert.match(motion,/drawPose\(c,p,a,pose,artT\)/);
  assert.doesNotMatch(renderer,/catArtTime\(/);
  assert.match(renderer,/drawPixelCat\(c,p,art,pose,t,reducedMotion\)/);
});

test("illustrated cats keep the cozy pixel-painted rendering contract",()=>{
  const cat=source("src","app","illustratedCat.ts"),cozy=source("src","app","cozyCatRaster.ts"),finish=source("src","app","catFinish.ts"),renderer=source("src","app","renderer.ts");
  assert.match(cat,/const RASTER=160/);
  assert.match(cat,/imageSmoothingEnabled=false/);
  assert.match(cat,/sleep-pose/);
  assert.match(cat,/markings\?\?"tabby"/);
  assert.match(cat,/rgba\(pal\.deep,\.44\),1\.25/);
  assert.match(cozy,/ART_DENSITY=\.72/);
  assert.match(cozy,/imageSmoothingEnabled=false/);
  assert.match(cozy,/drawCatFinish/);
  assert.match(finish,/moveTo\(x-4\.8/);
  assert.match(finish,/rgba\(deep,\.62\),\.65/);
  assert.match(renderer,/ILLUSTRATED_CAT_SCALE=2/);
});

test("desktop and portrait draw cats directly without any image or sprite dependency",()=>{
  const renderer=source("src","app","renderer.ts"),cat=source("src","app","pixelCat.ts");
  assert.doesNotMatch(renderer,/cozyCatSprites|referenceOrange|drawCozyCatSprite/);
  assert.doesNotMatch(cat,/new Image|drawImage|motionSheetUrls/);
  assert.match(cat,/c\.fillRect/);
  assert.match(renderer,/paintPortrait/);
  for(const path of ["cozy-orange-tabby","cozy-gray-tabby","cozy-colorpoint","reference-orange-cat","cat-sample"]){
    for(const suffix of [".png","-motion.png"])assert.ok(!existsSync(join(root,"dist","sheets",path+suffix)));
  }
});

test("pose changes use anticipation, one pounce landing and recovery",()=>{
  const motion=source("src","app","catMotion.ts"),renderer=source("src","app","renderer.ts");
  assert.match(motion,/SAME_FAMILY_MS=180/);
  assert.match(motion,/SILHOUETTE_MS=245/);
  assert.match(motion,/LANDING_MS=190/);
  assert.match(motion,/const swap=\.46/);
  assert.match(motion,/pounce-air/);
  assert.match(motion,/fromFamily/);
  assert.match(motion,/lastGrounded/);
  assert.match(motion,/prefers-reduced-motion/);
  assert.match(motion,/reduceMotion\|\|systemReducedMotion/);
  assert.match(renderer,/from "\.\/pixelCat\.js"/);
});

test("feeding and scratching approach objects before animating contact",()=>{
  const renderer=source("src","app","renderer.ts"),physics=source("src","core","physics.ts");
  assert.match(renderer,/feedingSettled=feeding&&stationary/);
  assert.match(renderer,/scratchingSettled=b==="scratch"&&stationary/);
  assert.match(renderer,/scratchingSettled\?\(\.12\+/);
  assert.match(physics,/state\.behavior==="eat"\|\|state\.behavior==="drink"/);
  assert.match(physics,/object\.position\.x-dir\*24/);
  assert.match(physics,/state\.behavior==="scratch"/);
  assert.match(physics,/object\.position\.x-dir\*28/);
});

test("mixed renderer keeps pets in one shared depth order",()=>{
  const renderer=source("src","app","renderer.ts");
  assert.match(renderer,/ordered=\[\.\.\.scene\.pets\]\.sort/);
  assert.match(renderer,/legacyLayer\.render\(onePetScene\)/);
  assert.match(renderer,/super\.render\(\{\.\.\.scene,pets:\[\],objects:\[\]\}\)/);
});

test("transient cat feedback uses wall time and pixel effects",t=>{
  const renderer=source("src","app","renderer.ts");
  assert.match(renderer,/wallNow=Date\.now\(\)/);
  assert.match(renderer,/startleAge=wallNow-p\.behaviorSinceMs/);
  assert.match(renderer,/recentTouchAge/);
  assert.match(renderer,/drawPixelHeart/);
  assert.match(renderer,/drawPixelZ/);
  assert.match(renderer,/drawPixelBang/);
  assert.match(renderer,/p\.body\.held&&p\.affect\.stress/);
  t.mock.method(Date,"now",()=>20_000);
  const {state}=new Pet({id:"effect-test",name:"Leo",species:"cat",nowMs:1200});
  state.lastInteractionMs=19_800;
  state.affect.valence=.8;
  const draws=()=>{
    let count=0;
    const ctx={save(){},restore(){},getTransform(){return {a:1}},setTransform(){},
      fillRect(){count++}};
    drawPetEffects(ctx,state,LEO,{x:100,y:120},0,{decisions:{}});
    return count;
  };
  assert.ok(draws()>0,"recent petting shows a heart when idle");
  for(const b of ["seek_user","run","stalk","play_toy"]){
    state.behavior=b;
    assert.equal(draws(),0,"the invitation to "+b+" is not mistaken for petting");
  }
  state.behavior="idle";
  state.lastInteractionMs=18_000;
  assert.equal(draws(),0,"a stale interaction does not show a heart");
});

test("pixel workshop uses the production sprite source and real brain",()=>{
  const html=source("dist","cat-lab.html"),studio=source("src","app","catStudio.ts");
  assert.match(html,/catStudio\.js/);
  assert.match(studio,/pixelCatAtlas/);assert.match(studio,/PetOSSimulation/);
  assert.doesNotMatch(studio,/three|GLTFExporter/);
  for(const control of ["pause","step","flip","live","export","metadata"])assert.ok(html.includes(`id="${control}"`));
});

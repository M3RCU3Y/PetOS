import {createHash} from "node:crypto";
import {STARTERS} from "../dist/src/core/companions.js";
import {animateHarbor,paintHarbor,harborGeometry} from "../dist/src/app/harbor.js";
import {behindRim} from "../dist/src/app/cozyHabitat.js";
import {test} from "node:test";
import assert from "node:assert/strict";
import {BUILTIN_PACKS,validatePackDetailed} from "../dist/src/core/packs.js";
import {PetOSSimulation} from "../dist/src/core/simulation.js";
import {PetPhysics} from "../dist/src/core/physics.js";
import {Pet} from "../dist/src/core/pet.js";
import {calmDesktop} from "../dist/src/core/world.js";
import {arrivalSpot,displayScale,edgePadding} from "../dist/src/core/habitat.js";
import {editableCoat,customizeCoat} from "../dist/src/app/coatEditor.js";
import {CAT_CLIPS,poseFor,pixelHit,pixelCatFrame} from "../dist/src/app/pixelCat.js";
import {drawCatPixels,catPalette,catHead} from "../dist/src/app/catDrawing.js";
import {companionPixels,companionPalette} from "../dist/src/app/companionDrawing.js";
import {buildPreviewState,paintPixelCompanion,PixelRenderer} from "../dist/src/app/renderer.js";

const cat={art:"custom",coat:"#fff1db",accent:"#564053",eye:"#c47a45",markings:"calico",scale:1};
const now=1_800_000_000_000;
const make=(species="cat",id="mochi")=>new Pet({id,species,name:"Mochi",x:500,y:1040,nowMs:now});
const pose=(clip,t)=>poseFor(clip,t,t*Math.PI*2,["walk","run","stalk"].includes(clip));

test("all companion poses have connected silhouettes, room for ears and no marks beneath the floor",()=>{
  const variants=["dog","rabbit","bird","bow","sprout","daisy","party"];
  for(const type of variants){
    const friend=["dog","rabbit","bird"].includes(type);
    const a={...cat,charm:type==="party"?"sprout":type};
    const palette=friend?companionPalette(type,cat):catPalette(a);
    for(const [clip,{frames}] of Object.entries(CAT_CLIPS))for(let frame=0;frame<frames*2;frame++){
      const q=pose(clip,frame/(frames*2));
      q.party=type==="party";
      const pixels=friend?companionPixels(type,q):drawCatPixels(a,q);
      const msg=type+" "+clip+" "+frame;
      const first=pixels.findIndex(Boolean);
      assert.ok(first>=64,msg+" touches the top of the canvas");
      const seen=new Uint8Array(64*48),stack=[first];
      seen[first]=1;
      let count=0;
      while(stack.length){
        const i=stack.pop();count++;
        for(const d of [-65,-64,-63,-1,1,63,64,65])if(pixels[i+d]&&!seen[i+d]){
          seen[i+d]=1;stack.push(i+d);
        }
      }
      let total=0;
      for(let i=first;i<pixels.length;i++)if(pixels[i]){
        total++;
        if(i>=44*64||i%64===0||i%64===63)assert.fail(msg+" hits a boundary at "+i);
        if(!palette[pixels[i]])assert.fail(msg+" undefined palette index "+pixels[i]);
      }
      assert.ok(count>150,msg);
      assert.equal(count,total,msg+" has detached pixels");
    }
  }
});

test("editing a kitten does not overwrite its identity, learned preferences or the original pack",()=>{
  const pet=make(),sim=new PetOSSimulation(),source=BUILTIN_PACKS.find(p=>p.id==="cat-orange").appearance;
  const before=structuredClone(source);
  sim.addPet(pet,source);
  pet.memory.reinforceToy("wool",.4);
  pet.receivePetting(calmDesktop(now+1000));
  const original=pet.save(),version=sim.rosterVersion;
  const colors=editableCoat("cat",source);
  assert.equal(colors.coat,"#ffc48b");
  const decorated=customizeCoat("cat",colors,{ears:"folded",charm:"daisy"},source);
  assert.equal(decorated.art,"orange");
  assert.deepEqual(catPalette(decorated),catPalette(source));
  assert.equal(sim.editPet(pet.state.id," Poppy ",decorated,{playfulness:.22}),true);
  const record=sim.records()[0];
  assert.equal(sim.rosterVersion,version+1);
  assert.equal(sim.pets.get("mochi"),pet);
  assert.equal(record.save.state.name,"Poppy");
  assert.equal(record.save.state.personality.playfulness,.22);
  assert.equal(record.appearance.charm,"daisy");
  assert.equal(record.save.state.adoptedAtMs,original.state.adoptedAtMs);
  assert.deepEqual(record.save.memories,original.memories);
  assert.deepEqual(record.save.toyPreferences,original.toyPreferences);
  assert.deepEqual(source,before);
  const point=BUILTIN_PACKS.find(p=>p.id==="cat-colorpoint").appearance;
  assert.equal(editableCoat("cat",point).markings,"point");
  const updated=customizeCoat("cat",cat,{ears:"upright",charm:"bow"},{...source,scale:1.25});
  assert.equal(updated.art,"custom");
  assert.equal(updated.scale,1.25);
  assert.equal(updated.markings,"calico");
  assert.notDeepEqual(drawCatPixels(updated,pose("sit",0)),drawCatPixels(cat,pose("sit",0)));
  const pack=validatePackDetailed({...BUILTIN_PACKS[0],appearance:updated}).pack;
  assert.deepEqual(pack.appearance,updated);
  const dog=BUILTIN_PACKS.find(p=>p.id==="dog-pixel");
  sim.addPet(make("dog","puppy"),dog.appearance);
  assert.equal(sim.editPet("puppy","Test",cat,{}),false);
  assert.deepEqual(sim.appearances.get("puppy"),dog.appearance);
});

test("size options keep edges on physical pixels and leave room for tails and neighbours",()=>{
  for(const dpr of [1,1.25,1.5,1.75,2,3]){
    const sizes=[1,2,3].map(size=>displayScale(1920,3,size,dpr));
    assert.ok(sizes[0]<sizes[1]&&sizes[1]<sizes[2]);
    for(const fit of sizes){
      assert.ok(Number.isInteger(2*dpr*fit));
      assert.ok(edgePadding(1920,3,fit)>=60*fit);
    }
    assert.ok(displayScale(390,3,3,dpr)<=.81);
  }
  const pets=[{x:120,y:800},{x:270,y:800}];
  assert.equal(arrivalSpot(0,390,800,pets,[],.66),195);
  const x=arrivalSpot(-1920,1920,800,[{x:-960,y:800}],[],1.5);
  assert.ok(x<0&&x>-1920&&Math.abs(x+960)>155);
});

test("every visible pixel of a mirrored friend is clickable, including at fractional display scale",()=>{
  for(const species of ["cat","dog","rabbit","bird"])for(const side of [-1,1]){
    const state=buildPreviewState(species,"sit");
    state.body.facing=side;
    const rows=[];
    const c={getTransform(){return {a:1.25};},save(){},restore(){},setTransform(){},scale(){},
      fillRect(x,y,w){rows.push([x,y,w]);}};
    paintPixelCompanion(c,state,cat,{x:0,y:0},0);
    assert.ok(rows.length>100);
    for(const [x,y,w] of rows)for(let i=0;i<w;i++){
      assert.equal(pixelHit(state,side*(x+i+.5)*2.4,(y+.5)*2.4,0),true,species+" facing "+side);
    }
    assert.equal(pixelHit(state,54,-98,0),false);
    assert.equal(pixelHit(state,0,4,0),false);
  }
});

test("rabbits take small bounds when travelling and stay grounded to sniff a nearby target",()=>{
  for(const fps of [30,60]){
    const physics=new PetPhysics(),state=make("rabbit").state;
    const world=calmDesktop(now);
    state.behavior="investigate";
    state.body.grounded=true;
    state.body.target={x:500,y:1040};
    const update=i=>physics.update(state,{...world,nowMs:now+i*1000/fps},1000/fps);
    for(let i=0;i<fps*3;i++){update(i);assert.equal(state.body.grounded,true);}
    state.body.target={x:700,y:1040};
    let highest=0,flights=0;
    for(let i=fps*3;i<fps*7;i++){
      const grounded=state.body.grounded;
      update(i);
      if(grounded&&!state.body.grounded)flights++;
      highest=Math.max(highest,1040-state.body.position.y);
    }
    assert.ok(highest>7&&highest<13);
    assert.ok(flights>=3&&flights<9);
    assert.equal(state.body.grounded,true);
    assert.ok(Math.abs(state.body.position.x-700)<5);
  }
});

test("a canvas resize never presents a blank interval between complete frames",()=>{
  const actions=[];
  let w=0,h=0;
  const context={setTransform(){actions.push("transform");},clearRect(){actions.push("clear");}};
  const canvas={style:{},getContext:()=>context,
    get width(){return w;},set width(v){actions.push("width");w=v;},
    get height(){return h;},set height(v){actions.push("height");h=v;}};
  const scene={virtualBounds:{x:0,y:0,width:800,height:640},pets:[],objects:[],appearances:new Map()};
  let onResize;
  globalThis.window={addEventListener(key,fn){if(key==="resize")onResize=fn;}};
  globalThis.innerWidth=800;globalThis.innerHeight=640;globalThis.devicePixelRatio=1.25;
  try{
    const renderer=new PixelRenderer(canvas);
    assert.deepEqual([w,h],[1000,800]);
    actions.length=0;
    renderer.render(scene);renderer.render(scene);
    assert.deepEqual(actions,["clear","clear"]);
    actions.length=0;
    globalThis.innerWidth=920;onResize?.();
    assert.deepEqual(actions,[]);
    assert.equal(w,1000);
    renderer.render(scene);
    assert.deepEqual(actions,["width","transform","clear"]);
    assert.equal(w,1150);
    assert.equal(context.imageSmoothingEnabled,false);
  }finally{
    for(const key of ["window","innerWidth","innerHeight","devicePixelRatio"])delete globalThis[key];
  }
});

test("furniture frames its occupant, leaving a passing kitten in front",()=>{
  const p=make().state;
  const bowl={id:"b",kind:"bowl",radius:18,position:{x:510,y:1040}};
  p.behavior="sleep";
  assert.equal(behindRim(p,bowl),false);
  p.behavior="drink";p.behaviorTargetId="b";
  assert.equal(behindRim(p,bowl),true);
  const bed={id:"linen",kind:"bed",radius:38,position:{x:500,y:1040}};
  p.behavior="walk";
  assert.equal(behindRim(p,bed),false);
  p.body.surfaceId="object:linen";p.body.position.y=1028;
  assert.equal(behindRim(p,bed),true);
  p.body.held=true;
  assert.equal(behindRim(p,bed),false);
});

test("harbor light, reflections and landing edge remain in frame from portrait to ultrawide",()=>{
  for(const [w,deck] of [[126,259],[414,216],[590,259],[995,265]])for(const light of ["sunset","moonlight"]){
    const pixels=new Uint32Array(w*288);
    const pen={fillRect(x,y,width,height){
      if(![x,y,width,height].every(Number.isInteger)||width<1||height<1)assert.fail("fractional pixel");
      const color=parseInt(this.fillStyle.slice(1),16);
      if(!Number.isFinite(color))assert.fail(this.fillStyle);
      if(x>=w||x+width<=0)return;
      for(let row=Math.max(0,y);row<Math.min(288,y+height);row++)
        pixels.fill(color,row*w+Math.max(x,0),row*w+Math.min(w,x+width));
    }};
    const {sunX,sunY,radius,towerX,towerY}=harborGeometry(w,deck);
    assert.ok(sunX-radius>0&&sunX+radius<towerX-10&&towerX+10<w&&towerY>60);
    paintHarbor(pen,light,w,288,deck);
    assert.ok(pixels.every(Boolean),"a hole in "+light+" at width "+w);
    assert.equal(pixels[sunY*w+sunX],light==="sunset"?0xfff6c8:0xfffce4);
    assert.ok(pixels.slice(deck*w,(deck+1)*w).every(p=>p===(light==="sunset"?0xffdc9b:0x96cfe1)));
    const original=pixels.slice();
    const bright=(from,to)=>pixels.slice(from*w,to*w).filter(n=>
      .2126*(n>>16)+.7152*((n>>8)&255)+.0722*(n&255)>170).length;
    const checkMoonTrail=()=>{
      if(light!=="moonlight")return;
      const near=bright(deck-14,deck),far=bright(deck-65,deck-40);
      assert.ok(near<=w*.22,"foreground glints compete with tiny subjects");
      assert.ok(far>near*4,"the distant moon trail still reads above the pier");
    };
    checkMoonTrail();
    for(const t of [0,2,13,180]){
      pixels.set(original);
      animateHarbor(pen,light,w,deck,t);
      checkMoonTrail();
    }
    assert.deepEqual(pixels.slice(deck*w),original.slice(deck*w));
    assert.ok(pixels.some((color,i)=>color!==original[i]));
  }
});

test("the starter ear highlights distinguish tufts without changing the original clip hit masks",()=>{
  const expected={
    Leo:["63248cd725632aa83ebccd4960daa912b5fd82aa366139c80f88423edd1a25db","#ffbf84",16],
    Sora:["8f891e7bc22a2d038df22f4c32a1151b3e60be891ee9256818afd9aae15e8d35","#d2ae9e",16],
    Pepper:["f25217d5f6460e44a786fe6fd4fc112675e9cc089a6bc304f061de0269e7b679","#d3d3d7",15]
  };
  for(const {name,appearance} of STARTERS){
    const [mask,earColor,tipRow]=expected[name];
    const hash=createHash("sha256");
    for(const [clip,{frames}] of Object.entries(CAT_CLIPS)){
      if(clip==="investigate")continue; // New pose has its own measured raster regression.
      for(let i=0;i<frames;i++)hash.update(pixelCatFrame(appearance,clip,i).map(Boolean));
    }
    assert.equal(hash.digest("hex"),mask,name+" keeps the exact pre-polish click silhouette");
    const head=catHead(appearance,pose("sit",0)),swatch=catPalette(appearance).indexOf(earColor);
    assert.ok(swatch>0);
    const top=[...head.slice(tipRow*64,tipRow*64+64)].flatMap((index,x)=>index===swatch?[x]:[]);
    assert.deepEqual(top,name==="Pepper"?[21,43]:[22,42],name+" has a single lit tip per ear");
    const bent=catHead(appearance,{...pose("sit",0),ears:1});
    assert.ok(!bent.includes(swatch),"upright rim recedes when pinnae are flat");
  }
});

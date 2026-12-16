import {test} from "node:test";
import assert from "node:assert/strict";
import {advanceCat,drawPixelCat,paintPortrait} from "../dist/src/app/pixelCat.js";
import {drawCatPixels,pawPath,strideLength} from "../dist/src/app/catDrawing.js";
import {PetPhysics} from "../dist/src/core/physics.js";
import {calmDesktop} from "../dist/src/core/world.js";
import {buildPreviewState} from "../dist/src/app/renderer.js";

const face={tailWagAmp:2.4,earTwitch:0,pupilX:0,eyeOpen:1,earBack:0,bow:0,crouch:0,headDip:0,headBob:0,pawReach:.6};
const art={art:"orange",scale:1,coat:"#ffbb44",accent:"#ffeddc",eye:"#448833"};
function moving(){
  const cat=buildPreviewState("cat","walk");
  cat.id="rooftop";
  return cat;
}
test("a full stride depends on distance, independent of render frequency",()=>{
  for(const hz of [30,60,120]){
    const cat=moving();
    let tr=advanceCat(undefined,cat,face,0,2,false);
    cat.body.velocity.x=4*strideLength(0);
    for(let i=1;i<=hz/2;i++){
      cat.body.position.x=cat.body.velocity.x*i/hz;
      tr=advanceCat(tr,cat,face,1000*i/hz,2,false);
    }
    assert.ok(Math.abs(Math.sin(tr.step*Math.PI))<1e-6);
    const stopped=advanceCat(tr,cat,face,550,2,false);
    assert.equal(stopped.step,tr.step);
  }
});
test("a noisy target does not flash between opposite orientations",()=>{
  const cat=moving();
  let tr=advanceCat(undefined,cat,face,0,2,false);
  for(let i=1;i<=40;i++){
    cat.body.facing=i%2?-1:1;
    tr=advanceCat(tr,cat,face,i*16,2,false);
    assert.equal(tr.facing,1);
    assert.equal(tr.pose.turn,0);
  }
  cat.body.facing=-1;
  let flips=0;
  for(let i=41;i<=70;i++){
    const prev=tr;
    tr=advanceCat(tr,cat,face,i*16,2,false);
    if(prev.facing!==tr.facing){flips++;assert.equal(tr.pose.turn,1);}
  }
  assert.equal(flips,1);
  assert.equal(tr.pose.turn,0);
});
test("motion and posture transitions keep an opaque silhouette anchored above the floor",()=>{
  const cat=moving();
  let tr,ms=0;
  for(const behavior of ["walk","run","sit","groom","sleep","idle","stretch","eat","scratch","walk"]){
    cat.behavior=behavior;cat.body.velocity.x=behavior==="walk"?66:behavior==="run"?165:0;
    for(let frame=0;frame<45;frame++){
      ms+=16;cat.body.position.x+=cat.body.velocity.x*.016;
      tr=advanceCat(tr,cat,face,ms,2,false);
      const px=drawCatPixels(art,tr.pose);
      assert.ok(px.filter(Boolean).length>420,behavior);
      assert.ok(!px.slice(44*64).some(Boolean),behavior);
      assert.ok(px.slice(43*64,44*64).some(Boolean),behavior);
    }
  }
});
test("portrait uses the exact same colour runs as its pet on the desktop",()=>{
  const recorder=()=>({save(){},restore(){},scale(){},translate(){},calls:[],fillRect(...args){this.calls.push([this.fillStyle,...args]);}});
  const state=moving(),desk=recorder(),profile=recorder();
  drawPixelCat(desk,state,art,face,500);
  assert.ok(paintPortrait(profile,state,art,72,90));
  assert.ok(desk.calls.length>100);
  assert.deepEqual(desk.calls,profile.calls);
});
test("reduced motion holds a steady walking pose",()=>{
  const state=moving();
  const first=advanceCat(undefined,state,face,100,2,true);
  state.body.position.x=220;
  const second=advanceCat(first,state,face,4300,2,true);
  assert.deepEqual(drawCatPixels(art,first.pose),drawCatPixels(art,second.pose));
});

test("a jump tucks at the apex and compresses only once on impact",()=>{
  for(const hz of [30,60,120]){
    const cat=moving(),body=cat.body;
    cat.behavior="jump";
    body.grounded=false;body.velocity.x=0;
    let tr;
    for(let i=-hz/4;i<=hz/4;i++){
      body.velocity.y=i*1000/hz;
      tr=advanceCat(tr,cat,face,i*1000/hz,2,false);
      assert.equal(Math.sign(tr.pose.flight),Math.sign(i));
      assert.equal(tr.pose.land,0);
    }
    body.grounded=true;body.velocity.y=0;
    let prev=Infinity;
    for(let i=1;i<=hz/2;i++){
      tr=advanceCat(tr,cat,face,250+i*1000/hz,2,false);
      if(i===1)assert.ok(tr.pose.land>.7);
      assert.ok(tr.pose.land<=prev);
      assert.equal(tr.pose.air,0);
      assert.ok(drawCatPixels(art,tr.pose).slice(43*64,44*64).some(Boolean));
      prev=tr.pose.land;
    }
    assert.equal(prev,0);
  }
});

test("a happy greeting lifts one paw, then settles, with a still reduced-motion pose",()=>{
  const cat=moving();cat.behavior="sit";cat.body.velocity.x=0;
  const happy={...face,greeting:1,bow:.25};
  const tr=advanceCat(undefined,cat,happy,0,2,false);
  assert.equal(tr.pose.wave,1);
  const px=drawCatPixels(art,tr.pose);
  assert.ok(px.slice(24*64,33*64).some((c,i)=>i%64<26&&c===12),"pink paw pads");
  let idle=tr;
  for(let i=1;i<=30;i++)idle=advanceCat(idle,cat,face,i*16,2,false);
  assert.ok(idle.pose.wave<.001);
  assert.equal(advanceCat(tr,cat,happy,50,2,true).pose.wave,0);
});

test("each planted paw stays in place as the body advances across a stride",()=>{
  for(const run of [0,.5,1]){
    const length=strideLength(run);
    for(const front of [true,false])for(const far of [true,false]){
      let planted=null,contacts=0;
      for(let frame=0;frame<=240;frame++){
        const step=frame/240;
        const paw=pawPath(step,front,far,run);
        const x=step*length+paw.offset;
        if(paw.rise>0){planted=null;continue;}
        if(planted!==null)assert.ok(Math.abs(x-planted)<1e-6);
        planted=x;contacts++;
      }
      assert.ok(contacts>=120&&contacts<150);
    }
  }
});
test("the four paws touch down separately, hind before fore on each side",()=>{
  const order=[];
  for(let i=0;i<100;i++){
    for(const front of [true,false])for(const far of [true,false]){
      const before=pawPath((i+99)%100/100,front,far,0),now=pawPath(i/100,front,far,0);
      if(before.rise>0&&now.rise===0)order.push([front,far]);
    }
  }
  assert.deepEqual(order,[[false,false],[true,false],[false,true],[true,true]]);
});
test("cats ease up to a target without gliding on idle feet",()=>{
  for(const hz of [30,60,120]){
    const cat=moving(),physics=new PetPhysics(),world=calmDesktop(0);
    cat.body.position={x:100,y:1040};
    cat.body.velocity.x=0;
    cat.body.target={x:190,y:1040};
    cat.body.surfaceId=world.surfaces[0].id;
    const speeds=[];
    for(let i=0;i<3*hz;i++){
      const prev=cat.body.position.x;
      world.nowMs+=1000/hz;
      physics.update(cat,world,1000/hz);
      const delta=cat.body.position.x-prev;
      assert.ok(delta>=0);
      assert.ok(Math.abs(delta*hz-cat.body.velocity.x)<1e-6);
      if(delta>0)speeds.push(cat.body.velocity.x);
    }
    assert.ok(cat.body.position.x>=186&&cat.body.position.x<=190);
    assert.equal(cat.body.velocity.x,0);
    assert.ok(speeds[0]<Math.max(...speeds));
    assert.ok(speeds.at(-1)<Math.max(...speeds));
  }
});

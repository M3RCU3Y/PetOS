import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {drawCozyObjectBack,drawCozyObjectFront} from "../dist/src/app/cozyHabitat.js";
import {FURNITURE_TEMPLATES,objectShape} from "../dist/src/app/furniture.js";
import {objectSize,placeObject,touchesObject} from "../dist/src/core/habitat.js";

const root=join(import.meta.dirname,"..");

test("procedural creator exposes coat patterns and curated looks",()=>{
  const html=readFileSync(join(root,"web","index.html"),"utf8");
  const ui=readFileSync(join(root,"src","app","ui.ts"),"utf8");
  assert.match(html,/creator-markings/);
  assert.match(html,/creator-randomize/);
  assert.match(html,/creator\.css/);
  assert.match(ui,/LOOK_PRESETS/);
  assert.match(ui,/Moon Tuxedo/);
  assert.match(ui,/markings:"tabby"/);
});

test("creator visual skin ships with normal web builds",()=>{
  const copy=readFileSync(join(root,"scripts","copy-static.mjs"),"utf8");
  assert.match(copy,/creator\.css/);
  const built=join(root,"dist","creator.css");
  assert.ok(existsSync(built),"dist/creator.css should be copied during npm run build");
});

test("onboarding reveals the actual live-rendered pet",()=>{
  const source=readFileSync(join(root,"src","app","onboarding.ts"),"utf8");
  assert.match(source,/renderPetPreview/);
  assert.match(source,/onboarding-preview/);
  assert.match(source,/renderPetPreview\(canvas,subject\.state\.species,subject\.appearance,"sit"/);
  assert.match(source,/dialog\.showModal\(\)/);
  assert.doesNotMatch(source,/new Pet\(/);
});

test("habitat uses the same quantized art language and local occlusion",()=>{
  const habitat=readFileSync(join(root,"src","app","cozyHabitat.ts"),"utf8");
  const renderer=readFileSync(join(root,"src","app","renderer.ts"),"utf8");
  for(const item of FURNITURE_TEMPLATES){
    const o={...item,...objectShape(item),position:{x:144,y:215}};
    const size=objectSize(o);
    assert.ok(touchesObject(o,{x:144,y:215-size.height}),item.label);
    assert.ok(!touchesObject(o,{x:144,y:215-size.height-8}),item.label);
    assert.equal(placeObject({x:22,y:201},o,400,215).y,215);
    assert.equal(placeObject({x:22,y:150},o,400,215).y,150);
    for(const dpr of [1,1.25,1.5,2]){
      const colors=new Set();
      let top=0,bottom=0,front=false;
      const c={save(){},restore(){},getTransform:()=>({a:dpr}),
        setTransform(...args){assert.ok(args.every(Number.isInteger));},
        fillRect(x,y,w,h){
          assert.ok([x,y,w,h].every(Number.isInteger)&&w>=1&&h>=1);
          top=Math.min(top,y);bottom=Math.max(bottom,y+h);
          colors.add(this.fillStyle);
          if(front)assert.ok(y>=-Math.round(26*dpr));
        }
      };
      drawCozyObjectBack(c,o,o.position,1500);
      front=true;
      drawCozyObjectFront(c,o,o.position,1500);
      assert.ok(colors.size>=6,item.label);
      assert.ok(-top<=Math.round(size.height*dpr)&&bottom<=Math.round(2*dpr),item.label);
    }
  }
  assert.match(habitat,/drawCozyObjectBack/);
  assert.match(habitat,/drawCozyObjectFront/);
  assert.match(renderer,/objects:\[\]/);
  assert.match(renderer,/drawCozyObjectBack/);
  assert.match(renderer,/drawCozyObjectFront/);
});

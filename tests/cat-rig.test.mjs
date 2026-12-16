import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drawRigCat} from '../dist/src/app/catRig.js';
import {buildPreviewState} from '../dist/src/app/renderer.js';

// A canvas command recorder catches invalid geometry and discontinuous placement.
function recorder(){
  const transforms=[],paths=[];
  globalThis.Path2D=class{constructor(path=''){assert.doesNotMatch(path,/NaN|Infinity|undefined/);paths.push(path);}};
  return {transforms,paths,save(){},restore(){},beginPath(){},fill(){},stroke(){},clip(){},
    translate(...v){v.forEach(n=>assert.ok(Number.isFinite(n)));transforms.push(v);},
    scale(...v){v.forEach(n=>assert.ok(Number.isFinite(n)));},rotate(n){assert.ok(Number.isFinite(n));},
    ellipse(...v){v.forEach(n=>assert.ok(Number.isFinite(n)));},
    createLinearGradient(){return{addColorStop(){}};}};
}
const appearance={coat:'#bca18a',accent:'#eee5d5',eye:'#a3b487',markings:'tabby',scale:1};
const pose={lying:false,sitting:false,vertical:false,hanging:false,peeking:false,crouch:0,bow:0,arch:0,headDip:0,headBob:0,eyeOpen:1,pupilX:0,pupilY:0,earBack:0,earTwitch:0,tailLift:.3,tailWagAmp:3,tailFast:false,gait:0,legAmp:0,bounce:0,puff:false,carry:false,pawReach:0,grooming:false,licking:false,pouncing:false,loaf:false};
test('one rig renders all pose families without image assets or invalid geometry',()=>{
  const c=recorder(),p=buildPreviewState('cat','idle');
  for(const mode of ['lying','sitting','vertical','hanging','peeking','loaf','pouncing']){
    for(const markings of ['tabby','tuxedo','patched','uniform']){
      drawRigCat(c,p,{...appearance,markings},{...pose,[mode]:true},1000,false);
      drawRigCat(c,p,{...appearance,markings},{...pose,[mode]:true},1020,true);
    }
  }
  assert.ok(c.paths.length>100);
});
test('sleep transition moves shared head gradually instead of swapping a silhouette',()=>{
  const c=recorder(),p=buildPreviewState('cat','idle');
  drawRigCat(c,p,appearance,pose,0);
  const before=c.transforms.at(-1);
  drawRigCat(c,p,appearance,{...pose,lying:true},16);
  const after=c.transforms.at(-1);
  assert.ok(Math.hypot(after[0]-before[0],after[1]-before[1])<4);
  for(let t=32;t<1000;t+=16)drawRigCat(c,p,appearance,{...pose,lying:true},t);
  const settled=c.transforms.at(-1);
  assert.ok(settled[1]-before[1]>10);
});

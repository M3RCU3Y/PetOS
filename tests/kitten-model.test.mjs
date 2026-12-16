import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createKitten,animateKitten,KITTEN_LOOKS} from '../dist/src/app/kittenModel.js';
import {BUILTIN_PACKS} from '../dist/src/core/packs.js';

test('all five studio kittens are adoptable and retain their palette',()=>{
  for(const look of KITTEN_LOOKS){const pack=BUILTIN_PACKS.find(p=>p.id===`kitten-${look.name.toLowerCase()}`);assert.deepEqual(pack.appearance,look.appearance);assert.equal(pack.appearance.sheet,undefined);}
});
test('kitten anatomy has finite geometry, grounded paws and complete bounds',()=>{
  for(const look of KITTEN_LOOKS){
    const cat=createKitten(look.appearance);cat.root.updateMatrixWorld(true);
    const box=new T.Box3().setFromObject(cat.root);assert.ok(box.min.y>-.02&&box.min.y<.06);assert.ok(box.max.y>1.9&&box.max.y<2.4);
    assert.equal(cat.legs.length,4);assert.equal(cat.ears.length,2);assert.equal(cat.eyes.length,2);
    cat.root.traverse(o=>{if(o.isMesh){const pos=o.geometry.getAttribute('position');for(const n of pos.array)assert.ok(Number.isFinite(n));}});
    cat.dispose();
  }
});
test('sleep folds the body and closes the eyes without flattening the head',()=>{
  const cat=createKitten(KITTEN_LOOKS[0].appearance);animateKitten(cat,'idle',0);
  const start=cat.head.position.y;animateKitten(cat,'sleep',16);assert.ok(start-cat.head.position.y<.1);
  for(let t=32;t<2000;t+=16)animateKitten(cat,'sleep',t);
  assert.ok(cat.head.position.y<.7);assert.equal(cat.head.scale.x,cat.head.scale.y);assert.equal(cat.eyes[0].visible,false);
  const box=new T.Box3().setFromObject(cat.root);assert.ok(box.min.y>-.10,'folded limbs should not sink through the floor');cat.dispose();
});
test('reduced motion keeps the selected pose stable across time',()=>{
  const cat=createKitten(KITTEN_LOOKS[0].appearance);animateKitten(cat,'walk',1000,true);cat.root.updateMatrixWorld(true);
  const before=cat.legs.map(l=>l.matrixWorld.toArray());animateKitten(cat,'walk',3000,true);cat.root.updateMatrixWorld(true);
  assert.deepEqual(cat.legs.map(l=>l.matrixWorld.toArray()),before);cat.dispose();
});

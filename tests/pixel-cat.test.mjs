import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pixelCatFrame,frameRgba,CAT_CLIPS,resolvePixelClip} from '../dist/src/app/pixelCat.js';
import {KITTEN_LOOKS} from '../dist/src/core/kittenLooks.js';
const a=KITTEN_LOOKS[0].appearance;
test('all clips loop exactly with no partial alpha pixels',()=>{
  for(const [clip,{frames}] of Object.entries(CAT_CLIPS)){
    assert.deepEqual(pixelCatFrame(a,clip,0),pixelCatFrame(a,clip,frames));
    for(let f=0;f<frames;f++){const rgba=frameRgba(a,clip,f);assert.equal(rgba.length,64*48*4);for(let i=3;i<rgba.length;i+=4)assert.ok(rgba[i]===0||rgba[i]===255);}
  }
});
test('walk cycle keeps a planted paw on a common floor in every frame',()=>{
  const variants=new Set();
  for(let f=0;f<12;f++){const pixels=pixelCatFrame(a,'walk',f);assert.ok(pixels.slice(42*64,43*64).some(Boolean));assert.ok(!pixels.slice(44*64).some(Boolean));variants.add(Buffer.from(pixels).toString('base64'));}
  assert.ok(variants.size>=8);
});
test('crossing paws and curling tails never leave single-pixel gaps between frames',()=>{
  for(const art of ['orange','gray','colorpoint','custom']){
    const coat={...a,art};
    for(const [clip,{frames}] of Object.entries(CAT_CLIPS)){
      // Sample between export frames too, as the live renderer interpolates poses.
      for(let i=0;i<frames*4;i++){
        const px=pixelCatFrame(coat,clip,i/4);
        for(let k=64;k<44*64;k++){
          if(!px[k]&&px[k-1]&&px[k+1]&&px[k-64]&&px[k+64]){
            assert.fail(`${art} ${clip} at ${i/4} has a hole at ${k%64},${k>>6}`);
          }
        }
      }
    }
  }
});
test('state routing prioritizes holding, sleeping, air and actual velocity',()=>{
  const pet={behavior:'seek_user',body:{held:false,grounded:true,velocity:{x:60,y:0}}};
  assert.equal(resolvePixelClip(pet),'walk');pet.body.velocity.x=160;assert.equal(resolvePixelClip(pet),'run');
  pet.body.grounded=false;assert.equal(resolvePixelClip(pet),'pounce');pet.body.held=true;assert.equal(resolvePixelClip(pet),'hang');
  pet.body.held=false;pet.body.grounded=true;pet.behavior='sleep';assert.equal(resolvePixelClip(pet),'sleep');
});
test('seated and grooming sprites have no detached tail or stray fur pixels',()=>{
  for(const clip of ['idle','sit','groom','sleep'])for(let f=0;f<CAT_CLIPS[clip].frames;f++){
    const pixels=pixelCatFrame(a,clip,f),first=pixels.findIndex(Boolean),seen=new Set([first]),queue=[first];
    while(queue.length){const i=queue.pop();for(const d of [-65,-64,-63,-1,1,63,64,65]){const j=i+d;if(j>=0&&j<pixels.length&&Math.abs(j%64-i%64)<=1&&pixels[j]&&!seen.has(j)){seen.add(j);queue.push(j);}}}
    assert.equal(seen.size,pixels.filter(Boolean).length,`${clip} frame ${f} must remain connected`);
  }
});

import * as T from 'three';
import {createKitten,animateKitten,lightKittenScene,type Kitten} from './kittenModel.js';
import {drawRigCat} from './catRig.js';
import type {PetState,PetAppearance} from '../core/types.js';
import type {IllustratedCatPose} from './illustratedCat.js';

let stage:{renderer:T.WebGLRenderer;scene:T.Scene;camera:T.OrthographicCamera}|null=null;
let unavailable=false;
const cache=new Map<string,{cat:Kitten;signature:string;seen:number}>();
function getStage(){
  if(stage||unavailable)return stage;
  try{
    const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true,powerPreference:'low-power'});
    renderer.setSize(256,256,false);renderer.setPixelRatio(1);renderer.setClearColor(0,0);renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1;
    const scene=new T.Scene();lightKittenScene(scene);
    const camera=new T.OrthographicCamera(-1.55,1.55,1.55,-1.55,.1,20);camera.position.set(2.4,2.1,5);camera.lookAt(0,1,0);
    stage={renderer,scene,camera};
    renderer.domElement.addEventListener('webglcontextlost',()=>{unavailable=true;});
  }catch{unavailable=true;}
  return stage;
}

/** One shared WebGL context, composited into the existing transparent desktop. */
export function drawThreeCat(c:CanvasRenderingContext2D,p:PetState,a:PetAppearance,q:IllustratedCatPose,time:number,reduced=false):void {
  const s=getStage();if(!s||unavailable){drawRigCat(c,p,a,q,time,reduced);return;}
  const signature=JSON.stringify([a.coat,a.accent,a.eye,a.markings]);let entry=cache.get(p.id);
  if(!entry||entry.signature!==signature){entry?.cat.dispose();entry={cat:createKitten(a),signature,seen:time};cache.set(p.id,entry);s.scene.add(entry.cat.root);}
  entry.seen=time;
  for(const e of cache.values())e.cat.root.visible=e===entry;
  const behavior=q.lying?'sleep':q.loaf?'loaf':Math.abs(p.body.velocity.x)>8&&p.body.grounded?'walk':p.behavior;
  animateKitten(entry.cat,behavior,time,reduced,Math.abs(p.body.velocity.x));
  s.renderer.render(s.scene,s.camera);
  c.save();c.imageSmoothingEnabled=true;c.drawImage(s.renderer.domElement,-46,-76,92,92);c.restore();
  if(cache.size>16){for(const[id,e]of cache){if(e!==entry){e.cat.dispose();cache.delete(id);if(cache.size<=12)break;}}}
}

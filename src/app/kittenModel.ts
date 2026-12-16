import * as T from 'three';
import type { PetAppearance } from '../core/types.js';

export { KITTEN_LOOKS } from "../core/kittenLooks.js";

const sphere = new T.SphereGeometry(1,32,24);
const soft = (color:T.ColorRepresentation)=>new T.MeshPhysicalMaterial({color,roughness:.84,metalness:0,sheen:1,sheenRoughness:.85,sheenColor:new T.Color('#fff3df')});
function blob(parent:T.Object3D,material:T.Material,pos:number[],scale:number[],name:string):T.Mesh {
  const mesh=new T.Mesh(sphere,material);mesh.name=name;mesh.position.set(pos[0]!,pos[1]!,pos[2]!);mesh.scale.set(scale[0]!,scale[1]!,scale[2]!);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
}
function curve(parent:T.Object3D,points:number[][],radius:number,material:T.Material,name:string):T.Mesh {
  const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(p[0],p[1],p[2])));
  const mesh=new T.Mesh(new T.TubeGeometry(path,20,radius,6,false),material);mesh.name=name;parent.add(mesh);return mesh;
}
function earGeometry():T.ExtrudeGeometry {
  const s=new T.Shape();s.moveTo(-.22,0);s.quadraticCurveTo(-.19,.24,-.095,.48);s.quadraticCurveTo(-.07,.54,-.025,.49);s.quadraticCurveTo(.20,.25,.22,0);s.quadraticCurveTo(0,-.09,-.22,0);
  const g=new T.ExtrudeGeometry(s,{depth:.105,steps:1,bevelEnabled:true,bevelThickness:.07,bevelSize:.055,bevelSegments:4,curveSegments:16});
  const vertices=g.getAttribute('position');for(let i=0;i<vertices.count;i++){const taper=1-.76*T.MathUtils.clamp(vertices.getY(i)/.53,0,1);vertices.setZ(i,.052+(vertices.getZ(i)-.052)*taper);}g.computeVertexNormals();return g;
}
const earGeo=earGeometry();

/** Deterministic, editable short-fur albedo; no downloaded/generated artwork. */
function furMap(color:string,tabby:boolean):T.CanvasTexture|null {
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;const c=canvas.getContext('2d')!;
  c.fillStyle=color;c.fillRect(0,0,512,256);
  if(tabby){c.strokeStyle='rgba(102,65,39,.22)';c.lineCap='round';c.lineWidth=13;
    for(let i=0;i<10;i++){const x=i*58;c.beginPath();c.moveTo(x,25);c.bezierCurveTo(x-18,62,x+21,76,x+4,112);c.stroke();}}
  let seed=17;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<24000;i++){const x=rand()*512,y=rand()*256;c.strokeStyle=rand()>.5?'rgba(255,248,230,.065)':'rgba(70,48,37,.04)';c.lineWidth=.6;c.beginPath();c.moveTo(x,y);c.lineTo(x+(rand()-.5)*2,y+1+rand()*3);c.stroke();}
  const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;return tex;
}

export interface Kitten {
  root:T.Group;body:T.Group;head:T.Group;ears:T.Group[];legs:T.Group[];eyes:T.Group[];tail:T.Group;
  appearance:PetAppearance;pose:{sleep:number;walk:number;sit:number;groom:number;dip:number;startle:number};
  phase:number;lastTime:number;dispose:()=>void;
}

export function createKitten(a:PetAppearance):Kitten {
  const root=new T.Group();root.name='kitten';const body=new T.Group();root.add(body);
  const coat=soft(a.coat),cream=soft(a.accent),pink=soft('#dea7a0');
  const tex=furMap(a.coat,a.markings==='tabby');if(tex){coat.map=tex;coat.color.set('#ffffff');}
  const white=a.markings==='tuxedo',point=a.markings==='patched';
  const head=new T.Group();head.name='head-pivot';head.position.set(0,1.28,.23);body.add(head);
  blob(body,coat,[0,.63,-.12],[.47,.58,.49],'pear-shaped torso');
  blob(body,white?cream:coat,[0,.65,.265],[.32,.40,.16],'chest');
  blob(body,coat,[-.35,.27,-.20],[.29,.29,.31],'left haunch');blob(body,coat,[.35,.27,-.20],[.29,.29,.31],'right haunch');
  // Sculpt the cheek volume into one continuous surface, with no sphere seams.
  const skullGeometry=sphere.clone(),vertices=skullGeometry.getAttribute('position');
  for(let i=0;i<vertices.count;i++){
    const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i);
    const cheek=Math.exp(-Math.pow((y+.32)/.43,2));
    vertices.setXYZ(i,x*.635*(1+.10*cheek),y*.535,z*.47+.055*Math.max(0,z)*cheek);
  }
  skullGeometry.computeVertexNormals();skullGeometry.computeBoundingBox();skullGeometry.computeBoundingSphere();const skull=new T.Mesh(skullGeometry,point?cream:coat);skull.name='rounded cranium';skull.position.y=.03;skull.castShadow=true;skull.receiveShadow=true;head.add(skull);
  const ears:T.Group[]=[];
  for(const side of [-1,1]){
    const pivot=new T.Group();pivot.position.set(side*.40,.35,-.025);pivot.rotation.z=-side*.20;pivot.scale.set(.94,.82,.94);head.add(pivot);ears.push(pivot);
    const outer=new T.Mesh(earGeo,point?cream:coat);outer.castShadow=true;outer.position.z=-.09;pivot.add(outer);
    const inside=new T.Mesh(earGeo,pink);inside.scale.set(.61,.69,.27);inside.position.set(0,.055,.074);pivot.add(inside);
  }
  const muzzle=white?cream:soft('#f5e9d7');
  blob(head,muzzle,[-.105,-.195,.414],[.17,.12,.105],'left muzzle');blob(head,muzzle,[.105,-.195,.414],[.17,.12,.105],'right muzzle');
  blob(head,muzzle,[0,-.29,.36],[.17,.065,.10],'chin');
  const noseMat=new T.MeshPhysicalMaterial({color:'#bf8180',roughness:.4,clearcoat:.15});
  const noseShape=new T.Shape();noseShape.moveTo(-.075,0);noseShape.quadraticCurveTo(0,.022,.075,0);noseShape.quadraticCurveTo(.035,-.07,0,-.066);noseShape.quadraticCurveTo(-.035,-.07,-.075,0);
  const nose=new T.Mesh(new T.ExtrudeGeometry(noseShape,{depth:.012,bevelEnabled:true,bevelSegments:3,steps:1,bevelSize:.014,bevelThickness:.012}),noseMat);nose.position.set(0,-.15,.526);head.add(nose);
  const mouth=new T.MeshStandardMaterial({color:'#66514c',roughness:1});
  curve(head,[[0,-.205,.524],[0,-.238,.511],[-.035,-.258,.499],[-.064,-.243,.493]],.006,mouth,'smile left');
  curve(head,[[0,-.238,.511],[.035,-.258,.499],[.064,-.243,.493]],.006,mouth,'smile right');
  const eyes:T.Group[]=[];
  const eyeRim=soft(point?a.accent:a.coat),black=new T.MeshPhysicalMaterial({color:'#161e20',roughness:.12,clearcoat:1,clearcoatRoughness:.06});
  const iris=new T.MeshPhysicalMaterial({color:a.eye,roughness:.28,clearcoat:1,clearcoatRoughness:.05});
  const highlight=new T.MeshBasicMaterial({color:'#fff9eb'});
  for(const side of [-1,1]){
    const eye=new T.Group();eye.position.set(side*.267,.016,.391);eye.rotation.y=side*.18;head.add(eye);eyes.push(eye);
    blob(eye,eyeRim,[0,0,-.013],[.191,.208,.080],'soft eyelid');
    blob(eye,black,[0,0,.022],[.162,.177,.080],'eye globe');
    blob(eye,iris,[0,-.013,.079],[.124,.135,.035],'iris');
    blob(eye,black,[0,.007,.107],[.080,.109,.018],'pupil');
    blob(eye,highlight,[-.040,.065,.124],[.035,.037,.010],'large catchlight');
    blob(eye,highlight,[.050,-.058,.115],[.014,.015,.007],'small catchlight');
    const lid=curve(head,[[side*.267-.12,.005,.467],[side*.267,-.018,.493],[side*.267+.12,.005,.467]],.009,mouth,`closed-lid-${side}`);lid.visible=false;
    const whiskerMat=new T.MeshStandardMaterial({color:'#e9ded0',roughness:1});
    for(let i=0;i<3;i++)curve(head,[[side*.21,-.21+i*.025,.475],[side*.43,-.22+i*.06,.45],[side*(.70+i*.025),-.22+i*.08,.34]],.0038,whiskerMat,'whisker');
    for(let i=0;i<3;i++)blob(head,mouth,[side*(.13+i*.037),-.20+(i%2)*.035,.510-i*.008],[.006,.006,.004],'whisker follicle');
  }
  const legs:T.Group[]=[];
  for(let i=0;i<4;i++){
    const side=i%2===0?-1:1,front=i<2,pivot=new T.Group();pivot.name=`${front?'front':'back'} paw pivot`;pivot.position.set(side*(front?.265:.36),.46,front?.29:-.34);body.add(pivot);legs.push(pivot);
    blob(pivot,coat,[0,-.13,0],[.14,.26,.145],'short leg');
    blob(pivot,white||point?cream:coat,[0,-.32,.055],[.169,.125,.208],'round paw');
    for(const dx of [-.045,.045])curve(pivot,[[dx,-.344,.245],[dx,-.37,.226]],.003,soft(white?'#cbc1b3':a.coat),'toe crease');
  }
  const tail=new T.Group();tail.name='tail pivot';tail.position.set(0,.33,-.46);body.add(tail);
  const tailCurve=new T.CatmullRomCurve3([new T.Vector3(0,0,0),new T.Vector3(.35,-.14,-.17),new T.Vector3(.68,-.15,-.05),new T.Vector3(.78,-.13,.26),new T.Vector3(.66,-.12,.45)]);
  const tailMesh=new T.Mesh(new T.TubeGeometry(tailCurve,32,.105,10,false),point?cream:coat);tailMesh.castShadow=true;tail.add(tailMesh);blob(tail,point?cream:coat,[.66,-.12,.45],[.105,.105,.105],'tail tip');
  root.updateMatrixWorld(true);
  const kitten:Kitten={root,body,head,ears,legs,eyes,tail,appearance:{...a},pose:{sleep:0,walk:0,sit:0,groom:0,dip:0,startle:0},phase:0,lastTime:-1,dispose(){
    const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>(),textures=new Set<T.Texture>();
    root.traverse(o=>{if(o instanceof T.Mesh){if(o.geometry!==sphere&&o.geometry!==earGeo)geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){materials.add(m);if((m as T.MeshStandardMaterial).map)textures.add((m as T.MeshStandardMaterial).map!);}}});
    geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());root.removeFromParent();
  }};return kitten;
}

export function animateKitten(k:Kitten,behavior:string,time:number,reduced=false,speed=55):void {
  const dt=k.lastTime<0?0:Math.min(.05,Math.max(0,(time-k.lastTime)/1000));k.lastTime=time;
  const target={sleep:['sleep','cuddle','loaf'].includes(behavior)?1:0,walk:['walk','run','zoomies','stalk'].includes(behavior)?1:0,sit:['sit','idle','perch','groom'].includes(behavior)?1:0,groom:behavior==='groom'?1:0,dip:['eat','drink','investigate','stretch'].includes(behavior)?1:0,startle:behavior==='startle'?1:0};
  const f=reduced?1:1-Math.exp(-dt*8);for(const key of Object.keys(target) as (keyof typeof target)[])k.pose[key]=T.MathUtils.lerp(k.pose[key],target[key],f);
  const p=k.pose,t=time/1000;k.phase+=dt*Math.max(1,speed/9)*p.walk;
  k.body.position.y=!reduced?Math.sin(t*2)*.006:0;
  k.body.scale.set(1,1,1);k.body.rotation.set(0,0,0);
  const torso=k.body.getObjectByName('pear-shaped torso')!;
  torso.position.y=.63-p.sleep*.28-p.walk*.04;torso.scale.set(.47+p.sleep*.08,.58-p.sleep*.27-p.walk*.10,.49+p.walk*.18+p.sleep*.10);
  const chest=k.body.getObjectByName('chest')!;chest.position.set(0,.65-p.sleep*.31,.265+p.walk*.10);chest.scale.set(.32,.40-p.sleep*.20,.16);
  for(const name of ['left haunch','right haunch']){const h=k.body.getObjectByName(name)!;h.position.y=.27-p.sleep*.08;h.scale.set(.29-p.walk*.055,.29-p.sleep*.08,.31);}
  k.head.position.set(0,1.28-p.sleep*.64-p.dip*.16-p.walk*.22,.23+p.walk*.28+p.dip*.13+p.sleep*.10);
  k.head.rotation.set(p.dip*.34+p.sleep*.12,(!reduced?Math.sin(t*.7)*.035:0),p.sleep*-.12+(!reduced?Math.sin(t*.9)*.020:0));
  k.head.scale.setScalar(1+p.startle*.04);
  const blinkPhase=t%4.7,blink=blinkPhase>4.5?Math.sin((blinkPhase-4.5)/.2*Math.PI):0;
  for(const [i,eye] of k.eyes.entries()){
    eye.scale.y=Math.max(.02,1-p.sleep-(reduced?0:blink*.98));eye.visible=eye.scale.y>.12;
    k.head.getObjectByName(`closed-lid-${i===0?-1:1}`)!.visible=!eye.visible;
  }
  k.ears.forEach((ear,i)=>ear.rotation.z=(i===0?1:-1)*(.20+p.startle*.22)+(!reduced?Math.sin(t*1.2+i*4)*.018:0));
  k.legs.forEach((leg,i)=>{
    const offset=i===0||i===3?0:Math.PI;
    leg.rotation.x=(!reduced?Math.sin(k.phase+offset)*.42*p.walk:0)-p.sleep*.85;
    leg.rotation.z=i===0?-p.groom*.5:0;
    leg.position.y=.46-p.sleep*.03+(i===0?p.groom*(.30+(!reduced?Math.sin(t*5)*.035:0)):0);
    leg.position.z=(i<2?.29:-.34)+(i<2?.15:-.14)*p.walk;
  });
  k.tail.position.y=.33-p.sleep*.05;
  k.tail.rotation.y=!reduced?Math.sin(t*1.5)*.15*(1-p.sleep):0;k.tail.rotation.z=p.startle*.45;
  if(behavior==='climb'||behavior==='hang')k.body.rotation.x=-.75;
}

export function lightKittenScene(scene:T.Scene):void {
  scene.add(new T.HemisphereLight('#fff7ea','#b5a5bc',2.1));
  const key=new T.DirectionalLight('#fff0d8',3.4);key.position.set(-3,5,4);key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.camera.left=-5;key.shadow.camera.right=5;key.shadow.camera.top=5;key.shadow.camera.bottom=-5;key.shadow.normalBias=.025;key.shadow.bias=-.0001;key.shadow.radius=4;scene.add(key);
  const fill=new T.DirectionalLight('#d9e9ff',1.4);fill.position.set(4,2,2);scene.add(fill);
  const rim=new T.DirectionalLight('#fff6e6',2);rim.position.set(1,3,-4);scene.add(rim);
}

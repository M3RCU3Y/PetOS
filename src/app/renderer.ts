import {strokeCue} from "./strokeCue.js";
import { SPECIES } from "../core/species.js";
import { isAdoptionAnniversary } from "../core/pet.js";
import type { PetAppearance, PetState, Rect, Species, Vec2 } from "../core/types.js";
import type { IllustratedCatPose } from "./illustratedCat.js";
import { behindRim, drawCozyObjectBack, drawCozyObjectFront } from "./cozyHabitat.js";
import { pixelHit, drawPixelCat, drawPixelFriend, earFlickEnvelope, paintPortrait } from "./pixelCat.js";
import { companionScale } from "../core/habitat.js";
import { PixelRenderer as LegacyPixelRenderer, buildPreviewState as legacyBuildPreviewState, renderPetPreview as legacyRenderPetPreview } from "./legacyRenderer.js";
import type { RenderScene } from "./legacyRenderer.js";

export { resolveSheetAnimation, preloadSheet, buildPreviewState } from "./legacyRenderer.js";
export type { RenderScene } from "./legacyRenderer.js";


const TAU=Math.PI*2;
const ILLUSTRATED_CAT_SCALE=2;
export function companionPixelUnit(scale:number,dpr:number){
  return Math.max(1,Math.round(Math.max(1,scale*ILLUSTRATED_CAT_SCALE)*dpr));
}
function hash01(id:string):number{let h=2166136261;for(const ch of id){h^=ch.charCodeAt(0);h=Math.imul(h,16777619);}return(h>>>0)/4294967296;}
function clamp(v:number,a=0,b=1):number{return Math.max(a,Math.min(b,v));}
function smoothstep(v:number):number{const q=clamp(v);return q*q*(3-2*q);}
function usesPixelArt(appearance:PetAppearance):boolean{return !appearance.sheet;}
function cozyCatAppearance(a:PetAppearance):PetAppearance{return a.markings?a:{...a,markings:"tabby"};}
function recentTouchAge(p:PetState,now=Date.now()):number{return typeof p.lastInteractionMs==="number"&&p.lastInteractionMs!==p.adoptedAtMs?now-p.lastInteractionMs:Infinity;}

function blinkOpen(t:number,phase:number,relaxed:boolean):number{
  const period=relaxed?5200:3850;
  const q=((t+phase*19)%period)/period;
  const start=relaxed?.84:.905;
  if(q<start)return 1;
  const u=(q-start)/(1-start);
  if(u<.3)return 1-smoothstep(u/.3)*.93;
  if(u<.52)return .07;
  return .07+smoothstep((u-.52)/.48)*.93;
}

function computePetPose(p:PetState,t:number,phase:number,cursor?:Vec2,reducedMotion=false):IllustratedCatPose{
  const b=p.behavior,speed=Math.abs(p.body.velocity.x),fast=speed>110,walking=speed>8&&!fast,stationary=speed<8,airborne=!p.body.grounded;
  const sleeping=b==="sleep"||b==="cuddle",feeding=b==="eat"||b==="drink",feedingSettled=feeding&&stationary,scratchingSettled=b==="scratch"&&stationary,stalking=b==="stalk",investigating=b==="investigate",stretching=b==="stretch",motionScale=reducedMotion?.4:1;
  const touchAge=recentTouchAge(p),recentlyTouched=touchAge>=0&&touchAge<1100&&!p.body.held&&!["seek_user","run","stalk","play_toy"].includes(b);
  const pleased=!reducedMotion&&recentlyTouched&&p.affect.valence>.28&&p.affect.stress<.4;
  const tenseHeld=p.body.held&&p.affect.stress>.22;
  const calmIdle=(b==="idle"||b==="sit"&&p.personality.patience>.6)&&p.body.grounded&&p.affect.stress<.22&&p.affect.arousal<.41;
  const idleCycle=((t+phase*11)%18_000)/18_000;
  const loaf=calmIdle&&idleCycle>.46&&idleCycle<.77&&touchAge>3200&&!reducedMotion;
  const settling=calmIdle&&!loaf&&idleCycle>.31&&idleCycle<.43;
  const relaxed=sleeping||loaf||p.affect.arousal<.3||pleased;

  let eyeOpen=sleeping?0:blinkOpen(t,phase,relaxed);
  if(b==="startle")eyeOpen=1;
  if(b==="hide")eyeOpen=Math.min(eyeOpen,.55);
  if(stretching)eyeOpen=Math.min(eyeOpen,.78);
  if(pleased&&!sleeping)eyeOpen=Math.min(eyeOpen,.58);
  if(settling)eyeOpen=Math.min(eyeOpen,.88);

  let pupilX=0,pupilY=0;
  if(!sleeping){
    if(pleased){pupilX=.18;pupilY=.08;}
    else if(b==="idle"||b==="sit"||b==="perch"){
      const dx=(cursor?.x??0)-p.body.position.x;
      const dy=(cursor?.y??0)-p.body.position.y+SPECIES[p.species].movement.bodyHeight;
      const interest=cursor&&!reducedMotion?smoothstep((235-Math.hypot(dx,dy))/100):0;
      pupilX=(1-interest)*Math.sin(t/2450+phase)*.54+interest*clamp(dx/84,-1,1);
      pupilY=(1-interest)*Math.sin(t/3300+phase*2)*.16+interest*clamp(dy/84,-1,1);
    }
    else if(cursor&&b!=="walk"){
      const dx=cursor.x-p.body.position.x,dy=cursor.y-(p.body.position.y-SPECIES[p.species].movement.bodyHeight);
      if(Math.hypot(dx,dy)<340){pupilX=clamp(dx/240,-1,1);pupilY=clamp(dy/240,-1,1);}
    }
  }

  const winding=b==="play_toy"&&p.toyAnticipationMs!==undefined;
  const contactAge=Date.now()-(p.lastBatMs??-Infinity);
  const bat=contactAge>=0&&contactAge<300;
  const happy=["play_pet","play_fight","play_toy","greet_pet","zoomies","seek_user","carry_toy"].includes(b)||pleased;
  const scared=b==="startle"||p.affect.stress>.6||tenseHeld;
  const quietTail=stalking||investigating||stretching||loaf||feedingSettled||scratchingSettled;
  const earCycle=((t+phase*23)%7600)/7600;
  const earTwitch=earCycle>.943&&!sleeping?earFlickEnvelope((earCycle-.943)/.057):0;
  const idleTail=calmIdle?1.7:2.8;

  return{
    lying:sleeping,sitting:b==="sit"||b==="perch"||b==="groom",vertical:b==="climb",hanging:b==="hang",peeking:b==="peek",
    crouch:winding?.58:stalking?.85:b==="hide"?.9:feedingSettled?.32:investigating?.38:stretching?.12:settling?.08:pleased?.07:(b==="pounce"&&p.body.grounded)?1:0,
    bow:stretching?1:["play_pet","play_fight"].includes(b)?.85:b==="greet_pet"?.55:settling?.05:pleased?.25:0,
    arch:b==="startle"?1:(scared&&b==="idle"?.3:0),
    headDip:winding?.58:feedingSettled?.9:investigating?.72:stretching?.12:settling?.11:pleased?.12:0,
    headBob:feedingSettled?Math.sin(t/170)*2:investigating?Math.sin(t/360)*.48:b==="groom"?Math.sin(t/150)*2.5:settling?Math.sin(t/540)*.28:pleased?Math.sin(t/230)*.7:0,
    eyeOpen,pupilX,pupilY,earBack:tenseHeld?1:scared?.88:(p.affect.stress>.35?.5:0),earTwitch,
    tailLift:stalking?-.42:investigating?.12:stretching?.58:feedingSettled?.12:scratchingSettled?.38:pleased?1:happy?1:scared?-1:loaf?.18:.3,
    tailWagAmp:stalking?1.25:investigating?1.4:stretching?2:feedingSettled?.65:scratchingSettled?1.1:loaf?.7:pleased?3.8:happy?6.5:p.affect.valence>.35?idleTail:2.2,
    tailFast:quietTail?false:pleased?false:happy||p.affect.arousal>.7,
    gait:(t+phase)/(fast?80:walking?140:180),legAmp:airborne?0:(fast?4:walking?3:0)*motionScale,bounce:airborne?0:Math.abs(Math.sin((fast?t/80:t/140)+phase))*(fast?1.45:walking?.85:0)*motionScale,
    puff:b==="startle",carry:b==="carry_toy",pawReach:b==="play_toy"?(bat?(reducedMotion?.94:Math.max(.12,1-contactAge/310)):winding?.22:0):(scratchingSettled?(.12+(Math.sin(t/90)*.5+.5)*.88):0),
    grooming:b==="groom",licking:b==="groom"||(b==="drink"&&feedingSettled),pouncing:b==="pounce",loaf
  };
}

export function paintPixelCompanion(c:CanvasRenderingContext2D,p:PetState,a:PetAppearance,pos:Vec2,t:number,cursor?:Vec2,reducedMotion=false):void{
  const artT=reducedMotion?0:t,pose=computePetPose(p,artT,hash01(p.id)*10000,cursor,reducedMotion);if(isAdoptionAnniversary(p,Date.now()))pose.party=true;
  if(p.species==="cat"&&!reducedMotion){
    const age=Date.now()-p.behaviorSinceMs;
    const knead=Date.now()-(p.kneadingSinceMs??-Infinity);
    if(knead>=0&&knead<2100&&p.behavior==="sit"){
      pose.kneading=Math.sin(knead*TAU/700)*smoothstep(knead/240)*smoothstep((2100-knead)/240);
    }
    if(p.behavior==="stretch"&&age>=0&&age<1200){
      pose.yawn=.5-.5*Math.cos(age*TAU/1200);
    }
  }
  const touchAge=recentTouchAge(p),pleased=!reducedMotion&&touchAge>=0&&touchAge<1100&&!p.body.held&&!["seek_user","run","stalk","play_toy"].includes(p.behavior)&&p.affect.valence>.28&&p.affect.stress<.4;
  const tap=p.lastBatMs===undefined?Infinity:Date.now()-p.lastBatMs;
  if(tap>=0&&tap<320&&p.behavior==="play_toy"){
    pose.bat=reducedMotion?.82:smoothstep((320-tap)/240);
  }
  const nuzzle=pleased?smoothstep(clamp(1-touchAge/1100))*Math.sin(clamp(touchAge/1100)*Math.PI)*1.7:0;
  const discoveryAge=Date.now()-(p.furnitureSeenMs??-Infinity);
  const newDiscovery=p.species==="cat"&&discoveryAge>=0&&discoveryAge<720;
  if(newDiscovery){pose.eyeOpen=.98;pose.headDip=.22;pose.earTwitch=reducedMotion?.3:.48;}
  const {x,y}=pos;
  // Align edges in backing-store pixels, including on 125% Windows displays.
  const dpr=c.getTransform().a;
  c.save();c.setTransform(1,0,0,1,Math.round(x*dpr),Math.round(y*dpr));
  const unit=companionPixelUnit(a.scale,dpr);
  // Use the on-screen size for paw travel even at fractional display scaling.
  const art={...cozyCatAppearance(a),scale:unit/(dpr*ILLUSTRATED_CAT_SCALE)};
  c.scale(unit,unit);
  const response=strokeCue(p,Date.now(),reducedMotion);
  if(response)pose.stroke=response;
  if(pleased&&!pose.stroke){
    pose.bow=.25;
    if(p.strokeSeenMs===p.lastPettingMs&&p.lastPettingMs===p.lastInteractionMs&&p.body.grounded&&Math.abs(p.body.velocity.x)<3&&["idle","sit","perch","greet_pet"].includes(p.behavior)){
      const f=touchAge/1100;
      pose.greeting=smoothstep(f*5)*smoothstep((1-f)*4)*(.88+.12*Math.cos(f*4*Math.PI));
    }
  }
  const replyAge=Date.now()-(p.greetingSinceMs??-Infinity);
  if(replyAge>=0&&replyAge<1420&&p.behavior==="sit"&&!p.body.held){
    const q=replyAge/1420,pulse=smoothstep(q*5)*smoothstep((1-q)*5);
    if(p.learnedGreeting==="wave")pose.greeting=reducedMotion?.88:pulse*(.88+.12*Math.cos(q*3*TAU));
    if(p.learnedGreeting==="blink")pose.greetingBlink=reducedMotion?.84:smoothstep(q*3.7)*smoothstep((1-q)*3.4);
  }
  if(p.nookPhase==="sniff"&&p.body.grounded&&!p.body.held){
    const age=Date.now()-(p.nookSinceMs??Date.now());
    pose.nookSniff=reducedMotion?.72:.55+Math.sin(age/42)*.20;
  }
  if(p.nookPhase==="settle"&&p.body.grounded&&!p.body.held){
    pose.nookCurl=reducedMotion?.72:smoothstep(clamp((Date.now()-(p.nookSinceMs??Date.now()))/470));
  }
  pose.headBob+=nuzzle;
  if(p.species==="cat")drawPixelCat(c,p,art,pose,t,reducedMotion);
  else drawPixelFriend(c,p,art,pose,t,reducedMotion);
  if(newDiscovery){
    // Keep the glint outside the ear and face, even at a one-pixel coat.
    const x=p.body.facing*19,y=-35;
    c.fillStyle="#402f51";c.fillRect(x-2,y+1,5,3);c.fillRect(x,y-1,1,7);
    c.fillStyle="#ffe9a2";c.fillRect(x-1,y+1,3,2);c.fillRect(x,y,1,4);
  }
  c.restore();
}

export const paintIllustratedCat=paintPixelCompanion;

function drawPetShadow(c:CanvasRenderingContext2D,p:PetState,a:PetAppearance,pos:Vec2):void{
  if(!p.body.grounded)return;
  const dpr=c.getTransform().a,s=Math.max(1,Math.round(a.scale*ILLUSTRATED_CAT_SCALE*dpr));
  const size=p.species==="bird"?10:p.species==="rabbit"?14:19;
  c.save();
  c.setTransform(1,0,0,1,Math.round(pos.x*dpr),Math.round(pos.y*dpr));
  c.fillStyle="rgba(16,13,46,.19)";
  c.fillRect(-size*s,-s,size*2*s,2*s);
  c.fillRect((3-size)*s,s,(size-3)*2*s,s);
  c.fillStyle="rgba(19,12,48,.23)";
  c.fillRect((5-size)*s,0,(size-5)*2*s,s);
  c.restore();
}
// Small reaction marks are snapped to the same physical grid as the fur.
// Draw the outline as part of the glyph so it reads over bright windows too.
const reactions={
  heart:[".###.###.","#hhp#ppp#","#hwppppr#","#ppppprr#",".#ppprr#.","..#prr#..","...#r#...","....#...."],
  sleep:["#######","#wwwww#",".###w#.","..#w#..",".#w###.","#bbwww#","#######"],
  alert:[".###.","#wyz#","#yyz#","#yyz#",".#z#.",".###.",".....",".###.",".#y#.",".###."]
};
const colors:Record<string,string>={"#":"#332541",h:"#ffbfaf",w:"#fffce6",p:"#ff7e9c",r:"#d74572",b:"#99dafa",y:"#ffda72",z:"#db773f"};
function mark(c:CanvasRenderingContext2D,rows:string[],x:number,y:number,size:number,alpha:number){
  const dpr=c.getTransform().a,unit=Math.max(1,Math.round(size*dpr));
  c.save();
  c.globalAlpha=clamp(alpha);
  c.setTransform(1,0,0,1,Math.round(x*dpr-rows[0]!.length*unit/2),Math.round(y*dpr-rows.length*unit/2));
  rows.forEach((row,j)=>{
    for(let i=0;i<row.length;i++){
      const color=colors[row[i]!];
      if(color){c.fillStyle=color;c.fillRect(i*unit,j*unit,unit,unit);}
    }
  });
  c.restore();
}
function drawPixelHeart(c:CanvasRenderingContext2D,x:number,y:number,size:number,alpha:number){
  mark(c,reactions.heart,x,y,size,alpha);
}
function drawPixelZ(c:CanvasRenderingContext2D,x:number,y:number,size:number,alpha:number){
  mark(c,reactions.sleep,x,y,size,alpha);
}
function drawPixelBang(c:CanvasRenderingContext2D,x:number,y:number,size:number,alpha:number){
  mark(c,reactions.alert,x,y,size,alpha);
}
export function drawPetEffects(c:CanvasRenderingContext2D,p:PetState,a:PetAppearance,pos:Vec2,t:number,scene:RenderScene):void{
  const wallNow=Date.now(),s=a.scale*ILLUSTRATED_CAT_SCALE;
  const dir=p.body.facing,seed=hash01(p.id);
  if(!scene.reducedMotion){
    if(p.behavior==="sleep"||p.behavior==="cuddle"){
      const h=p.species==="cat"?26:35;
      for(let i=0;i<2;i++){
        const u=(t/2600+i*.5+seed)%1;
        drawPixelZ(c,pos.x+dir*(10+u*12)*s,pos.y-(h+u*14)*s,
          s*(i?.65:.92),.9*smoothstep(u*6)*smoothstep((1-u)*3));
      }
    }
    const startleAge=wallNow-p.behaviorSinceMs;
    if(p.behavior==="startle"&&startleAge>=0&&startleAge<900){
      drawPixelBang(c,pos.x+dir*13*s,pos.y-(48-Math.sin(startleAge/120))*s,s,1-startleAge/900);
    }
    const touchAge=recentTouchAge(p,wallNow);
    if(touchAge>=0&&touchAge<1300&&!p.body.held&&!["seek_user","run","stalk","play_toy"].includes(p.behavior)&&p.affect.valence>.32&&p.affect.stress<.4){
      for(let i=0;i<2;i++){
        const u=(touchAge-i*230)/1050;
        if(u<0||u>1)continue;
        const x=pos.x+dir*(12+8*i+Math.sin(u*5+i)*1.5)*s;
        drawPixelHeart(c,x,pos.y-(45+u*13)*s,s*(i?.65:1),smoothstep((1-u)*2.4));
      }
    }
    if(p.body.held&&p.affect.stress>.22)drawPixelBang(c,pos.x+dir*17*s,pos.y-43*s,s*.9,.9);
  }
  if(scene.debug){const d=scene.decisions[p.id],text=`${p.name} • ${p.behavior} • F${p.drives.fatigue.toFixed(2)} P${p.drives.play.toFixed(2)}`;c.font="11px ui-monospace,monospace";c.textAlign="left";c.fillStyle="rgba(10,12,18,.78)";c.fillRect(pos.x-5,pos.y-86,Math.max(190,text.length*6.4),34);c.fillStyle="#f5f7ff";c.fillText(text,pos.x,pos.y-71);if(d){c.fillStyle="#aab2ca";c.fillText(d.reason.slice(0,42),pos.x,pos.y-58);}}
  c.globalAlpha=1;c.textAlign="left";
}

export class PixelRenderer extends LegacyPixelRenderer{
  private illustratedAppearances=new Map<string,PetAppearance>();private legacyCanvas:HTMLCanvasElement|null=null;private legacyLayer:LegacyPixelRenderer|null=null;
  private getLegacyLayer():LegacyPixelRenderer|null{if(typeof document==="undefined")return null;if(!this.legacyCanvas){this.legacyCanvas=document.createElement("canvas");this.legacyLayer=new LegacyPixelRenderer(this.legacyCanvas);}return this.legacyLayer;}
  override render(scene:RenderScene):void{
    this.illustratedAppearances=new Map(scene.appearances);
    super.render({...scene,pets:[],objects:[]});
    const c=this.canvas.getContext("2d");if(!c)return;
    const ox=-scene.virtualBounds.x,oy=-scene.virtualBounds.y,t=performance.now();
    const habitatTime=scene.reducedMotion?0:t;
    const fit=scene.petScale??companionScale(scene.virtualBounds.width,scene.pets.length);
    const habitat=[...scene.objects].sort((a,b)=>a.position.y-b.position.y);
    const ordered=[...scene.pets].sort((a,b)=>a.body.position.y-b.body.position.y);
    const foreground=[...ordered].reverse(),rims=new Map<PetState,typeof habitat>();
    const paintRim=(o:typeof habitat[number])=>drawCozyObjectFront(c,o,{x:o.position.x+ox,y:o.position.y+oy},habitatTime);
    for(const o of habitat){
      drawCozyObjectBack(c,o,{x:o.position.x+ox,y:o.position.y+oy},habitatTime);
      const occupant=foreground.find(p=>behindRim(p,o));
      if(occupant)rims.set(occupant,[...(rims.get(occupant)??[]),o]);
      else paintRim(o);
    }
    const legacyLayer=ordered.some(p=>scene.appearances.get(p.id)?.sheet)?this.getLegacyLayer():null;
    const {weather:_weather,objects:_objects,pets:_pets,...petSceneBase}=scene;
    for(const pet of ordered){
      const a=scene.appearances.get(pet.id)??{coat:"#d77b36",accent:"#f2bf7d",eye:"#d9ef73",scale:1};
      if(usesPixelArt(a)){
        const pos={x:pet.body.position.x+ox,y:pet.body.position.y+oy},cursor=scene.cursor;
        const art=fit===1?a:{...a,scale:a.scale*fit};
        drawPetShadow(c,pet,art,pos);
        paintPixelCompanion(c,pet,art,pos,t,cursor,scene.reducedMotion===true);
        drawPetEffects(c,pet,art,pos,t,scene);
      }else if(legacyLayer&&this.legacyCanvas){
        const onePetScene:RenderScene={...petSceneBase,pets:[pet],objects:[]};
        legacyLayer.render(onePetScene);
        c.save();c.imageSmoothingEnabled=false;
        c.drawImage(this.legacyCanvas,0,0,this.legacyCanvas.width,this.legacyCanvas.height,0,0,innerWidth,innerHeight);
        c.restore();
      }
      rims.get(pet)?.forEach(paintRim);
    }
  }
  override hitTest(pet:PetState,point:Vec2,bounds:Rect):boolean{
    const a=this.illustratedAppearances.get(pet.id)??{coat:"#d77b36",accent:"#f2bf7d",eye:"#d9ef73",scale:1};
    if(!usesPixelArt(a))return this.legacyLayer?.hitTest(pet,point,bounds)??super.hitTest(pet,point,bounds);
    const x=pet.body.position.x-bounds.x,y=pet.body.position.y-bounds.y,s=a.scale*ILLUSTRATED_CAT_SCALE;
    const touched=pixelHit(pet,point.x-x,point.y-y);
    if(touched!==undefined)return touched;
    const sleeping=pet.behavior==="sleep"||pet.behavior==="cuddle";
    const height=pet.behavior==="peek"?24:sleeping?28:42;
    return Math.abs(point.x-x)<=26*s && point.y>=y-height*s && point.y<=y+5;
  }
}

// The display aspect ratio is fixed by CSS. Use one backing-store pixel
// per device pixel, then paint each row at an integer scale.
export function fitPreview(canvas:HTMLCanvasElement){
  const box=canvas.getBoundingClientRect();
  if(!box.width||!box.height)return;
  const width=Math.round(box.width*devicePixelRatio),height=Math.round(box.height*devicePixelRatio);
  if(canvas.width!==width)canvas.width=width;
  if(canvas.height!==height)canvas.height=height;
}
export function renderPetPreview(canvas:HTMLCanvasElement,species:Species,appearance:PetAppearance,behavior:string,t:number,live?:PetState,reduced=false):void{
  if(canvas.closest("#portrait"))fitPreview(canvas);
  if(appearance.sheet){legacyRenderPetPreview(canvas,species,appearance,behavior,t);return;}
  const c=canvas.getContext("2d");if(!c)return;c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,canvas.width,canvas.height);c.imageSmoothingEnabled=false;
  const groundY=canvas.height*.87,state=live??legacyBuildPreviewState(species,behavior);
  const pos={x:canvas.width/2,y:groundY};
  const art={...cozyCatAppearance(appearance),scale:Math.max(1,Math.floor(Math.min(canvas.width/62,groundY/44)))/2};
  drawPetShadow(c,state,art,pos);
  if(!live||!paintPortrait(c,live,art,pos.x,pos.y))paintPixelCompanion(c,state,art,pos,t,undefined,reduced);
}

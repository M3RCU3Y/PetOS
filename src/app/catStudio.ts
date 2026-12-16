import {CAT_CLIPS, PIXEL_CAT, paintCatHead, paintPixelFrame, pixelCatAtlas, pixelHit, type CatClip} from "./pixelCat.js";
import {strideLength} from "./catDrawing.js";
import {animateHarbor, paintHarbor} from "./harbor.js";
import {drawPetEffects, paintPixelCompanion} from "./renderer.js";
import {KITTEN_LOOKS as customLooks} from "../core/kittenLooks.js";
import {Pet} from "../core/pet.js";
import {PetOSSimulation} from "../core/simulation.js";
import {calmDesktop} from "../core/world.js";

const looks:typeof customLooks=[
  {name:"Mochi",note:"Ginger tabby",appearance:{art:"orange",coat:"#d98742",accent:"#f2c287",eye:"#8eaa8c",scale:1}},
  {name:"Sora",note:"Blue-eyed colorpoint",appearance:{art:"colorpoint",coat:"#eadfc8",accent:"#705447",eye:"#70b9e8",scale:1}},
  {name:"Pepper",note:"Silver tabby",appearance:{art:"gray",coat:"#89949f",accent:"#dce1e3",eye:"#ffbd4b",scale:1}},
  {name:"Poppy",note:"Calico with a bow",appearance:{art:"custom",markings:"calico",coat:"#fff1db",accent:"#564053",eye:"#c47a45",charm:"bow",scale:1}},
  ...customLooks.filter(look=>look.name!=="Mochi")
];
const el=<E extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as E;
const stage=el<HTMLCanvasElement>("stage"),c=stage.getContext("2d")!;
const behavior=el<HTMLSelectElement>("behavior"),speed=el<HTMLSelectElement>("speed");
const scrub=el<HTMLInputElement>("scrub"),live=el<HTMLInputElement>("live");
const flip=el<HTMLButtonElement>("flip"),pause=el<HTMLButtonElement>("pause");
const {width,height}=stage,deck=height-48,rect={x:0,y:0,width,height};
const base=document.createElement("canvas");
base.width=width/2;
base.height=height/2;
paintHarbor(base.getContext("2d")!,"sunset",base.width,base.height,deck/2);
c.imageSmoothingEnabled=false;

let selected=looks[0]!,clip:CatClip="walk",facing=1,closeUp=true;
let paused=matchMedia("(prefers-reduced-motion: reduce)").matches;
let elapsed=0,frame=0,last=0,dirty=true,current=-1;
const frames:HTMLButtonElement[]=[];
const title=(s:string)=>s[0]!.toUpperCase()+s.slice(1).replaceAll("_"," ");
const wrap=(v:number,length:number)=>(v%length+length)%length;
const pad=(n:number)=>String(n).padStart(2,"0");
const sim=new PetOSSimulation();
const pet=new Pet({id:"studio-cat",name:selected.name,species:"cat",nowMs:Date.now(),
  x:width/2,y:deck,personality:{playfulness:.9,curiosity:.9,boldness:.8}});
sim.addPet(pet,selected.appearance);

function setPaused(value:boolean){
  paused=value;
  pause.classList.toggle("play",paused);
  pause.title=paused?"Play":"Pause";
  pause.setAttribute("aria-label",pause.title);
  last=0;
}
function highlight(index:number){
  if(current===index)return;
  frames[current]?.removeAttribute("aria-current");
  frames[index]?.setAttribute("aria-current","true");
  current=index;
  scrub.value=String(index+1);
  el("progress").textContent=pad(index+1)+" / "+pad(frames.length);
}
function seek(index:number){
  if(live.checked){live.checked=false;syncMode();}
  setPaused(true);
  frame=index;
  dirty=true;
}
function redrawStrip(){
  const info=CAT_CLIPS[clip];
  scrub.max=String(info.frames);
  el("sequence").textContent=title(clip);
  el("status").textContent=info.frames+" frames · "+info.fps+" fps";
  frames.length=0;
  current=-1;
  for(let i=0;i<info.frames;i++){
    const button=document.createElement("button"),thumb=document.createElement("canvas");
    thumb.width=PIXEL_CAT.width;
    thumb.height=PIXEL_CAT.height;
    paintPixelFrame(thumb.getContext("2d")!,selected.appearance,clip,i,PIXEL_CAT.anchorX,PIXEL_CAT.anchorY,1,facing);
    button.append(thumb,pad(i+1));
    button.setAttribute("aria-label","Frame "+(i+1));
    button.onclick=()=>seek(i);
    frames.push(button);
  }
  el("strip").replaceChildren(...frames);
  dirty=true;
}
function syncMode(){
  const free=live.checked;
  stage.classList.toggle("live",free);
  stage.setAttribute("aria-label",free?"Click the pier to call the kitten or click the kitten to pet it.":"Animated pixel cat");
  behavior.disabled=flip.disabled=speed.disabled=free;
  for(const id of ["previous","step","scrub","progress"])el(id).hidden=free;
  el("live-tip").hidden=!free;
  if(free){
    highlight(-1);
    el("sequence").textContent=title(clip);
    el("status").textContent="Pick a frame to leave free roam";
  }else redrawStrip();
  dirty=true;
}

for(const movement of Object.keys(CAT_CLIPS))behavior.add(new Option(title(movement),movement));
behavior.value=clip;
behavior.onchange=()=>{clip=behavior.value as CatClip;frame=0;redrawStrip();};
for(const look of looks){
  const button=document.createElement("button"),portrait=document.createElement("canvas");
  portrait.width=portrait.height=32;
  paintCatHead(portrait.getContext("2d")!,look.appearance);
  button.append(portrait,look.name);
  button.setAttribute("aria-pressed","false");
  button.onclick=()=>{
    selected=look;
    pet.state.name=look.name;
    sim.appearances.set(pet.state.id,look.appearance);
    el("name").textContent=look.name;
    el("look").textContent=look.note;
    document.querySelector("#cats [aria-pressed=true]")?.setAttribute("aria-pressed","false");
    button.setAttribute("aria-pressed","true");
    redrawStrip();
    if(live.checked)syncMode();
  };
  el("cats").append(button);
  if(look===selected)button.click();
}
live.onchange=()=>{syncMode();if(live.checked)setPaused(false);};
pause.onclick=()=>setPaused(!paused);
el("previous").onclick=()=>seek(Math.floor(frame)-1);
el("step").onclick=()=>seek(Math.floor(frame)+1);
scrub.oninput=()=>seek(scrub.valueAsNumber-1);
flip.onclick=()=>{facing*=-1;redrawStrip();};
el("zoom").onclick=()=>{
  closeUp=!closeUp;
  el("zoom").setAttribute("aria-pressed",String(closeUp));
  dirty=true;
};
setPaused(paused);
syncMode();

let pointer={x:width/2,y:height/2},pointerAt=0,pointerSpeed=0;
function updatePointer(e:MouseEvent){
  const r=stage.getBoundingClientRect();
  const next={x:(e.clientX-r.left)*width/r.width,y:(e.clientY-r.top)*height/r.height};
  pointerSpeed=Math.min(2000,Math.hypot(next.x-pointer.x,next.y-pointer.y)*1000/Math.max(16,e.timeStamp-pointerAt));
  pointerAt=e.timeStamp;
  pointer=next;
}
stage.onpointermove=updatePointer;
stage.onclick=e=>{
  if(!live.checked)return;
  updatePointer(e);
  const pos=pet.state.body.position,now=Date.now();
  if(pixelHit(pet.state,pointer.x-pos.x,pointer.y-pos.y))pet.receivePetting(calmDesktop(now));
  else pet.invite("seek_user",now,5000,undefined,{x:pointer.x,y:deck});
  setPaused(false);
};
function drawFreeRoam(now:number,dt:number,scale:number){
  const position=pet.state.body.position;
  const margin=scale*31;
  position.x=Math.max(margin,Math.min(width-margin,position.x));
  if(!paused)sim.tick({
    nowMs:Date.now(),dtMs:dt,petScale:scale/2,
    monitors:[{id:"studio",rect,workArea:{...rect,height:deck},primary:true,scaleFactor:1}],
    windows:[],cursorPosition:pointer,cursorSpeed:now-pointerAt<180?pointerSpeed:0,cursorButtons:0,
    userActivity:"active",foregroundApp:null,secondsSinceNewWindow:999,interactionMode:true,
    idleSeconds:0,locked:false,batteryLevel:null,charging:true
  });
  const art={...selected.appearance,scale:scale/2};
  paintPixelCompanion(c,pet.state,art,pet.state.body.position,elapsed,pointer);
  drawPetEffects(c,pet.state,art,pet.state.body.position,elapsed,{
    pets:[pet.state],appearances:sim.appearances,objects:[],debug:false,decisions:{},virtualBounds:rect
  });
  const tip=title(pet.state.behavior)+" · Click the pier to call "+selected.name+".";
  if(el("live-tip").textContent!==tip)el("live-tip").textContent=tip;
}
function drawSequence(scale:number){
  const info=CAT_CLIPS[clip],index=wrap(frame,info.frames);
  highlight(Math.floor(index));
  // Follow a full stride along the planks, preserving travel across loop boundaries.
  if(clip==="walk"||clip==="run"||clip==="stalk"){
    const stride=strideLength(clip==="run"?1:0)*scale;
    const offset=wrap(Math.round(-facing*frame*stride/info.frames),width);
    for(const x of [offset-width,offset]){
      c.drawImage(base,0,deck/2,base.width,(height-deck)/2,x,deck,width,height-deck);
    }
  }
  c.fillStyle="#3b1f5161";
  c.fillRect(width/2-18*scale,deck-1,36*scale,4);
  c.fillRect(width/2-14*scale,deck+3,28*scale,2);
  paintPixelFrame(c,selected.appearance,clip,index,width/2,deck,scale,facing);
}
document.addEventListener("visibilitychange",()=>{last=0;});
function tick(now:number){
  requestAnimationFrame(tick);
  if(!dirty&&(paused||now-last<15))return;
  const dt=last?Math.max(0,Math.min(80,now-last)):0;
  last=now;
  if(!paused){
    elapsed+=dt;
    if(!live.checked)frame+=dt*CAT_CLIPS[clip].fps*Number(speed.value)/1000;
  }
  dirty=false;
  c.drawImage(base,0,0,width,height);
  c.save();
  c.scale(2,2);
  animateHarbor(c,"sunset",base.width,deck/2,elapsed/1000);
  c.restore();
  if(live.checked)drawFreeRoam(now,dt,closeUp?5:2);
  else drawSequence(closeUp?5:2);
}
requestAnimationFrame(tick);

function download(blob:Blob,name:string){
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;
  a.download=name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
el("export").onclick=()=>pixelCatAtlas(selected.appearance).toBlob(blob=>{
  if(blob)download(blob,"pixel-cat-atlas.png");
});
el("metadata").onclick=()=>{
  const animations=Object.fromEntries(Object.entries(CAT_CLIPS).map(([name,info],row)=>[name,{row,...info}]));
  const sheet={src:"sheets/pixel-cat-atlas.png",frameWidth:PIXEL_CAT.width,frameHeight:PIXEL_CAT.height,
    default:{row:0,...CAT_CLIPS.idle},animations};
  const pack={id:"custom-pixel-cat",name:selected.name,version:"1.0.0",species:"cat",appearance:{...selected.appearance,sheet}};
  download(new Blob([JSON.stringify(pack,null,2)],{type:"application/json"}),"pixel-cat-pack.json");
};

import type { PixelRenderer } from "./renderer.js";
import type { PetOSSimulation } from "../core/simulation.js";
import type { PetOSSettings, Rect, Vec2 } from "../core/types.js";
import { displayScale } from "../core/habitat.js";

const GALLERY_KEY="petos:gallery:v1";
const GALLERY_MAX=6;

export function photoBounds(view:Rect,focus?:Vec2,zoom=1){
  if(!focus)return {x:0,y:0,width:view.width,height:view.height};
  const width=Math.min(view.width,Math.round(244*zoom),view.height*1.6),height=Math.round(width*.625);
  const x=Math.round(focus.x-view.x-width*.5),y=Math.round(focus.y-view.y-height*.79);
  return {x:Math.max(0,Math.min(view.width-width,x)),y:Math.max(0,Math.min(view.height-height,y)),width,height};
}

export function loadGallery():string[]{
  try{
    const parsed:unknown=JSON.parse(localStorage.getItem(GALLERY_KEY)??"[]");
    return Array.isArray(parsed)?parsed.filter(s=>typeof s==="string"&&s.startsWith("data:image/jpeg;base64,")).slice(0,GALLERY_MAX):[];
  }catch{return [];}
}
export function storeGallery(list:string[]):boolean{
  try{localStorage.setItem(GALLERY_KEY,JSON.stringify(list.slice(0,GALLERY_MAX)));return true;}
  catch{return false;}
}

function saveImage(url:string,extension:string){
  const link=document.createElement("a");
  link.href=url;link.download="petos-"+Date.now()+"."+extension;link.click();
}

// Read only our own pixel canvas and wallpaper. No DOM or monitor capture.
export function setupPhotos(renderer:PixelRenderer,sim:PetOSSimulation,settings:PetOSSettings){
  const get=<T extends HTMLElement=HTMLElement>(id:string)=>document.querySelector<T>("#"+id)!;
  const frame=get("viewfinder"),live=get<HTMLCanvasElement>("photo-live"),sky=get<HTMLImageElement>("sky");
  const sea=get<HTMLCanvasElement>("harbor");
  const subject=get<HTMLSelectElement>("photo-subject"),print=get<HTMLImageElement>("photo-print");
  const status=get("photo-status"),gallery=get("photo-gallery"),tag=get("photo-source");
  let shots=loadGallery(),selected=-1,roster="",last=-Infinity,flash=0;
  let view:Rect={x:0,y:0,width:innerWidth,height:innerHeight};

  function syncSubjects(){
    const pets=[...sim.pets.values()],signature=String(sim.rosterVersion);
    if(signature===roster)return;
    const previous=subject.value;
    subject.replaceChildren(new Option("Whole habitat",""));
    for(const {state} of pets)subject.add(new Option("Follow "+state.name,state.id));
    if(!roster&&pets.length)subject.value=pets[0]!.state.id;
    else if(sim.pets.has(previous))subject.value=previous;
    roster=signature;
  }
  function draw(canvas:HTMLCanvasElement,maxSize=Infinity){
    const src=renderer.canvas;
    const pet=sim.pets.get(subject.value)?.state;
    const crop=photoBounds(view,pet?.body.position,pet?displayScale(view.width,sim.pets.size,settings.petSize,devicePixelRatio)*(sim.appearances.get(pet.id)?.scale??1):1);
    const dx=src.width/view.width,dy=src.height/view.height;
    const scale=Math.min(dx,maxSize/Math.max(crop.width,crop.height));
    const w=Math.max(1,Math.round(crop.width*scale)),h=Math.max(1,Math.round(crop.height*scale));
    if(canvas.width!==w)canvas.width=w;
    if(canvas.height!==h)canvas.height=h;
    const ctx=canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled=scale<dx;
    ctx.fillStyle="#102453";ctx.fillRect(0,0,w,h);
    if(!sea.hidden){
      ctx.drawImage(sea,crop.x*sea.width/view.width,crop.y*sea.height/view.height,
        crop.width*sea.width/view.width,crop.height*sea.height/view.height,0,0,w,h);
    }else if(sky.naturalWidth&&!document.body.classList.contains("overlay")){
      const box=sky.getBoundingClientRect();
      const sx=sky.naturalWidth/box.width,sy=sky.naturalHeight/box.height;
      ctx.filter="saturate(.76)";
      ctx.drawImage(sky,(crop.x-box.x)*sx,(crop.y-box.y)*sy,crop.width*sx,crop.height*sy,0,0,w,h);
      ctx.filter="none";
    }
    ctx.drawImage(src,crop.x*dx,crop.y*dy,crop.width*dx,crop.height*dy,0,0,w,h);
  }
  function feedback(){
    if(settings.reducedMotion||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    clearTimeout(flash);
    frame.classList.add("flash");
    flash=window.setTimeout(()=>frame.classList.remove("flash"),180);
  }
  function choose(index:number){
    selected=index;
    const saved=index>=0;
    live.hidden=get("live-controls").hidden=subject.hidden=saved;
    print.hidden=get("print-controls").hidden=!saved;
    tag.textContent=saved?"Photo "+(index+1):"Live";
    tag.classList.toggle("saved",saved);
    if(saved)print.src=shots[index]!;
    else last=-Infinity;
    status.replaceChildren();
    gallery.querySelectorAll("button").forEach((button,i)=>button.setAttribute("aria-pressed",String(index===i)));
  }
  function thumbnails(){
    gallery.replaceChildren();
    shots.forEach((url,i)=>{
      const b=document.createElement("button"),img=new Image();
      img.src=url;img.alt="View snapshot "+(i+1);
      b.setAttribute("aria-pressed",String(selected===i));
      b.append(img);b.onclick=()=>choose(i);gallery.append(b);
    });
  }
  function fail(){status.textContent="Couldn’t save the snapshot. Try Save PNG to keep a copy.";}
  get("gallery-snap").onclick=()=>{
    const copy=document.createElement("canvas");
    try{
      for(const max of [1024,640,400]){
        draw(copy,max);
        const url=copy.toDataURL("image/jpeg",.9);
        if(!url.startsWith("data:image/jpeg;"))break;
        const next=[url,...shots].slice(0,GALLERY_MAX);
        if(!storeGallery(next))continue;
        shots=next;thumbnails();feedback();
        status.textContent="Snapshot saved on this device.";
        return;
      }
    }catch{/* A tainted custom sheet cannot be exported by the browser. */}
    fail();
  };
  get("photo-btn").onclick=()=>{
    try{
      const copy=document.createElement("canvas");
      draw(copy);saveImage(copy.toDataURL("image/png"),"png");feedback();
    }catch{status.textContent="Couldn’t export this scene. Check any imported artwork.";}
  };
  get("photo-download").onclick=()=>{if(shots[selected])saveImage(shots[selected]!,"jpg");};
  get("photo-back").onclick=()=>choose(-1);
  get("photo-remove").onclick=()=>{
    const before=shots,index=selected,after=shots.filter((_,i)=>i!==selected);
    if(!storeGallery(after)){status.textContent="Couldn’t remove the snapshot.";return;}
    shots=after;choose(-1);thumbnails();
    const undo=document.createElement("button");undo.textContent="Undo";
    status.append("Snapshot removed.",undo);undo.focus();
    undo.onclick=()=>{
      if(!storeGallery(before)){status.textContent="Couldn’t restore the snapshot.";return;}
      shots=before;thumbnails();choose(index);
    };
  };
  subject.onchange=()=>{last=-Infinity;status.replaceChildren();draw(live,880);};
  thumbnails();
  return (now:number,bounds:Rect)=>{
    if(document.hidden||selected!==-1||now-last<100||!live.offsetWidth)return;
    last=now;view=bounds;syncSubjects();draw(live,880);
  };
}

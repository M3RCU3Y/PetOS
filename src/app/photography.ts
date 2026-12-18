import type { PixelRenderer } from "./renderer.js";
import type { PetOSSimulation } from "../core/simulation.js";
import type { PetOSSettings, PetState, Rect, Vec2 } from "../core/types.js";
import { displayScale } from "../core/habitat.js";

import {GALLERY_KEY,GALLERY_MAX,readGallery,removePhoto,restorePhoto,transactGallery,validPhoto,
  type GalleryFailure,type GallerySnapshot,type GalleryUndo} from "./gallery.js";

export function photoBounds(view:Rect,focus?:Vec2,zoom=1){
  if(!focus)return {x:0,y:0,width:view.width,height:view.height};
  const width=Math.min(view.width,Math.round(244*zoom),view.height*1.6),height=Math.round(width*.625);
  const x=Math.round(focus.x-view.x-width*.5),y=Math.round(focus.y-view.y-height*.79);
  return {x:Math.max(0,Math.min(view.width-width,x)),y:Math.max(0,Math.min(view.height-height,y)),width,height};
}

export function resolvePhotoSubject(id:string,lookup:(id:string)=>PetState|undefined){
  if(!id)return {kind:"room"} as const;
  const pet=lookup(id);
  return pet?{kind:"pet",pet} as const:{kind:"missing"} as const;
}

function saveImage(url:string,extension:string){
  const link=document.createElement("a");
  link.href=url;link.download="petos-"+Date.now()+"."+extension;link.click();
}

// Read only our own pixel canvas and wallpaper. No DOM or monitor capture.
export function setupPhotos(renderer:PixelRenderer,sim:PetOSSimulation,settings:PetOSSettings,roomReady:()=>boolean){
  const get=<T extends HTMLElement=HTMLElement>(id:string)=>document.querySelector<T>("#"+id)!;
  const frame=get("viewfinder"),live=get<HTMLCanvasElement>("photo-live");
  const sea=get<HTMLCanvasElement>("harbor");
  const subject=get<HTMLSelectElement>("photo-subject"),print=get<HTMLImageElement>("photo-print");
  const status=get("photo-status"),gallery=get("photo-gallery"),tag=get("photo-source");
  const unavailable=get("photo-unavailable"),snapButton=get<HTMLButtonElement>("gallery-snap"),pngButton=get<HTMLButtonElement>("photo-btn");
  const removeButton=get<HTMLButtonElement>("photo-remove"),undoButton=get<HTMLButtonElement>("photo-undo-remove"),integrity=get("gallery-integrity");
  let snapshot=readGallery(),readable=!!snapshot,selected:string|null=null,undo:GalleryUndo|null=null,busy=false;
  const photos=()=>snapshot?.photos??[];
  const followCareValue="care";
  const petValue=(id:string)=>"pet:"+id;
  let followingCare=true,targetId="",targetName="",targetKey="",last=-Infinity,flash=0;
  let roomRevision=0,liveStamp="";
  let view:Rect={x:0,y:0,width:innerWidth,height:innerHeight};
  const visible=()=>roomReady()&&!document.hidden&&frame.offsetWidth>0;
  function syncSubjects(){
    const careId=settings.selectedPetId??sim.pets.values().next().value?.state.id??"";
    const carePet=sim.pets.get(careId)?.state;
    if(followingCare&&targetId!==careId){
      targetId=careId;targetName=carePet?.name??"";
    }
    const pet=sim.pets.get(targetId)?.state;
    if(pet)targetName=pet.name;
    const missingPin=!followingCare&&!!targetId&&!pet;
    const followLabel="Care selection · "+(carePet?.name??"unavailable");
    const key=JSON.stringify([sim.rosterVersion,followLabel,missingPin?targetId:""]);
    if(key!==targetKey){
      targetKey=key;
      subject.replaceChildren(new Option("Whole habitat",""));
      for(const {state} of sim.pets.values())subject.add(new Option("Follow "+state.name,petValue(state.id)));
      if(missingPin){
        const absent=new Option((targetName||"Selected pet")+" (unavailable)",petValue(targetId));
        absent.disabled=true;subject.add(absent);
      }
      subject.add(new Option(followLabel,followCareValue));
    }
    const value=followingCare?followCareValue:targetId?petValue(targetId):"";
    if(subject.value!==value)subject.value=value;
  }
  function captureState(){
    syncSubjects();
    const source=followingCare&&!targetId?{kind:"missing" as const}:resolvePhotoSubject(targetId,id=>sim.pets.get(id)?.state);
    if(source.kind==="missing")return {source,message:followingCare&&(!targetId||!targetName)?
      "No active Care companion to frame. Choose a pet or Whole habitat.":
      (targetName||"Selected pet")+" is no longer available. Choose another pet or Whole habitat."};
    const okay=selected===null&&visible()&&renderer.canvas.dataset.drawn==="1"&&
      [view.width,view.height,renderer.canvas.width,renderer.canvas.height].every(v=>Number.isFinite(v)&&v>0);
    return {source,message:okay?"":"Waiting for a live PetOS room view."};
  }
  function updateLive(){
    if(selected!==null){unavailable.hidden=true;return false;}
    const {source,message}=captureState(),blocked=!!message;
    snapButton.disabled=blocked||!readable||!navigator.locks?.request||busy;
    pngButton.disabled=blocked;live.hidden=blocked;unavailable.hidden=!blocked;
    if(unavailable.textContent!==message){
      if(source.kind==="missing")status.replaceChildren();
      unavailable.textContent=message;
    }
    const label=source.kind==="missing"?"Unavailable":message?"Waiting":"Live";
    if(tag.textContent!==label)tag.textContent=label;
    return !message;
  }
  function draw(canvas:HTMLCanvasElement,maxSize=Infinity):boolean{
    const {source,message}=captureState();
    if(message||source.kind==="missing")return false;
    const src=renderer.canvas,pet=source.kind==="pet"?source.pet:undefined;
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
    }
    ctx.drawImage(src,crop.x*dx,crop.y*dy,crop.width*dx,crop.height*dy,0,0,w,h);
    return true;
  }
  function paintLive(){
    if(!updateLive()){liveStamp="";return;}
    // Pausing stops room paint, not access to Photos. Do not repeatedly
    // copy the same source canvas, but reframe immediately on user input.
    const stamp=JSON.stringify([roomRevision,targetId,view.x,view.y,view.width,view.height,settings.petSize]);
    if(liveStamp!==stamp&&draw(live,880))liveStamp=stamp;
  }
  function feedback(){
    if(settings.reducedMotion||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    clearTimeout(flash);
    frame.classList.add("flash");
    flash=window.setTimeout(()=>frame.classList.remove("flash"),180);
  }
  function controls(){
    const editable=readable&&!!navigator.locks?.request&&!busy;
    removeButton.disabled=!editable;undoButton.hidden=!undo;undoButton.disabled=!editable;
    const note=!readable?"The album could not be verified. You can still use Save PNG.":
      !navigator.locks?.request?"This view can’t safely edit the album. You can still use Save PNG.":"";
    if(integrity.textContent!==note)integrity.textContent=note;
  }
  function choose(id:string|null,clear=true){
    const index=photos().findIndex(item=>item.id===id),saved=index>=0;
    selected=saved?id:null;
    live.hidden=get("live-controls").hidden=subject.hidden=saved;
    print.hidden=get("print-controls").hidden=!saved;
    tag.textContent=saved?"Photo "+(index+1):"Live";tag.classList.toggle("saved",saved);
    if(saved){print.src=photos()[index]!.src;unavailable.hidden=true;}
    else{print.removeAttribute("src");last=-Infinity;liveStamp="";paintLive();}
    if(clear)status.replaceChildren();
    for(const button of gallery.querySelectorAll<HTMLButtonElement>("button"))
      button.setAttribute("aria-pressed",String(button.dataset.photoId===selected));
    controls();
  }
  function thumbnails(){
    const focused=gallery.contains(document.activeElement)?(document.activeElement as HTMLElement).dataset.photoId:undefined;
    gallery.replaceChildren();
    photos().forEach((photo,i)=>{
      const button=document.createElement("button"),img=new Image();
      button.type="button";button.dataset.photoId=photo.id;img.src=photo.src;img.alt="";
      button.setAttribute("aria-label","View snapshot "+(i+1));
      button.setAttribute("aria-pressed",String(selected===photo.id));
      button.append(img);button.onclick=()=>choose(photo.id);gallery.append(button);
      if(focused===photo.id)button.focus({preventScroll:true});
    });
  }
  function apply(next:GallerySnapshot|null){
    readable=!!next;
    if(next&&next.token!==snapshot?.token){
      const active=selected,old=snapshot,photo=active?photos().find(x=>x.id===active):undefined;
      snapshot=next;
      if(active&&(!photo||old?.lineage!==next.lineage||!next.photos.some(x=>x.id===photo.id&&x.src===photo.src))){
        choose(null,false);status.textContent="That snapshot changed in another view. The album has been refreshed.";
      }else if(active)choose(active,false);
      thumbnails();
    }
    controls();if(selected===null)updateLive();
  }
  const message=(why:GalleryFailure)=>({
    unreadable:"The album could not be verified. Nothing was overwritten.",busy:"Another view is using the album. Try again.",
    readonly:"This view can’t safely edit the album. You can still use Save PNG.",quota:"Couldn’t save to the album. Try Save PNG.",
    unconfirmed:"The write couldn’t be confirmed. Check the latest gallery before retrying.",
    stale:"The album or photo changed. Nothing was overwritten.",full:"The album is full. Undo didn’t replace a newer snapshot."
  })[why];
  const done=()=>{busy=false;controls();if(selected===null)updateLive();};
  snapButton.onclick=async()=>{
    if(busy||!readable||!navigator.locks?.request||!updateLive())return;
    busy=true;controls();
    const copy=document.createElement("canvas"),original=targetId;
    try{
      for(const max of [1024,640,400]){
        if(targetId!==original||!draw(copy,max))return;
        const src=copy.toDataURL("image/jpeg",.9);if(!validPhoto(src))break;
        const id=crypto.randomUUID();
        const result=await transactGallery(()=>{
          const current=captureState();
          return !current.message&&targetId===original;
        },current=>
          ({value:id,photos:[{id,src},...current.photos].slice(0,GALLERY_MAX)}));
        if(result.ok){apply(result.snapshot);feedback();status.textContent="Snapshot saved on this device.";return;}
        if(result.why==="quota")continue;
        apply(readGallery());status.textContent=message(result.why);return;
      }
      status.textContent=message("quota");
    }catch{status.textContent="Couldn’t save this scene.";}
    finally{done();}
  };
  pngButton.onclick=()=>{
    if(!updateLive())return;
    try{const copy=document.createElement("canvas");if(draw(copy)){saveImage(copy.toDataURL("image/png"),"png");feedback();}}
    catch{status.textContent="Couldn’t export this scene. Check any imported artwork.";}
  };
  get("photo-download").onclick=()=>{const photo=photos().find(item=>item.id===selected);if(photo)saveImage(photo.src,"jpg");};
  get("photo-back").onclick=()=>{
    choose(null);
    // The print controls are now hidden. Restart the live workflow at
    // its first control, rather than dropping focus out of Photos.
    if(visible()&&!subject.hidden)subject.focus();
  };
  removeButton.onclick=async()=>{
    const seen=snapshot,photo=photos().find(item=>item.id===selected);
    if(busy||!seen||!photo)return;
    busy=true;controls();
    try{
      const result=await transactGallery(()=>visible()&&selected===photo.id,current=>removePhoto(current,seen,photo));
      if(!result.ok){apply(readGallery());status.textContent=message(result.why);return;}
      undo={...result.value,basis:result.snapshot};choose(null);apply(result.snapshot);status.textContent="Snapshot removed.";
    }finally{done();}
    if(visible()&&!undoButton.disabled)undoButton.focus({preventScroll:true});
  };
  undoButton.onclick=async()=>{
    const receipt=undo;if(busy||!receipt)return;
    busy=true;controls();
    try{
      const result=await transactGallery(visible,current=>restorePhoto(current,receipt));
      if(!result.ok){if(result.why==="stale")undo=null;apply(readGallery());status.textContent=message(result.why);return;}
      undo=null;apply(result.snapshot);choose(result.value,false);status.textContent="Snapshot restored.";
    }finally{done();}
  };
  window.addEventListener("storage",event=>{if(event.key===GALLERY_KEY||event.key===null)apply(readGallery());});
  subject.onchange=()=>{
    const choice=subject.value;
    if(choice===followCareValue)followingCare=true;
    else{
      const id=choice.startsWith("pet:")?choice.slice(4):"";
      const pet=sim.pets.get(id)?.state;
      if(choice&&!pet){syncSubjects();return;}
      followingCare=false;targetId=id;targetName=pet?.name??"";
    }
    last=-Infinity;status.replaceChildren();
    paintLive();
  };
  thumbnails();controls();
  return (now:number,bounds:Rect,revision:number,opened=false)=>{
    if(document.hidden||selected!==null||(!opened&&now-last<100)||!frame.offsetWidth)return;
    last=now;view=bounds;roomRevision=revision;
    if(opened)liveStamp="";
    paintLive();
  };
}

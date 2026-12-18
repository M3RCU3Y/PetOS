import { roomMarkerPoint } from "./roomLocator.js";
import { buildWorldForPet, surfacesFromDesktop } from "../core/world.js";
import { localDesktopCheck, matchingDisplayScale, type DesktopSampleStatus } from "./localDiagnostics.js";
import { ModeQueue } from "./modeQueue.js";
import {RecoveredSaveQueue,within} from "./recoveredSaveQueue.js";
import {setupOnboarding} from "./onboarding.js";
import {rememberMoment} from "../core/moments.js";
import { setupFishChase } from "./fishGame.js";
import { STARTERS } from "../core/companions.js";
import { browserArea, reflowDesktop, sameLayout, fitHabitat, usableViewport, FurnitureSpaces, type Viewport } from "./layout.js";
import { Pet } from "../core/pet.js";
import { PetOSSimulation, type DesktopFrame } from "../core/simulation.js";
import { BrowserPersistence, DEFAULT_SETTINGS, APP_VERSION, chooseStartupWorld, exportPortableWorld, type PersistedAppState, isUpdateAvailable } from "../core/persistence.js";
import type { MonitorInfo, PetAppearance, PetOSSettings, PetState, Rect, Species, Vec2, WorldObject } from "../core/types.js";
import { careSpot, placeObject, touchesObject, arrivalSpot, displayScale, objectSize, compactStarterRoom } from "../core/habitat.js";
import type { PetPack } from "../core/packs.js";
import { createDesktopBridge, rooftop, type DesktopMode, type PrankAction, type TrayAction, type NativeDesktopSnapshot } from "./bridge.js";
import { companionPixelUnit, PixelRenderer } from "./renderer.js";
import { SettingsUI } from "./ui.js";
import { setupFocus } from "./focus.js";
import { setupSky } from "./sky.js";
import { SoundEngine } from "./sound.js";
import { quietHoursActive } from "./quietHours.js";
import { setupDesktop, notify } from "./desktop.js";
import { InteractionManager, type InteractionTarget } from "./interaction.js";
import { sample, objectShape, FurnitureEditor, FURNITURE_TEMPLATES } from "./furniture.js";
import { ThoughtBubbles } from "./thoughts.js";
import { createCortex } from "../core/cortex.js";
import { applyPrivacy } from "../core/privacy.js";
import { openPetosDb, loadStateFromDb, saveStateToDb, appendNewEvents, type SqlDatabase } from "./sqlbridge.js";
import { setupPhotos } from "./photography.js";

const canvas=document.querySelector<HTMLCanvasElement>("#pet-canvas")!;
const renderer=new PixelRenderer(canvas);
const bridge=createDesktopBridge();
let desktopMode:DesktopMode="room",modeBusy=false,nativeHidden=false,modeEpoch=0;
let viewEpoch=0,sampledEpoch=-1,frameHandle=0,framesReady=false,suspendPage=false,frameEverDrawn=false;
let roomPaintRevision=0;
let sampleStatus:DesktopSampleStatus="not tried";
let activeSample:Promise<NativeDesktopSnapshot>|undefined;
let roomSampling=false;
let locatedPetId:string|null=null;
const locateBanner=document.querySelector<HTMLElement>("#room-locate")!;
const locatePin=document.querySelector<HTMLElement>("#room-locate-pin")!;
const locateText=document.querySelector<HTMLElement>("#room-locate-status")!;
const locateBack=document.querySelector<HTMLButtonElement>("#room-locate-back")!;
let holdTimer=0,holdPoint:Vec2|null=null;
const providerConsent=document.querySelector<HTMLInputElement>("#allow-provider")!;
providerConsent.checked=false;
const persistence=new BrowserPersistence();
const sim=new PetOSSimulation();
let game:ReturnType<typeof setupFishChase>|undefined;
let settings:PetOSSettings={...DEFAULT_SETTINGS};
let lastFrame=performance.now(),lastSave=0,lastNativePoll=0,lastNative:NativeDesktopSnapshot|null=null,virtualBounds:Rect={x:0,y:0,width:innerWidth,height:innerHeight};
const sound=new SoundEngine(()=>quietHoursActive(settings.quietHours));sound.setEnabled(settings.sound);sound.setVolume(settings.soundVolume);
const prevBehaviors=new Map<string,string>();
const interruptedPlay=new Map<string,"paused"|"interrupted">();
function interruptCarePlay(reason:"paused"|"interrupted"){
  const cancelled=sim.cancelPlayInvites();
  if(!cancelled.length)return;
  const oldNotice=document.querySelector<HTMLElement>("#notice")!;
  for(const id of cancelled){
    const pet=sim.pets.get(id);
    if(!pet)continue;
    interruptedPlay.set(id,reason);
    if(!oldNotice.hidden&&oldNotice.textContent===pet.state.name+" is heading to the yarn."){
      if(reason==="paused")notify("Play stopped when you paused.");
      else oldNotice.hidden=true;
    }
  }
}

function interactionWorld(position:Vec2){return{nowMs:Date.now(),dtMs:16,userActivity:"active" as const,cursor:{position,speed:0,distanceToPet:0,buttons:0},surfaces:[],objects:sim.objects,nearbyPets:[],windows:lastNative?.windows??[],monitors:lastNative?.monitors??[],foregroundApp:lastNative?.foreground_app??null,secondsSinceNewWindow:999,currentSurface:null,interactionMode:true,idleSeconds:0,locked:false,batteryLevel:null,charging:true,focusBreak:false};}

function playArea(position:Vec2){
  const {x,y}=position;
  return lastNative?.monitors.find(({rect:m}:MonitorInfo)=>x>=m.x&&x<=m.x+m.width&&y>=m.y&&y<=m.y+m.height)?.workArea??null;
}
function playReadiness(id:string){
  const pet=sim.pets.get(id);
  return pet&&desktopMode==="room"&&!modeBusy&&!nativeHidden
    ?sim.playOpportunity(id,playArea(pet.state.body.position),Date.now(),draggingObject?.id):"busy";
}

function care(id:string,kind:InteractionTarget["kind"]){
  const pet=sim.pets.get(id);if(!pet)return;
  if(!settings.enabled||document.hidden){notify("Resume pets to interact");return;}
  thoughts.clear();
  if(kind!=="play")interruptedPlay.delete(id);
  const {name,body,species}=pet.state, world=interactionWorld(body.position);
  const x=body.position.x,y=body.position.y,now=world.nowMs;
  if(kind!=="call"&&kind!=="teach"&&kind!=="nook"&&kind!=="cancelNook")pet.clearGreeting();
  if(kind==="pet"||kind==="brush"){
    if(kind==="brush"){pet.brush(world);pet.invite("groom",now,2700);}
    else pet.receivePetting(world,.6);
    rememberMoment(pet.state,"hello",now);
    if(species==="cat")sound.play(id,species,"purr");
    notify(name+(kind==="pet"?" feels loved":" enjoyed a brush"));
  }else if(kind==="nap"){
    if(!pet.napping){pet.nap(now);rememberMoment(pet.state,"rest",now);}
    notify("Sweet dreams, "+name);
  }else if(kind==="wake"){
    if(!pet.napping){notify(name+" is awake");return;}
    pet.wakeUp(world);
  }else if(kind==="play"){
    const area=playArea(body.position);
    const result=area?sim.invitePlay(id,area,now,draggingObject?.id):"busy";
    if(result==="approaching"){
      interruptedPlay.delete(id);
      sound.readyForContact();
      notify(name+" is heading to the yarn.");
    }else notify(result==="busy"?name+" is busy right now.":"No free yarn within reach. Place a ball nearby in Habitat.");
    return;
  }else if(kind==="feed"||kind==="water"){
    // This is a deliberate handoff to care, not failure to reach a toy.
    // Release only this companion's reservation before assigning the bowl.
    sim.cancelPlayInvite(id);
    const contents=kind==="water"?"water":"food";
    let item=sim.objects.find(o=>o.kind==="bowl"&&o.contents===contents);
    const area=lastNative?.monitors.find(({rect:m}:MonitorInfo)=>x>=m.x&&x<m.x+m.width&&y>=m.y&&y<m.y+m.height)?.workArea??virtualBounds;
    const position=careSpot({x,y:body.grounded?y:area.y+area.height},true,area.x,area.x+area.width,sim.objects.filter(o=>o!==item));
    if(!item){
      item={id:crypto.randomUUID(),kind:"bowl",position,radius:18,contents};
      sim.addObject(item);
    }else {sim.stopToy(item);item.position=position;}
    pet.invite(kind==="water"?"drink":"eat",now,4800,item.id);
    rememberMoment(pet.state,kind==="water"?"water":"food",now);
    pet.state.affect.valence=Math.min(1,pet.state.affect.valence+.16);
    notify(kind==="water"?"Fresh water for "+name:"A snack for "+name);
  }else if(kind==="cancelNook"){
    pet.clearNook();return;
  }else if(kind==="nook"){
    if(desktopMode!=="room"||!lastNative||nativeHidden||modeBusy||sim.appearances.get(id)?.sheet)return;
    const context=buildWorldForPet(
      {...world,cursorPosition:body.position,cursorSpeed:0,surfaces:surfacesFromDesktop(lastNative.monitors,[],sim.objects),
        petScale:petScale(),focusWork:focusPhase==="work",locked:lastNative.locked||false},
      pet.state,[...sim.pets.values()].map(other=>other.state)
    );
    pet.startNook(context);
    return;
  }else if(kind==="teach"){
    if(sim.appearances.get(id)?.sheet||species!=="cat")return;
    if(!pet.teachGreeting(now))return;
  }else if(kind==="call"){
    if(pet.state.learnedGreeting&&!sim.appearances.get(id)?.sheet){
      const answered=pet.answerGreeting(now);
      if(answered)notify(name+(pet.state.learnedGreeting==="wave"?" raised a paw.":" gave a slow blink."));
      return;
    }
    if(!pet.canAnswerGreeting(now)){notify(name+" is busy right now.");return;}
    const answered=pet.respondToCall(world,{x:virtualBounds.x+virtualBounds.width*.5,y:floorY()});
    notify(name+(answered?" is coming over":" wants a little space"));
  }
  persist();
}
const interactions=new InteractionManager(canvas,target=>care(target.petId,target.kind));
const thoughts=new ThoughtBubbles();
function snapObject(point:Vec2,shape:Pick<WorldObject,"kind"|"radius">,keyboard=false){
  const x=point.x+virtualBounds.x,y=point.y+virtualBounds.y;
  const area=lastNative?.monitors.find(({rect:m}:MonitorInfo)=>x>=m.x&&x<m.x+m.width&&y>=m.y&&y<m.y+m.height)?.workArea;
  const left=area?area.x-virtualBounds.x:0,top=area?area.y-virtualBounds.y:0;
  const floor=area?.height??rooftop(innerHeight);
  const snap=placeObject({x:point.x-left,y:point.y-top},shape,area?.width??innerWidth,floor);
  if(keyboard)snap.y=Math.round(Math.max(Math.min(objectSize(shape).height,floor),Math.min(floor,point.y-top)));
  return {x:left+snap.x,y:top+snap.y};
}
function objectAt(x:number,y:number){
  const point={x:x+virtualBounds.x,y:y+virtualBounds.y};
  return [...sim.objects].reverse().find(o=>touchesObject(o,point))??null;
}
const furniture=new FurnitureEditor(canvas,(p,template,keyboard)=>snapObject(p,objectShape(template),keyboard));
furniture.setPlaceHandler((template,x,y)=>{
  const objectKind=template.kind==="food"||template.kind==="water"?"bowl":template.kind;
  const object:WorldObject={id:crypto.randomUUID(),kind:objectKind as WorldObject["kind"],
    position:{x:x+virtualBounds.x,y:y+virtualBounds.y},radius:template.radius,
    ...(template.comfort?{comfort:template.comfort}:{}),...(template.contents?{contents:template.contents}:{})};
  sim.addObject(object);
  const area=primaryArea();
  if(area&&running&&desktopMode==="room"&&!document.hidden&&!nativeHidden&&!modeBusy&&focusPhase!=="work")
    sim.offerFurniture(object,area,Date.now());
  notify(template.label+" placed");refreshMoves();persist();
});
const palette=document.querySelector("#furniture-palette")!;
palette.innerHTML=FURNITURE_TEMPLATES.map((t)=>`<button data-furniture="${t.kind}"><span>${t.label}</span><span class="furniture-desc">${t.description}</span></button>`).join("");
palette.querySelectorAll<HTMLButtonElement>("[data-furniture]").forEach((btn,i)=>{btn.prepend(sample(FURNITURE_TEMPLATES[i]!));btn.onclick=event=>{
  const template=FURNITURE_TEMPLATES.find(t=>t.kind===btn.dataset.furniture)!;
  const keys=event.detail===0&&event.isTrusted;
  const allowed=()=>desktopMode==="room"&&!document.hidden&&!nativeHidden&&!modeBusy&&usableViewport({width:innerWidth,height:innerHeight});
  if(keys&&!allowed()){notify("Open the room to place furniture with the keyboard");return;}
  desk.close(true);
  if(keys){
    furniture.keyboard(template,{x:innerWidth/2,y:floorY()-virtualBounds.y},()=>{desk.open("habitat");btn.focus({preventScroll:true});},allowed,point=>{
      const size=objectSize(objectShape(template)),x=point.x+virtualBounds.x,y=point.y+virtualBounds.y;
      return !sim.objects.some(object=>{
        const other=objectSize(object);
        return Math.abs(object.position.x-x)<size.half+other.half+5&&
          y>object.position.y-other.height-5&&object.position.y>y-size.height-5;
      });
    });
  }else{
    furniture.select(template);notify("Place "+template.label.toLowerCase()+" on the desktop · Esc to cancel");
  }
};});
const moves=document.querySelector<HTMLElement>("#furniture-moves")!;
const moveStatus=document.querySelector<HTMLElement>("#furniture-move-status")!;
const undoFurniture=document.querySelector<HTMLButtonElement>("#undo-furniture")!;
const moveList=document.querySelector<HTMLDetailsElement>("#move-furniture")!;
let undoMove:{object:WorldObject;from:Vec2;to:Vec2;epoch:number}|undefined;
let moveListKey="";
const positionIs=(a:Vec2,b:Vec2)=>a.x===b.x&&a.y===b.y;
const canEditFurniture=()=>desktopMode==="room"&&!document.hidden&&!nativeHidden&&!modeBusy&&!protectExisting&&
  usableViewport({width:innerWidth,height:innerHeight});
function clearSpot(position:Vec2,shape:Pick<WorldObject,"kind"|"radius">,own?:WorldObject){
  const size=objectSize(shape);
  return !sim.objects.some(object=>{
    if(object===own)return false;
    const other=objectSize(object);
    return Math.abs(object.position.x-position.x)<size.half+other.half+5&&
      position.y>object.position.y-other.height-5&&object.position.y>position.y-size.height-5;
  });
}
function invalidateMove(note:string){
  if(!undoMove)return;
  undoMove=undefined;undoFurniture.hidden=true;moveStatus.textContent=note;
}
function checkMove(){
  if(undoMove&&(!sim.objects.includes(undoMove.object)||undoMove.epoch!==modeEpoch||!positionIs(undoMove.object.position,undoMove.to)))
    invalidateMove("That move can’t be undone because the room or item changed.");
}
function refreshMoves(){
  checkMove();
  if(!moveList.open)return;
  const key=JSON.stringify(sim.objects.map(o=>[o.id,o.kind,o.contents,o.radius]));
  if(key===moveListKey)return;
  moveListKey=key;
  const labels=new Map<string,number>();
  moves.replaceChildren();
  for(const object of sim.objects){
    const base=FURNITURE_TEMPLATES.find(t=>t.kind===(object.kind==="bowl"?(object.contents??"food"):object.kind));
    if(!base)continue;
    const label=base.label,ordinal=(labels.get(label)??0)+1;
    labels.set(label,ordinal);
    const template={...base,radius:object.radius};
    const button=document.createElement("button");
    button.type="button";button.dataset.moveObject=object.id;
    button.textContent="Move "+label.toLowerCase()+(ordinal>1?" "+ordinal:"");
    button.onclick=()=>{
      if(!canEditFurniture()){moveStatus.textContent="Furniture can only be moved in the open room.";return;}
      const from={...object.position},epoch=modeEpoch;
      const toWorld=(p:Vec2)=>({x:p.x+virtualBounds.x,y:p.y+virtualBounds.y});
      const still=()=>canEditFurniture()&&epoch===modeEpoch&&sim.objects.includes(object)&&positionIs(from,object.position);
      desk.close(true);
      furniture.keyboard(template,{x:from.x-virtualBounds.x,y:from.y-virtualBounds.y},()=>{
        desk.open("habitat");moveList.open=true;button.focus({preventScroll:true});
      },still,p=>clearSpot(toWorld(p),object,object),{commit:p=>{
        const to=toWorld(p);
        if(!still()||positionIs(from,to)||!clearSpot(to,object,object))return;
        sim.stopToy(object);object.position=to;
        undoMove={object,from,to,epoch};undoFurniture.hidden=false;
        moveStatus.textContent=label+" moved.";persist();
      }});
    };
    moves.append(button);
  }
  if(!moves.childElementCount)moves.textContent="No furniture to move yet.";
}
moveList.addEventListener("toggle",refreshMoves);
undoFurniture.onclick=()=>{
  checkMove();
  const move=undoMove;
  if(!move||!canEditFurniture())return;
  const {object,from}=move;
  const point={x:from.x-virtualBounds.x,y:from.y-virtualBounds.y};
  if(!positionIs(point,snapObject(point,object,true))||!clearSpot(from,object,object)){
    moveStatus.textContent="The original spot is blocked or outside the room. Nothing moved.";return;
  }
  sim.stopToy(object);object.position={...from};
  invalidateMove("Furniture returned to its original spot.");
  (Array.from(moves.querySelectorAll<HTMLButtonElement>("[data-move-object]")).find(button=>button.dataset.moveObject===object.id)??moveList.querySelector("summary"))?.focus();
  persist();
};
window.addEventListener("storage",event=>{
  if(event.key==="petos:state:v1"||event.key===null){
    invalidateMove("Another PetOS view changed the saved room. Undo is no longer available.");
    furniture.cancelKeyboard();
  }
});
function petAt(point:Vec2){
  return [...sim.pets.values()].sort((a,b)=>a.state.body.position.y-b.state.body.position.y)
    .reverse().find(pet=>renderer.hitTest(pet.state,point,virtualBounds));
}
interactions.setPetFinder((x,y)=>petAt({x,y})?.state??null);
interactions.setObjectFinder(objectAt);
interactions.setRemoveObjectHandler(id=>{sim.removeObject(id);refreshMoves();persist();});
let running=true,dragging:string|null=null,dragOffset={x:0,y:0},lastRenderAt=0;
let dragStart={x:0,y:0,at:0},dragDistance=0,dragWasPickup=false,dragVelocity={x:0,y:0};
let cortex=createCortex(settings.cortexProvider,{apiKey:settings.cortexApiKey,model:settings.cortexModel});
let focusPhase:"idle"|"work"|"break"="idle";
let draggingObject:WorldObject|null=null;

let sqlDb:SqlDatabase|null=null;
let nativeQueue:RecoveredSaveQueue<PersistedAppState>|null=null;
let verifiedNative:PersistedAppState|null=null;
let previewOnly:PersistedAppState|null=null;
let latestLocal=false,replacingWorld=false;
let eventWatermarks:Record<string,number>={};
let eventWriteBusy=false;
const storage=persistence.inspect();
let loaded=storage.kind==="ready"?storage.state:null;
let saveSequence=loaded?.saveSequence??0;
let protectExisting=storage.kind==="blocked"||storage.kind==="ready"&&storage.recovered&&!persistence.preserveRecovery();
const localReadDenied=storage.kind==="blocked"&&storage.reason==="unavailable";
if(bridge.native&&(!protectExisting||localReadDenied)){
  sqlDb=(await within(openPetosDb().then(db=>({db}))))?.db??null;
  const read=sqlDb?await within(loadStateFromDb(sqlDb).then(state=>({state}))):null;
  if(!read){
    sqlDb=null;
    if(!loaded)protectExisting=true;
  }else if(localReadDenied){
    loaded=read.state;
    previewOnly=loaded?structuredClone(loaded):null;
    sqlDb=null;
  }else{
    verifiedNative=read.state;
    let legacyReset=false;
    try{legacyReset=localStorage.getItem("petos:reset")==="1";}catch{}
    const picked=chooseStartupWorld(loaded,read.state,legacyReset);
    loaded=picked.state;saveSequence=picked.sequence;
    if(legacyReset)try{localStorage.removeItem("petos:reset");}catch{}
  }
}
const saveHealth=document.querySelector<HTMLElement>("#save-health")!;
function updateSaveHealth(){
  const message=protectExisting?"The saved room could not be verified for editing. This is a temporary view.":
    latestLocal||!!nativeQueue&&nativeQueue.confirmed===saveSequence&&saveSequence>0?"Room saved on this device.":
    nativeQueue?.waiting?"Native saving is waiting. Recent changes are not confirmed saved.":
    saveSequence>0?"Changes are not confirmed saved. You can export this session.":"No changes to save yet.";
  if(saveHealth.textContent!==message)saveHealth.textContent=message;
}
if(sqlDb){
  const db=sqlDb;
  nativeQueue=new RecoveredSaveQueue(async snapshot=>{
    await saveStateToDb(db,snapshot);
    if(!eventWriteBusy){
      eventWriteBusy=true;
      void appendNewEvents(db,snapshot.pets,eventWatermarks).then(next=>{eventWatermarks=next;},()=>{}).finally(()=>{eventWriteBusy=false;});
    }
  },updateSaveHealth);
}
if(protectExisting){
  const guard=document.querySelector<HTMLElement>("#storage-guard")!;
  guard.hidden=false;
  guard.textContent=previewOnly?"Local storage is unavailable. This is the last verified native room in read-only preview.":
    storage.kind==="blocked"&&storage.reason==="future"?"This save belongs to a newer PetOS. It won’t be changed.":
    "Your saved loft couldn’t be opened safely. Changes in this room are temporary.";
  for(const id of ["export-state","import-state","reset-state"]){
    if(id!=="export-state"||!previewOnly)document.querySelector<HTMLButtonElement>("#"+id)!.disabled=true;
  }
}
let viewport:Viewport|undefined=loaded?.viewport;
let areas:Rect[]=loaded?.areas??(bridge.native&&viewport&&usableViewport(viewport)?[browserArea(viewport)]:[]);
let initialLayout=true;
const spaces=new FurnitureSpaces(sim.objects,loaded?.roomAreas??areas);
if(loaded){
  settings={...DEFAULT_SETTINGS,...loaded.settings,welcomeSeen:loaded.settings.welcomeSeen!==false};
  for(const rec of loaded.pets){
    try{
      const pet=Pet.fromSave(rec.save);
      pet.state.body.held=false;
      pet.restoreExtras(rec);
      // Migrate the retired bundled demo while leaving imported artwork alone.
      if(pet.state.species==="cat"&&rec.appearance.sheet?.src==="sheets/cat-sample.png"){
        delete rec.appearance.sheet;
        rec.appearance.art="orange";
      }
      sim.addPet(pet,rec.appearance);
      eventWatermarks[pet.state.id]=Math.max(0,...rec.save.memories.map(m=>m.atMs));
    }catch{console.warn("Could not restore a pet");}
  }
  for(const obj of loaded.objects)sim.addObject(obj);
}
if(!loaded)settings.reducedMotion=matchMedia("(prefers-reduced-motion: reduce)").matches;
settings.privacyLevel=0;
settings.interactionMode=true;
if(bridge.native){
  try{const current=await within(bridge.getAutostart());if(current===null)throw Error("unavailable");settings.autostart=current;}
  catch{document.querySelector<HTMLInputElement>("#autostart-toggle")!.disabled=true;}
}
running=settings.enabled;
sound.setEnabled(settings.sound);sound.setVolume(settings.soundVolume);
cortex=createCortex(settings.cortexProvider,{apiKey:settings.cortexApiKey,model:settings.cortexModel});
async function sqlBridgeLog(level:string,message:string):Promise<void>{try{await bridge.logEvent(level,message);}catch{}}

function clampWorldX(x:number,pad=55):number{return Math.max(virtualBounds.x+pad,Math.min(virtualBounds.x+virtualBounds.width-pad,x));}
function addStarterHabitat(target:PetOSSimulation,species:Species,spawn:Vec2):void{
  const add=(kind:WorldObject["kind"],dx:number,dy:number,radius:number,extra:Partial<WorldObject>={})=>target.addObject({id:crypto.randomUUID(),kind,position:{x:clampWorldX(spawn.x+dx),y:spawn.y+dy},radius,...extra});
  add("bed",118,0,38,{comfort:.95});
  if(species==="cat"){add("ball",-92,-8,11);add("scratcher",205,-1,25);}
  else if(species==="dog")add("ball",-90,-8,11);
  else if(species==="rabbit"){add("tunnel",-105,0,30,{comfort:.55});add("ball",95,-8,11);}
  else if(species==="bird")add("perch",-88,-22,16);
}

function primaryArea(){return lastNative?.monitors.find(m=>m.primary)?.workArea;}
function downloadBackup(copy:string,label:string){
  const link=document.createElement("a"),url=URL.createObjectURL(new Blob([copy],{type:"application/json"}));
  link.href=url;link.download=`petos-${label}-${new Date().toISOString().slice(0,10)}.json`;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const resetPreview=document.querySelector<HTMLDetailsElement>("#before-reset")!;
const resetStatus=document.querySelector<HTMLElement>("#before-reset-status")!;
const resetPets=document.querySelector<HTMLUListElement>("#before-reset-pets")!;
const resetExport=document.querySelector<HTMLButtonElement>("#before-reset-export")!;
function displayResetPreview(){
  const preview=persistence.readBeforeReset();
  resetPets.replaceChildren();
  resetExport.hidden=preview.kind!=="ready";
  if(preview.kind==="ready"){
    const {pets,objects}=preview.world;
    resetStatus.textContent=new Date(preview.at).toLocaleString()+" · "+pets.length+
      (pets.length===1?" companion":" companions")+" · "+objects.length+
      (objects.length===1?" habitat item":" habitat items");
    for(const record of pets){
      const item=document.createElement("li");item.textContent=record.save.state.name;resetPets.append(item);
    }
  }else resetStatus.textContent=preview.kind==="none"?"No confirmed pre-reset backup on this device.":"The pre-reset backup couldn’t be verified.";
  return preview;
}
resetPreview.addEventListener("toggle",()=>{if(resetPreview.open)displayResetPreview();});
resetExport.onclick=()=>{
  const preview=displayResetPreview();
  if(preview.kind!=="ready")return;
  downloadBackup(preview.portable,"before-reset");
  resetStatus.append(" · Download requested.");
};

function floorY(){
  const primary=primaryArea();
  return primary?primary.y+primary.height:rooftop(innerHeight);
}
function furnishStarter(target:PetOSSimulation,allowCompact=true){
  const area=primaryArea()??virtualBounds;
  const compact=allowCompact?compactStarterRoom(area):null;
  STARTERS.forEach(({name,appearance,personality},i)=>{
    const position=compact?.pets[i]??{x:area.x+area.width*(.21+i*.29),y:floorY()};
    const pet=new Pet({name,id:crypto.randomUUID(),species:"cat",...position,nowMs:Date.now(),personality});
    pet.state.body.facing=i===2?-1:1;
    pet.state.drives.play=personality.playfulness*.68;
    pet.state.drives.fatigue=.12+(1-personality.energy)*.28;
    pet.state.drives.hunger=.18+personality.foodDrive*.21;
    pet.state.behavior=i===0?"sit":i===1?"idle":"groom";
    target.addPet(pet,{...appearance});
  });
  if(target.objects.length)return;
  if(compact){
    for(const prop of compact.props)target.addObject({id:crypto.randomUUID(),...prop});
  }else if(area.width>=640){
    addStarterHabitat(target,"cat",{x:area.x+area.width*.5,y:floorY()});
    target.objects[0]!.position.x=area.x+area.width*.91;
    target.objects[1]!.position={x:area.x+area.width*.35,y:floorY()};
    target.objects[2]!.position.x=area.x+area.width*.08;
  }
}
await refreshNative(Infinity);
lastNativePoll=-100;
if(!loaded)furnishStarter(sim,!protectExisting&&storage.kind==="empty");
if(!loaded||loaded.preferLocalImport)persist();
const ui=new SettingsUI({
  onToggleDebug(enabled){settings.debug=enabled;persist();},
  onToggleEnabled(enabled){
    settings.enabled=enabled;running=enabled;
    if(!enabled){
      for(const pet of sim.pets.values()){pet.clearGreeting();pet.clearNook();}
      interruptCarePlay("paused");sim.cancelFurnitureVisit();thoughts.clear();endLaser();game?.end();
    }else{
      const notice=document.querySelector<HTMLElement>("#notice")!;
      if(notice.textContent==="Play stopped when you paused.")notice.hidden=true;
    }
    lastRenderAt=0;persist();
  },
  onAddPet(pack,name){addPet(pack,name);},onSelectPet(id){desk.select(id);desk.open("pets");},
  onRemovePet(id){sim.removePet(id);prevBehaviors.delete(id);interruptedPlay.delete(id);showPetSize();persist();ui.refreshPets(sim);},
  onAddObject(kind){const pet=[...sim.pets.values()][0];const p=pet?.state.body.position??{x:virtualBounds.x+virtualBounds.width/2,y:virtualBounds.y+virtualBounds.height*.8};const objectKind=kind==="food"||kind==="water"?"bowl":kind;const radius=kind==="bed"?38:kind==="box"?34:kind==="tunnel"?30:kind==="scratcher"?25:kind==="plant"?20:kind==="perch"?16:kind==="ball"?11:18;sim.addObject({id:crypto.randomUUID(),kind:objectKind,position:{x:p.x+80,y:p.y-(kind==="ball"?10:0)},radius,...(kind==="bed"?{comfort:.95}:{}),...(kind==="tunnel"?{comfort:.55}:{}),...((kind==="food"||kind==="water")?{contents:kind}:{})});persist();},
  onToggleSound(enabled){settings.sound=enabled;sound.setEnabled(enabled);desk.refreshSound();persist();},
  onSoundVolume(volume){settings.soundVolume=volume;sound.setVolume(volume);desk.refreshSound();persist();},
  onToggleQuietHours(enabled){settings.quietHours=enabled;desk.refreshSound();persist();},
  onCortexConfig(provider,apiKey,model){settings.cortexProvider=provider;settings.cortexApiKey=apiKey;settings.cortexModel=model;cortex=createCortex(provider,{apiKey,model});persist();},
  async onToggleAutostart(enabled){
    if(!bridge.native)return;
    const input=document.querySelector<HTMLInputElement>("#autostart-toggle")!;
    input.disabled=true;
    try{
      await bridge.setAutostart(enabled);
      settings.autostart=await bridge.getAutostart();
      persist();
    }catch{notify("Windows could not change the startup setting.");}
    finally{input.checked=settings.autostart;input.disabled=false;}
  },
  onUpdateManifestUrl(url){settings.updateManifestUrl=url;persist();},
  async onCheckUpdates(){const url=settings.updateManifestUrl;if(!url)return{status:"error" as const,message:"Set a manifest URL first."};try{const res=await fetch(url,{signal:AbortSignal.timeout(8000)});if(!res.ok)throw new Error(`HTTP ${res.status}`);const manifest=await res.json(),result=isUpdateAvailable(APP_VERSION,manifest);void sqlBridgeLog("info",`Update check: latest=${result.latest||"?"} available=${result.available}`);return result.available?{status:"available" as const,message:`Update available: v${result.latest}. ${result.notes}`.trim()}:{status:"latest" as const,message:result.latest?`You are on the latest version (v${APP_VERSION}).`:"Manifest did not contain a valid semver version."};}catch(err){return{status:"error" as const,message:`Check failed: ${String(err).slice(0,120)}`};}},
  onClose(){},
  onImportPack(){},
  onExportState(){
    const status=document.querySelector<HTMLElement>("#backup-status")!;
    const copy=exportPortableWorld(previewOnly??(protectExisting?null:liveSnapshot()));
    if(!copy){status.textContent="No verified room is available to export.";return;}
    const confirmed=latestLocal||!!nativeQueue&&nativeQueue.confirmed===saveSequence;
    const label=previewOnly?"verified":confirmed?"backup":"session";
    downloadBackup(copy,label);
    status.textContent=previewOnly?"Download requested for the last verified room, not preview edits.":
      confirmed?"Download requested for the room.":"Download requested for this session. Recent changes are not confirmed saved.";
  },
  onImportState(json){
    if(protectExisting||replacingWorld)return false;
    const ok=persistence.import(json,saveSequence);
    if(ok)replacingWorld=true;
    return ok;
  },
  onReset(){
    const starter=new PetOSSimulation();furnishStarter(starter);
    const next:PersistedAppState={version:1,pets:starter.records(),objects:starter.objects,
      ...(bridge.native?{areas}:viewport?{viewport}:{}),settings:{...DEFAULT_SETTINGS}};
    if(protectExisting||replacingWorld||!persistence.stageReset(next,saveSequence,verifiedNative)){
      document.querySelector("#backup-status")!.textContent="The reset couldn’t be saved. Your current room hasn’t changed.";
      return;
    }
    replacingWorld=true;location.reload();
  },
  previewScale:petScale,
  onCreateCustomPet({species,name,appearance,personality,existingId}){
    if(existingId){
      const changed=sim.editPet(existingId,name,appearance,personality);
      if(changed)persist();
      desk.select(existingId);desk.open("pets");
      notify(changed?(protectExisting?"Preview updated for ":"Changes saved for ")+name:"No changes to save");
      return;
    }
    moveIn(species,name,appearance,personality);
  }
},settings,persistence);

const updateViewfinder=setupPhotos(renderer,sim,settings,()=>desktopMode==="room"&&!nativeHidden&&!modeBusy&&!lastNative?.locked);
const backdrop=setupSky(settings,persist);
function clearRoomLocator(){
  locatedPetId=null;locateBanner.hidden=true;locatePin.hidden=true;
}
function locatePoint(pet:PetState){
  if(desktopMode!=="room"||nativeHidden||modeBusy||document.hidden||
     sampledEpoch!==viewEpoch||canvas.dataset.drawn!=="1")return null;
  return roomMarkerPoint(pet.body.position,virtualBounds,{width:innerWidth,height:innerHeight});
}
function updateRoomLocator(){
  if(!locatedPetId)return;
  const pet=sim.pets.get(locatedPetId)?.state,point=pet?locatePoint(pet):null;
  const hidePin=!point;
  if(locatePin.hidden!==hidePin)locatePin.hidden=hidePin;
  const text=point&&pet?pet.name+" is marked in this room.":(pet?.name??"That companion")+" isn’t visible in this room view.";
  if(locateText.textContent!==text)locateText.textContent=text;
  if(point&&pet){
    const scale=(sim.appearances.get(pet.id)?.scale??1)*petScale();
    const dpr=devicePixelRatio||1,unit=companionPixelUnit(scale,dpr)/dpr;
    const positions={left:point.x+"px",top:point.y+"px","--locate-w":Math.round(58*unit)+"px","--locate-h":Math.round(44*unit)+"px"};
    for(const [property,value] of Object.entries(positions))
      if(locatePin.style.getPropertyValue(property)!==value)locatePin.style.setProperty(property,value);
  }
}
function findInRoom(id:string){
  const pet=sim.pets.get(id)?.state;
  if(!pet||!locatePoint(pet)){notify((pet?.name??"That companion")+" isn’t visible in this room view.");return;}
  desk.close(true);
  locatedPetId=id;locateBanner.hidden=false;updateRoomLocator();
  locateBack.focus({preventScroll:true});
}
function leaveRoomLocator(){
  clearRoomLocator();desk.open("pets");
  document.querySelector<HTMLButtonElement>("#locate-pet")?.focus();
}
locateBack.onclick=leaveRoomLocator;
function welcome(pet:Pet){
  const keyboard=document.activeElement?.matches(":focus-visible");
  showPetSize();persist();desk.select(pet.state.id);desk.open("pets");notify(pet.state.name+" moved in");
  const hello=document.querySelector<HTMLButtonElement>("#room-moment-action[data-care=pet]:not([hidden])");
  if(keyboard)hello?.focus({preventScroll:true});
}
const desk=setupDesktop(sim,settings,ui,care,playReadiness,id=>sim.hasPlayInvite(id)?"approaching":interruptedPlay.get(id),()=>{
  clearRoomLocator();furniture.deselect();endLaser();game?.end();
},name=>{persist();notify("Undid the last edit for "+name);},persist,
  ()=>updateViewfinder(performance.now(),virtualBounds,roomPaintRevision,true),findInRoom);
game=setupFishChase(canvas,settings,{
  select:()=>desk.choice(),
  lane:()=>({width:virtualBounds.width,fit:petScale(),count:sim.pets.size}),
  begin(){cancelDrag();thoughts.clear();interactions.hideMenu();desk.close(true);},
  finish(){desk.open("pets");persist();},
  caught(score,pet){rememberMoment(pet.state,"play",Date.now());sound.catchNote(score);persist();},
  notify
});
function endLaser(){
  if(interactions.getLaser().active)toggleLaser();
}
const laserEnd=document.querySelector<HTMLButtonElement>("#laser-stop")!;
function toggleLaser(){
  if(!interactions.getLaser().active){
    if(!running){notify("Resume pets to play");return;}
    game?.end();cancelDrag();desk.close(true);
  }
  interactions.toggleLaser();
  laserEnd.hidden=!interactions.getLaser().active;
}
document.querySelector<HTMLButtonElement>("#laser-start")!.onclick=toggleLaser;
laserEnd.onclick=toggleLaser;
function petScale(){
  return displayScale(virtualBounds.width,sim.pets.size,settings.petSize,devicePixelRatio);
}
const sizeButtons=document.querySelectorAll<HTMLButtonElement>("[data-pet-size]");
function showPetSize(){
  const size=settings.petSize??2;
  sizeButtons.forEach(b=>b.setAttribute("aria-pressed",String(Number(b.dataset.petSize)===size)));
  document.querySelector<HTMLElement>("#size-note")!.hidden=
    displayScale(innerWidth,sim.pets.size,size,devicePixelRatio)>=displayScale(1920,1,size,devicePixelRatio);
}
for(const button of sizeButtons)button.onclick=()=>{
  const size=Number(button.dataset.petSize);
  if(size===1||size===2||size===3){
    settings.petSize=size;
    showPetSize();persist();
  }
};
showPetSize();
window.addEventListener("resize",showPetSize);
const motion=document.querySelector<HTMLInputElement>("#motion-toggle")!;
motion.checked=settings.reducedMotion;
motion.onchange=()=>{settings.reducedMotion=motion.checked;persist();};
document.querySelector("#autostart-toggle")!.closest("label")!.toggleAttribute("hidden",!bridge.native);
const hasRoomYarn=()=>sim.objects.some(o=>(o.kind==="ball"||o.kind==="toy")&&!o.ownerPetId);
const onboarding=setupOnboarding(()=>trayAvailable,settings,hasRoomYarn,()=>{
  const state=desk.choice()?.state,appearance=state&&sim.appearances.get(state.id);
  return state&&appearance?{state,appearance}:undefined;
},(greetId,firstRun)=>{
  if(settings.welcomeSeen!==true){settings.welcomeSeen=true;persist();}
  if(desktopMode!=="room"||nativeHidden)return;
  const pet=greetId&&desk.choice()?.state.id===greetId?sim.pets.get(greetId):undefined;
  if(pet){
    desk.open("pets");
    // A welcome is a greeting, not a timed care action or a new selection.
    notify("Hi, "+pet.state.name+"!");
  }
  if(firstRun){
    const next=pet&&hasRoomYarn()&&settings.enabled?"#care [data-care=play]":"#start";
    document.querySelector<HTMLButtonElement>(next)?.focus({preventScroll:true});
  }
});
document.querySelector<HTMLButtonElement>("#room-guide")!.onclick=()=>onboarding.show();
const back=document.querySelector<HTMLButtonElement>("#return-overlay")!;
const done=document.querySelector<HTMLButtonElement>("#done")!;
const desktopOptions=document.querySelector<HTMLElement>("#desktop-options")!;
const follow=document.querySelector<HTMLInputElement>("#follow-pointer")!;
const ledges=document.querySelector<HTMLInputElement>("#window-ledges")!;
follow.checked=!!settings.followPointer;
ledges.checked=!!settings.windowLedges;
follow.onchange=()=>{settings.followPointer=follow.checked;persist();};
ledges.onchange=()=>{settings.windowLedges=ledges.checked;persist();};
document.body.classList.toggle("native",bridge.native);
const prankToggle=document.querySelector<HTMLInputElement>("#prank-toggle")!;
const prankStatus=document.querySelector<HTMLElement>("#prank-status")!;
const prankControls=Object.fromEntries((["open","minimize","restore"] as const).map(action=>
  [action,document.querySelector<HTMLButtonElement>("#prank-"+action)!])) as Record<PrankAction,HTMLButtonElement>;
let prankOpened=false,prankPending=false,prankVersion=0;
function paintPrank(){
  prankToggle.disabled=prankPending;
  for(const [key,button] of Object.entries(prankControls)){
    button.disabled=prankPending||!prankToggle.checked||(key!=="open"&&!prankOpened);
  }
}
function resetPrank(){
  prankVersion++;
  prankPending=false;
  prankToggle.checked=false;
  prankOpened=false;
  prankStatus.textContent="Demo off.";
  paintPrank();
}
prankToggle.onchange=async()=>{
  const version=++prankVersion,enabled=prankToggle.checked;
  prankPending=true;
  paintPrank();
  try{
    await bridge.enableSandboxPrank(enabled);
    if(version===prankVersion)prankStatus.textContent=enabled?"Open the demo to try it.":"Demo off.";
  }catch{
    if(version===prankVersion){
      prankToggle.checked=!enabled;
      prankStatus.textContent="Could not change the demo setting.";
    }
  }finally{if(version===prankVersion){prankPending=false;paintPrank();}}
};
for(const action of Object.keys(prankControls) as PrankAction[]){
  prankControls[action].onclick=async()=>{
    if(!prankToggle.checked||prankPending)return;
    const version=prankVersion;
    prankPending=true;
    paintPrank();
    try{
      await bridge.sandboxPrank(action);
      if(version!==prankVersion)return;
      prankOpened=true;
      prankStatus.textContent=action==="minimize"?"Leo minimized only the PetOS demo.":"Demo window is open.";
    }catch{
      if(version!==prankVersion)return;
      prankOpened=false;
      prankStatus.textContent="Demo window unavailable. Try opening it again.";
    }finally{if(version===prankVersion){prankPending=false;paintPrank();}}
  };
}
resetPrank();
let releaseTimer=0,trayAvailable=false;
const modeQueue=new ModeQueue(
  ({mode,next}:{mode:DesktopMode;next:boolean})=>bridge.setMode(mode,next),
  ()=>bridge.hideOwned()
);
const modeNotice=document.querySelector<HTMLElement>("#desktop-status")!;
const modeRetry=document.querySelector<HTMLButtonElement>("#restore-room")!;
modeRetry.onclick=()=>void requestMode("room",{focusRoomEntry:true});
const modeHandoff=document.querySelector<HTMLElement>("#mode-handoff")!;
const handoffTitle=document.querySelector<HTMLElement>("#mode-handoff-title")!;
const handoffCopy=document.querySelector<HTMLElement>("#mode-handoff-copy")!;
const handoffActions=document.querySelector<HTMLElement>("#mode-handoff-actions")!;
const interactRoom=document.querySelector<HTMLButtonElement>("#interact-room")!;
const handoffRoom=document.querySelector<HTMLButtonElement>("#handoff-room")!;
let handoffTimer=0;
function showModeHandoff(kind:"pending"|"unknown"|DesktopMode|null,requested?:DesktopMode){
  clearTimeout(handoffTimer);
  modeHandoff.hidden=kind===null;
  handoffActions.hidden=kind!=="interact"&&kind!=="unknown";
  done.hidden=interactRoom.hidden=kind!=="interact";
  handoffRoom.hidden=kind!=="unknown";
  if(!kind)return;
  const messages={
    pending:[requested==="room"?"Opening pet room…":"Opening desktop pets…","Waiting for PetOS to confirm the window change."],
    unknown:["Window change unconfirmed","The Room is shown here. If desktop pets still appear, use Hide pets from the PetOS tray icon."],
    room:["Pet room","Your companions are back in their room."],
    overlay:["Desktop pets · click-through","To return, choose Open pet room from the PetOS tray icon."],
    interact:["Desktop interaction","Pet your companions, go back to the room, or choose Done to let desktop clicks through again."]
  };
  const [title,copy]=messages[kind];
  handoffTitle.textContent=title!;
  handoffCopy.textContent=copy!;
  if(kind==="room"||kind==="overlay")handoffTimer=window.setTimeout(()=>showModeHandoff(null),6500);
}
interactRoom.onclick=handoffRoom.onclick=()=>void requestMode("room",{focusRoomEntry:true});

function clearGestures(){
  for(const pet of sim.pets.values()){pet.clearGreeting();pet.clearNook();}
  interruptCarePlay("interrupted");
  sim.cancelFurnitureVisit();
  game?.end();
  cancelDrag();
  endLaser();
  clearInterval(releaseTimer);
  interactions.hideMenu();
  furniture.deselect();
  thoughts.clear();
  document.body.classList.remove("quiet-screen");
  done.hidden=true;
}
function clearPreviousPetFrame(){
  const ctx=canvas.getContext("2d");
  if(!ctx)return;
  ctx.save();
  ctx.setTransform(1,0,0,1,0,0);
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.restore();
}
async function requestMode(mode:DesktopMode,{next=false,alreadyNative=false,focusRoomEntry=false,initial=false}:{
  next?:boolean;alreadyNative?:boolean;focusRoomEntry?:boolean;initial?:boolean;
}={}){
  if(mode!=="room"&&!trayAvailable)return;
  clearRoomLocator();
  const epoch=++modeEpoch;
  checkMove();
  modeBusy=true;
  clearGestures();
  if(trayAvailable&&!alreadyNative&&!initial)showModeHandoff("pending",mode);
  if(next||(desktopMode==="room")!==(mode==="room"))clearPreviousPetFrame();
  if(alreadyNative)bridge.acceptMode(mode);
  const result=alreadyNative?"applied":await modeQueue.request({mode,next});
  if(epoch!==modeEpoch)return;
  const uncertain=result!=="applied";
  modeNotice.textContent=uncertain
    ?"PetOS couldn’t confirm the window change. You can reopen the Room, or choose Hide pets from the PetOS tray icon."
    :"";
  modeRetry.hidden=!uncertain;
  if(uncertain){
    (desktopOptions as HTMLDetailsElement).open=true;
    mode="room";
    bridge.acceptMode("room");
  }else if(mode!=="room"){
    onboarding.hide();
    resetPrank();
    desk.close();
  }
    if(spaces.entered(mode==="room")){
      sim.resetSurfaceHistory();
      for(const pet of sim.pets.values()){
        const b=pet.state.body;
        if(b.surfaceId?.startsWith("object:")){b.surfaceId=null;b.grounded=false;}
      }
    }
    desktopMode=mode;
    nativeHidden=false;
    settings.interactionMode=mode!=="overlay";
    settings.desktopMode=mode==="room"?"room":"overlay";
    document.body.dataset.mode=mode;
    document.body.classList.toggle("interaction",settings.interactionMode);
    document.body.classList.toggle("overlay",mode!=="room");
    if(mode==="room")desk.open("pets");
    if(trayAvailable)showModeHandoff(uncertain?"unknown":initial&&mode==="room"?null:mode);
    if(focusRoomEntry&&mode==="room"){
      if(uncertain)handoffRoom.focus({preventScroll:true});
      else back.focus({preventScroll:true});
    }
    if(mode==="interact"){
      done.hidden=false;
      done.focus({preventScroll:true});
      const until=Date.now()+30000;
      const count=()=>{
        const seconds=Math.max(0,Math.ceil((until-Date.now())/1000));
        done.textContent="Done · Esc · "+seconds+"s";
        if(seconds===0)void requestMode("overlay");
      };
      count();
      releaseTimer=window.setInterval(count,250);
    }
    modeBusy=false;
    invalidateViewport();
    if(!uncertain)persist();
}

function trayAction(action:TrayAction){
  if(action==="mute"){document.querySelector<HTMLButtonElement>("#mute")!.click();return;}
  if(action==="released"){
    if(desktopMode==="interact"&&!modeBusy&&!nativeHidden)void requestMode("overlay",{alreadyNative:true});
    return;
  }
  if(action==="hide"){
    clearRoomLocator();onboarding.hide();
    resetPrank();
    ++modeEpoch;
    modeQueue.hidden();
    nativeHidden=true;
    showModeHandoff(null);
    modeBusy=false;
    stopFrames();
    clearGestures();
    persist();
    return;
  }
  if(action==="next")void requestMode("overlay",{next:true});
  else if(action==="room"||action==="overlay"||action==="interact")void requestMode(action);
}
back.onclick=()=>void requestMode("overlay");
document.querySelector<HTMLButtonElement>("#go-desktop")!.onclick=back.onclick;
done.onclick=back.onclick;
document.querySelector<HTMLButtonElement>("#next-display")!.onclick=()=>trayAction("next");
if(bridge.native){
  try{await bridge.onAction(trayAction);trayAvailable=true;}
  catch{notify("The desktop tray is unavailable. You can still play in the room.");}
}
desktopOptions.hidden=back.hidden=!trayAvailable;
const desktopUnavailable=document.querySelector<HTMLElement>("#desktop-unavailable")!;
desktopUnavailable.hidden=trayAvailable;
desktopUnavailable.textContent=bridge.native
  ?"The PetOS tray is unavailable. Your companions stay in the Room."
  :"Desktop pets are available in the Windows app. Your companions stay in the Room here.";
const localResults=document.querySelector<HTMLElement>("#local-desktop-results")!;
const openRoomDiagnostic=document.querySelector<HTMLButtonElement>("#diagnostic-open-room")!;
openRoomDiagnostic.hidden=!bridge.native;
openRoomDiagnostic.onclick=()=>void requestMode("room");
document.querySelector<HTMLButtonElement>("#local-desktop-check")!.onclick=()=>{
  const list=document.createElement("ul");
  for(const item of localDesktopCheck({native:bridge.native,trayReady:trayAvailable,drawn:frameEverDrawn,sample:sampleStatus})){
    const li=document.createElement("li");li.textContent=item;list.append(li);
  }
  localResults.replaceChildren(list);
};
await requestMode(trayAvailable&&settings.desktopMode==="overlay"?"overlay":"room",{initial:true});
if(!protectExisting&&settings.welcomeSeen===false&&desktopMode==="room")onboarding.show(true);
if(!protectExisting&&storage.kind==="ready"&&storage.recovered)notify("Recovered your loft from the local backup");

function addPet(pack:PetPack,name:string){
  moveIn(pack.species,name,pack.appearance,pack.personality);
}
function moveIn(species:Species,name:string,appearance:PetAppearance,personality:PetPack["personality"]){
  const area=primaryArea()??virtualBounds;
  const y=floorY();
  const x=arrivalSpot(area.x,area.width,y,[...sim.pets.values()].map(p=>p.state.body.position),sim.objects,
    displayScale(area.width,sim.pets.size+1,settings.petSize,devicePixelRatio));
  const pet=new Pet({id:crypto.randomUUID(),name,species,nowMs:Date.now(),x,y,...(personality?{personality}:{})});
  pet.state.body.facing=x>area.x+area.width/2?-1:1;
  sim.addPet(pet,{...appearance});
  welcome(pet);
}
function liveSnapshot(sequence=saveSequence):PersistedAppState{
  return {version:1,saveSequence:sequence,...(bridge.native?{areas,roomAreas:spaces.roomAreas}:viewport?{viewport}:{}),
    pets:sim.records(),objects:spaces.savedObjects(),settings};
}
function persist():void{
  if(!running)delete canvas.dataset.drawn;
  if(protectExisting||replacingWorld||!Number.isSafeInteger(saveSequence+1))return;
  const state=liveSnapshot(++saveSequence);
  latestLocal=persistence.save(state);lastSave=performance.now();
  if(nativeQueue)nativeQueue.submit(structuredClone(state));
  updateSaveHealth();
}

function queueFrame(){
  if(framesReady&&!frameHandle&&!document.hidden&&!nativeHidden&&!suspendPage)frameHandle=requestAnimationFrame(frame);
}
function stopFrames(){
  if(frameHandle)cancelAnimationFrame(frameHandle);
  frameHandle=0;viewEpoch++;
}
function invalidateViewport(){
  viewEpoch++;lastNativePoll=-Infinity;lastFrame=performance.now();lastRenderAt=-Infinity;
  delete canvas.dataset.drawn;queueFrame();
}
async function refreshNative(now:number):Promise<void>{
  const interval=desktopMode==="overlay"&&!settings.followPointer&&!settings.windowLedges?300:75;
  if(now-lastNativePoll<interval)return;
  const epoch=modeEpoch,layoutEpoch=viewEpoch;
  const fromDesktop=desktopMode!=="room";
  if(fromDesktop?!!activeSample:roomSampling)return;
  lastNativePoll=now;
  if(fromDesktop&&sampleStatus==="not tried")sampleStatus="waiting";
  else if(!fromDesktop)roomSampling=true;
  try{
    const sample=bridge.snapshot({ledges:!!settings.windowLedges,follow:!!settings.followPointer});
    // A stalled host still owns this request. Do not queue indefinitely behind it.
    if(fromDesktop){
      activeSample=sample;
      void sample.finally(()=>{if(activeSample===sample)activeSample=undefined;}).catch(()=>{});
    }
    const snapshot=await within(sample);
    if(epoch!==modeEpoch||layoutEpoch!==viewEpoch||modeBusy||nativeHidden||document.hidden||suspendPage)return;
    if(!snapshot){
      if(fromDesktop)sampleStatus="no reply";
      return;
    }
    if(fromDesktop){
      const display=snapshot.monitors[0];
      if(!display||!matchingDisplayScale(devicePixelRatio,display.scaleFactor)){
        sampleStatus=display?"scale mismatch":"no reply";
        sampledEpoch=-1;
        clearPreviousPetFrame();delete canvas.dataset.drawn;return;
      }
      sampleStatus="received";
    }
    document.body.classList.toggle("quiet-screen",desktopMode==="overlay"&&snapshot.user_activity==="fullscreen");
    if(!snapshot.monitors.length)return;
    lastNative=snapshot;
    sampledEpoch=layoutEpoch;
    virtualBounds=boundsFromMonitors(snapshot.monitors);
    const bodies=()=>[...sim.pets.values()].map(p=>p.state.body);
    if(!bridge.native){
      if(initialLayout||viewport?.width!==virtualBounds.width||viewport.height!==virtualBounds.height){
        if(initialLayout&&areas.length){
          const next=[browserArea(virtualBounds)];
          reflowDesktop(bodies(),[],areas,next,petScale());
          spaces.position(next,petScale());
        }else{
          fitHabitat(bodies(),sim.objects,viewport,virtualBounds,petScale());
        }
        sim.resetSurfaceHistory();
        viewport={width:virtualBounds.width,height:virtualBounds.height};
        initialLayout=false;
      }
      return;
    }
    const next=snapshot.monitors.slice().sort((a,b)=>Number(b.primary)-Number(a.primary)||
      a.rect.x-b.rect.x||a.rect.y-b.rect.y).map(m=>m.workArea);
    const petsMoved=!sameLayout(areas,next);
    if(petsMoved){reflowDesktop(bodies(),[],areas,next,petScale());areas=next;}
    const furnitureMoved=spaces.position(next,petScale());
    if(petsMoved||furnitureMoved){sim.resetSurfaceHistory();delete canvas.dataset.drawn;}
  }catch{
    if(fromDesktop&&epoch===modeEpoch&&layoutEpoch===viewEpoch)sampleStatus="no reply";
  }finally{if(!fromDesktop)roomSampling=false;}
}
function boundsFromMonitors(monitors:MonitorInfo[]):Rect{if(!monitors?.length)return{x:0,y:0,width:innerWidth,height:innerHeight};const x=Math.min(...monitors.map(m=>m.rect.x)),y=Math.min(...monitors.map(m=>m.rect.y)),r=Math.max(...monitors.map(m=>m.rect.x+m.rect.width)),b=Math.max(...monitors.map(m=>m.rect.y+m.rect.height));return{x,y,width:r-x,height:b-y};}

let batteryLevel:number|null=null,batteryCharging=true;
interface BatteryManagerLike{level:number;charging:boolean;addEventListener(type:string,cb:()=>void):void;}
if("getBattery" in navigator){void(navigator as unknown as{getBattery():Promise<BatteryManagerLike>}).getBattery().then(battery=>{const sync=()=>{batteryLevel=battery.level;batteryCharging=battery.charging;};sync();battery.addEventListener("levelchange",sync);battery.addEventListener("chargingchange",sync);}).catch(()=>{});}
function mediaPlaying():boolean{try{return navigator.mediaSession?.playbackState==="playing";}catch{return false;}}

function reflectCortex(pet:PetState){
  if(!providerConsent.checked||!lastNative)return Promise.resolve({kind:"none" as const,confidence:0,note:""});
  const context=applyPrivacy(settings.privacyLevel,{userActivity:lastNative.user_activity,foregroundApp:lastNative.foreground_app,windows:lastNative.windows});
  return cortex.reflect(pet,{
    ...interactionWorld(lastNative.cursor),...context,interactionMode:false,
    idleSeconds:lastNative.idle_seconds??0,locked:lastNative.locked??false,batteryLevel,charging:batteryCharging,
    focusBreak:focusPhase==="break",focusWork:focusPhase==="work"
  });
}
document.addEventListener("visibilitychange",()=>{if(document.hidden)thoughts.clear();});

const updateFocusTimer=setupFocus(settings,sim,persist);
function frame(now:number):void{
  frameHandle=0;
  if(document.hidden||nativeHidden||suspendPage)return;
  const dt=Math.max(0,Math.min(100,now-lastFrame));const sleeping=sim.pets.size>0&&[...sim.pets.values()].every(p=>p.state.behavior==="sleep"&&!p.state.body.held);
  const minFrameMs=sleeping?95:settings.reducedMotion||settings.maxFps===30||desktopMode==="overlay"?32:15;if(now-lastRenderAt<minFrameMs){queueFrame();return;}lastRenderAt=now;lastFrame=now;
  const nextPhase=updateFocusTimer(Date.now());
  const breakStarted=focusPhase==="work"&&nextPhase==="break";
  focusPhase=nextPhase;
  const validSize=bridge.native||usableViewport({width:innerWidth,height:innerHeight});
  const resized=!bridge.native && (viewport?.width!==innerWidth||viewport.height!==innerHeight);
  if(!document.hidden&&!modeBusy&&!nativeHidden&&validSize&&(running||!canvas.dataset.drawn||resized||desktopMode==="overlay")){
    void refreshNative(now);
    if((running||!canvas.dataset.drawn||resized)&&lastNative&&sampledEpoch===viewEpoch&&!modeBusy&&!nativeHidden&&!document.body.classList.contains("quiet-screen")){
    const activity:DesktopFrame["userActivity"]=lastNative.locked?"idle":mediaPlaying()&&lastNative.user_activity==="active"?"media":lastNative.user_activity;
    const laser=interactions.getLaser(),cursorPosition=laser.active&&laser.position?{x:laser.position.x+virtualBounds.x,y:laser.position.y+virtualBounds.y}:lastNative.cursor;
    const privacy=applyPrivacy(settings.privacyLevel,{userActivity:activity,foregroundApp:lastNative.foreground_app,windows:lastNative.windows});
    const input:DesktopFrame={petScale:petScale(),nowMs:Date.now(),dtMs:dt,monitors:lastNative.monitors,windows:privacy.windows,cursorPosition,cursorSpeed:laser.active?900:lastNative.cursor_speed,cursorButtons:lastNative.cursor_buttons,userActivity:privacy.userActivity,foregroundApp:privacy.foregroundApp,secondsSinceNewWindow:lastNative.seconds_since_new_window,interactionMode:settings.interactionMode,idleSeconds:lastNative.idle_seconds??0,locked:lastNative.locked??false,batteryLevel,charging:batteryCharging,focusBreak:focusPhase==="break",focusWork:focusPhase==="work"};
    if(draggingObject)input.heldObjectId=draggingObject.id;
    if(input.locked)interruptCarePlay("interrupted");
    let settling:string[]|undefined;
    if(running)for(const pet of sim.pets.values())if(pet.state.nookPhase==="settle")(settling??=[]).push(pet.state.id);
    const state=running?sim.tick(input):{pets:[...sim.pets.values()].map(p=>p.state),objects:sim.objects,decisions:{},toyContacts:[],playMisses:[],invitedContacts:[],furnitureVisits:[]};
    if(running)game?.update(input.nowMs,dt);
    for(const id of settling??[]){
      const pet=sim.pets.get(id);
      if(pet?.state.nookPhase==="rest"){rememberMoment(pet.state,"rest",input.nowMs);persist();}
    }
    const focusGuard=focusPhase==="work"||activity==="fullscreen"||activity==="gaming"||activity==="presentation";
    sound.setActivityQuiet(focusGuard);
    for(const visit of state.furnitureVisits){
      const pet=sim.pets.get(visit.petId);
      if(pet)notify(pet.state.name+" came over to inspect the new "+visit.kind+".");
    }
    for(const id of state.playMisses){
      const pet=sim.pets.get(id);
      if(pet)notify(pet.state.name+" didn’t reach the yarn.");
    }
    for(const id of state.toyContacts){
      const pet=sim.pets.get(id);
      if(pet&&!document.hidden&&!lastNative.locked)sound.play(id,pet.state.species,"toy");
    }
    for(const id of state.invitedContacts){
      const pet=sim.pets.get(id);
      if(pet){rememberMoment(pet.state,"play",input.nowMs);notify(pet.state.name+" tapped the yarn!");persist();}
    }
    if(breakStarted){
      const first=state.pets[0];
      if(first)sound.playSpeciesVocal(first.id,first.species);
      for(const pet of state.pets){
        pet.affect.valence=Math.min(1,pet.affect.valence+.08);
        pet.drives.social=Math.min(1,pet.drives.social+.2);
      }
    }
    for(const pet of sim.pets.values()){const prev=prevBehaviors.get(pet.state.id);if(prev&&prev!==pet.state.behavior)sound.playBehaviorSound(pet.state.id,pet.state.species,pet.state.behavior);prevBehaviors.set(pet.state.id,pet.state.behavior);}
    if(!running||game?.active||focusGuard||lastNative.locked||lastNative.idle_seconds>120)thoughts.clear();
    else{
      void thoughts.consider(state.pets,now,!providerConsent.checked||settings.cortexProvider==="off"?undefined:reflectCortex);
      thoughts.update(state.pets,virtualBounds.x,virtualBounds.y,now,petScale());
    }
    const overlay=document.body.classList.contains("overlay");
    const rooftopY=floorY()-virtualBounds.y;
    if(!overlay)backdrop(now,virtualBounds.width,virtualBounds.height,rooftopY,focusGuard);

    renderer.render({petScale:petScale(),pets:state.pets,appearances:sim.appearances,objects:state.objects,debug:settings.debug,
      decisions:state.decisions,virtualBounds,cursor:game?.gaze??lastNative?.cursor,reducedMotion:settings.reducedMotion});
    canvas.dataset.drawn="1";frameEverDrawn=true;roomPaintRevision++;
  }}
  updateRoomLocator();
  updateViewfinder(now,virtualBounds,roomPaintRevision);
  if(now-lastSave>10_000&&running&&!nativeHidden&&!document.hidden&&!modeBusy)persist();queueFrame();
}
framesReady=true;queueFrame();

function cancelHold(){clearTimeout(holdTimer);holdPoint=null;}
canvas.addEventListener("pointerdown",e=>{
  if(!settings.interactionMode||e.button!==0||!running||!e.isPrimary||interactions.getLaser().active)return;
  const point={x:e.clientX,y:e.clientY},pet=petAt(point);
  if(e.pointerType==="touch"&&(pet||objectAt(point.x,point.y))){
    cancelHold();
    holdPoint=point;
    holdTimer=window.setTimeout(()=>{
      cancelDrag();
      interactions.openAt(point.x,point.y);
    },500);
  }
  if(!pet){
    draggingObject=objectAt(e.clientX,e.clientY);
    if(!draggingObject&&desktopMode==="interact"){void requestMode("overlay");return;}
    if(draggingObject){
      if(undoMove?.object===draggingObject)invalidateMove("This item moved again. The earlier move can’t be undone.");
      sim.stopToy(draggingObject);
      dragOffset={x:draggingObject.position.x-virtualBounds.x-e.clientX,y:draggingObject.position.y-virtualBounds.y-e.clientY};
      canvas.setPointerCapture(e.pointerId);
    }
    return;
  }
  desk.select(pet.state.id);dragging=pet.state.id;const worldX=e.clientX+virtualBounds.x,worldY=e.clientY+virtualBounds.y;dragOffset={x:pet.state.body.position.x-worldX,y:pet.state.body.position.y-worldY};dragStart={x:e.clientX,y:e.clientY,at:performance.now()};dragDistance=0;dragWasPickup=false;dragVelocity={x:0,y:0};canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove",e=>{
  if(!e.isPrimary)return;
  if(holdPoint){
    if(Math.hypot(e.clientX-holdPoint.x,e.clientY-holdPoint.y)<=6)return;
    cancelHold();
  }
  if(draggingObject){
    const p=snapObject({x:e.clientX+dragOffset.x,y:e.clientY+dragOffset.y},draggingObject);
    draggingObject.position={x:p.x+virtualBounds.x,y:p.y+virtualBounds.y};
    return;
  }
  if(!dragging)return;const pet=sim.pets.get(dragging);if(!pet)return;
  dragDistance=Math.max(dragDistance,Math.hypot(e.clientX-dragStart.x,e.clientY-dragStart.y));dragVelocity={x:e.movementX||0,y:e.movementY||0};
  if(!dragWasPickup&&dragDistance>6){dragWasPickup=true;pet.state.body.held=true;pet.state.body.grounded=false;pet.receivePickup(interactionWorld({x:e.clientX+virtualBounds.x,y:e.clientY+virtualBounds.y}));}
  if(dragWasPickup)pet.state.body.position={x:e.clientX+virtualBounds.x+dragOffset.x,y:e.clientY+virtualBounds.y+dragOffset.y};
});
canvas.addEventListener("pointerup",e=>{
  if(!e.isPrimary)return;
  cancelHold();
  if(draggingObject){draggingObject=null;canvas.releasePointerCapture(e.pointerId);persist();return;}
  if(!dragging)return;const pet=sim.pets.get(dragging);
  if(pet){
    if(dragWasPickup){pet.state.body.held=false;pet.state.body.velocity={x:dragVelocity.x*18,y:Math.min(0,dragVelocity.y*10)};pet.state.body.surfaceId=null;}
    else{
      const worldPos={x:e.clientX+virtualBounds.x,y:e.clientY+virtualBounds.y};pet.receivePetting(interactionWorld(worldPos),.52);if(pet.state.species==="cat")sound.play(pet.state.id,pet.state.species,"purr");
    }
  }
  dragging=null;dragWasPickup=false;canvas.releasePointerCapture(e.pointerId);persist();
});

function cancelDrag(){
  cancelHold();
  const pet=dragging?sim.pets.get(dragging):null;
  if(pet&&dragWasPickup){pet.state.body.held=false;pet.state.body.grounded=false;pet.state.body.surfaceId=null;}
  dragging=null;dragWasPickup=false;draggingObject=null;
}
canvas.addEventListener("pointercancel",cancelDrag);
canvas.addEventListener("contextmenu",cancelDrag);
document.addEventListener("visibilitychange",()=>{
  if(document.hidden){clearGestures();stopFrames();}
  else invalidateViewport();
});
window.addEventListener("blur",()=>{
  furniture.cancelKeyboard();
  cancelDrag();
  if(!modeBusy&&!nativeHidden&&desktopMode==="interact")void requestMode("overlay");
});
window.addEventListener("resize",()=>{sim.cancelFurnitureVisit();for(const pet of sim.pets.values())pet.clearNook();invalidateViewport();});
window.addEventListener("pagehide",()=>{suspendPage=true;clearGestures();stopFrames();persist();});
window.addEventListener("pageshow",()=>{suspendPage=false;invalidateViewport();});
window.addEventListener("keydown",e=>{
  if(e.defaultPrevented||onboarding.open)return;
  if(trayAvailable&&e.ctrlKey&&e.shiftKey&&e.code==="KeyP"&&!e.repeat){e.preventDefault();void requestMode(desktopMode==="room"?"overlay":"room");}
  if(desktopMode==="room"&&e.ctrlKey&&e.shiftKey&&e.code==="KeyL"&&!e.repeat){e.preventDefault();toggleLaser();}
  if(e.code==="Escape"){
    if(locatedPetId){e.preventDefault();leaveRoomLocator();return;}
    if(furniture.active){furniture.deselect();notify("Placement cancelled");}
    else if(interactions.getLaser().active)toggleLaser();
    else if(desktopMode==="interact")void requestMode("overlay");
    else desk.escape();
  }
});

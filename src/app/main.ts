import { setupFishChase } from "./fishGame.js";
import { STARTERS } from "../core/companions.js";
import { browserArea, reflowDesktop, sameLayout, fitHabitat, usableViewport, type Viewport } from "./layout.js";
import { Pet } from "../core/pet.js";
import { PetOSSimulation, type DesktopFrame } from "../core/simulation.js";
import { BrowserPersistence, DEFAULT_SETTINGS, APP_VERSION, isUpdateAvailable } from "../core/persistence.js";
import type { MonitorInfo, PetAppearance, PetOSSettings, PetState, Rect, Species, Vec2, WorldObject } from "../core/types.js";
import { careSpot, placeObject, touchesObject, arrivalSpot, displayScale } from "../core/habitat.js";
import type { PetPack } from "../core/packs.js";
import { createDesktopBridge, rooftop, type DesktopMode, type TrayAction, type NativeDesktopSnapshot } from "./bridge.js";
import { PixelRenderer } from "./renderer.js";
import { SettingsUI } from "./ui.js";
import { setupFocus } from "./focus.js";
import { setupSky } from "./sky.js";
import { SoundEngine } from "./sound.js";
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
let holdTimer=0,holdPoint:Vec2|null=null;
const providerConsent=document.querySelector<HTMLInputElement>("#allow-provider")!;
providerConsent.checked=false;
const persistence=new BrowserPersistence();
const sim=new PetOSSimulation();
let game:ReturnType<typeof setupFishChase>|undefined;
let settings:PetOSSettings={...DEFAULT_SETTINGS};
let lastFrame=performance.now(),lastSave=0,lastNativePoll=0,lastNative:NativeDesktopSnapshot|null=null,virtualBounds:Rect={x:0,y:0,width:innerWidth,height:innerHeight};
const sound=new SoundEngine();sound.setEnabled(settings.sound);sound.setVolume(settings.soundVolume);sound.setQuietHours(settings.quietHours);
const prevBehaviors=new Map<string,string>();

function interactionWorld(position:Vec2){return{nowMs:Date.now(),dtMs:16,userActivity:"active" as const,cursor:{position,speed:0,distanceToPet:0,buttons:0},surfaces:[],objects:sim.objects,nearbyPets:[],windows:lastNative?.windows??[],monitors:lastNative?.monitors??[],foregroundApp:lastNative?.foreground_app??null,secondsSinceNewWindow:999,currentSurface:null,interactionMode:true,idleSeconds:0,locked:false,batteryLevel:null,charging:true,focusBreak:false};}

function care(id:string,kind:InteractionTarget["kind"]){
  const pet=sim.pets.get(id);if(!pet)return;
  if(!settings.enabled){notify("Resume pets to interact");return;}
  thoughts.clear();
  const {name,body,species}=pet.state, world=interactionWorld(body.position);
  const x=body.position.x,y=body.position.y,now=world.nowMs;
  if(kind==="pet"||kind==="brush"){
    if(kind==="brush"){pet.brush(world);pet.invite("groom",now,2700);}
    else pet.receivePetting(world,.6);
    if(species==="cat")sound.play(id,species,"purr");
    notify(name+(kind==="pet"?" feels loved":" enjoyed a brush"));
  }else if(kind==="nap"){
    if(!pet.napping)pet.nap(now);
    notify("Sweet dreams, "+name);
  }else if(kind==="wake"){
    if(!pet.napping){notify(name+" is awake");return;}
    pet.wakeUp(world);
  }else if(kind==="feed"||kind==="water"||kind==="play"){
    const feeding=kind!=="play",contents=kind==="water"?"water":"food";
    let item=sim.objects.find(o=>feeding?o.kind==="bowl"&&o.contents===contents:o.kind==="ball");
    const area=lastNative?.monitors.find(({rect:m}:MonitorInfo)=>x>=m.x&&x<m.x+m.width&&y>=m.y&&y<m.y+m.height)?.workArea??virtualBounds;
    const position=careSpot({x,y:body.grounded?y:area.y+area.height},feeding,area.x,area.x+area.width,sim.objects.filter(o=>o!==item));
    if(!item){
      item={id:crypto.randomUUID(),kind:feeding?"bowl":"ball",position,radius:feeding?18:11,...(feeding?{contents}:{})};
      sim.addObject(item);
    }else {sim.stopToy(item);item.position=position;}
    pet.invite(kind==="water"?"drink":feeding?"eat":"play_toy",now,feeding?4800:8000,item.id);
    pet.state.affect.valence=Math.min(1,pet.state.affect.valence+.16);
    notify(kind==="water"?"Fresh water for "+name:feeding?"A snack for "+name:"You tossed the ball for "+name);
  }else if(kind==="call"){
    const answered=pet.respondToCall(world,{x:virtualBounds.x+virtualBounds.width*.5,y:floorY()});
    notify(name+(answered?" is coming over":" wants a little space"));
  }
  persist();
}
const interactions=new InteractionManager(canvas,target=>care(target.petId,target.kind));
const thoughts=new ThoughtBubbles();
function snapObject(point:Vec2,shape:Pick<WorldObject,"kind"|"radius">){
  const x=point.x+virtualBounds.x,y=point.y+virtualBounds.y;
  const area=lastNative?.monitors.find(({rect:m}:MonitorInfo)=>x>=m.x&&x<m.x+m.width&&y>=m.y&&y<m.y+m.height)?.workArea;
  const left=area?area.x-virtualBounds.x:0,top=area?area.y-virtualBounds.y:0;
  const snap=placeObject({x:point.x-left,y:point.y-top},shape,area?.width??innerWidth,area?.height??rooftop(innerHeight));
  return {x:left+snap.x,y:top+snap.y};
}
function objectAt(x:number,y:number){
  const point={x:x+virtualBounds.x,y:y+virtualBounds.y};
  return [...sim.objects].reverse().find(o=>touchesObject(o,point))??null;
}
const furniture=new FurnitureEditor(canvas,(p,template)=>snapObject(p,objectShape(template)));
furniture.setPlaceHandler((template,x,y)=>{
  const objectKind=template.kind==="food"||template.kind==="water"?"bowl":template.kind;
  sim.addObject({id:crypto.randomUUID(),kind:objectKind as WorldObject["kind"],position:{x:x+virtualBounds.x,y:y+virtualBounds.y},radius:template.radius,...(template.comfort?{comfort:template.comfort}:{}),...(template.contents?{contents:template.contents}:{})});
  notify(template.label+" placed");persist();
});
const palette=document.querySelector("#furniture-palette")!;
palette.innerHTML=FURNITURE_TEMPLATES.map((t)=>`<button data-furniture="${t.kind}"><span>${t.label}</span><span class="furniture-desc">${t.description}</span></button>`).join("");
palette.querySelectorAll<HTMLButtonElement>("[data-furniture]").forEach((btn,i)=>{btn.prepend(sample(FURNITURE_TEMPLATES[i]!));btn.onclick=()=>{
  const template=FURNITURE_TEMPLATES.find(t=>t.kind===btn.dataset.furniture)!;
  desk.close(true);
  furniture.select(template);
  notify("Place "+template.label.toLowerCase()+" on the desktop · Esc to cancel");
};});
function petAt(point:Vec2){
  return [...sim.pets.values()].sort((a,b)=>a.state.body.position.y-b.state.body.position.y)
    .reverse().find(pet=>renderer.hitTest(pet.state,point,virtualBounds));
}
interactions.setPetFinder((x,y)=>petAt({x,y})?.state??null);
interactions.setObjectFinder(objectAt);
interactions.setRemoveObjectHandler(id=>{sim.removeObject(id);persist();});
let running=true,dragging:string|null=null,dragOffset={x:0,y:0},lastRenderAt=0;
let dragStart={x:0,y:0,at:0},dragDistance=0,dragWasPickup=false,dragVelocity={x:0,y:0};
let cortex=createCortex(settings.cortexProvider,{apiKey:settings.cortexApiKey,model:settings.cortexModel});
let focusPhase:"idle"|"work"|"break"="idle";
let draggingObject:WorldObject|null=null;

let sqlDb:SqlDatabase|null=null;
let pendingWrite=Promise.resolve();
let eventWatermarks:Record<string,number>={};
let loaded=persistence.load();
if(bridge.native){
  sqlDb=await openPetosDb();
  if(sqlDb&&!loaded&&localStorage.getItem("petos:reset")!=="1")loaded=await loadStateFromDb(sqlDb);
  localStorage.removeItem("petos:reset");
}
let viewport:Viewport|undefined=loaded?.viewport;
let areas:Rect[]=loaded?.areas??(bridge.native&&viewport&&usableViewport(viewport)?[browserArea(viewport)]:[]);
let initialLayout=true;
if(loaded){
  settings={...DEFAULT_SETTINGS,...loaded.settings};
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
  try{settings.autostart=await bridge.getAutostart();}
  catch{document.querySelector<HTMLInputElement>("#autostart-toggle")!.disabled=true;}
}
running=settings.enabled;
sound.setEnabled(settings.sound);sound.setVolume(settings.soundVolume);sound.setQuietHours(settings.quietHours);
cortex=createCortex(settings.cortexProvider,{apiKey:settings.cortexApiKey,model:settings.cortexModel});
async function sqlBridgeLog(level:string,message:string):Promise<void>{try{await bridge.logEvent(level,message);}catch{}}

function clampWorldX(x:number,pad=55):number{return Math.max(virtualBounds.x+pad,Math.min(virtualBounds.x+virtualBounds.width-pad,x));}
function addStarterHabitat(species:Species,spawn:Vec2):void{
  const add=(kind:WorldObject["kind"],dx:number,dy:number,radius:number,extra:Partial<WorldObject>={})=>sim.addObject({id:crypto.randomUUID(),kind,position:{x:clampWorldX(spawn.x+dx),y:spawn.y+dy},radius,...extra});
  add("bed",118,0,38,{comfort:.95});
  if(species==="cat"){add("ball",-92,-8,11);add("scratcher",205,-1,25);}
  else if(species==="dog")add("ball",-90,-8,11);
  else if(species==="rabbit"){add("tunnel",-105,0,30,{comfort:.55});add("ball",95,-8,11);}
  else if(species==="bird")add("perch",-88,-22,16);
}

function primaryArea(){return lastNative?.monitors.find(m=>m.primary)?.workArea;}
function floorY(){
  const primary=primaryArea();
  return primary?primary.y+primary.height:rooftop(innerHeight);
}
await refreshNative(Infinity);
lastNativePoll=-100;
if(!loaded){
  const area=primaryArea()??virtualBounds;
  STARTERS.forEach(({name,appearance,personality},i)=>{
    const x=area.x+area.width*(.21+i*.29);
    const pet=new Pet({name,id:crypto.randomUUID(),species:"cat",x,y:floorY(),nowMs:Date.now(),personality});
    pet.state.body.facing=i===2?-1:1;
    pet.state.drives.play=personality.playfulness*.68;
    pet.state.drives.fatigue=.12+(1-personality.energy)*.28;
    pet.state.drives.hunger=.18+personality.foodDrive*.21;
    pet.state.behavior=i===0?"sit":i===1?"idle":"groom";
    sim.addPet(pet,{...appearance});
  });
  if(sim.objects.length===0)addStarterHabitat("cat",{x:area.x+area.width*.5,y:floorY()});
  if(area.width<640)sim.objects.splice(0);
  else {
    sim.objects[0]!.position.x=area.x+area.width*.91;
    sim.objects[1]!.position={x:area.x+area.width*.35,y:floorY()};
    sim.objects[2]!.position.x=area.x+area.width*.08;
  }
  persist();
}
const ui=new SettingsUI({
  onToggleDebug(enabled){settings.debug=enabled;persist();},
  onToggleEnabled(enabled){settings.enabled=enabled;running=enabled;if(!enabled){thoughts.clear();endLaser();game?.end();}lastRenderAt=0;persist();},
  onAddPet(pack,name){addPet(pack,name);},onSelectPet(id){desk.select(id);desk.open("pets");},
  onRemovePet(id){sim.removePet(id);prevBehaviors.delete(id);showPetSize();persist();ui.refreshPets(sim);},
  onAddObject(kind){const pet=[...sim.pets.values()][0];const p=pet?.state.body.position??{x:virtualBounds.x+virtualBounds.width/2,y:virtualBounds.y+virtualBounds.height*.8};const objectKind=kind==="food"||kind==="water"?"bowl":kind;const radius=kind==="bed"?38:kind==="box"?34:kind==="tunnel"?30:kind==="scratcher"?25:kind==="plant"?20:kind==="perch"?16:kind==="ball"?11:18;sim.addObject({id:crypto.randomUUID(),kind:objectKind,position:{x:p.x+80,y:p.y-(kind==="ball"?10:0)},radius,...(kind==="bed"?{comfort:.95}:{}),...(kind==="tunnel"?{comfort:.55}:{}),...((kind==="food"||kind==="water")?{contents:kind}:{})});persist();},
  onToggleSound(enabled){settings.sound=enabled;sound.setEnabled(enabled);persist();},
  onSoundVolume(volume){settings.soundVolume=volume;sound.setVolume(volume);persist();},
  onToggleQuietHours(enabled){settings.quietHours=enabled;sound.setQuietHours(quietNow()||focusPhase==="work");persist();},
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
  onExportState(){persist();const json=persistence.export(),blob=new Blob([json],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=`petos-backup-${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);},
  onImportState(json){
    const ok=persistence.import(json);
    if(ok)window.removeEventListener("pagehide",persist);
    return ok;
  },
  onReset(){
    window.removeEventListener("pagehide",persist);
    if(bridge.native)localStorage.setItem("petos:reset","1");
    persistence.clear();location.reload();
  },
  onCreateCustomPet({species,name,appearance,personality,existingId}){
    if(existingId){
      if(!sim.editPet(existingId,name,appearance,personality))return;
      persist();desk.select(existingId);desk.open("pets");
      notify("Changes saved for "+name);
      return;
    }
    moveIn(species,name,appearance,personality);
  }
},settings,persistence);

const updateViewfinder=setupPhotos(renderer,sim,settings);
const backdrop=setupSky(settings,persist);
function welcome(pet:Pet){
  showPetSize();persist();desk.select(pet.state.id);desk.open("pets");notify(pet.state.name+" moved in");
}
const desk=setupDesktop(sim,settings,ui,care,()=>{
  furniture.deselect();endLaser();game?.end();
});
game=setupFishChase(canvas,settings,{
  select:()=>desk.choice(),
  lane:()=>({width:virtualBounds.width,fit:petScale(),count:sim.pets.size}),
  begin(){cancelDrag();thoughts.clear();interactions.hideMenu();desk.close(true);},
  finish(){desk.open("pets");persist();},
  caught(score){sound.catchNote(score);persist();},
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
let releaseTimer=0,trayAvailable=false;
let transitions=Promise.resolve();

function clearGestures(){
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
function requestMode(mode:DesktopMode,next=false){
  if(mode!=="room"&&!trayAvailable)return;
  // A quick second tray click supersedes an in-flight viewport sample.
  const epoch=++modeEpoch;
  modeBusy=true;
  transitions=transitions.then(async()=>{
    if(epoch!==modeEpoch)return;
    clearGestures();
    if(mode!=="room"){
      desk.close();
      document.body.classList.add("overlay");
    }
    try{
      await bridge.setMode(mode,next);
    }catch(error){
      console.warn("Could not switch desktop mode",error);
      mode="room";
      try{await bridge.setMode("room");}
      catch{
        if(epoch===modeEpoch){nativeHidden=true;modeBusy=false;}
        return;
      }
      notify("Desktop mode is unavailable. The room is still open.");
    }
    if(epoch!==modeEpoch)return;
    desktopMode=mode;
    nativeHidden=false;
    settings.interactionMode=mode!=="overlay";
    settings.desktopMode=mode==="room"?"room":"overlay";
    document.body.dataset.mode=mode;
    document.body.classList.toggle("interaction",settings.interactionMode);
    document.body.classList.toggle("overlay",mode!=="room");
    if(mode==="room")desk.open("pets");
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
    lastNativePoll=-Infinity;
    lastFrame=performance.now();
    delete canvas.dataset.drawn;
    modeBusy=false;
    persist();
  }).catch(err=>{
    console.warn("Desktop controls unavailable",err);
    if(epoch===modeEpoch)modeBusy=false;
  });
  return transitions;
}
function trayAction(action:TrayAction){
  if(action==="mute"){document.querySelector<HTMLButtonElement>("#mute")!.click();return;}
  if(action==="hide"){
    ++modeEpoch;
    nativeHidden=true;
    modeBusy=false;
    clearGestures();
    persist();
    return;
  }
  if(action==="next")void requestMode("overlay",true);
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
await requestMode(trayAvailable&&settings.desktopMode==="overlay"?"overlay":"room");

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
function persist():void{
  if(!running)delete canvas.dataset.drawn;
  const state={version:1 as const,...(bridge.native?{areas}:viewport?{viewport}:{}),pets:sim.records(),objects:sim.objects,settings};persistence.save(state);lastSave=performance.now();
  const db=sqlDb;
  if(db){
    const snapshot=structuredClone(state);
    pendingWrite=pendingWrite.then(async()=>{
      await saveStateToDb(db,snapshot);
      eventWatermarks=await appendNewEvents(db,snapshot.pets,eventWatermarks);
    }).catch(async err=>{
      console.warn("PetOS SQLite write failed",err);
      await sqlBridgeLog("error","SQLite write failed: "+String(err).slice(0,200));
    });
  }
}

async function refreshNative(now:number):Promise<void>{
  const interval=desktopMode==="overlay"&&!settings.followPointer&&!settings.windowLedges?300:75;
  if(now-lastNativePoll<interval)return;
  const epoch=modeEpoch;
  lastNativePoll=now;
  try{
    const snapshot=await bridge.snapshot({ledges:!!settings.windowLedges,follow:!!settings.followPointer});
    if(epoch!==modeEpoch||modeBusy||nativeHidden)return;
    document.body.classList.toggle("quiet-screen",desktopMode==="overlay"&&snapshot.user_activity==="fullscreen");
    if(!snapshot.monitors.length)return;
    lastNative=snapshot;
    virtualBounds=boundsFromMonitors(snapshot.monitors);
    const bodies=()=>[...sim.pets.values()].map(p=>p.state.body);
    if(!bridge.native){
      if(initialLayout||viewport?.width!==virtualBounds.width||viewport.height!==virtualBounds.height){
        if(initialLayout&&areas.length){
          reflowDesktop(bodies(),sim.objects,areas,[browserArea(virtualBounds)],petScale());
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
    if(!sameLayout(areas,next)){
      reflowDesktop(bodies(),sim.objects,areas,next,petScale());
      sim.resetSurfaceHistory();
      areas=next;
    }
  }catch(err){console.warn("PetOS desktop snapshot failed",err);}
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
function quietNow(){
  const hour=new Date().getHours();
  return settings.quietHours&&(hour<8||hour>=22);
}

async function frame(now:number):Promise<void>{
  const dt=Math.min(100,now-lastFrame);const sleeping=sim.pets.size>0&&[...sim.pets.values()].every(p=>p.state.behavior==="sleep"&&!p.state.body.held);
  const minFrameMs=sleeping?95:settings.reducedMotion||settings.maxFps===30||desktopMode==="overlay"?32:15;if(now-lastRenderAt<minFrameMs){requestAnimationFrame(frame);return;}lastRenderAt=now;lastFrame=now;
  const nextPhase=updateFocusTimer(Date.now());
  const breakStarted=focusPhase==="work"&&nextPhase==="break";
  focusPhase=nextPhase;
  const validSize=bridge.native||usableViewport({width:innerWidth,height:innerHeight});
  const resized=!bridge.native && (viewport?.width!==innerWidth||viewport.height!==innerHeight);
  if(!document.hidden&&!modeBusy&&!nativeHidden&&validSize&&(running||!canvas.dataset.drawn||resized||desktopMode==="overlay")){
    if(!canvas.dataset.drawn||resized)lastNativePoll=-Infinity;
    const frameEpoch=modeEpoch;
    canvas.dataset.drawn="1";await refreshNative(now);
    if(lastNative&&frameEpoch===modeEpoch&&!modeBusy&&!nativeHidden&&!document.body.classList.contains("quiet-screen")){
    const activity:DesktopFrame["userActivity"]=lastNative.locked?"idle":mediaPlaying()&&lastNative.user_activity==="active"?"media":lastNative.user_activity;
    const laser=interactions.getLaser(),cursorPosition=laser.active&&laser.position?{x:laser.position.x+virtualBounds.x,y:laser.position.y+virtualBounds.y}:lastNative.cursor;
    const privacy=applyPrivacy(settings.privacyLevel,{userActivity:activity,foregroundApp:lastNative.foreground_app,windows:lastNative.windows});
    const input:DesktopFrame={petScale:petScale(),nowMs:Date.now(),dtMs:dt,monitors:lastNative.monitors,windows:privacy.windows,cursorPosition,cursorSpeed:laser.active?900:lastNative.cursor_speed,cursorButtons:lastNative.cursor_buttons,userActivity:privacy.userActivity,foregroundApp:privacy.foregroundApp,secondsSinceNewWindow:lastNative.seconds_since_new_window,interactionMode:settings.interactionMode,idleSeconds:lastNative.idle_seconds??0,locked:lastNative.locked??false,batteryLevel,charging:batteryCharging,focusBreak:focusPhase==="break",focusWork:focusPhase==="work"};
    if(draggingObject)input.heldObjectId=draggingObject.id;
    const state=running?sim.tick(input):{pets:[...sim.pets.values()].map(p=>p.state),objects:sim.objects,decisions:{}};
    if(running)game?.update(input.nowMs,dt);
    const focusGuard=focusPhase==="work"||activity==="fullscreen"||activity==="gaming"||activity==="presentation";
    sound.setQuietHours(quietNow()||focusGuard);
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
      decisions:state.decisions,virtualBounds,cursor:lastNative?.cursor,reducedMotion:settings.reducedMotion});
  }}
  updateViewfinder(now,virtualBounds);
  if(now-lastSave>10_000&&running&&!nativeHidden&&!document.hidden&&!modeBusy)persist();requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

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
window.addEventListener("blur",()=>{
  cancelDrag();
  if(!modeBusy&&!nativeHidden&&desktopMode==="interact")void requestMode("overlay");
});
window.addEventListener("resize",()=>{delete canvas.dataset.drawn;});
window.addEventListener("pagehide",persist);
window.addEventListener("keydown",e=>{
  if(e.defaultPrevented)return;
  if(trayAvailable&&e.ctrlKey&&e.shiftKey&&e.code==="KeyP"&&!e.repeat){e.preventDefault();void requestMode(desktopMode==="room"?"overlay":"room");}
  if(desktopMode==="room"&&e.ctrlKey&&e.shiftKey&&e.code==="KeyL"&&!e.repeat){e.preventDefault();toggleLaser();}
  if(e.code==="Escape"){
    if(furniture.active){furniture.deselect();notify("Placement cancelled");}
    else if(interactions.getLaser().active)toggleLaser();
    else if(desktopMode==="interact")void requestMode("overlay");
    else desk.escape();
  }
});

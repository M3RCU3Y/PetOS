import { Pet } from "./pet.js";
import { PetPhysics } from "./physics.js";
import { companionScale, edgePadding, rollYarn, spaceAnchors } from "./habitat.js";
import { buildWorldForPet, surfacesFromDesktop } from "./world.js";
import type { DesktopWindow, MonitorInfo, PetRecord, PetState, Personality, UserActivity, Vec2, WorldObject } from "./types.js";

export interface DesktopFrame { petScale?:number;nowMs:number; dtMs:number; monitors:MonitorInfo[]; windows:DesktopWindow[]; cursorPosition:Vec2; cursorSpeed:number; cursorButtons:number; userActivity:UserActivity; foregroundApp:string|null; secondsSinceNewWindow:number; interactionMode:boolean; idleSeconds:number; locked:boolean; batteryLevel:number|null; charging:boolean; focusBreak?:boolean;focusWork?:boolean; heldObjectId?:string; }
export interface SimFrame { pets:PetState[]; objects:WorldObject[]; decisions:Record<string,{behavior:string;reason:string;score:number}>; }

export class PetOSSimulation {
  private rosterRevision=0;
  get rosterVersion(){return this.rosterRevision;}
  readonly pets=new Map<string,Pet>();
  readonly appearances=new Map<string,PetRecord["appearance"]>();
  readonly objects:WorldObject[]=[];
  private readonly physics=new PetPhysics();
  private readonly yarn=new WeakMap<WorldObject,{v:number;surface:string;lastBat:number}>();
  private readonly encounters=new Map<string,number>();
  stopToy(object:WorldObject){this.yarn.delete(object);}
  private previousSurfaces=new Map<string,{x:number;y:number;walkY:number}>();

  // After an explicit resize/reflow, pose anchors already use the new
  // coordinates. Do not apply that same movement as a moving ledge.
  resetSurfaceHistory(){this.previousSurfaces.clear();}

  addPet(pet:Pet,appearance:PetRecord["appearance"]={coat:"#d98742",accent:"#f2c287",eye:"#d7ef76",scale:1}):void{this.pets.set(pet.state.id,pet);this.appearances.set(pet.state.id,appearance);this.rosterRevision++;}
  removePet(id:string):void{if(this.pets.delete(id))this.rosterRevision++;this.appearances.delete(id);}
  editPet(id:string,name:string,appearance:PetRecord["appearance"],traits:Partial<Personality>):boolean{
    const pet=this.pets.get(id);
    if(!pet||this.appearances.get(id)?.sheet)return false;
    pet.state.name=name.trim()||pet.state.name;
    Object.assign(pet.state.personality,traits);
    this.appearances.set(id,appearance);
    this.rosterRevision++;
    return true;
  }
  addObject(object:WorldObject):void{this.objects.push(object);}
  removeObject(id:string):void{const i=this.objects.findIndex(o=>o.id===id);if(i>=0)this.objects.splice(i,1);}

  private tickAccumulator=0;
  private lastAllSleeping=false;

  shouldTick(dtMs:number):boolean{
    const allSleeping=[...this.pets.values()].length>0&&[...this.pets.values()].every(p=>p.state.behavior==="sleep");
    this.lastAllSleeping=allSleeping;
    const interval=allSleeping?200:16;
    this.tickAccumulator+=dtMs;
    if(this.tickAccumulator>=interval){this.tickAccumulator=0;return true;}
    return false;
  }

  tick(frame:DesktopFrame):SimFrame{
    const states=[...this.pets.values()].map(p=>p.state);
    const surfaces=surfacesFromDesktop(frame.monitors,frame.windows,this.objects);
    const fit=frame.petScale??companionScale(frame.monitors.reduce((w,m)=>w+m.rect.width,0),states.length);
    for(const object of this.objects){
      const motion=this.yarn.get(object);
      if(!motion||!motion.v)continue;
      const surface=surfaces.find(s=>s.id===motion.surface);
      if(!surface||object.id===frame.heldObjectId||Math.abs(object.position.y-surface.walkY)>4){
        this.stopToy(object);
        continue;
      }
      const {x,width}=surface.rect;
      const next=rollYarn(object.position.x,motion.v,frame.dtMs/1000,x+32,x+width-32);
      object.position.x=next.x;
      motion.v=next.v;
    }
    for(const [key,until] of this.encounters)if(until<=frame.nowMs)this.encounters.delete(key);
    // A pet attached to a window rides that window instead of being left behind.
    // This is computed before cognition so its perceived world already reflects the move.
    for(const surface of surfaces){
      const previous=this.previousSurfaces.get(surface.id);
      if(previous){
        const dx=surface.rect.x-previous.x,dy=surface.walkY-previous.walkY;
          if(Math.abs(dx)+Math.abs(dy)>.01){
            const dtSec=Math.max(frame.dtMs,1)/1000;
            const speed=Math.hypot(dx,dy)/dtSec;
            surface.moving=true;surface.velocity={x:dx/dtSec,y:dy/dtSec};
            for(const pet of this.pets.values()){
              if(pet.state.body.grounded&&pet.state.body.surfaceId===surface.id){
                // Smooth drags are ridden out; abrupt snaps/teleports startle pets off.
                if((Math.abs(dx)+Math.abs(dy)>150||speed>6000)&&pet.state.behavior!=="startle"){
                  pet.startleReaction(frame.nowMs,"the ground lurched beneath them");
                  pet.state.body.grounded=false;pet.state.body.surfaceId=null;
                  pet.state.body.velocity={x:Math.sign(dx||1)*160,y:-230};
                }else{
                  pet.state.body.position.x+=dx;pet.state.body.position.y+=dy;
                }
              }
            }
          }
      }
    }
    this.previousSurfaces=new Map(surfaces.map(s=>[s.id,{x:s.rect.x,y:s.rect.y,walkY:s.walkY}]));
    const settle=new Map<string,number>();
    for(const {id,kind,rect} of surfaces){
      if(kind!=="taskbar"&&kind!=="monitor_floor")continue;
      const resting=states.filter(p=>p.body.grounded&&p.body.surfaceId===id&&!p.body.held&&
        (p.behavior==="idle"||p.behavior==="sit"||p.behavior==="sleep"||p.behavior==="groom")).sort((a,b)=>a.body.position.x-b.body.position.x);
      if(resting.length<2)continue;
      const pad=edgePadding(rect.width,states.length,fit);
      const slots=spaceAnchors(resting.map(p=>p.body.position.x),rect.x+pad,rect.x+rect.width-pad,94*fit);
      resting.forEach((p,i)=>{
        if(Math.abs(slots[i]!-p.body.position.x)>4)settle.set(p.id,slots[i]!);
      });
    }
    const decisions:Record<string,{behavior:string;reason:string;score:number}>={};
    for(const pet of this.pets.values()){
      const world=buildWorldForPet({nowMs:frame.nowMs,dtMs:frame.dtMs,userActivity:frame.userActivity,surfaces,objects:this.objects,windows:frame.windows,monitors:frame.monitors,foregroundApp:frame.foregroundApp,secondsSinceNewWindow:frame.secondsSinceNewWindow,interactionMode:frame.interactionMode,idleSeconds:frame.idleSeconds,locked:frame.locked,batteryLevel:frame.batteryLevel,charging:frame.charging,focusBreak:frame.focusBreak??false,focusWork:frame.focusWork??false,cursorPosition:frame.cursorPosition,cursorSpeed:frame.cursorSpeed,cursorButtons:frame.cursorButtons},pet.state,states);
      world.petScale=fit;
      for(const other of world.nearbyPets)other.relationship=pet.memory.relationshipWith(other.id);
      const d=pet.tick(world,frame.dtMs);decisions[pet.state.id]={behavior:d.behavior,reason:d.reason,score:d.score};
      this.physics.update(pet.state,world,frame.dtMs,settle.get(pet.state.id));
      const {behaviorTargetId:target,body}=pet.state;
      const toy=target&&pet.state.behavior==="play_toy"?this.objects.find(o=>o.id===target&&(o.kind==="ball"||o.kind==="toy")):undefined;
      if(toy&&body.grounded&&toy.id!==frame.heldObjectId&&frame.nowMs-(this.yarn.get(toy)?.lastBat??-Infinity)>1050){
        const floor=surfaces.find(s=>s.id===body.surfaceId);
        const dx=toy.position.x-body.position.x;
        if(floor&&floor.rect.width>100&&Math.abs(dx)<=32*fit+4.5&&Math.abs(toy.position.y-floor.walkY)<12){
          pet.state.lastBatMs=frame.nowMs;
          body.facing=dx<0?-1:1;
          toy.position.y=floor.walkY;
          this.yarn.set(toy,{surface:floor.id,v:(Math.sign(dx)||body.facing)*185*fit,lastBat:frame.nowMs});
          pet.memory.reinforceToy(toy.id,.012);
        }
      }
      const socialKind=({investigate:"greet",greet_pet:"greet",play_pet:"play",play_fight:"fight",cuddle:"cuddle",follow_pet:"greet"} as Record<string,import("./types.js").SocialEncounterKind>)[pet.state.behavior];
      if(socialKind&&target&&(world.nearbyPets.find(o=>o.id===target)?.distance??Infinity)<90*fit+7){
        const other=this.pets.get(target);
        const pair=JSON.stringify([pet.state.id,target].sort());
        if(other&&other!==pet&&!this.encounters.has(pair)){
          // A long greeting is one memory, even if both pets choose it.
          this.encounters.set(pair,frame.nowMs+30_000);
          pet.noteEncounter(target,socialKind,frame.nowMs);
          other.memory.noteEncounter(pet.state.id,socialKind);
        }
      }
    }
    return{pets:[...this.pets.values()].map(p=>p.state),objects:this.objects,decisions};
  }

  records():PetRecord[]{return[...this.pets.values()].map(p=>({save:p.save(),appearance:this.appearances.get(p.state.id)??{coat:"#d98742",accent:"#f2c287",eye:"#d7ef76",scale:1},...p.exportExtras()}));}
}

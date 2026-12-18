import {clamp} from "./math.js";
import { Pet } from "./pet.js";
import { PetPhysics } from "./physics.js";
import { companionScale, edgePadding, rollYarn, spaceAnchors, objectSize } from "./habitat.js";
import { buildWorldForPet, surfacesFromDesktop } from "./world.js";
import type { DesktopWindow, MonitorInfo, PetRecord, PetState, Personality, UserActivity, Vec2, WorldObject, Rect } from "./types.js";

export interface DesktopFrame { petScale?:number;nowMs:number; dtMs:number; monitors:MonitorInfo[]; windows:DesktopWindow[]; cursorPosition:Vec2; cursorSpeed:number; cursorButtons:number; userActivity:UserActivity; foregroundApp:string|null; secondsSinceNewWindow:number; interactionMode:boolean; idleSeconds:number; locked:boolean; batteryLevel:number|null; charging:boolean; focusBreak?:boolean;focusWork?:boolean; heldObjectId?:string; }
export interface SimFrame { pets:PetState[]; objects:WorldObject[]; decisions:Record<string,{behavior:string;reason:string;score:number}>; toyContacts:string[]; playMisses:string[]; invitedContacts:string[]; furnitureVisits:{petId:string;kind:WorldObject["kind"]}[]; }

interface PetEdit {
  name?:string;
  appearance?:PetRecord["appearance"];
  traits:Partial<Record<keyof Personality,{before:number;applied:number}>>;
}
export class PetOSSimulation {
  private rosterRevision=0;
  private readonly edits=new Map<string,PetEdit>();
  get rosterVersion(){return this.rosterRevision;}
  readonly pets=new Map<string,Pet>();
  readonly appearances=new Map<string,PetRecord["appearance"]>();
  readonly objects:WorldObject[]=[];
  private readonly physics=new PetPhysics();
  private readonly yarn=new WeakMap<WorldObject,{v:number;surface:string;lastBat:number}>();
  private readonly encounters=new Map<string,number>();
  stopToy(object:WorldObject){this.yarn.delete(object);}
  private readonly invitedPlay=new Map<string,{toy:WorldObject;until:number;position:Vec2}>();
  private planPlay(id:string,area:Rect|null,now:number,held?:string):
    {kind:"busy"|"unavailable"}|{kind:"ready";pet:Pet;toy:WorldObject}{
    const pet=this.pets.get(id);
    if(!area||!pet?.allowsPlayInvite(now))return {kind:"busy"};
    const from=pet.state.body;
    if(!from.grounded||from.position.y<area.y||Math.abs(from.position.y-(area.y+area.height))>14)return {kind:"busy"};
    const reserved=new Set([...this.invitedPlay.values()].map(invite=>invite.toy));
    const used=new Set<string>();
    for(const other of this.pets.values()){
      if(other===pet)continue;
      if(other.attentionTarget)used.add(other.attentionTarget);
      if(other.state.behaviorTargetId&&(other.state.behavior==="play_toy"||other.state.behavior==="carry_toy"))
        used.add(other.state.behaviorTargetId);
    }
    let toy:WorldObject|undefined,distance=Infinity;
    for(const object of this.objects){
      const {x,y}=object.position,dx=Math.abs(x-from.position.x);
      const motion=this.yarn.get(object);
      const rollingOrCooling=motion!==undefined&&(motion.v!==0||now-motion.lastBat<=1050);
      if((object.kind==="ball"||object.kind==="toy")&&object.id!==held&&!rollingOrCooling&&
        (!object.ownerPetId||object.ownerPetId===id)&&x>area.x+16&&x<area.x+area.width-16&&
        Math.abs(y-from.position.y)<=11&&dx<=320&&dx<distance&&!reserved.has(object)&&!used.has(object.id)){
        toy=object;distance=dx;
      }
    }
    return toy?{kind:"ready",pet,toy}:{kind:"unavailable"};
  }
  playOpportunity(id:string,area:Rect|null,now:number,held?:string):"busy"|"unavailable"|"ready"{
    return this.planPlay(id,area,now,held).kind;
  }
  invitePlay(id:string,area:Rect,now:number,held?:string):"approaching"|"busy"|"unavailable"{
    const plan=this.planPlay(id,area,now,held);
    if(plan.kind!=="ready")return plan.kind;
    const {toy,pet}=plan;
    this.invitedPlay.set(id,{toy,until:now+6500,position:{...toy.position}});
    pet.invite("play_toy",now,6500,toy.id);
    return "approaching";
  }
  hasPlayInvite(id:string):boolean{return this.invitedPlay.has(id);}
  cancelPlayInvite(id:string):boolean{
    const invite=this.invitedPlay.get(id);
    if(!invite)return false;
    this.invitedPlay.delete(id);
    this.pets.get(id)?.cancelPlayInvite(invite.toy.id);
    return true;
  }
  cancelPlayInvites():string[]{
    const cancelled=[...this.invitedPlay.keys()];
    for(const id of cancelled)this.cancelPlayInvite(id);
    return cancelled;
  }
  private offeredFurniture=new WeakSet<WorldObject>();
  private scout:{pet:Pet;object:WorldObject;origin:Vec2;from:Vec2;target:Vec2;last:Vec2;surface:string;until:number}|null=null;
  offerFurniture(object:WorldObject,area:Rect,now:number):void {
    if(this.offeredFurniture.has(object)||!this.objects.includes(object))return;
    this.offeredFurniture.add(object);
    if(this.scout||!["bed","box","scratcher","plant","perch","tunnel"].includes(object.kind)||
      Math.abs(object.position.y-(area.y+area.height))>12)return;
    const radius=objectSize(object).half;
    const candidates=[...this.pets.values()].flatMap(pet=>{
      const body=pet.state.body,p=body.position;
      if(!pet.canExploreFurniture(now)||!body.surfaceId||!/^(taskbar|floor):/.test(body.surfaceId)||
        Math.abs(p.y-object.position.y)>12||p.x<area.x||p.x>=area.x+area.width)return [];
      const target={x:object.position.x-Math.sign(object.position.x-p.x)*(radius+22),y:p.y};
      const distance=Math.abs(target.x-p.x);
      if(target.x<area.x+22||target.x>area.x+area.width-22||distance<34||distance>190||
        Math.abs(object.position.x-p.x)<radius+56)return [];
      return [{pet,target,distance,surface:body.surfaceId}];
    }).sort((a,b)=>b.pet.state.personality.curiosity-a.pet.state.personality.curiosity||a.distance-b.distance);
    const chosen=candidates[0];
    if(!chosen)return;
    const from={...chosen.pet.state.body.position};
    this.scout={pet:chosen.pet,object,origin:{...object.position},from,target:chosen.target,last:{...from},surface:chosen.surface,until:now+4500};
    chosen.pet.inviteFurniture(object.id,chosen.target,now);
  }
  cancelFurnitureVisit(){
    if(this.scout)this.scout.pet.cancelFurnitureVisit(this.scout.object.id);
    this.scout=null;
  }
  private validScout(frame:DesktopFrame):boolean {
    const scout=this.scout;
    if(!scout)return false;
    const {pet,object,origin,surface,last}=scout;
    const {body,drives}=pet.state;
    return frame.nowMs<scout.until&&!frame.locked&&!frame.focusWork&&frame.userActivity!=="fullscreen"&&
      this.pets.get(pet.state.id)===pet&&this.objects.includes(object)&&frame.heldObjectId!==object.id&&
      pet.visitingFurniture(object.id)&&body.grounded&&!body.held&&body.surfaceId===surface&&
      Math.max(drives.hunger,drives.thirst,drives.fatigue)<.78&&pet.state.affect.stress<.45&&
      Math.hypot(last.x-body.position.x,last.y-body.position.y)<12&&
      Math.hypot(origin.x-object.position.x,origin.y-object.position.y)<2;
  }
  private previousSurfaces=new Map<string,{x:number;y:number;walkY:number}>();

  // After an explicit resize/reflow, pose anchors already use the new
  // coordinates. Do not apply that same movement as a moving ledge.
  resetSurfaceHistory(){this.previousSurfaces.clear();this.cancelFurnitureVisit();}

  addPet(pet:Pet,appearance:PetRecord["appearance"]={coat:"#d98742",accent:"#f2c287",eye:"#d7ef76",scale:1}):void{this.pets.set(pet.state.id,pet);this.appearances.set(pet.state.id,appearance);this.rosterRevision++;}
  removePet(id:string):void{if(this.pets.delete(id))this.rosterRevision++;this.appearances.delete(id);this.edits.delete(id);}
  editPet(id:string,name:string,appearance:PetRecord["appearance"],traits:Partial<Personality>):boolean{
    const pet=this.pets.get(id),old=this.appearances.get(id);
    if(!pet||!old||old.sheet)return false;
    const edit:PetEdit={traits:{}},preferred=name.trim()||pet.state.name;
    let changed=false;
    if(preferred!==pet.state.name){
      edit.name=pet.state.name;
      pet.state.name=preferred;changed=true;
    }
    const lookKeys=Object.keys({...old,...appearance}) as Array<keyof typeof old>;
    if(lookKeys.some(key=>!Object.is(old[key],appearance[key]))){
      edit.appearance=structuredClone(old);
      this.appearances.set(id,structuredClone(appearance));changed=true;
    }
    for(const key of Object.keys(traits) as Array<keyof Personality>){
      const before=pet.state.personality[key],value=traits[key];
      if(typeof value!=="number"||!Number.isFinite(value))continue;
      const applied=clamp(value);
      if(applied===before)continue;
      edit.traits[key]={before,applied};
      pet.state.personality[key]=applied;changed=true;
    }
    if(changed){
      this.edits.set(id,edit);
      this.rosterRevision++;
    }
    return changed;
  }
  canUndoPetEdit(id:string):boolean{return this.edits.has(id);}
  undoPetEdit(id:string):boolean{
    const pet=this.pets.get(id),edit=this.edits.get(id);
    if(!pet||!edit)return false;
    if(edit.name!==undefined)pet.state.name=edit.name;
    if(edit.appearance)this.appearances.set(id,edit.appearance);
    // Preserve learning that happened after the edit. Undo removes only
    // the old editor's adjustment, never newer care, memory or age.
    for(const key of Object.keys(edit.traits) as Array<keyof Personality>){
      const t=edit.traits[key]!;
      pet.state.personality[key]=clamp(t.before+(pet.state.personality[key]-t.applied));
    }
    this.edits.delete(id);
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
    if(this.scout&&!this.validScout(frame))this.cancelFurnitureVisit();
    const furnitureVisits:SimFrame["furnitureVisits"]=[];
    const toyContacts:string[]=[],playMisses:string[]=[],invitedContacts:string[]=[];
    for(const [id,invite] of this.invitedPlay){
      const pet=this.pets.get(id);
      if(!pet||frame.nowMs>=invite.until||pet.napping||pet.state.body.held||pet.attentionTarget!==invite.toy.id||
        !this.objects.includes(invite.toy)||invite.toy.id===frame.heldObjectId||
        Math.hypot(invite.toy.position.x-invite.position.x,invite.toy.position.y-invite.position.y)>2){
        this.invitedPlay.delete(id);
        pet?.cancelPlayInvite(invite.toy.id);
        if(pet)playMisses.push(id);
      }
    }
    const reserved=new Map([...this.invitedPlay].map(([id,invite])=>[invite.toy,id]));
    const decisions:Record<string,{behavior:string;reason:string;score:number}>={};
    for(const pet of this.pets.values()){
      const world=buildWorldForPet({nowMs:frame.nowMs,dtMs:frame.dtMs,userActivity:frame.userActivity,surfaces,objects:reserved.size?this.objects.filter(o=>!reserved.has(o)||reserved.get(o)===pet.state.id):this.objects,windows:frame.windows,monitors:frame.monitors,foregroundApp:frame.foregroundApp,secondsSinceNewWindow:frame.secondsSinceNewWindow,interactionMode:frame.interactionMode,idleSeconds:frame.idleSeconds,locked:frame.locked,batteryLevel:frame.batteryLevel,charging:frame.charging,focusBreak:frame.focusBreak??false,focusWork:frame.focusWork??false,cursorPosition:frame.cursorPosition,cursorSpeed:frame.cursorSpeed,cursorButtons:frame.cursorButtons},pet.state,states);
      world.petScale=fit;
      for(const other of world.nearbyPets)other.relationship=pet.memory.relationshipWith(other.id);
      const d=pet.tick(world,frame.dtMs);decisions[pet.state.id]={behavior:d.behavior,reason:d.reason,score:d.score};
      this.physics.update(pet.state,world,frame.dtMs,settle.get(pet.state.id));
      const {behaviorTargetId:target,body}=pet.state;
      const scout=this.scout;
      if(scout?.pet===pet){
        if(!this.validScout(frame)){this.cancelFurnitureVisit();}
        else{
          scout.last={...body.position};
          const progress=Math.abs(body.position.x-scout.from.x);
          if(progress>=26&&Math.abs(body.position.x-scout.target.x)<=5&&Math.abs(body.position.y-scout.target.y)<=8){
            this.scout=null;
            pet.noticeFurniture(scout.object.id,frame.nowMs);
            furnitureVisits.push({petId:pet.state.id,kind:scout.object.kind});
          }
        }
      }
      const toy=target&&pet.state.behavior==="play_toy"?this.objects.find(o=>o.id===target&&(o.kind==="ball"||o.kind==="toy")):undefined;
      const reservation=toy&&reserved.get(toy);
      let inReach=false;
      if(toy&&body.grounded&&!body.held&&toy.id!==frame.heldObjectId&&
        (!reservation||reservation===pet.state.id)&&frame.nowMs-(this.yarn.get(toy)?.lastBat??-Infinity)>1050){
        const floor=surfaces.find(s=>s.id===body.surfaceId);
        const dx=toy.position.x-body.position.x;
        if(floor&&floor.rect.width>100&&Math.abs(dx)<=32*fit+4.5&&Math.abs(toy.position.y-floor.walkY)<12){
          inReach=true;
          body.facing=dx<0?-1:1;
          const windup=pet.state.toyAnticipationMs??=frame.nowMs;
          if(!reservation||frame.nowMs-windup>=155+pet.state.personality.patience*100){
            delete pet.state.toyAnticipationMs;
            pet.state.lastBatMs=frame.nowMs;
            toy.position.y=floor.walkY;
            this.yarn.set(toy,{surface:floor.id,v:(Math.sign(dx)||body.facing)*185*fit,lastBat:frame.nowMs});
            pet.memory.reinforceToy(toy.id,.012);
            toyContacts.push(pet.state.id);
            if(reservation){this.invitedPlay.delete(pet.state.id);pet.recordYarnTap(frame.nowMs);invitedContacts.push(pet.state.id);}
          }
        }
      }
      if(!inReach)delete pet.state.toyAnticipationMs;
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
    return{pets:[...this.pets.values()].map(p=>p.state),objects:this.objects,decisions,toyContacts,playMisses,invitedContacts,furnitureVisits};
  }

  records():PetRecord[]{return[...this.pets.values()].map(p=>({save:p.save(),appearance:this.appearances.get(p.state.id)??{coat:"#d98742",accent:"#f2c287",eye:"#d7ef76",scale:1},...p.exportExtras()}));}
}

import {exploresNewFurniture} from "./companions.js";
import {validMoment} from "./moments.js";
import { PetBrain } from "./brain.js";
import { edgePadding, patrolRange } from "./habitat.js";
import { clamp, lerp } from "./math.js";
import { PetMemory } from "./memory.js";
import { SeededRandom, type RandomSource } from "./rng.js";
import { SPECIES, personalityFor } from "./species.js";
import { ambientReaction } from "./ambient.js";
import { eventFor, weatherEffect, weatherFor } from "./weather.js";
import { RoutineManager } from "./routines.js";
import { PetDiary } from "./diary.js";
import type { Decision, EpisodicMemory, PetSave, PetState, Personality, SocialEncounterKind, Species, WorldSnapshot } from "./types.js";

export interface PetInit { id:string; name:string; species:Species; nowMs:number; personality?:Partial<Personality>; x?:number; y?:number; }

export class Pet {
  readonly memory: PetMemory;
  state: PetState;
  private readonly brain: PetBrain;
  private readonly routines = new RoutineManager();
  readonly diary = new PetDiary();
  private readonly rng: RandomSource;
  private lastRememberedBehavior: string;
  celebratingBirthday=false;

  constructor(init: PetInit, rng: RandomSource = new SeededRandom(hashString(init.id))) {
    this.rng = rng;
    const profile = SPECIES[init.species];
    this.state = {
      id:init.id, name:init.name, species:init.species, personality:personalityFor(init.species,init.personality),
      drives:{fatigue:.18,hunger:.12,thirst:.1,play:.42,social:.24,curiosity:.5,comfort:.55},
      affect:{valence:.35,arousal:.35,stress:.05},
      body:{position:{x:init.x ?? 300,y:init.y ?? 700},velocity:{x:0,y:0},facing:1,grounded:true,surfaceId:null,target:null,held:false},
      behavior:"idle", behaviorSinceMs:init.nowMs, behaviorTargetId:null, ageSeconds:0,bond:.15,lastInteractionMs:init.nowMs,adoptedAtMs:init.nowMs,favoriteSurfaceId:null,frustration:0,boredom:.1,novelty:0,habitStrength:0
    };
    this.memory = new PetMemory();
    this.brain = new PetBrain(profile,rng);
    this.lastRememberedBehavior = this.state.behavior;
  }

  static fromSave(save: PetSave, rng?:RandomSource): Pet {
    const pet = new Pet({id:save.state.id,name:save.state.name,species:save.state.species,nowMs:save.state.behaviorSinceMs,personality:save.state.personality,x:save.state.body.position.x,y:save.state.body.position.y}, rng);
    pet.state = structuredClone(save.state);
    delete pet.state.strokeSeenMs;delete pet.state.lastBatMs;delete pet.state.toyAnticipationMs;delete pet.state.furnitureSeenMs;delete pet.state.greetingSinceMs;delete pet.state.nookPhase;delete pet.state.nookSinceMs;
    if(pet.state.learnedGreeting!=="wave"&&pet.state.learnedGreeting!=="blink")delete pet.state.learnedGreeting;
    if(!validMoment(pet.state.dailyMoment))delete pet.state.dailyMoment;
    if(typeof pet.state.adoptedAtMs!=="number")pet.state.adoptedAtMs=Date.now();
    const persisted = new PetMemory(save);
    (pet as {memory:PetMemory}).memory = persisted;
    return pet;
  }

  private request: { decision: Decision; until: number; nap?:{start:number;bed?:string};nook?:{id:string;anchor:{x:number;y:number};floorId:string;start:number;arrived?:number} } | null = null;
  private strollUntil = 0;

  /** A short interaction gets priority over routines, then autonomy resumes. */
  invite(behavior: "run" | "stalk" | "play_toy" | "eat" | "drink" | "groom" | "seek_user" | "stretch" | "sit", now: number, duration: number, targetId?: string, point?: {x:number;y:number}): void {
    // Replacing the actual request also ends its nook pose and status.
    // A new task must not look as if the old one is still running.
    this.clearNook("interrupted",false);
    const decision: Decision = {behavior, reason:"invited by you", score:1, allScores:[],
      ...(targetId ? {targetId} : {}), ...(point ? {targetPosition:point} : {})};
    this.request = {decision, until:now+duration};
    this.state.behaviorSinceMs = now;
    this.state.lastInteractionMs = now;
  }

  get attentionTarget(){return this.request?.decision.targetId;}
  allowsPlayInvite(now:number){
    return !this.napping&&!this.state.body.held&&(!this.request||this.request.until<=now);
  }
  cancelPlayInvite(id:string){
    if(this.request?.decision.behavior==="play_toy"&&this.attentionTarget===id){
      this.request=null;
      this.state.behaviorTargetId=null;
      this.state.behaviorSinceMs=0;
    }
    delete this.state.toyAnticipationMs;
  }

  canExploreFurniture(now:number):boolean {
    const {body,behavior,personality,drives,affect,species}=this.state;
    return species==="cat"&&exploresNewFurniture(personality)&&
      this.allowsPlayInvite(now)&&body.grounded&&["sit","idle","walk","perch"].includes(behavior)&&
      affect.stress<.35&&Math.max(drives.hunger,drives.thirst,drives.fatigue)<.73;
  }

  inviteFurniture(id:string,point:{x:number;y:number},now:number):void {
    this.request={decision:{behavior:"investigate",reason:"checking new furniture",score:1,allScores:[],
      targetId:id,targetPosition:point},until:now+4500};
  }
  visitingFurniture(id:string){return this.request?.decision.reason==="checking new furniture"&&this.attentionTarget===id;}
  cancelFurnitureVisit(id:string){
    if(!this.visitingFurniture(id))return;
    this.request=null;
    this.state.behaviorTargetId=null;
    this.state.behaviorSinceMs=0;
    this.state.body.target=null;
  }
  noticeFurniture(id:string,now:number):void{
    this.cancelFurnitureVisit(id);
    this.state.furnitureSeenMs=now;
    this.invite("sit",now,720);
  }

  recordYarnTap(now:number):void {
    const note="Tapped the yarn";
    if(this.memory.recent("play",200).some(e=>e.note===note&&e.atMs<=now&&now-e.atMs<300_000))return;
    this.remember({kind:"play",atMs:now,valence:.55,salience:.5,note});
  }

  /** Finish a round of the room game. No temporary toy is saved in the habitat. */
  catchPaperFish(now:number,finished:boolean){
    const s=this.state;
    this.invite("play_toy",now,680);
    s.behavior="play_toy";
    s.behaviorTargetId=null;
    s.body.target=null;
    s.body.velocity.x=0;
    s.lastBatMs=now;
    s.drives.play=clamp(s.drives.play-.085);
    s.bond=clamp(s.bond+.008);
    s.affect.valence=clamp(s.affect.valence+.12,-1,1);
    if(finished){
      this.remember({kind:"play",atMs:now,valence:.9,salience:.8,note:"Caught three paper fish"});
      this.diary.record({petId:s.id,atMs:now,kind:"milestone",title:"A perfect catch",detail:s.name+" folded three little fish windows with one paw."});
    }
  }

  nookResult:"blocked"|"busy"|"interrupted"|"ended"|null=null;
  favoriteBed(objects:WorldSnapshot["objects"]){
    let best:WorldSnapshot["objects"][number]|undefined,score=.15;
    for(const object of objects){
      if(object.kind!=="bed")continue;
      const preference=this.memory.preferenceForObject(object.id);
      if(preference>score){best=object;score=preference;}
    }
    return best;
  }
  startNook(world:WorldSnapshot):boolean{
    const {state:s}=this,bed=this.favoriteBed(world.objects),floor=world.currentSurface;
    if(s.species!=="cat"||!this.allowsPlayInvite(world.nowMs)||!s.body.grounded||
      !["sit","idle","walk","perch","groom"].includes(s.behavior)){
      this.nookResult="busy";return false;
    }
    const underlying=floor?.id==="object:"+bed?.id
      ?world.surfaces.find(s=>(s.kind==="taskbar"||s.kind==="monitor_floor")&&bed&&
        Math.abs(s.walkY-bed.position.y)<=18&&bed.position.x>s.rect.x&&bed.position.x<s.rect.x+s.rect.width)
      :floor;
    if(!bed||!underlying||!["taskbar","monitor_floor"].includes(underlying.kind)||
      !this.reachableNook(world,bed,underlying.id)){
      this.nookResult="blocked";return false;
    }
    this.nookResult=null;
    this.markNook("approach",world.nowMs);
    this.request={decision:{behavior:"sleep",reason:"favorite nook",score:1,allScores:[]},
      until:world.nowMs+40_000,nook:{id:bed.id,anchor:{...bed.position},floorId:underlying.id,start:world.nowMs}};
    return true;
  }
  private reachableNook(world:WorldSnapshot,bed:WorldSnapshot["objects"][number],floorId:string):boolean{
    const floor=world.surfaces.find(s=>s.id===floorId),p=this.state.body.position;
    if(!floor||Math.abs(floor.walkY-bed.position.y)>18||bed.position.x<floor.rect.x+20||
      bed.position.x>floor.rect.x+floor.rect.width-20||
      Math.abs(bed.position.x-p.x)>Math.min(290,SPECIES[this.state.species].movement.walkSpeed*6))return false;
    const gap=57*(world.petScale??1)+12;
    return !world.nearbyPets.some(peer=>Math.abs(peer.position.y-bed.position.y)<39&&
      (Math.abs(peer.position.x-bed.position.x)<gap||
       (peer.position.x-p.x)*(peer.position.x-bed.position.x)<0));
  }
  private markNook(phase:NonNullable<PetState["nookPhase"]>,now:number){
    if(this.state.nookPhase!==phase){this.state.nookPhase=phase;this.state.nookSinceMs=now;}
  }
  clearNook(reason:"blocked"|"interrupted"="interrupted",keepRest=true){
    if(keepRest&&this.state.nookPhase==="rest")return;
    if(!this.request?.nook)return;
    this.request=null;this.nookResult=this.state.nookPhase==="rest"?"ended":reason;
    this.state.behaviorTargetId=null;this.state.body.target=null;this.state.behaviorSinceMs=0;
    delete this.state.nookPhase;delete this.state.nookSinceMs;
  }
  private nookDecision(world:WorldSnapshot,plan:NonNullable<NonNullable<Pet["request"]>["nook"]>):Decision {
    const {body}=this.state,bed=world.objects.find(o=>o.id===plan.id);
    const arrived=!!bed&&body.grounded&&body.surfaceId==="object:"+bed.id&&Math.abs(bed.position.x-body.position.x)<=8;
    const rest=this.state.nookPhase==="rest";
    if(!bed||world.locked||world.focusWork||world.userActivity==="fullscreen"||body.held||
      (!rest&&(world.nowMs-plan.start>7800||!this.reachableNook(world,bed,plan.floorId)))||
      Math.hypot(bed.position.x-plan.anchor.x,bed.position.y-plan.anchor.y)>2||
      (body.grounded&&body.surfaceId!=="object:"+plan.id&&body.surfaceId!==plan.floorId)||
      (plan.arrived!==undefined&&!arrived)){
      this.clearNook("blocked",false);
      return {behavior:"sit",reason:"favorite nook unavailable",score:1,allScores:[]};
    }
    if(!arrived){
      this.markNook("approach",world.nowMs);
      return {behavior:"walk",reason:"heading to the favorite nook",targetId:plan.id,score:1,allScores:[]};
    }
    plan.arrived??=world.nowMs;
    const elapsed=world.nowMs-plan.arrived;
    const sniff=330+this.state.personality.curiosity*170;
    if(this.state.nookPhase==="approach"||(this.state.nookPhase==="sniff"&&elapsed<sniff)){
      this.markNook("sniff",world.nowMs);
      return {behavior:"investigate",reason:"sniffing the favorite nook",targetId:plan.id,score:1,allScores:[]};
    }
    if(this.state.nookPhase==="sniff"||(this.state.nookPhase==="settle"&&world.nowMs-(this.state.nookSinceMs??world.nowMs)<470)){
      this.markNook("settle",world.nowMs);
      return {behavior:"sit",reason:"settling into the favorite nook",targetId:plan.id,score:1,allScores:[]};
    }
    if(!rest){
      this.markNook("rest",world.nowMs);
      // Reward a new actual arrival, not preview or repeated pose frames.
      const note="Settled in the favorite nook";
      if(!this.memory.recent("sleep",200).some(m=>m.note===note&&m.subjectId===plan.id&&world.nowMs>=m.atMs&&world.nowMs-m.atMs<600_000)){
        this.remember({kind:"sleep",subjectId:plan.id,atMs:world.nowMs,note,valence:.6,salience:.5});
        this.memory.reinforceObject(plan.id,.04);
      }
    }
    return {behavior:"sleep",reason:"resting in the favorite nook",targetId:plan.id,score:1,allScores:[]};
  }

  get napping(){return this.state.behavior==="sleep"||!!this.request?.nap||!!this.request?.nook;}

  nap(nowMs:number):void{
    this.request={decision:{behavior:"sleep",reason:"settling down for a nap",score:1,allScores:[]},
      until:nowMs+40_000,nap:{start:nowMs}};
  }

  // Walk to a nearby, unoccupied bed on this level if the path is clear.
  // A distant bed, a neighbour in the way or a moved prop means a nap here.
  private napDecision(world:WorldSnapshot,nap:{start:number;bed?:string}):Decision{
    if(nap.bed==="")return this.request!.decision;
    const {body,species}=this.state,{x,y}=body.position;
    const limit=SPECIES[species].movement.walkSpeed*6;
    const gap=97*(world.petScale??1);
    const beds=world.objects.filter(o=>o.kind==="bed"&&Math.abs(o.position.y-y)<27&&
      Math.abs(o.position.x-x)<limit&&!world.nearbyPets.some(peer=>
        Math.abs(peer.position.y-o.position.y)<40&&
        (Math.abs(peer.position.x-o.position.x)<gap||
        (peer.position.x-x)*(peer.position.x-o.position.x)<0)));
    nap.bed??=beds.sort((a,b)=>Math.abs(a.position.x-x)-Math.abs(b.position.x-x))[0]?.id??"";
    const bed=beds.find(o=>o.id===nap.bed);
    if(bed&&world.nowMs-nap.start<7200&&
        (body.surfaceId!=="object:"+bed.id||Math.abs(bed.position.x-x)>8)){
      return {behavior:"walk",score:1,reason:"going to bed",targetId:bed.id,allScores:[]};
    }
    nap.bed="";
    return this.request!.decision;
  }

  private stroll(world:WorldSnapshot, decision:Decision):Decision {
    const {body} = this.state;
    const surface = world.currentSurface;
    if (!surface || !body.grounded || decision.targetId || decision.targetPosition ||
        !["walk", "run", "zoomies"].includes(decision.behavior)) return decision;
    const count=world.nearbyPets.length+1,width=surface.rect.width;
    const margin = Math.min(edgePadding(width,count,world.petScale),width/4);
    let left = surface.rect.x+margin, right=surface.rect.x+width-margin;
    const x=body.position.x;
    if(count>1&&decision.behavior==="walk"&&(surface.kind==="taskbar"||surface.kind==="monitor_floor")){
      ({left,right}=patrolRange(this.state,world,surface.rect.x,surface.rect.x+width));
      if(right-left<24)return {...decision,targetPosition:{x,y:surface.walkY}};
    }
    if (body.target && world.nowMs < this.strollUntil && Math.abs(body.position.x-body.target.x)>14 &&
        body.target.x>=left && body.target.x<=right) return {...decision,targetPosition:body.target};
    const dir = right-left<180?(x-left<right-x?1:-1):x-left<90 ? 1 : right-x<90 ? -1 : this.rng.next()<.5 ? -1 : 1;
    const stride = this.rng.between(110, Math.max(150,Math.min(460, surface.rect.width*.55)));
    this.strollUntil = world.nowMs + 7500;
    const first=clamp(x+stride*dir,left,right),other=clamp(x-stride*dir,left,right);
    const room=(at:number)=>world.nearbyPets.reduce((free,p)=>Math.abs(p.position.y-body.position.y)>60?
      free:Math.min(free,Math.abs(p.position.x-at)),Math.min(170,Math.abs(x-at)));
    const destination=room(first)+36<room(other)?other:first;
    return {...decision, targetPosition:{x:destination,y:surface.walkY}};
  }

  tick(world: WorldSnapshot, dtMs = world.dtMs): Decision {
    const dt = Math.min(dtMs, 1000) / 1000;
    this.updateDrives(world,dt);
    this.updateAffect(world,dt);
    this.memory.decay(dt);
    if (this.request && (world.nowMs >= this.request.until || this.state.body.held ||
        (this.request.decision.targetId && !world.objects.some(o=>o.id===this.request!.decision.targetId)))) {
      if(this.request.nook)this.clearNook("interrupted",false);
      else this.request=null;
      this.state.behaviorSinceMs=world.nowMs-16000;
    }
    const quiet=world.focusWork&&!this.request&&!this.state.body.held &&
      this.state.drives.hunger<.75 && this.state.drives.thirst<.75;
    // Give newly adopted housemates a moment to settle. A shared clock
    // should never put an entire litter through the same routine in sync.
    const s=this.state,p=s.personality;
    const stagger=world.nearbyPets.length>0?7+(1-p.energy)*19+hashString(s.id)%3100/1000:0;
    const settling=stagger>0&&s.ageSeconds<4+p.patience*2&&s.behaviorSinceMs===s.adoptedAtMs&&
      world.nowMs-s.adoptedAtMs<6000&&s.lastInteractionMs===s.adoptedAtMs&&
      ["sit","idle","groom"].includes(s.behavior)&&!s.body.held&&s.drives.hunger<.55&&s.drives.thirst<.55;
    const routineStep=this.request||quiet||s.ageSeconds<stagger ? null : this.routines.tick(s,world,world.nowMs);
    let decision:Decision = this.request?.nook?this.nookDecision(world,this.request.nook):this.request?.nap?this.napDecision(world,this.request.nap):this.request?.decision ?? (quiet ? {
      behavior:this.state.drives.fatigue>.45?"sleep":"sit", reason:"keeping quiet during focus", score:1, allScores:[]
    } : settling ? {
      behavior:s.behavior,reason:"getting comfortable",score:1,allScores:[]
    } : routineStep ? {
      behavior:routineStep.behavior as Decision["behavior"],score:1,reason:routineStep.note,
      ...(routineStep.targetId?{targetId:routineStep.targetId}:{}),allScores:[]
    } : this.brain.decide(this.state,world,this.memory));
    const changed=decision.behavior!==this.state.behavior;
    if(changed) {
      this.state.behavior = decision.behavior;
      this.state.behaviorSinceMs = world.nowMs;
      this.strollUntil=0;
    }
    if (decision.reason!=="behavior inertia" || changed) {
      decision=this.stroll(world,decision);
      this.state.behaviorTargetId=decision.targetId??null;
      this.state.body.target=decision.targetPosition?{...decision.targetPosition}:null;
    }
    this.state.ageSeconds += dt;
    this.diary.trackBehavior(this.state.behavior,dtMs);
    if(world.currentSurface)this.diary.trackSurface(world.currentSurface.id);
    this.updateCognition(world,dt);
    if(Math.floor(this.state.ageSeconds)%30===0&&Math.floor(this.state.ageSeconds-dt)%30!==0){
      const unlocked=this.diary.checkAchievements(this.state);
      for(const ach of unlocked)this.remember({kind:"discovery",atMs:world.nowMs,valence:.9,salience:.8,note:ach.description});
    }
    this.state.favoriteSurfaceId = this.memory.favoriteSurface();
    if(!this.request?.nook)this.maybeRememberBehavior(world);
    this.maybeDrift(world);
    this.maybeConsolidate(world);
    this.celebratingBirthday=this.maybeCelebrateBirthday(world);
    return decision;
  }

  private updateDrives(world:WorldSnapshot,dt:number):void {
    const now=new Date(world.nowMs);
    const reaction=ambientReaction({
      activity:world.userActivity,
      charging:world.charging,
      batteryLevel:world.batteryLevel,
      idleSeconds:world.locked?Math.max(world.idleSeconds,300):world.idleSeconds,
      foregroundApp:world.foregroundApp,
      hourOfDay:now.getHours()
    });
    const weather=weatherEffect(weatherFor(now));
    const seasonalEvent=eventFor(now);
    const moodShift=reaction.moodShift+weather.moodShift*.5+(seasonalEvent?.moodBonus??0)*.4+(this.celebratingBirthday?.15:0);
    const energyShift=reaction.energyShift+weather.energyShift*.4+(seasonalEvent?.energyBonus??0)*.3+(this.celebratingBirthday?.06:0);
    this.state.affect.valence=clamp(this.state.affect.valence+moodShift*dt*.02,-1,1);
    this.state.drives.fatigue=clamp(this.state.drives.fatigue-energyShift*dt*.001);
    if(seasonalEvent)this.state.drives.play=clamp(this.state.drives.play+(seasonalEvent.energyBonus??.0)*dt*.0008);
    const d=this.state.drives,p=this.state.personality,b=this.state.behavior;
    d.fatigue = clamp(d.fatigue + dt*(.00045 + p.energy*.0003) - (b==="sleep"?dt*.0085:0));
    const {body,behaviorTargetId}=this.state;
    const meal=b==="eat"?"food":b==="drink"?"water":null;
    const contact=meal&&!body.held&&body.grounded&&world.objects.some(o=>
      o.id===behaviorTargetId&&o.kind==="bowl"&&o.contents===meal&&
      Math.abs(o.position.x-body.position.x)<=24*(world.petScale??1)+7&&
      Math.abs(o.position.y-body.position.y)<=20);
    // Only active play time advances the needs. They plateau at a gentle
    // request, even if there is no bowl. Keep older saves above that cap
    // intact, so they can still choose and finish a meal.
    const need=(v:number,rate:number,relief:number)=>
      clamp(Math.min(Math.max(v,.68),v+dt*rate)-dt*relief);
    d.hunger=need(d.hunger,.00022*(.7+.6*p.foodDrive),b==="eat"&&contact?.061:0);
    d.thirst=need(d.thirst,.0003,b==="drink"&&contact?.056:0);
    d.play = clamp(d.play + dt*.00055*(.5+p.playfulness) - (["chase_cursor","play_toy","play_pet","zoomies","pounce","scratch"].includes(b)?dt*.005:0));
    d.social = clamp(d.social + dt*.00035*(.5+p.sociability) - (["seek_user","play_pet","greet_pet","follow_pet"].includes(b)?dt*.0035:0));
    d.curiosity = clamp(d.curiosity + dt*.00042*(.5+p.curiosity) - (["investigate","walk","perch"].includes(b)?dt*.0025:0));
    const surfaceComfort = world.currentSurface?.comfort ?? .25;
    d.comfort = clamp(lerp(d.comfort,surfaceComfort,b==="sleep"?dt*.02:dt*.003));
  }

  private updateAffect(world:WorldSnapshot,dt:number):void {
    const a=this.state.affect,d=this.state.drives,b=this.state.behavior;
    const positive = (["play_pet","play_toy","greet_pet","sleep","groom","scratch","eat","drink"].includes(b)? .55: .32) + this.state.bond*.16;
    a.valence = clamp(lerp(a.valence,positive,dt*.07),-1,1);
    const desiredArousal = ["run","zoomies","chase_cursor","pounce"].includes(b)?.86:b==="sleep"?.05:.3+d.play*.18;
    a.arousal = clamp(lerp(a.arousal,desiredArousal,dt*.12));
    const threat = world.userActivity==="fullscreen" && world.cursor.distanceToPet<80 && world.cursor.speed>1400 ? .5:0;
    a.stress = clamp(lerp(a.stress,threat,dt*.18));
  }

  receivePetting(world:WorldSnapshot,intensity=.5):void {
    const amount=clamp(intensity);
    const {body,behavior,species,affect}=this.state;
    // Pause a casual patrol to acknowledge a stroke. Leave naps, meals,
    // play sessions and other active care requests alone.
    if(amount>0&&species==="cat"&&body.grounded&&!body.held&&affect.stress<.4&&
      (!this.request||this.request.decision.behavior==="sit")&&
      ["walk","idle","sit","perch","greet_pet"].includes(behavior)){
      const another=world.nowMs-(this.state.lastPettingMs??-Infinity)<1600;
      if(another){
        const active=this.state.kneadingSinceMs;
        if(active===undefined||world.nowMs-active>=2100)this.state.kneadingSinceMs=world.nowMs;
      }
      this.invite("sit",world.nowMs,another?2300:1550);
      this.state.lastPettingMs=world.nowMs;
      this.state.strokeSeenMs=world.nowMs;
    }
    this.state.bond=clamp(this.state.bond+amount*.012);
    this.state.drives.social=clamp(this.state.drives.social-amount*.08);
    this.state.affect.valence=clamp(this.state.affect.valence+amount*.12,-1,1);
    this.state.lastInteractionMs=world.nowMs;
    this.remember({kind:"petting",atMs:world.nowMs,valence:.85,salience:.7*amount,note:"The user gave affectionate attention",...(world.currentSurface?{surfaceId:world.currentSurface.id}:{}),...(world.foregroundApp?{app:world.foregroundApp}:{})});
  }

  /** Shy pets dislike being suddenly grabbed; bold, playful ones shrug it off. */
  receivePickup(world:WorldSnapshot):void{
    const p=this.state.personality;
    if(p.boldness<.35){
      this.state.affect.stress=clamp(this.state.affect.stress+.18);
      this.remember({kind:"fright",atMs:world.nowMs,valence:-.35,salience:.4,note:"Was grabbed without warning"});
    }else if(p.playfulness>.7){
      this.state.affect.arousal=clamp(this.state.affect.arousal+.12);
    }
    this.state.lastInteractionMs=world.nowMs;
  }

  /** Personality decides whether a call is worth answering. Returns false when ignored. */
  lastGreetingReply:"learned"|"wave"|"blink"|"busy"|null=null;
  get greetingToLearn():"wave"|"blink"{
    const p=this.state.personality;
    return p.playfulness>=.7&&p.boldness>=.4&&p.patience<.76?"wave":"blink";
  }
  canAnswerGreeting(now:number,walkingAllowed=false):boolean{
    const {body,behavior,affect}=this.state;
    return this.allowsPlayInvite(now)&&body.grounded&&!body.held&&Math.abs(body.velocity.x)<(walkingAllowed?112:12)&&
      affect.stress<.4&&["idle","sit","walk","perch"].includes(behavior);
  }
  teachGreeting(now:number):boolean{
    if(this.state.species!=="cat"||this.state.learnedGreeting)return false;
    if(!this.canAnswerGreeting(now)){this.lastGreetingReply="busy";return false;}
    this.state.learnedGreeting=this.greetingToLearn;
    this.showGreeting(now);
    this.lastGreetingReply="learned";
    return true;
  }
  answerGreeting(now:number):boolean{
    const greeting=this.state.learnedGreeting;
    if(!greeting)return false;
    if(!this.canAnswerGreeting(now,true)){this.lastGreetingReply="busy";return false;}
    this.showGreeting(now);
    this.lastGreetingReply=greeting;
    return true;
  }
  clearGreeting(){
    delete this.state.greetingSinceMs;
    if(this.request?.decision.reason==="answering with a learned greeting")this.request=null;
  }
  private showGreeting(now:number){
    const s=this.state;
    s.greetingSinceMs=now;
    s.behavior="sit";s.behaviorSinceMs=now;s.behaviorTargetId=null;
    s.body.target=null;s.body.velocity.x=0;
    this.request={decision:{behavior:"sit",reason:"answering with a learned greeting",score:1,allScores:[]},until:now+1450};
  }

  respondToCall(world:WorldSnapshot,target:{x:number;y:number}):boolean{
    const p=this.state.personality;
    const willingness=clamp(p.affection*.35+this.state.bond*.35+(1-p.independence)*.3);
    if(this.rng.next()>willingness+.15){
      this.state.boredom=clamp(this.state.boredom+.02);
      return false;
    }
    this.invite("seek_user",world.nowMs,5000,undefined,target);
    this.state.body.target={...target};
    this.state.behavior="seek_user";
    this.state.behaviorSinceMs=world.nowMs;
    this.state.lastInteractionMs=world.nowMs;
    return true;
  }

  wakeUp(world:WorldSnapshot):void{
    if(!this.napping)return;
    this.clearNook("interrupted",false);
    this.invite("stretch",world.nowMs,2000);
    this.state.behavior="stretch";
    this.state.behaviorSinceMs=world.nowMs;
    this.state.affect.arousal=clamp(this.state.affect.arousal+.3);
    this.state.drives.fatigue=clamp(this.state.drives.fatigue-.15);
    this.remember({kind:"discovery",atMs:world.nowMs,valence:.1,salience:.25,note:"Was gently woken"});
  }

  brush(world:WorldSnapshot):void{
    this.state.affect.valence=clamp(this.state.affect.valence+.14,-1,1);
    this.state.affect.stress=clamp(this.state.affect.stress-.22);
    this.state.drives.comfort=clamp(this.state.drives.comfort+.12);
    this.state.bond=clamp(this.state.bond+.008);
    this.state.lastInteractionMs=world.nowMs;
    this.remember({kind:"petting",atMs:world.nowMs,valence:.75,salience:.5,note:"Enjoyed a gentle brushing",...(world.currentSurface?{surfaceId:world.currentSurface.id}:{})});
  }

  frighten(nowMs:number, note="sudden movement"):void {
    this.state.affect.stress=clamp(this.state.affect.stress+.35);
    this.state.affect.arousal=clamp(this.state.affect.arousal+.25);
    this.remember({kind:"fright",atMs:nowMs,valence:-.6,salience:.7,note});
  }

  startleReaction(nowMs:number, note="startled"):void {
    this.frighten(nowMs,note);
    if(!["sleep","eat","drink"].includes(this.state.behavior)){
      this.state.behavior="startle";
      this.state.behaviorSinceMs=nowMs;
      this.state.behaviorTargetId=null;
      this.state.body.target=null;
    }
  }

  rememberSocial(otherId:string, world:WorldSnapshot, valence=.5):void {
    this.memory.adjustRelationship(otherId,valence*.018);
    this.remember({kind:"social",subjectId:otherId,atMs:world.nowMs,valence,salience:.4,note:"Social encounter with another pet"});
  }

  noteEncounter(otherId:string, kind:SocialEncounterKind, nowMs:number):void {
    this.memory.noteEncounter(otherId,kind);
    this.remember({kind:"social",subjectId:otherId,atMs:nowMs,valence:kind==="fight"?-.15:.55,salience:.4,note:`${kind} with another pet`});
  }

  private updateCognition(world:WorldSnapshot,dt:number):void {
    const s=this.state;
    // Boredom builds when doing low-stimulation behaviors for too long
    const stimulating=["chase_cursor","pounce","zoomies","play_toy","play_pet","investigate","run"];
    if(stimulating.includes(s.behavior)){
      s.boredom=clamp(s.boredom-dt*.004);
      s.frustration=clamp(s.frustration-dt*.002);
    } else if(["idle","sit"].includes(s.behavior)){
      s.boredom=clamp(s.boredom+dt*.0006);
    } else {
      s.boredom=clamp(s.boredom+dt*.00015);
    }
    // Frustration builds when drives are high but behavior doesn't address them
    const unmet=Math.max(0,s.drives.hunger-.7)+Math.max(0,s.drives.thirst-.7)+Math.max(0,s.drives.play-.8);
    if(unmet>0&&!["eat","drink","play_toy","chase_cursor"].includes(s.behavior))s.frustration=clamp(s.frustration+dt*unmet*.002);
    else s.frustration=clamp(s.frustration-dt*.0015);
    // Novelty spikes when a new window appears or surface changes
    if(world.secondsSinceNewWindow<4)s.novelty=clamp(s.novelty+dt*.08);
    else s.novelty=clamp(s.novelty-dt*.002);
    // Habit strength grows with repeated same-behavior-on-same-surface patterns
    if(world.currentSurface&&world.currentSurface.id===s.favoriteSurfaceId&&["sleep","sit","groom"].includes(s.behavior))s.habitStrength=clamp(s.habitStrength+dt*.0004);
    else s.habitStrength=clamp(s.habitStrength-dt*.0001);
  }

  private maybeRememberBehavior(world:WorldSnapshot):void {
    if (this.lastRememberedBehavior===this.state.behavior) return;
    this.lastRememberedBehavior=this.state.behavior;
    if (this.state.behavior==="sleep" && world.currentSurface) this.remember({kind:"sleep",atMs:world.nowMs,valence:.5,salience:.35,surfaceId:world.currentSurface.id,note:"Settled down to sleep"});
    if (this.state.behavior==="investigate" && world.currentSurface) this.remember({kind:"discovery",atMs:world.nowMs,valence:.25,salience:.3,surfaceId:world.currentSurface.id,note:"Investigated a desktop surface"});
  }

  private lastDriftAt=0;
  private birthdayYear="";
  /** Once per adoption anniversary: a diary celebration and an all-day mood boost. */
  private maybeCelebrateBirthday(world:WorldSnapshot):boolean{
    if(!isAdoptionAnniversary(this.state,world.nowMs))return false;
    const year=String(new Date(world.nowMs).getFullYear());
    if(this.birthdayYear===year)return true;
    this.birthdayYear=year;
    this.diary.record({petId:this.state.id,atMs:world.nowMs,kind:"milestone",title:`🎂 ${this.state.name}'s adoption day!`,detail:"Another year of living on your desktop together."});
    this.remember({kind:"discovery",atMs:world.nowMs,valence:.9,salience:.85,note:"It's our adoption day!"});
    return true;
  }
  /** Personality slowly drifts toward how the pet actually lives: petted pets warm up, startled pets grow cautious. */
  private maybeDrift(world:WorldSnapshot):void{
    if(this.lastDriftAt===0)this.lastDriftAt=world.nowMs;
    if(world.nowMs-this.lastDriftAt<3_600_000)return;
    this.lastDriftAt=world.nowMs;
    const p=this.state.personality;
    const window_=3_600_000*6;
    const pettings=this.memory.countKind("petting",window_,world.nowMs);
    const frights=this.memory.countKind("fright",window_,world.nowMs);
    const plays=this.memory.countKind("play",window_,world.nowMs);
    const step=(n:number)=>Math.min(.02,n*.002);
    const drift:(key:keyof Personality,d:number)=>void=(key,d)=>{
      p[key]=clamp(p[key]+d,.05,.95);
    };
    if(pettings>6){drift("affection",step(pettings));drift("boldness",step(pettings)*.5);}
    if(frights>2){drift("boldness",-step(frights));drift("curiosity",-step(frights)*.4);}
    if(plays>8)drift("playfulness",step(plays));
  }

  private lastConsolidateAt=0;
  /** While asleep the pet files away the day: sleeping spots become trusted, weak memories fade. */
  private maybeConsolidate(world:WorldSnapshot):void{
    if(this.state.behavior!=="sleep")return;
    if(world.nowMs-this.lastConsolidateAt<8_000)return;
    this.lastConsolidateAt=world.nowMs;
    if(world.currentSurface)this.memory.reinforceSurface(world.currentSurface.id,.015);
    this.memory.consolidate();
  }

  private remember(input:Omit<EpisodicMemory,"id">):void { this.memory.remember({id:`${this.state.id}:${input.atMs}:${this.rng.next().toString(36).slice(2,7)}`,...input}); }
  get routineState():string|null{return this.routines.active}
  save():PetSave {
    const {strokeSeenMs:_stroke,lastBatMs:_,toyAnticipationMs:__,furnitureSeenMs:___,greetingSinceMs:____,nookPhase:_____,nookSinceMs:______,...persistent}=this.state;
    return {version:1,state:structuredClone(persistent),...this.memory.serialize()};
  }
  exportExtras():{diary:ReturnType<PetDiary["serialize"]>;routines:ReturnType<Pet["saveRoutines"]>}{return{diary:this.diary.serialize(),routines:this.saveRoutines()};}
  restoreExtras(extras:{diary?:unknown;routines?:unknown}):void{
    if(extras.diary&&typeof extras.diary==="object")this.diary.restore(extras.diary as Parameters<PetDiary["restore"]>[0]);
    if(extras.routines&&typeof extras.routines==="object")this.restoreRoutines(extras.routines as Parameters<Pet["restoreRoutines"]>[0]);
  }
  saveRoutines(){return this.routines.serialize()}
  restoreRoutines(data:{activeRoutineId?:string|null;lastCompleted?:Record<string,number>}){this.routines.restore(data)}
}

function hashString(text:string):number { let h=2166136261; for(const c of text){h^=c.charCodeAt(0);h=Math.imul(h,16777619);} return h>>>0; }

/** True on the yearly anniversary of the pet's adoption day (not the day they moved in). */
export function isAdoptionAnniversary(state:PetState,nowMs:number):boolean{
  if(typeof state.adoptedAtMs!=="number")return false;
  const adopted=new Date(state.adoptedAtMs);
  const now=new Date(nowMs);
  return adopted.getMonth()===now.getMonth()&&adopted.getDate()===now.getDate()&&adopted.getFullYear()<now.getFullYear();
}

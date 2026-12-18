import type { PetOSSettings, PetRecord, Rect, WorldObject } from "./types.js";

export interface PersistedAppState { version:1; saveSequence?:number; preferLocalImport?:true; areas?:Rect[]; roomAreas?:Rect[]; viewport?:{width:number;height:number}; pets:PetRecord[]; objects:WorldObject[]; settings:PetOSSettings; }
export const DEFAULT_SETTINGS:PetOSSettings={welcomeSeen:false,scene:"room",petSize:3,weather:"rainy",enabled:true,interactionMode:false,debug:false,reducedMotion:false,privacyLevel:0,maxFps:30,desktopMode:"room",windowLedges:false,followPointer:false,sound:true,soundVolume:.7,quietHours:false,cortexProvider:"off",cortexApiKey:"",cortexModel:"",autostart:false,focusMode:false,focusWorkMinutes:25,focusBreakMinutes:5,updateManifestUrl:""};
export const APP_VERSION="0.3.0";

/** Pure update-manifest comparison so it is unit-testable without network. */
export function isUpdateAvailable(currentVersion:string,manifest:unknown):{available:boolean;latest:string;notes:string}{
  const m=(manifest??{}) as {version?:unknown;notes?:unknown};
  if(typeof m.version!=="string"||!/^\d+\.\d+\.\d+/.test(m.version))return{available:false,latest:"",notes:"manifest missing a semver 'version'"};
  const pa=currentVersion.split(".").map(Number),pb=m.version.split(".").map(Number);
  let newer=false;
  for(let i=0;i<3;i++){const a=pa[i]??0,b=pb[i]??0;if(b>a){newer=true;break;}if(a>b)break;}
  return{available:newer,latest:m.version,notes:typeof m.notes==="string"?m.notes:""};
}

const CURRENT_VERSION = 1;

interface LegacyState {
  areas?:Rect[];
  roomAreas?:Rect[];
  viewport?:{width:number;height:number};
  version?: number;
  saveSequence?:number;
  preferLocalImport?:true;
  pets?: unknown[];
  objects?: unknown[];
  settings?: Partial<PetOSSettings>;
}

function migrateSettings(raw: Partial<PetOSSettings> | undefined): PetOSSettings {
  return {
    welcomeSeen:raw?.welcomeSeen!==false,
    ...(typeof raw?.selectedPetId==="string"&&raw.selectedPetId.length>0&&raw.selectedPetId.length<200?{selectedPetId:raw.selectedPetId}:{}),
    petSize:raw?.petSize===1||raw?.petSize===3?raw.petSize:2,
    enabled: raw?.enabled ?? true,
    interactionMode: raw?.interactionMode ?? false,
    debug: raw?.debug ?? false,
    reducedMotion: raw?.reducedMotion ?? false,
    privacyLevel: 0,
    desktopMode:raw?.desktopMode==="overlay"?"overlay":"room",
    windowLedges:raw?.windowLedges===true,
    followPointer:raw?.followPointer===true,
    maxFps: raw?.maxFps===60?60:30,
    sound: raw?.sound ?? true,
    soundVolume: typeof raw?.soundVolume === "number" ? Math.max(0, Math.min(1, raw.soundVolume)) : .7,
    quietHours: raw?.quietHours ?? false,
    cortexProvider: ["ollama","openai","openrouter","gemini","anthropic"].includes(raw?.cortexProvider as string) ? raw!.cortexProvider as PetOSSettings["cortexProvider"] : "off",
    cortexApiKey: typeof raw?.cortexApiKey === "string" ? raw.cortexApiKey : "",
    cortexModel: typeof raw?.cortexModel === "string" ? raw.cortexModel : "",
    autostart: raw?.autostart ?? false,
    focusMode: raw?.focusMode ?? false,
    ...(raw?.focusMode&&Number.isFinite(raw.focusStartedAt)?{focusStartedAt:raw.focusStartedAt!}:{}),
    ...(raw?.focusMode&&Number.isFinite(raw.focusPausedAt)?{focusPausedAt:raw.focusPausedAt!}:{}),
    scene:raw?.scene==="sunset"||raw?.scene==="moonlight"||raw?.scene==="room"?raw.scene:"rooftop",
    weather:raw?.weather==="clear"||raw?.weather==="snowy"?raw.weather:"rainy",
    focusWorkMinutes: Number.isFinite(raw?.focusWorkMinutes) ? Math.max(1, Math.min(120, raw!.focusWorkMinutes!)) : 25,
    focusBreakMinutes: Number.isFinite(raw?.focusBreakMinutes) ? Math.max(1, Math.min(60, raw!.focusBreakMinutes!)) : 5,
    updateManifestUrl: typeof raw?.updateManifestUrl === "string" ? raw.updateManifestUrl : ""
  };
}

function validBackupPet(entry:unknown):boolean{
  const rec=entry as Partial<PetRecord>|null;
  const save=rec?.save,p=save?.state,a=rec?.appearance;
  return !!p&&!!a&&typeof p.id==="string"&&!!p.id&&typeof p.name==="string"&&
    ["cat","dog","rabbit","bird"].includes(p.species)&&
    !!p.drives&&!!p.affect&&!!p.personality&&
    [p.body?.position?.x,p.body?.position?.y,p.body?.velocity?.x,p.body?.velocity?.y,a.scale].every(Number.isFinite)&&
    a.scale>0&&[a.coat,a.eye,a.accent].every(v=>typeof v==="string")&&
    Array.isArray(save.memories)&&save.memories.every(m=>Number.isFinite(m?.atMs));
}

function validBackupObject(entry:unknown):boolean{
  const o=entry as Partial<WorldObject>|null;
  return !!o&&typeof o.id==="string"&&!!o.id&&
    ["bed","ball","box","bowl","scratcher","toy","plant","perch","tunnel"].includes(o.kind??"")&&
    Number.isFinite(o.position?.x)&&Number.isFinite(o.position?.y)&&Number.isFinite(o.radius)&&o.radius!>0;
}

export type WorldLoad =
  | {kind:"empty"}
  | {kind:"ready";state:PersistedAppState;recovered:boolean}
  | {kind:"blocked";reason:"future"|"damaged"|"unavailable"};

function backupShape(value:unknown):LegacyState|null{
  if(!value||typeof value!=="object")return null;
  const file=value as LegacyState;
  if(![0,1].includes(file.version??0)||!Array.isArray(file.pets)||!file.pets.every(validBackupPet)||
     !Array.isArray(file.objects)||!file.objects.every(validBackupObject))return null;
  if(file.settings!==undefined&&(!file.settings||typeof file.settings!=="object"||Array.isArray(file.settings)))return null;
  const ids=(file.pets as PetRecord[]).map(rec=>rec.save.state.id);
  const objects=(file.objects as WorldObject[]).map(o=>o.id);
  return new Set(ids).size===ids.length&&new Set(objects).size===objects.length?file:null;
}
function validViewport(value:LegacyState["viewport"]):value is NonNullable<LegacyState["viewport"]>{
  return !!value&&Number.isFinite(value.width)&&value.width>0&&Number.isFinite(value.height)&&value.height>0;
}
function validAreas(value:LegacyState["areas"]):value is Rect[]{
  return Array.isArray(value)&&value.length>0&&value.every(a=>
    a&&[a.x,a.y,a.width,a.height].every(Number.isFinite)&&a.width>0&&a.height>0);
}
export const validSaveSequence=(value:unknown):value is number=>typeof value==="number"&&Number.isSafeInteger(value)&&value>=0;
export function chooseStartupWorld(local:PersistedAppState|null,native:PersistedAppState|null,legacyReset=false){
  const sequence=Math.max(local?.saveSequence??0,native?.saveSequence??0);
  if(local?.preferLocalImport)return {state:local,sequence};
  if(legacyReset)return {state:null,sequence};
  return {state:(native?.saveSequence??0)>(local?.saveSequence??0)?native:local??native,sequence};
}

export function normalizeWorld(value:unknown):PersistedAppState|null{
  const parsed=backupShape(value);
  if(!parsed)return null;
  return {
    version:CURRENT_VERSION,
    ...(validSaveSequence(parsed.saveSequence)?{saveSequence:parsed.saveSequence}:{}),
    ...(parsed.preferLocalImport===true?{preferLocalImport:true as const}:{}),
    ...(validAreas(parsed.areas)?{areas:parsed.areas}:{}),
    ...(validAreas(parsed.roomAreas)?{roomAreas:parsed.roomAreas}:{}),
    ...(validViewport(parsed.viewport)?{viewport:parsed.viewport}:{}),
    pets:parsed.pets as PetRecord[],
    objects:parsed.objects as WorldObject[],
    settings:migrateSettings(parsed.settings)
  };
}

interface ResetReceipt { slot:"a"|"b";token:string;at:number;sequence:number; }
type ResetPreview={kind:"ready";world:PersistedAppState;portable:string;at:number}|{kind:"none"|"unavailable"};
function validResetReceipt(value:unknown):value is ResetReceipt{
  if(!value||typeof value!=="object")return false;
  const r=value as Partial<ResetReceipt>;
  return (r.slot==="a"||r.slot==="b")&&typeof r.token==="string"&&/^[a-f0-9-]{36}$/.test(r.token)&&
    validSaveSequence(r.at)&&r.at>0&&r.at<8.64e15&&validSaveSequence(r.sequence)&&r.sequence>0;
}
function primaryReceipt(value:string|null): ResetReceipt|null {
  if(!value)return null;
  try{
    const data=JSON.parse(value);
    return validResetReceipt(data?.resetReceipt)&&normalizeWorld(data)&&
      validSaveSequence(data.saveSequence)&&data.saveSequence>=data.resetReceipt.sequence?data.resetReceipt:null;
  }catch{return null;}
}

export class BrowserPersistence {
  private saves = 0;
  private inspected=false;
  private blocked=false;
  private needsRescue:string|null=null;

  constructor(private readonly key = "petos:state:v1", private readonly backupKey = "petos:state:v1:backup") {}

  inspect():WorldLoad{
    this.inspected=true;
    this.needsRescue=null;
    let found=false;
    const block=(reason:"future"|"damaged"|"unavailable"):WorldLoad=>{
      this.blocked=true;return {kind:"blocked",reason};
    };
    // A newer primary save is never replaced by our older backup.
    for(const [index,key] of [this.key,this.backupKey].entries()){
      let raw:string|null;
      try{raw=localStorage.getItem(key);}
      catch{return block("unavailable");}
      if(raw==null)continue;
      found=true;
      let parsed:unknown;
      try{parsed=JSON.parse(raw);}catch{}
      if(parsed&&typeof parsed==="object"){
        const {version}=parsed as LegacyState;
        if(typeof version==="number"&&version>CURRENT_VERSION)return block("future");
      }
      const state=normalizeWorld(parsed);
      if(state){
        this.blocked=false;
        return {kind:"ready",state,recovered:index!==0};
      }
      if(index===0)this.needsRescue=raw;
    }
    if(found)return block("damaged");
    this.blocked=false;
    return {kind:"empty"};
  }

  load(): PersistedAppState | null {
    const result=this.inspect();
    return result.kind==="ready"?result.state:null;
  }

  preserveRecovery():boolean{
    if(this.needsRescue===null)return true;
    try{
      const rescueKey=this.key+":recovery";
      if(localStorage.getItem(rescueKey)==null)localStorage.setItem(rescueKey,this.needsRescue);
      this.needsRescue=null;
      return true;
    }catch{return false;}
  }

  save(state:PersistedAppState):boolean {
    if(!this.inspected)this.inspect();
    if(this.blocked||!this.preserveRecovery())return false;
    let json:string;
    try{
      const receipt=primaryReceipt(localStorage.getItem(this.key));
      json=JSON.stringify({...state,version:CURRENT_VERSION,...(receipt?{resetReceipt:receipt}:{})});
      localStorage.setItem(this.key,json);
    }catch{return false;}
    this.saves++;
    try{
      if(this.saves%5===0||localStorage.getItem(this.backupKey)==null)localStorage.setItem(this.backupKey,json);
    }catch{/* no spare space for a redundant copy */}
    return true;
  }

  clear(): void {
    if(!this.inspected)this.inspect();
    if(this.blocked)return;
    try {
      localStorage.removeItem(this.key);
      localStorage.removeItem(this.backupKey);
    } catch { /* ignore */ }
  }

  private resetSlot(slot:ResetReceipt["slot"]){return this.key+":reset-snapshot-"+slot;}
  private get resetPointer(){return this.key+":reset-confirmed";}
  private publishedReceipt():ResetReceipt|null{
    const raw=localStorage.getItem(this.resetPointer);
    if(raw===null)return null;
    const receipt:unknown=JSON.parse(raw);
    if(!validResetReceipt(receipt))throw Error("Unverified reset receipt");
    return receipt;
  }
  readBeforeReset():ResetPreview {
    try{
      // The primary witness survives a blocked pointer write. An orphan slot
      // without either witness cannot be mistaken for a completed reset.
      const receipt=primaryReceipt(localStorage.getItem(this.key))??this.publishedReceipt();
      if(!receipt)return {kind:"none"};
      const envelope=JSON.parse(localStorage.getItem(this.resetSlot(receipt.slot))??"null");
      if(!validResetReceipt(envelope?.receipt)||envelope.receipt.token!==receipt.token||
        envelope.receipt.slot!==receipt.slot||envelope.receipt.sequence!==receipt.sequence||
        envelope.receipt.at!==receipt.at||typeof envelope.portable!=="string")return {kind:"unavailable"};
      const world=normalizeWorld(JSON.parse(envelope.portable));
      const portable=exportPortableWorld(world);
      return world&&portable?{kind:"ready",world,portable,at:receipt.at}:{kind:"unavailable"};
    }catch{return {kind:"unavailable"};}
  }
  stageReset(starter:PersistedAppState,sessionSequence:number,native:PersistedAppState|null=null):boolean{
    let before:string|null;
    try{before=localStorage.getItem(this.key);}catch{return false;}
    const next=normalizeWorld(starter),existing=this.inspect();
    if(!next||existing.kind==="blocked"||!validSaveSequence(sessionSequence)||!this.preserveRecovery())return false;
    const prior=chooseStartupWorld(existing.kind==="ready"?existing.state:null,native);
    const floor=Math.max(prior.sequence,sessionSequence);
    if(!validSaveSequence(floor+2))return false;
    let receipt:ResetReceipt|null=null;
    try{
      if(prior.state){
        const active=primaryReceipt(before)??this.publishedReceipt();
        // Keep the confirmed slot untouched. A denied primary write leaves
        // this staged slot unpublished, not the previous reset's replacement.
        const portable=exportPortableWorld(prior.state);
        if(!portable)return false;
        receipt={slot:active?.slot==="a"?"b":"a",token:crypto.randomUUID(),at:Date.now(),sequence:floor+1};
        const key=this.resetSlot(receipt.slot),entry=JSON.stringify({receipt,portable});
        localStorage.setItem(key,entry);
        if(localStorage.getItem(key)!==entry)return false;
      }
      if(localStorage.getItem(this.key)!==before)return false;
      localStorage.setItem(this.key,JSON.stringify({...next,saveSequence:floor+1,preferLocalImport:true,...(receipt?{resetReceipt:receipt}:{})}));
    }catch{return false;}
    // A denied publication must not make a successful primary replacement
    // look like a failed reset, or cause reload to erase its verified witness.
    if(receipt)try{localStorage.setItem(this.resetPointer,JSON.stringify(receipt));}catch{}
    return true;
  }

  export(): string {return exportPortableWorld(this.load())??"null";}

  static readBackup(json:string):LegacyState|null{
    try{return backupShape(JSON.parse(json));}catch{return null;}
  }

  import(json: string,sessionSequence=0): boolean {
    const candidate=BrowserPersistence.readBackup(json),existing=this.inspect();
    if(!candidate||existing.kind==="blocked"||!this.preserveRecovery())return false;
    // Machine-specific consent and credentials belong to the destination.
    const {cortexApiKey,cortexProvider,cortexModel,privacyLevel,autostart,updateManifestUrl,windowLedges,followPointer,desktopMode}=
      (existing.kind==="ready"?existing.state.settings:DEFAULT_SETTINGS);
    const settings={...migrateSettings(candidate.settings),welcomeSeen:true,cortexApiKey,cortexProvider,cortexModel,privacyLevel,autostart,updateManifestUrl,windowLedges,followPointer,desktopMode};
    try {
      const before=localStorage.getItem(this.key);
      if(before&&existing.kind==="ready"&&!existing.recovered)try{localStorage.setItem(this.backupKey,before);}catch{/* storage may be full */}
      const {saveSequence:_otherSequence,preferLocalImport:_otherPreference,...portable}=candidate;
      const floor=Math.max(existing.kind==="ready"?(existing.state.saveSequence??0):0,validSaveSequence(sessionSequence)?sessionSequence:0);
      if(!validSaveSequence(floor+1))return false;
      const receipt=primaryReceipt(before);
      localStorage.setItem(this.key, JSON.stringify({...portable,settings,saveSequence:floor,preferLocalImport:true,...(receipt?{resetReceipt:receipt}:{})}));
      return true;
    } catch {
      return false;
    }
  }
}

const fields=(value:unknown,keys:string[]):Record<string,unknown>=>{
  const obj=value&&typeof value==="object"?value as Record<string,unknown>:{};
  return Object.fromEntries(keys.filter(k=>Object.hasOwn(obj,k)).map(k=>[k,obj[k]]));
};

export function exportPortableWorld(value:unknown):string|null{
  const world=normalizeWorld(value);
  if(!world)return null;
  const bounds=(world.roomAreas??world.areas)?.[0],viewport=world.viewport??bounds;
  const ids=new Set([...world.pets.map(r=>r.save.state.id),...world.objects.map(o=>o.id)]);
  const point=(p:{x:number;y:number})=>({x:p.x-(bounds?.x??0),y:p.y-(bounds?.y??0)});
  const pets=world.pets.map(({save,appearance,diary,routines})=>{
    const state=save.state,body=state.body,sheet=appearance.sheet;
    const look=fields(appearance,["art","coat","accent","eye","scale","markings","ears","build","tail","charm"]);
    const clip=(a:unknown)=>fields(a,["row","frames","fps"]);
    if(sheet&&typeof sheet.src==="string"&&/^(?:sheets\/[a-z0-9._-]+\.png|data:image\/(?:png|jpeg|webp);base64,[a-zA-Z0-9+/=]+)$/.test(sheet.src))
      look.sheet={...fields(sheet,["src","frameWidth","frameHeight","fps"]),default:clip(sheet.default),
        animations:Object.fromEntries(Object.entries(sheet.animations??{}).map(([name,a])=>[name,clip(a)]))};
    const journal=diary as {entries?:unknown[];unlocked?:unknown[];stats?:unknown}|undefined;
    const prefs=(v:unknown)=>Object.fromEntries(Object.entries(v&&typeof v==="object"?v:{}).filter(([id,x])=>ids.has(id)&&typeof x==="number"&&Number.isFinite(x)));
    return {save:{version:1,state:{
      ...fields(state,["id","name","species","behavior","behaviorSinceMs","ageSeconds","bond","lastInteractionMs","adoptedAtMs",
        "frustration","boredom","novelty","habitStrength"]),
      ...(state.learnedGreeting==="wave"||state.learnedGreeting==="blink"?{learnedGreeting:state.learnedGreeting}:{}),
      behaviorTargetId:ids.has(state.behaviorTargetId??"")?state.behaviorTargetId:null,
      dailyMoment:fields(state.dailyMoment,["day","kind"]),
      personality:fields(state.personality,["energy","curiosity","boldness","sociability","affection","patience","playfulness","independence","foodDrive"]),
      drives:fields(state.drives,["fatigue","hunger","thirst","play","social","curiosity","comfort"]),
      affect:fields(state.affect,["valence","arousal","stress"]),
      body:{position:point(body.position),velocity:{x:0,y:0},facing:body.facing,grounded:body.grounded,held:false,surfaceId:null,target:null},favoriteSurfaceId:null},
      memories:save.memories.map(event=>({...fields(event,["id","atMs","kind","valence","salience","note"]),
        ...(ids.has(event.subjectId??"")?{subjectId:event.subjectId}:{})})),
      appPreferences:{},surfacePreferences:{},toyPreferences:prefs(save.toyPreferences),objectPreferences:prefs(save.objectPreferences),
      relationships:Object.fromEntries(Object.entries(save.relationships??{}).filter(([id])=>ids.has(id)).map(([id,entry])=>
        [id,typeof entry==="number"?entry:fields(entry,["familiarity","trust","affection","irritation","rivalry"])]))},
      appearance:look,
      ...(journal&&typeof journal==="object"?{diary:{
        entries:Array.isArray(journal.entries)?journal.entries.map(e=>fields(e,["id","petId","atMs","kind","title","detail"])):[],
        unlocked:Array.isArray(journal.unlocked)?journal.unlocked.filter(id=>typeof id==="string"):[],
        stats:{...fields(journal.stats,["sleepMs","playSessions","meals"]),surfacesSeen:[]}}}:{}),
      ...(routines?{routines:fields(routines,["activeRoutineId","lastCompleted"])}:{})};
  });
  const output={version:1,...(viewport?{viewport:{width:viewport.width,height:viewport.height}}:{}),pets,
    objects:world.objects.map(o=>({...fields(o,["id","kind","radius","comfort","ownerPetId","contents"]),position:point(o.position)})),
    settings:{...fields(world.settings,["welcomeSeen","selectedPetId","petSize","scene","weather","enabled","reducedMotion","maxFps","sound",
      "soundVolume","quietHours","focusMode","focusWorkMinutes","focusBreakMinutes"]),cortexApiKey:"",desktopMode:"room"}};
  try{const json=JSON.stringify(output,null,2);return normalizeWorld(JSON.parse(json))?json:null;}catch{return null;}
}

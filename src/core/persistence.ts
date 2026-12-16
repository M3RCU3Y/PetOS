import type { PetOSSettings, PetRecord, Rect, WorldObject } from "./types.js";

export interface PersistedAppState { version:1; areas?:Rect[]; viewport?:{width:number;height:number}; pets:PetRecord[]; objects:WorldObject[]; settings:PetOSSettings; }
export const DEFAULT_SETTINGS:PetOSSettings={scene:"room",petSize:3,weather:"rainy",enabled:true,interactionMode:false,debug:false,reducedMotion:false,privacyLevel:0,maxFps:30,desktopMode:"room",windowLedges:false,followPointer:false,sound:true,soundVolume:.7,quietHours:false,cortexProvider:"off",cortexApiKey:"",cortexModel:"",autostart:false,focusMode:false,focusWorkMinutes:25,focusBreakMinutes:5,updateManifestUrl:""};
export const APP_VERSION="0.2.0";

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
  viewport?:{width:number;height:number};
  version?: number;
  pets?: unknown[];
  objects?: unknown[];
  settings?: Partial<PetOSSettings>;
}

function migrateSettings(raw: Partial<PetOSSettings> | undefined): PetOSSettings {
  return {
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

export class BrowserPersistence {
  private saves = 0;

  constructor(private readonly key = "petos:state:v1", private readonly backupKey = "petos:state:v1:backup") {}

  load(): PersistedAppState | null {
    // Primary first, then the most recent known-good backup if the primary is corrupt.
    for (const storageKey of [this.key, this.backupKey]) {
      try {
        const raw = localStorage.getItem(storageKey);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as LegacyState;
        if (!parsed || typeof parsed !== "object") continue;
        if ((parsed.version ?? 0) > CURRENT_VERSION) return null;
        const state: PersistedAppState = {
          version: CURRENT_VERSION,
          ...(Array.isArray(parsed.areas)&&parsed.areas.length>0&&parsed.areas.every(a=>
            a&&[a.x,a.y,a.width,a.height].every(Number.isFinite)&&a.width>0&&a.height>0
          )?{areas:parsed.areas}:{}),
          ...(parsed.viewport ? {viewport:parsed.viewport} : {}),
          pets: Array.isArray(parsed.pets) ? parsed.pets as PetRecord[] : [],
          objects: Array.isArray(parsed.objects) ? parsed.objects as WorldObject[] : [],
          settings: migrateSettings(parsed.settings)
        };
        if (storageKey === this.backupKey) console.warn("PetOS: primary state was unreadable — restored from backup");
        return state;
      } catch { /* try next source */ }
    }
    return null;
  }

  save(state: PersistedAppState): void {
    const json = JSON.stringify({ ...state, version: CURRENT_VERSION });
    try {
      localStorage.setItem(this.key, json);
      this.saves++;
      if (this.saves % 5 === 0) {
        try { localStorage.setItem(this.backupKey, json); } catch { /* backup is best-effort */ }
      }
    } catch {
      /* persistence is best-effort */
    }
  }

  clear(): void {
    try {
      localStorage.removeItem(this.key);
      localStorage.removeItem(this.backupKey);
    } catch { /* ignore */ }
  }

  export(): string {
    const state = this.load();
    if (!state) return "null";
    // Backups are commonly shared for troubleshooting. Provider credentials are
    // machine-local secrets and must never hitch a ride in an exported file.
    return JSON.stringify({ ...state, settings: { ...state.settings, cortexApiKey: "", autostart:false, windowLedges:false, followPointer:false, desktopMode:"room" } }, null, 2);
  }

  static readBackup(json:string):LegacyState|null{
    try{
      const file=JSON.parse(json) as LegacyState;
      if(!file||![0,1].includes(file.version??0))return null;
      if(!Array.isArray(file.pets)||!file.pets.every(validBackupPet))return null;
      if(!Array.isArray(file.objects)||!file.objects.every(validBackupObject))return null;
      if(file.settings!==undefined&&(!file.settings||typeof file.settings!=="object"||Array.isArray(file.settings)))return null;
      const ids=(file.pets as PetRecord[]).map(rec=>rec.save.state.id);
      if(new Set(ids).size!==ids.length)return null;
      return file;
    }catch{return null;}
  }

  import(json: string): boolean {
    try {
      const candidate=BrowserPersistence.readBackup(json);
      if(!candidate)return false;
      // Machine-specific consent and credentials belong to the destination.
      const {cortexApiKey,cortexProvider,cortexModel,privacyLevel,autostart,updateManifestUrl,windowLedges,followPointer,desktopMode}=this.load()?.settings??DEFAULT_SETTINGS;
      const settings={...migrateSettings(candidate.settings),cortexApiKey,cortexProvider,cortexModel,privacyLevel,autostart,updateManifestUrl,windowLedges,followPointer,desktopMode};
      const before=localStorage.getItem(this.key);
      if(before)try{localStorage.setItem(this.backupKey,before);}catch{/* storage may be full */}
      localStorage.setItem(this.key, JSON.stringify({...candidate,settings}));
      return true;
    } catch {
      return false;
    }
  }
}

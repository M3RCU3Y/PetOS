import type { DailyMoment } from "./moments.js";

export type Species = "cat" | "dog" | "rabbit" | "bird";

export type Behavior =
  | "idle" | "walk" | "run" | "sit" | "sleep" | "groom" | "stretch"
  | "investigate" | "chase_cursor" | "pounce" | "seek_user" | "zoomies"
  | "jump" | "climb" | "perch" | "hide" | "eat" | "drink"
  | "play_toy" | "carry_toy" | "follow_pet" | "play_pet" | "greet_pet" | "scratch"
  | "stalk" | "startle" | "hang" | "peek" | "cuddle" | "play_fight";

export type UserActivity = "idle" | "active" | "typing" | "media" | "gaming" | "fullscreen" | "presentation";
export type SurfaceKind = "taskbar" | "window" | "monitor_floor" | "furniture";
export type ObjectKind = "bed" | "ball" | "box" | "bowl" | "scratcher" | "toy" | "plant" | "perch" | "tunnel";

export interface Vec2 { x: number; y: number; }
export interface Rect { x: number; y: number; width: number; height: number; }

export interface Personality { energy:number;curiosity:number;boldness:number;sociability:number;affection:number;patience:number;playfulness:number;independence:number;foodDrive:number; }
export interface Drives { fatigue:number;hunger:number;thirst:number;play:number;social:number;curiosity:number;comfort:number; }
export interface Affect { valence:number;arousal:number;stress:number; }
export interface BodyState { position:Vec2;velocity:Vec2;facing:-1|1;grounded:boolean;surfaceId:string|null;target:Vec2|null;held:boolean; }
export interface Surface { id:string;kind:SurfaceKind;rect:Rect;walkY:number;title?:string;app?:string;comfort?:number;moving?:boolean;velocity?:Vec2; }
export interface WorldObject { id:string;kind:ObjectKind;position:Vec2;radius:number;comfort?:number;ownerPetId?:string;contents?:"food"|"water"; }
export interface NearbyPet { id:string;species:Species;position:Vec2;behavior:Behavior;distance:number;relationship:number; }
export interface CursorState { position:Vec2;speed:number;distanceToPet:number;buttons:number; }
export interface DesktopWindow { id:string;title:string;app:string;rect:Rect;visible:boolean;foreground:boolean;minimized:boolean; }
export interface MonitorInfo { id:string;rect:Rect;workArea:Rect;primary:boolean;scaleFactor:number; }
export interface WorldSnapshot { petScale?:number;nowMs:number;dtMs:number;userActivity:UserActivity;cursor:CursorState;surfaces:Surface[];objects:WorldObject[];nearbyPets:NearbyPet[];windows:DesktopWindow[];monitors:MonitorInfo[];foregroundApp:string|null;secondsSinceNewWindow:number;currentSurface:Surface|null;interactionMode:boolean;idleSeconds:number;locked:boolean;batteryLevel:number|null;charging:boolean;focusBreak:boolean;focusWork?:boolean; }

export interface DecisionScore { behavior:Behavior;score:number;reason:string;targetId?:string;targetPosition?:Vec2; }
export interface Decision extends DecisionScore { allScores:DecisionScore[]; }
export interface Relationship { familiarity:number;trust:number;affection:number;irritation:number;rivalry:number; }
export type SocialEncounterKind = "greet" | "play" | "fight" | "cuddle" | "share" | "steal";
export interface EpisodicMemory { id:string;atMs:number;kind:"petting"|"play"|"sleep"|"surface"|"social"|"fright"|"discovery";subjectId?:string;surfaceId?:string;app?:string;valence:number;salience:number;note:string; }

export interface PetState {
  id:string;name:string;species:Species;personality:Personality;drives:Drives;affect:Affect;body:BodyState;behavior:Behavior;behaviorSinceMs:number;behaviorTargetId:string|null;ageSeconds:number;bond:number;lastInteractionMs:number;
  lastPettingMs?:number;
  strokeSeenMs?:number;
  kneadingSinceMs?:number;
  lastBatMs?:number;
  toyAnticipationMs?:number;
  furnitureSeenMs?:number;
  learnedGreeting?:"wave"|"blink";
  greetingSinceMs?:number;
  nookPhase?:"approach"|"sniff"|"settle"|"rest";
  nookSinceMs?:number;
  dailyMoment?:DailyMoment;
  /** When the pet moved in — anniversaries are celebrated. */
  adoptedAtMs:number;
  frustration:number;boredom:number;novelty:number;habitStrength:number;favoriteSurfaceId:string|null;
}

export interface PetSave {
  version:1;state:PetState;memories:EpisodicMemory[];surfacePreferences:Record<string,number>;appPreferences:Record<string,number>;toyPreferences?:Record<string,number>;
  /** Learned fondness for concrete habitat objects such as a specific bed or box. Optional for backward-compatible v1 saves. */
  objectPreferences?:Record<string,number>;
  relationships:Record<string,number|Relationship>;
}

export type MarkingPattern = "uniform" | "tuxedo" | "tabby" | "patched" | "point" | "calico";
export interface SheetAnimation { row:number;frames:number;fps?:number; }
export interface SpriteSheet { src:string;frameWidth:number;frameHeight:number;fps?:number;default:SheetAnimation;animations:Record<string,SheetAnimation>; }
export interface PetAppearance {
  art?:"custom"|"orange"|"gray"|"colorpoint";
  coat:string;accent:string;eye:string;scale:number;sheet?:SpriteSheet;markings?:MarkingPattern;
  ears?:"folded"|"upright"|"tufted";
  build?:"classic"|"plush"|"sleek";
  tail?:"hook"|"plume"|"low"|"bob";
  charm?:"bow"|"daisy"|"sprout"|"none";
}
export interface PetRecord { save:PetSave;appearance:PetAppearance;diary?:unknown;routines?:unknown; }

export interface PetOSSettings {
  welcomeSeen?:boolean;
  selectedPetId?:string;
  petSize?:1|2|3;
  focusStartedAt?:number;
  focusPausedAt?:number;
  scene?:"room"|"rooftop"|"sunset"|"moonlight";
  weather?:"clear"|"rainy"|"snowy";
  desktopMode?:"room"|"overlay";windowLedges?:boolean;followPointer?:boolean;
  enabled:boolean;interactionMode:boolean;debug:boolean;reducedMotion:boolean;privacyLevel:0|1|2|3;maxFps:30|60;sound:boolean;soundVolume:number;quietHours:boolean;
  cortexProvider:"off"|"ollama"|"openai"|"openrouter"|"gemini"|"anthropic";cortexApiKey:string;cortexModel:string;autostart:boolean;focusMode:boolean;focusWorkMinutes:number;focusBreakMinutes:number;
  /** Optional JSON manifest URL for the update checker: {"version":"x.y.z","notes":"..."} */
  updateManifestUrl:string;
}

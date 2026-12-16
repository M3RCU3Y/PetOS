import { rooftop, usableViewport } from "./layout.js";
import type { DesktopWindow, MonitorInfo, UserActivity, Vec2 } from "../core/types.js";

export interface NativeDesktopSnapshot {
  monitors: MonitorInfo[];
  windows: DesktopWindow[];
  cursor: Vec2;
  cursor_speed: number;
  cursor_buttons: number;
  foreground_app: string | null;
  user_activity: UserActivity;
  seconds_since_new_window: number;
  idle_seconds: number;
  locked: boolean;
}

type TauriGlobal = {
  core?: { invoke<T>(command:string,args?:Record<string,unknown>):Promise<T> };
  event?: { listen<T>(event:string,cb:(e:{payload:T})=>void):Promise<()=>void> };
};

declare global { interface Window { __TAURI__?: TauriGlobal; } }

export interface DesktopBridge {
  native:boolean;
  snapshot():Promise<NativeDesktopSnapshot>;
  setInteractionMode(enabled:boolean):Promise<void>;
  setOverlayVisible(enabled:boolean):Promise<void>;
  openSettings():Promise<void>;
  onSettingsRequested(cb:(transparent?:boolean)=>void):Promise<()=>void>;
  setAutostart(enabled:boolean):Promise<void>;
  getAutostart():Promise<boolean>;
  logEvent(level:string,message:string):Promise<void>;
}

export class TauriDesktopBridge implements DesktopBridge {
  native=true;
  private get api():TauriGlobal { if(!window.__TAURI__)throw new Error("Tauri API unavailable");return window.__TAURI__; }
  async snapshot():Promise<NativeDesktopSnapshot>{
    const snapshot=await this.api.core!.invoke<NativeDesktopSnapshot>("get_desktop_snapshot");
    const scale=window.devicePixelRatio||1;
    const rect=(r:MonitorInfo["rect"])=>({x:r.x/scale,y:r.y/scale,width:r.width/scale,height:r.height/scale});
    snapshot.monitors=snapshot.monitors.map(m=>({...m,rect:rect(m.rect),workArea:rect(m.workArea)}));
    snapshot.windows=snapshot.windows.map(w=>({...w,rect:rect(w.rect)}));
    snapshot.cursor={x:snapshot.cursor.x/scale,y:snapshot.cursor.y/scale};
    snapshot.cursor_speed/=scale;
    return snapshot;}
  async setInteractionMode(enabled:boolean):Promise<void>{await this.api.core!.invoke("set_interaction_mode",{enabled});}
  async setOverlayVisible(enabled:boolean):Promise<void>{await this.api.core!.invoke("set_overlay_visible",{enabled});}
  async openSettings():Promise<void>{await this.api.core!.invoke("show_settings");}
  async onSettingsRequested(cb:(transparent?:boolean)=>void):Promise<()=>void>{if(!this.api.event?.listen)return()=>{};return this.api.event.listen<boolean>("petos://show-settings",event=>cb(event.payload));}
  async setAutostart(enabled:boolean):Promise<void>{await this.api.core!.invoke("set_autostart",{enabled});}
  async getAutostart():Promise<boolean>{try{return await this.api.core!.invoke<boolean>("get_autostart");}catch{return false;}}
  async logEvent(level:string,message:string):Promise<void>{try{await this.api.core!.invoke("log_event",{level,message});}catch{/* logging is best-effort */}}
}

export { rooftop };

export function desktopSurfaces(): DesktopWindow[] {
  const panel=document.querySelector<HTMLElement>("#settings-panel.open");
  if(!panel || panel.hidden)return [];
  const {x,y,width,height}=panel.getBoundingClientRect();
  if(y<86)return [];
  return [{id:"petos",title:"PetOS",app:"PetOS",rect:{x,y,width,height},visible:true,foreground:true,minimized:false}];
}

export class MockDesktopBridge implements DesktopBridge {
  native=false;
  private cursor={x:900,y:700};
  private prev={x:900,y:700,t:performance.now()};
  private speed=0;
  private interaction=false;
  private listeners=new Set<()=>void>();
  private lastInputAt=performance.now();
  constructor(){
    const markInput=()=>{this.lastInputAt=performance.now();};
    window.addEventListener("pointermove",e=>{const now=performance.now(),dt=Math.max(1,now-this.prev.t);markInput();this.cursor={x:e.clientX,y:e.clientY};this.speed=Math.hypot(e.clientX-this.prev.x,e.clientY-this.prev.y)/(dt/1000);this.prev={x:e.clientX,y:e.clientY,t:now};});
    window.addEventListener("keydown",markInput);
    window.addEventListener("pointerdown",markInput);
  }
  async snapshot():Promise<NativeDesktopSnapshot>{
    if(performance.now()-this.prev.t>160)this.speed=0;
    const valid=usableViewport({width:window.innerWidth,height:window.innerHeight});
    const w=valid?window.innerWidth:1280,h=valid?window.innerHeight:720;
    const idleSeconds=(performance.now()-this.lastInputAt)/1000;
    return{monitors:[{id:"browser",rect:{x:0,y:0,width:w,height:h},workArea:{x:0,y:0,width:w,height:rooftop(h)},primary:true,scaleFactor:devicePixelRatio}],windows:desktopSurfaces(),cursor:{...this.cursor},cursor_speed:this.speed,cursor_buttons:0,foreground_app:null,user_activity:"active",seconds_since_new_window:999,idle_seconds:idleSeconds,locked:false};
  }
  async setInteractionMode(enabled:boolean):Promise<void>{this.interaction=enabled;void this.interaction;}
  async setOverlayVisible(_enabled:boolean):Promise<void>{}
  async openSettings():Promise<void>{for(const fn of this.listeners)fn();}
  async onSettingsRequested(cb:(transparent?:boolean)=>void):Promise<()=>void>{this.listeners.add(cb);return()=>this.listeners.delete(cb);}
  async setAutostart(enabled:boolean):Promise<void>{try{localStorage.setItem("petos:mock-autostart",enabled?"1":"0");}catch{}}
  async getAutostart():Promise<boolean>{try{return localStorage.getItem("petos:mock-autostart")==="1";}catch{return false;}}
  async logEvent(_level:string,_message:string):Promise<void>{}
}

export function createDesktopBridge():DesktopBridge{return window.__TAURI__?.core?.invoke?new TauriDesktopBridge():new MockDesktopBridge();}

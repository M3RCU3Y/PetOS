import {rooftop,usableViewport} from "./layout.js";
import type {DesktopWindow,MonitorInfo,Rect,UserActivity,Vec2} from "../core/types.js";

export {rooftop};
export type DesktopMode="room"|"overlay"|"interact";
export type TrayAction=DesktopMode|"next"|"hide"|"mute"|"released";
export type PrankAction="open"|"minimize"|"restore";
export interface DesktopOptions {ledges:boolean; follow:boolean}
export interface NativeDesktopSnapshot {
  monitors:MonitorInfo[];
  windows:DesktopWindow[];
  cursor:Vec2;
  cursor_speed:number;
  cursor_buttons:number;
  foreground_app:string|null;
  user_activity:UserActivity;
  seconds_since_new_window:number;
  idle_seconds:number;
  locked:boolean;
}
interface NativeFrame {
  area:Rect;
  scale:number;
  ledge:Rect|null;
  cursor:[number,number]|null;
  fullscreen:boolean;
}
type TauriGlobal={
  core?:{invoke<T>(command:string,args?:Record<string,unknown>):Promise<T>};
  event?:{listen<T>(event:string,cb:(e:{payload:T})=>void):Promise<()=>void>};
};
declare global {interface Window {__TAURI__?:TauriGlobal;}}
export interface DesktopBridge {
  native:boolean;
  snapshot(options:DesktopOptions):Promise<NativeDesktopSnapshot>;
  hideOwned():Promise<void>;
  setMode(mode:DesktopMode,next?:boolean):Promise<void>;
  acceptMode(mode:DesktopMode):void;
  onAction(cb:(action:TrayAction)=>void):Promise<()=>void>;
  enableSandboxPrank(enabled:boolean):Promise<void>;
  sandboxPrank(action:PrankAction):Promise<void>;
  setAutostart(enabled:boolean):Promise<void>;
  getAutostart():Promise<boolean>;
  logEvent(level:string,message:string):Promise<void>;
}

// The room and one overlay each have their own local origin. Translate before
// dividing by the WebView DPR. A left-hand or higher monitor can be negative.
export function mapWorkArea(raw:NativeFrame,dpr:number):NativeDesktopSnapshot {
  const {area,ledge,cursor,fullscreen}=raw;
  const unit=Number.isFinite(dpr)&&dpr>0?dpr:raw.scale||1;
  const width=area.width/unit,height=area.height/unit;
  const rect={x:0,y:0,width,height};
  const windows:DesktopWindow[]=[];
  if(ledge&&!fullscreen){
    const x=Math.max(0,(ledge.x-area.x)/unit);
    const y=(ledge.y-area.y)/unit;
    const right=Math.min(width,(ledge.x+ledge.width-area.x)/unit);
    if(right-x>=120&&y>=118&&y<height-16){
      windows.push({id:"ledge",title:"",app:"",visible:true,foreground:true,minimized:false,
        rect:{x,y,width:right-x,height:ledge.height/unit}});
    }
  }
  return {
    monitors:[{id:"desktop",rect,workArea:{...rect,height:height-1/unit},primary:true,scaleFactor:raw.scale}],
    windows,cursor:cursor?{x:(cursor[0]-area.x)/unit,y:(cursor[1]-area.y)/unit}:{x:width/2,y:0},
    cursor_speed:0,cursor_buttons:0,foreground_app:null,user_activity:fullscreen?"fullscreen":"active",
    seconds_since_new_window:999,idle_seconds:0,locked:false
  };
}

export function desktopSurfaces(): DesktopWindow[] {
  const panel=document.querySelector<HTMLElement>("#settings-panel.open");
  if(!panel||panel.hidden)return [];
  const {x,y,width,height}=panel.getBoundingClientRect();
  if(y<132)return [];
  return [{id:"petos",title:"PetOS",app:"PetOS",rect:{x,y,width,height},visible:true,foreground:true,minimized:false}];
}

export class MockDesktopBridge implements DesktopBridge {
  native=false;
  private cursor={x:innerWidth/2,y:0};
  private previous=performance.now();
  private speed=0;
  private lastInputAt=performance.now();
  constructor(){
    const markInput=()=>{this.lastInputAt=performance.now();};
    window.addEventListener("pointermove",e=>{
      const now=performance.now(),dt=Math.max(1,now-this.previous);
      markInput();
      this.speed=Math.hypot(e.clientX-this.cursor.x,e.clientY-this.cursor.y)*1000/dt;
      this.cursor={x:e.clientX,y:e.clientY};
      this.previous=now;
    });
    window.addEventListener("keydown",markInput);
    window.addEventListener("pointerdown",markInput);
  }
  async snapshot(_options:DesktopOptions):Promise<NativeDesktopSnapshot>{
    if(performance.now()-this.previous>160)this.speed=0;
    const valid=usableViewport({width:innerWidth,height:innerHeight});
    const w=valid?innerWidth:1280,h=valid?innerHeight:720;
    return {monitors:[{id:"room",rect:{x:0,y:0,width:w,height:h},workArea:{x:0,y:0,width:w,height:rooftop(h)},primary:true,scaleFactor:devicePixelRatio}],
      windows:desktopSurfaces(),cursor:{...this.cursor},cursor_speed:this.speed,cursor_buttons:0,foreground_app:null,
      user_activity:"active",seconds_since_new_window:999,idle_seconds:(performance.now()-this.lastInputAt)/1000,locked:false};
  }
  async hideOwned(){}
  async setMode(_mode:DesktopMode,_next=false){}
  acceptMode(_mode:DesktopMode){}
  async onAction(_cb:(action:TrayAction)=>void){return ()=>{};}
  async enableSandboxPrank(_enabled:boolean){throw new Error("The Windows demo is unavailable in the browser");}
  async sandboxPrank(_action:PrankAction){throw new Error("The Windows demo is unavailable in the browser");}
  async setAutostart(_enabled:boolean){}
  async getAutostart(){return false;}
  async logEvent(_level:string,_message:string){}
}

export class TauriDesktopBridge implements DesktopBridge {
  native=true;
  private room=new MockDesktopBridge();
  private mode:DesktopMode="room";
  private last:{point:Vec2;t:number}|null=null;
  private ledgeSince=-Infinity;
  private hasLedge=false;
  private get api():TauriGlobal{
    if(!window.__TAURI__?.core)throw new Error("Tauri API unavailable");
    return window.__TAURI__;
  }
  async snapshot(options:DesktopOptions):Promise<NativeDesktopSnapshot>{
    if(this.mode==="room")return this.room.snapshot(options);
    const raw=await this.api.core!.invoke<NativeFrame>("get_desktop_snapshot",{...options});
    const now=performance.now(),snap=mapWorkArea(raw,devicePixelRatio);
    if(this.mode==="interact"){
      const local=await this.room.snapshot(options);
      snap.cursor=local.cursor;
      snap.cursor_speed=local.cursor_speed;
    }else if(raw.cursor){
      if(this.last){
        const dx=snap.cursor.x-this.last.point.x,dy=snap.cursor.y-this.last.point.y;
        snap.cursor_speed=Math.min(20000,Math.hypot(dx,dy)*1000/Math.max(1,now-this.last.t));
      }
      this.last={point:snap.cursor,t:now};
    }else this.last=null;
    if(snap.windows.length&&!this.hasLedge)this.ledgeSince=now;
    this.hasLedge=snap.windows.length>0;
    if(this.hasLedge)snap.seconds_since_new_window=(now-this.ledgeSince)/1000;
    return snap;
  }
  async hideOwned(){
    await this.api.core!.invoke("hide_petos_window");
    this.acceptMode("room");
  }
  async setMode(mode:DesktopMode,next=false){
    await this.api.core!.invoke("set_desktop_mode",{mode,next});
    this.acceptMode(mode);
  }
  acceptMode(mode:DesktopMode){
    this.last=null;this.hasLedge=false;this.mode=mode;
  }
  async onAction(cb:(action:TrayAction)=>void){
    if(!this.api.event?.listen)throw new Error("The PetOS tray bridge is unavailable");
    return this.api.event.listen<TrayAction>("petos://action",event=>cb(event.payload));
  }
  async enableSandboxPrank(enabled:boolean){await this.api.core!.invoke("enable_sandbox_prank",{enabled});}
  async sandboxPrank(action:PrankAction){await this.api.core!.invoke("sandbox_prank",{action});}
  async setAutostart(enabled:boolean){await this.api.core!.invoke("set_autostart",{enabled});}
  async getAutostart(){return this.api.core!.invoke<boolean>("get_autostart");}
  async logEvent(level:string,message:string){
    try{await this.api.core!.invoke("log_event",{level,message});}catch{/* best effort */}
  }
}
export function createDesktopBridge():DesktopBridge {
  return window.__TAURI__?.core?.invoke?new TauriDesktopBridge():new MockDesktopBridge();
}

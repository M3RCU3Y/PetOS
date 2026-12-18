import type { BodyState, Rect, Vec2, WorldObject } from "../core/types.js";
import { companionScale, edgePadding, objectSize, spaceAnchors } from "../core/habitat.js";
export function rooftop(height:number):number {return Math.round(Math.min(height*.90,height-54));}

export type Viewport = {width:number;height:number};
export function usableViewport(size:Viewport):boolean {
  return Number.isFinite(size.width) && Number.isFinite(size.height) &&
    size.width >= 200 && size.height >= 180;
}

// A browser may briefly report a tiny viewport while its tab is being moved.
// Never clamp a saved habitat against such a frame.
export function fitHabitat(bodies:BodyState[], objects:WorldObject[], from:Viewport|undefined, to:Viewport,fit=companionScale(to.width,bodies.length)) {
  if(!usableViewport(to))return;
  const previous=from && usableViewport(from)?from:to;
  const floor=rooftop(to.height),oldFloor=rooftop(previous.height);
  const scaleX=to.width/previous.width;
  const fitX=(x:number,pad:number)=>Math.max(pad,Math.min(to.width-pad,x*scaleX));
  const fitY=(y:number)=>y>=oldFloor-15||y<=0?floor:Math.max(60,y*floor/oldFloor);
  // Recover only old saves with the signature of a zero-width viewport.
  const collapsed=!from && objects.length>=2 && objects.every(o=>o.position.x<=o.radius+1);
  objects.forEach((obj,i)=>{
    const pad=obj.kind?objectSize(obj).half:obj.radius;
    obj.position.x=collapsed ? to.width*(i+1)/(objects.length+1) : fitX(obj.position.x,pad);
    obj.position.y=collapsed ? floor : fitY(obj.position.y);
  });
  const stacked=collapsed&&bodies.every(b=>b.position.x<=55);
  bodies.forEach((body,i)=>{
    if(body.held)return;
    body.position.x=stacked ? to.width*(i+.5)/bodies.length : fitX(body.position.x,edgePadding(to.width,bodies.length,fit));
    body.position.y=stacked ? floor : fitY(body.position.y);
    body.target=null;
    // Physics would otherwise apply the previous surface's translation a second time.
    body.surfaceId=null;
    body.grounded=body.position.y===floor;
  });
  if(to.width<previous.width){
    const group=bodies.filter(b=>b.grounded&&!b.held&&b.position.y===floor).sort((a,b)=>a.position.x-b.position.x);
    const pad=edgePadding(to.width,bodies.length,fit);
    const anchors=spaceAnchors(group.map(b=>b.position.x),pad,to.width-pad,102*fit);
    group.forEach((b,i)=>b.position.x=anchors[i]!);
  }
}

export function browserArea(size:Viewport):Rect{
  return {x:0,y:0,width:size.width,height:rooftop(size.height)};
}
export function sameLayout(a:Rect[],b:Rect[]):boolean{
  return a.length===b.length&&b.every((r,i)=>r.x===a[i]!.x&&r.y===a[i]!.y&&r.width===a[i]!.width&&r.height===a[i]!.height);
}

// Work areas are listed primary first. Anchor each pet and its furniture
// to their own display, even if its origin is above or left of the main one.
// The active floor can change when the PetOS taskbar appears or disappears.
export function reflowDesktop(bodies:BodyState[],objects:WorldObject[],from:Rect[],to:Rect[],fit:number){
  if(!to.length||!from.length||sameLayout(from,to))return;
  const remap=(p:Vec2,pad:number)=>{
    let near=Infinity,slot=0;
    from.forEach(({x,y,width,height},i)=>{
      const distance=Math.hypot(Math.max(0,x-p.x,p.x-x-width),Math.max(0,y-p.y,p.y-y-height));
      if(distance<near){near=distance;slot=i;}
    });
    const a=from[slot]!,b=to[slot]??to[0]!;
    const inset=Math.min(b.width/2,pad);
    const x=(p.x-a.x)*b.width/a.width;
    const above=a.y+a.height-p.y;
    const resize=a.width!==b.width||Math.abs(a.height-b.height)>100;
    // Keep a bed, its occupant and any toys on the same baseline. Props
    // pinned higher up stay in place when only the taskbar toggles.
    const y=above<80?b.height-Math.max(0,above):(p.y-a.y)*(resize?b.height/a.height:1);
    p.x=b.x+Math.max(inset,Math.min(b.width-inset,x));
    p.y=b.y+Math.min(b.height,Math.max(60,y));
  };
  for(const obj of objects)remap(obj.position,objectSize(obj).half);
  for(const body of bodies){
    if(body.held)continue;
    remap(body.position,62*fit);
    body.target=null;
    body.surfaceId=null;
  }
}


// The companions are shared across views, but the loft is a place of its
// own. Do not resize or relocate its furniture on an unrelated desktop.
export class FurnitureSpaces {
  private readonly room:WorldObject[]=[];
  private readonly desktop:WorldObject[]=[];
  private inRoom=true;
  roomAreas:Rect[];
  desktopAreas:Rect[]=[];
  constructor(private readonly active:WorldObject[],roomAreas:Rect[]=[]){
    this.roomAreas=roomAreas;
  }
  entered(room:boolean){
    if(room===this.inRoom)return false;
    const leaving=this.inRoom?this.room:this.desktop;
    const entering=room?this.room:this.desktop;
    leaving.splice(0,leaving.length,...this.active);
    this.active.splice(0,this.active.length,...entering);
    this.inRoom=room;
    return true;
  }
  position(next:Rect[],fit:number):boolean{
    const previous=this.inRoom?this.roomAreas:this.desktopAreas;
    if(sameLayout(previous,next))return false;
    reflowDesktop([],this.active,previous,next,fit);
    if(this.inRoom)this.roomAreas=next;
    else this.desktopAreas=next;
    return true;
  }
  savedObjects():WorldObject[]{return this.inRoom?this.active:this.room;}
}

import type { PetState, Vec2, WorldObject } from "../core/types.js";

export type InteractionKind = "pet" | "play" | "feed" | "water" | "call" | "laser" | "nap" | "wake" | "brush" | "teach" | "nook" | "cancelNook";

export interface InteractionTarget {
  petId: string;
  kind: InteractionKind;
  position: Vec2;
}

export class InteractionManager {
  private menu: HTMLElement | null = null;
  private laserActive = false;
  private laserPosition: Vec2 = { x: 0, y: 0 };
  private laserElement: HTMLElement | null = null;
  private objectFinder: ((x: number, y: number) => WorldObject | null) | null = null;
  private onRemoveObject: ((id: string) => void) | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly onInteract: (target: InteractionTarget) => void
  ) {
    canvas.addEventListener("contextmenu", (e) => {e.preventDefault();this.openAt(e.clientX,e.clientY);});
    document.addEventListener("pointerdown", (e) => {
      if (this.menu && !this.menu.contains(e.target as Node)) this.hideMenu();
    });
    document.addEventListener("keydown", (e) => {
      if (e.code === "Escape"&&this.menu){e.preventDefault();this.hideMenu();}
    });
  }

  setObjectFinder(fn: (x: number, y: number) => WorldObject | null): void { this.objectFinder = fn; }
  setRemoveObjectHandler(fn: (id: string) => void): void { this.onRemoveObject = fn; }

  openAt(x:number,y:number):void{
    const pet=this.findPetAt(x,y),obj=this.objectFinder?.(x,y);
    this.hideMenu();
    if(!pet&&!obj)return;
    const menu=document.createElement("div");
    this.menu=menu;
    menu.className="interaction-menu";
    const option=(name:string,action:()=>void)=>{
      const b=document.createElement("button");
      b.textContent=name;
      b.onclick=()=>{this.hideMenu();action();};
      menu.append(b);
    };
    if(pet){
      const title=document.createElement("strong");
      title.textContent=pet.name;
      menu.append(title);
      const actions:InteractionKind[]=pet.behavior==="sleep"?["wake","pet","call"]:["pet","feed","water","play","brush","call","nap"];
      for(const kind of actions)option(kind[0]!.toUpperCase()+kind.slice(1),()=>this.onInteract({petId:pet.id,kind,position:{x,y}}));
    }
    if(obj&&this.onRemoveObject){
      const name=obj.contents?obj.contents+" bowl":obj.kind;
      option("Remove "+name,()=>this.onRemoveObject?.(obj.id));
    }
    document.body.append(menu);
    menu.style.left=Math.max(5,Math.min(x,innerWidth-menu.offsetWidth-8))+"px";
    menu.style.top=Math.max(5,Math.min(y,innerHeight-menu.offsetHeight-53))+"px";
  }

  hideMenu(): void {
    if (this.menu) { this.menu.remove(); this.menu = null; }
  }

  private findPetAt(x: number, y: number): PetState | null {
    // This will be wired by main.ts to check actual pet positions
    return null;
  }

  setPetFinder(fn: (x: number, y: number) => PetState | null): void {
    this.findPetAt = fn;
  }

  toggleLaser(): void {
    this.laserActive = !this.laserActive;
    if (this.laserActive) {
      this.laserElement = document.createElement("div");
      this.laserElement.id = "laser-pointer";
      document.body.append(this.laserElement);
      this.setLaserPosition(innerWidth/2,innerHeight*.78);
      document.addEventListener("pointerdown",this.onLaserMove);
      document.addEventListener("pointermove", this.onLaserMove);
    } else {
      this.laserElement?.remove();
      this.laserElement = null;
      document.removeEventListener("pointermove", this.onLaserMove);
      document.removeEventListener("pointerdown",this.onLaserMove);
    }
  }

  private onLaserMove = (e:PointerEvent)=>this.setLaserPosition(e.clientX,e.clientY);
  private setLaserPosition(x:number,y:number){
    if(!this.laserElement)return;
    this.laserPosition={x,y};
    this.laserElement.style.left=x+"px";
    this.laserElement.style.top=y+"px";
  }

  getLaser(): { active: boolean; position: Vec2 } {
    return { active: this.laserActive, position: { ...this.laserPosition } };
  }
}

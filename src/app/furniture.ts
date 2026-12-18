import {drawCozyObjectBack, drawCozyObjectFront} from "./cozyHabitat.js";
import {objectSize} from "../core/habitat.js";
import type { Vec2, WorldObject } from "../core/types.js";

export interface FurnitureTemplate {
  kind: WorldObject["kind"] | "food" | "water";
  label: string;
  radius: number;
  comfort?: number;
  contents?: "food" | "water";
  description: string;
}

export const FURNITURE_TEMPLATES: FurnitureTemplate[] = [
  { kind: "bed", label: "Bed", radius: 38, comfort: .95, description: "Curl up" },
  { kind: "ball", label: "Ball", radius: 11, description: "Chase & play" },
  { kind: "box", label: "Box", radius: 34, description: "Hide inside" },
  { kind: "food", label: "Food", radius: 18, contents: "food", description: "Snack time" },
  { kind: "water", label: "Water", radius: 18, contents: "water", description: "Take a sip" },
  { kind: "scratcher", label: "Scratcher", radius: 25, description: "Stretch & claw" },
  { kind: "plant", label: "Plant", radius: 20, description: "Leafy cover" },
  { kind: "perch", label: "Perch", radius: 16, description: "Rest up high" },
  { kind: "tunnel", label: "Tunnel", radius: 30, comfort: .55, description: "Hide & seek" }
];

export function objectShape(template:FurnitureTemplate){
  const kind=template.kind;
  return {kind:kind==="food"||kind==="water"?"bowl" as const:kind,radius:template.radius};
}
function sampleFloor(template:FurnitureTemplate){
  return 40+Math.round(objectSize(objectShape(template)).height/2);
}
export function sample(template:FurnitureTemplate):HTMLCanvasElement{
  const canvas=document.createElement("canvas");
  canvas.width=96;canvas.height=80;canvas.className="furniture-sample";
  const position={x:48,y:sampleFloor(template)};
  const object:WorldObject={...template,...objectShape(template),id:"sample",position};
  const c=canvas.getContext("2d")!;
  drawCozyObjectBack(c,object,position,0);
  drawCozyObjectFront(c,object,position,0);
  return canvas;
}

export class FurnitureEditor {
  private ghost: HTMLElement | null = null;
  private selectedTemplate: FurnitureTemplate | null = null;
  private choice:{point:Vec2;finish:()=>void;allowed:()=>boolean;valid:(point:Vec2,template:FurnitureTemplate)=>boolean;commit?: (point:Vec2)=>void;verb:string}|null=null;
  private readonly guide=document.querySelector<HTMLElement>("#keyboard-placement")!;
  private readonly marker=document.querySelector<HTMLElement>("#keyboard-placement-marker")!;
  private readonly touch=document.querySelector<HTMLElement>("#placement-touch")!;
  private readonly title=document.querySelector<HTMLElement>("#keyboard-placement-title")!;
  private readonly status=document.querySelector<HTMLElement>("#keyboard-placement-status")!;
  private onPlace: ((template: FurnitureTemplate, x: number, y: number) => void) | null = null;

  constructor(canvas:HTMLCanvasElement,private readonly snap:(p:Vec2,template:FurnitureTemplate,keys?:boolean)=>Vec2) {
    canvas.addEventListener("pointerdown", (e) => {
      if (!this.selectedTemplate || e.button !== 0) return;
      if(this.choice){e.preventDefault();e.stopImmediatePropagation();return;}
      if (this.onPlace && this.selectedTemplate) {
        e.stopImmediatePropagation();
        const point=this.snap({x:e.clientX,y:e.clientY},this.selectedTemplate);
        this.onPlace(this.selectedTemplate, point.x,point.y);
        this.deselect();
      }
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!this.selectedTemplate||this.choice) return;
      this.updateGhost(e.clientX, e.clientY);
    });
    canvas.addEventListener("pointerup", () => this.clearGhost());
    this.guide.addEventListener("focusout",event=>{
      if(this.choice&&!(event.relatedTarget instanceof Node&&this.guide.contains(event.relatedTarget)))this.deselect();
    });
    this.touch.addEventListener("click",e=>{
      const choice=this.choice,template=this.selectedTemplate;
      const button=e.target instanceof Element?e.target.closest<HTMLElement>("[data-step]"):null;
      if(!choice||!template||!button||!e.isTrusted||!choice.allowed())return;
      const key=button.dataset.step;
      if(key==="cancel"){this.deselect();choice.finish();return;}
      if(key==="confirm"){
        const point=this.mark();
        if(point&&choice.valid(point,template)){this.deselect();choice.commit?.(point);choice.finish();}
        return;
      }
      const delta=({left:[-18,0],right:[18,0],up:[0,-18],down:[0,18]} as Record<string,[number,number]>)[key??""];
      if(delta){choice.point={x:choice.point.x+delta[0],y:choice.point.y+delta[1]};this.mark();}
    });
    this.guide.addEventListener("keydown",e=>{
      const choice=this.choice,template=this.selectedTemplate;
      if(!choice||!template||!e.isTrusted||e.ctrlKey||e.altKey||e.metaKey)return;
      if(!choice.allowed()){this.deselect();return;}
      if(e.key==="Tab"){
        if(this.touch.hidden){this.deselect();choice.finish();}
        return;
      }
      if(e.target!==this.guide&&e.key==="Enter")return;
      if(e.key==="Escape"){
        e.preventDefault();e.stopPropagation();this.deselect();choice.finish();return;
      }
      if(e.key==="Enter"){
        e.preventDefault();e.stopPropagation();
        const point=this.mark();
        if(!e.repeat&&point&&choice.valid(point,template)){
          this.deselect();if(choice.commit)choice.commit(point);else this.onPlace?.(template,point.x,point.y);choice.finish();
        }
        return;
      }
      const step=e.shiftKey?4:18;
      const delta=({ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]} as Record<string,[number,number]>)[e.key];
      if(delta){
        e.preventDefault();e.stopPropagation();choice.point={x:choice.point.x+delta[0],y:choice.point.y+delta[1]};this.mark();
      }
    });
    window.addEventListener("resize",()=>{if(this.choice)this.mark();});
  }

  select(template: FurnitureTemplate): void {
    this.selectedTemplate = template;
    this.createGhost();
  }

  keyboard(template:FurnitureTemplate,point:Vec2,finish:()=>void,allowed:()=>boolean,valid:(point:Vec2,template:FurnitureTemplate)=>boolean,moving?:{commit:(point:Vec2)=>void}):void{
    this.select(template);
    this.choice={point,finish,allowed,valid,verb:moving?"Move":"Place",...(moving?{commit:moving.commit}:{})};
    this.title.textContent=this.choice.verb+" "+template.label.toLowerCase();
    this.guide.hidden=this.marker.hidden=false;
    this.touch.hidden=!(moving&&matchMedia("(pointer: coarse)").matches);
    this.mark();this.guide.focus({preventScroll:true});
  }
  cancelKeyboard():void{if(this.choice)this.deselect();}
  private mark():Vec2|null{
    const choice=this.choice,template=this.selectedTemplate;
    if(!choice||!template)return null;
    const p=choice.point;
    choice.point={x:Math.max(18,Math.min(innerWidth-18,p.x)),y:Math.max(24,Math.min(innerHeight-42,p.y))};
    const target=this.snap(choice.point,template,true);
    const clear=choice.valid(target,template);
    const feedback=clear?"Clear spot":"That spot is blocked. Use the arrow keys to find a clear spot.";
    if(this.status.textContent!==feedback)this.status.textContent=feedback;
    this.marker.style.left=target.x+"px";this.marker.style.top=target.y+"px";
    this.marker.style.width=Math.max(34,objectSize(objectShape(template)).half*2+10)+"px";
    this.marker.dataset.blocked=String(!clear);
    this.updateGhost(target.x,target.y,target);
    return target;
  }

  deselect(): void {
    this.choice=null;this.guide.hidden=this.marker.hidden=this.touch.hidden=true;
    this.selectedTemplate = null;
    this.clearGhost();
  }

  get active(): boolean { return this.selectedTemplate !== null; }

  setPlaceHandler(fn: (template: FurnitureTemplate, x: number, y: number) => void): void {
    this.onPlace = fn;
  }

  private createGhost(): void {
    this.clearGhost();
    if (!this.selectedTemplate) return;
    this.ghost = sample(this.selectedTemplate);
    this.ghost.className = "furniture-ghost";
    this.ghost.hidden=true;
    document.body.append(this.ghost);
  }

  private updateGhost(x: number, y: number, snapped?:Vec2): void {
    if (!this.ghost) return;
    this.ghost.hidden=false;
    const point=snapped??this.snap({x,y},this.selectedTemplate!);
    this.ghost.style.left = (point.x-48)+"px";
    this.ghost.style.top = (point.y-sampleFloor(this.selectedTemplate!))+"px";
  }

  private clearGhost(): void {
    if (this.ghost) { this.ghost.remove(); this.ghost = null; }
  }
}

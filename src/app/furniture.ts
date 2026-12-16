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
  private onPlace: ((template: FurnitureTemplate, x: number, y: number) => void) | null = null;

  constructor(canvas:HTMLCanvasElement,private readonly snap:(p:Vec2,template:FurnitureTemplate)=>Vec2) {
    canvas.addEventListener("pointerdown", (e) => {
      if (!this.selectedTemplate || e.button !== 0) return;
      if (this.onPlace && this.selectedTemplate) {
        e.stopImmediatePropagation();
        const point=this.snap({x:e.clientX,y:e.clientY},this.selectedTemplate);
        this.onPlace(this.selectedTemplate, point.x,point.y);
        this.deselect();
      }
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!this.selectedTemplate) return;
      this.updateGhost(e.clientX, e.clientY);
    });
    canvas.addEventListener("pointerup", () => this.clearGhost());
  }

  select(template: FurnitureTemplate): void {
    this.selectedTemplate = template;
    this.createGhost();
  }

  deselect(): void {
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

  private updateGhost(x: number, y: number): void {
    if (!this.ghost) return;
    this.ghost.hidden=false;
    const point=this.snap({x,y},this.selectedTemplate!);
    this.ghost.style.left = (point.x-48)+"px";
    this.ghost.style.top = (point.y-sampleFloor(this.selectedTemplate!))+"px";
  }

  private clearGhost(): void {
    if (this.ghost) { this.ghost.remove(); this.ghost = null; }
  }
}

import type { Rect, Vec2 } from "../core/types.js";

// Locate only within the Room canvas we actually draw. Coordinates provide
// no evidence that an off-frame pet is visible anywhere else.
export function roomMarkerPoint(position:Vec2,view:Rect,viewport:{width:number;height:number}):Vec2|null{
  if(![position.x,position.y,view.x,view.y,view.width,view.height,viewport.width,viewport.height].every(Number.isFinite))return null;
  const x=position.x-view.x,y=position.y-view.y;
  if(x<0||y<0||x>=Math.min(view.width,viewport.width)||y>=Math.min(view.height,viewport.height))return null;
  return {x:Math.floor(x),y:Math.floor(y)};
}

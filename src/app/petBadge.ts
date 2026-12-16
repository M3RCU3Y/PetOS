import type {PetAppearance, Species} from "../core/types.js";
import {paintCatHead,paintFriendHead} from "./pixelCat.js";
import {renderPetPreview} from "./renderer.js";

// Reuse the actual pet colours in every picker and diary entry.
export function petBadge(species:Species,appearance:PetAppearance){
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=32;
  canvas.className="pet-badge";canvas.setAttribute("aria-hidden","true");
  if(!appearance.sheet){
    const context=canvas.getContext("2d")!;
    if(species==="cat")paintCatHead(context,appearance);
    else paintFriendHead(context,species,appearance);
  }else{
    canvas.width=canvas.height=96;
    renderPetPreview(canvas,species,{...appearance,scale:1.2},"idle",0,undefined,true);
  }
  return canvas;
}

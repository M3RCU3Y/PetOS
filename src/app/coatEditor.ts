import type {MarkingPattern,PetAppearance,Species} from "../core/types.js";
import {catPalette,fur,iris,stripe} from "./catDrawing.js";

export type Coat = Pick<PetAppearance,"coat"|"accent"|"eye"> & {markings:MarkingPattern};
export type Extras = Required<Pick<PetAppearance,"ears"|"charm"|"build"|"tail">>;

// Built-in kittens have hand-tuned palettes. Let colour pickers start from
// their actual painted colours, even in older saves with legacy swatches.
export function editableCoat(species:Species,look:PetAppearance):Coat{
  const {coat,accent,eye,markings="tabby"}=look;
  if(species!=="cat"||!look.art||look.art==="custom")return {coat,accent,eye,markings};
  const colors=catPalette(look);
  const point=look.art==="colorpoint";
  return {
    coat:colors[fur]!,accent:point?colors[stripe]!:accent,eye:colors[iris]!,
    markings:point?"point":markings
  };
}

export function customizeCoat(species:Species,colors:Coat,extras:Extras,original?:PetAppearance):PetAppearance{
  const {coat,accent,eye,markings}=colors;
  const source=original&&editableCoat(species,original);
  const same=source&&source.coat===coat&&source.accent===accent&&source.eye===eye&&source.markings===markings;
  // Accessory and name edits keep the original custom scale, ear default,
  // tail silhouette and palette. The editor always works on a new object.
  const look:PetAppearance=same?{...original!}:{art:"custom",coat,accent,eye,markings,scale:original?.scale??1};
  if(species==="cat")Object.assign(look,extras);
  return look;
}

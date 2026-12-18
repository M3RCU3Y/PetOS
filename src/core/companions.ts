import type {PetAppearance, Personality, PetState} from "./types.js";

/** One recipe for the room, the editor, the pet pack and the animation desk.
 * No behavior is keyed to a name. A renamed cat keeps their habits. */
export const LEO: PetAppearance = {
  art:"custom", coat:"#ffa352", accent:"#ffefc9", eye:"#709c74", scale:1,
  markings:"tabby", ears:"upright", build:"plush", tail:"hook", charm:"none"
};
export const TEMPERAMENTS: Record<string,Personality> = {
  Playful: {energy:.77, curiosity:.88, boldness:.76, sociability:.68, affection:.90, patience:.37, playfulness:.95, independence:.43, foodDrive:.77},
  Gentle: {energy:.29, curiosity:.46, boldness:.34, sociability:.68, affection:.87, patience:.91, playfulness:.38, independence:.52, foodDrive:.44},
  Curious: {energy:.61, curiosity:.96, boldness:.69, sociability:.42, affection:.62, patience:.53, playfulness:.64, independence:.86, foodDrive:.61},
  Shy: {energy:.42, curiosity:.59, boldness:.18, sociability:.27, affection:.58, patience:.75, playfulness:.52, independence:.79, foodDrive:.47}
};
export const STARTERS: {name:string; note:string; appearance:PetAppearance; personality:Personality}[] = [
  {name:"Leo",note:"A little sunbeam with a weakness for yarn",appearance:LEO,personality:TEMPERAMENTS.Playful!},
  {name:"Sora",note:"A soft spot for long naps",appearance:{art:"colorpoint",coat:"#ffead0",accent:"#996961",eye:"#559ade",scale:1,markings:"point",ears:"upright",build:"classic",tail:"plume"},personality:TEMPERAMENTS.Gentle!},
  {name:"Pepper",note:"The first to investigate a new perch",appearance:{art:"gray",coat:"#b9c2d6",accent:"#dce1e3",eye:"#ba7942",scale:1,markings:"tabby",ears:"tufted",build:"sleek",tail:"low"},personality:TEMPERAMENTS.Curious!}
];

export function exploresNewFurniture(p:Personality):boolean{
  return p.curiosity>=.92&&p.boldness>=.4;
}

export function temperament(p:Personality) {
  if(p.boldness<.30)return "Shy";
  if(p.playfulness>=.78&&p.energy>.54)return "Playful";
  if(p.patience>.71||p.energy<.35)return "Gentle";
  if(p.curiosity>.76)return "Curious";
  if(p.affection>.68)return "Affectionate";
  return p.independence>.62?"Independent":"Easygoing";
}

/** Describe what a pet actually does, including their next need. */
export function companionNote(p:PetState):string {
  const {drives:d,behavior:b}=p;
  if(b==="sleep"||b==="cuddle")return "Dozing off";
  if(b==="eat"||b==="drink")return b==="eat"?"Snack time":"Taking a sip";
  if(d.hunger>.55&&d.hunger>=d.thirst)return "Ready for a snack";
  if(d.thirst>.55)return "Ready for a drink";
  if(d.fatigue>.7)return "Ready for a nap";
  const traits=p.personality;
  if(traits.playfulness>.8)return "Loves chasing yarn";
  if(traits.boldness<.3)return "Likes a quiet corner";
  if(traits.patience>.78)return "Loves a long nap";
  if(traits.curiosity>.83)return "Always exploring";
  if(traits.sociability>.73)return "Loves company";
  if(traits.affection>.68)return "Fond of a cuddle";
  return traits.independence>.62?"Enjoys quiet time":"Happy to hang out";
}

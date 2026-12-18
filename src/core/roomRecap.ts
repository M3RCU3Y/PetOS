import {localDay} from "./moments.js";
import type {EpisodicMemory,PetState} from "./types.js";

const observed=[
  ["play","Tapped the yarn","Tapped the yarn",9],
  ["play","Caught three paper fish","Caught three paper fish",14],
  ["petting","The user gave affectionate attention","Got a few head scratches",6],
  ["petting","Enjoyed a gentle brushing","Enjoyed a brush",10],
  ["sleep","Settled down to sleep","Settled down to sleep",13],
] as const;

export function roomRecap(pet:PetState,memories:readonly EpisodicMemory[],now:number){
  const rows:{text:string;icon:number}[]=[],seen=new Set<string>();
  const today=localDay(now);
  for(const m of memories.slice().reverse()){
    if(!Number.isFinite(m.atMs)||m.atMs<=0||m.atMs>now||localDay(m.atMs)!==today)continue;
    const fact=observed.find(([kind,note])=>kind===m.kind&&note===m.note);
    if(!fact||seen.has(fact[2]))continue;
    seen.add(fact[2]);rows.push({text:fact[2],icon:fact[3]});
    if(rows.length===3)break;
  }
  // A bowl offered is not a meal eaten. Generic play/rest markers alone
  // are not evidence that a toy was reached or that a nap began.
  if(pet.dailyMoment?.day===today){
    if(pet.dailyMoment.kind==="food")rows.push({text:"You put out a snack",icon:8});
    if(pet.dailyMoment.kind==="water")rows.push({text:"You put out water",icon:12});
  }
  return rows;
}

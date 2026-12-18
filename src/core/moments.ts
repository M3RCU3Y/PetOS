import type {PetState} from "./types.js";

export type MomentKind = "hello"|"food"|"water"|"play"|"rest";
export interface DailyMoment { day:string; kind:MomentKind; }
const kinds:readonly MomentKind[]=["hello","food","water","play","rest"];

export function localDay(now:number):string{
  const date=new Date(now);
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),
    String(date.getDate()).padStart(2,"0")].join("-");
}
export function rememberMoment(pet:PetState,kind:MomentKind,now:number):void{
  pet.dailyMoment={day:localDay(now),kind};
}
export function validMoment(value:unknown):value is DailyMoment{
  if(!value||typeof value!=="object")return false;
  const {day,kind}=value as DailyMoment;
  return typeof day==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&kinds.includes(kind);
}

export type PlayMoment="approaching"|"paused"|"interrupted";
type PlayReadiness="ready"|"busy"|"unavailable";
interface Prompt { text:string; action?: "pet"|"feed"|"water"|"play"|"nap"|"habitat"; button?:string; }
export function roomMoment(pet:PetState, now:number, resting:boolean, paused:boolean, playReadiness?:()=>PlayReadiness,play?:PlayMoment):Prompt{
  const {name,drives:d}=pet;
  if(paused)return {text:play==="paused"?"Play stopped when you paused. Resume whenever you’re ready.":"The loft is paused. Your pets can wait."};
  if(pet.nookPhase==="approach")return {text:name+" is heading to their nook."};
  if(pet.nookPhase==="sniff"||pet.nookPhase==="settle")return {text:name+" is getting comfortable in their nook."};
  if(pet.behavior==="sleep"||pet.behavior==="cuddle")
    return {text:name+" is dozing. There’s no need to wake them."};
  if(resting)return {text:name+" is getting ready to rest."};
  if(pet.behavior==="eat"||pet.behavior==="drink")return {text:name+" has found their bowl."};
  if(pet.body.held)return {text:name+" is keeping you company."};
  if(play==="approaching")return {text:name+" is heading to the yarn."};
  if(d.thirst>.56&&d.thirst>=d.hunger)return {text:"Would "+name+" like a fresh bowl of water?",action:"water",button:"Offer water"};
  if(d.hunger>.56)return {text:name+" is sniffing around for a snack.",action:"feed",button:"Offer a snack"};
  if(d.fatigue>.64)return {text:name+" looks ready to curl up.",action:"nap",button:"Settle for a nap"};
  if(play==="paused"||play==="interrupted"){
    const text=play==="paused"?"Play stopped when you paused.":"Play stopped before "+name+" reached the yarn.";
    const ready=playReadiness?.();
    if(ready==="ready")return {text,action:"play",button:"Try play again"};
    if(ready==="unavailable")return {text:text+" No free yarn is within reach.",action:"habitat",button:"Open Habitat"};
    return {text};
  }
  if(pet.dailyMoment?.day===localDay(now)){
    const justDid:Record<MomentKind,string>={hello:"You said hello to ",food:"You left a snack for ",
      water:"You put out water for ",play:"You played with ",rest:"You made a quiet spot for "};
    return {text:justDid[pet.dailyMoment.kind]+name+" today. That’s plenty."};
  }
  if(!pet.dailyMoment&&typeof pet.adoptedAtMs==="number"&&now>=pet.adoptedAtMs&&now-pet.adoptedAtMs<90_000)
    return {text:name+" just moved in. Say hello whenever you’re ready.",action:"pet",button:"Say hello"};
  if(d.play>.56&&pet.personality.playfulness>.68&&playReadiness){
    const ready=playReadiness();
    if(ready==="ready")return {text:"There’s free yarn nearby if "+name+" wants to play.",action:"play",button:"Roll the yarn"};
    if(ready==="unavailable")return {text:"No free yarn within "+name+"’s reach. In Habitat you can place or move a ball.",action:"habitat",button:"Open Habitat"};
    return {text:name+" is busy right now. Play can wait."};
  }
  return {text:"Got a moment? "+name+" wouldn’t mind a hello.",action:"pet",button:"Say hello"};
}

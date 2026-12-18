import type {Personality,PetState} from "../core/types.js";

export interface StrokeCue {kind:"lean"|"restful";amount:number;}

// React only to a real, most recent accepted stroke. This does not start a
// care action or change timers; it is a pose layered on the existing sitter.
const smooth=(n:number)=>{
  const t=Math.max(0,Math.min(1,n));
  return t*t*(3-2*t);
};
export function strokeTemperament({playfulness,energy,patience}:Personality):StrokeCue["kind"]|undefined{
  if(playfulness>=.78&&energy>.54)return "lean";
  if(patience>=.71||energy<.35)return "restful";
}

export function strokeCue(p:PetState,now:number,reduced:boolean):StrokeCue|undefined{
  const at=p.strokeSeenMs,behavior=p.behavior;
  if(p.species!=="cat"||at===undefined||at!==p.lastPettingMs||at!==p.lastInteractionMs||p.body.held||!p.body.grounded||
    Math.abs(p.body.velocity.x)>=3||p.affect.valence<=.28||p.affect.stress>=.4||p.nookPhase||
    (behavior!=="idle"&&behavior!=="sit"&&behavior!=="perch"&&behavior!=="greet_pet"))return;
  const age=now-at;
  if(age<0||age>=1100||now-(p.greetingSinceMs??-Infinity)<1420||now-(p.kneadingSinceMs??-Infinity)<2100)return;
  const kind=strokeTemperament(p.personality);
  if(kind==="lean"){
    return {kind:"lean",amount:reduced?1:smooth(age/160)*smooth((1100-age)/335)};
  }
  if(kind==="restful"){
    return {kind:"restful",amount:reduced?1:smooth(age/340)*smooth((1100-age)/290)};
  }
}

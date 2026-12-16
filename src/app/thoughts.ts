import type { CortexIntention } from "../core/cortex.js";
import type { PetState } from "../core/types.js";

const lines = {
  hunger: ["Snack time?", "A little bite, please.", "My tummy’s rumbling."],
  thirst: ["A sip of water?", "I’m thirsty."],
  nap: ["Just five more minutes…", "Time for a nap."],
  play: ["One more game?", "Where’s my toy?", "Catch me!"],
  seek_attention: ["Can I sit with you?", "A little company?", "Hi, you."],
  settle: ["This spot feels nice.", "So cozy…"],
  explore: ["What’s over there?", "Did you see that?", "Let’s have a look."],
  stress: ["A quiet spot, please.", "I need a little space."]
};
type Cue = keyof typeof lines;

export function thoughtCue(pet:PetState):Cue|null {
  const d=pet.drives;
  if(pet.affect.stress>.5 || pet.frustration>.6) return "stress";
  if(d.thirst>.78) return "thirst";
  if(d.hunger>.8) return "hunger";
  if(d.fatigue>.75) return "nap";
  if(d.social>.78 && pet.bond>.3) return "seek_attention";
  if((d.play>.8 || pet.boredom>.7) && d.fatigue<.5) return "play";
  if(d.curiosity>.8) return "explore";
  return null;
}

function available(pet:PetState){
  return pet.body.grounded && !pet.body.held &&
    !["sleep","cuddle","eat","drink","hide","startle","groom"].includes(pet.behavior);
}

// Give each pet a turn. The cursor belongs to the habitat, so a group with
// identical needs can never put several speech bubbles on top of one another.
export class ThoughtBubbles {
  private current?:{id:string;element:HTMLElement;until:number;half:number;height:number};
  private next=18_000;
  private lastPet="";
  private lineIndex=new Map<Cue,number>();
  private revision=0;

  clear(){
    this.current?.element.remove();
    delete this.current;
    this.revision++;
  }

  async consider(pets:PetState[],now:number,reflect?:(pet:PetState)=>Promise<CortexIntention>){
    if(now<this.next||!pets.length||this.current)return;
    this.next=now+27_000;
    const start=(pets.findIndex(p=>p.id===this.lastPet)+1)%pets.length;
    const awake=pets.slice(start).concat(pets.slice(0,start)).filter(available);
    const pet=awake.find(p=>thoughtCue(p))??awake[0];
    if(!pet)return;
    const request=++this.revision;
    let cue=thoughtCue(pet);
    this.lastPet=pet.id;
    if(reflect){
      try{
        const intent=await reflect(pet);
        if(!cue && intent.confidence>=.55 && intent.kind!=="none")cue=intent.kind;
      }catch{/* An unavailable voice never interrupts care or the local cues. */}
    }
    if(request!==this.revision||!cue||!available(pet)||document.hidden)return;
    const choices=lines[cue],index=this.lineIndex.get(cue)??0;
    this.lineIndex.set(cue,(index+1)%choices.length);
    const el=document.createElement("div");
    el.className="thought-bubble";
    el.textContent=choices[index]!;
    el.style.visibility="hidden";
    document.body.append(el);
    this.current={id:pet.id,element:el,until:now+4400,half:Math.ceil(el.offsetWidth/2),height:el.offsetHeight};
  }

  update(pets:PetState[],offsetX:number,offsetY:number,now:number,scale=1){
    if(!this.current)return;
    const {id,element,until,half,height}=this.current;
    const pet=pets.find(p=>p.id===id);
    if(!pet||!available(pet)||now>until){this.clear();return;}
    const anchor=Math.round(pet.body.position.x-offsetX+pet.body.facing*15*scale);
    const y=Math.round(pet.body.position.y-offsetY-88*scale-8);
    const x=Math.min(innerWidth-half-8,Math.max(half+8,anchor));
    element.style.visibility=y<height+8?"hidden":"visible";
    element.style.left=x+"px";
    element.style.top=y+"px";
    element.style.setProperty("--tail",Math.min(half-10,Math.max(10,half+anchor-x))+"px");
  }
}

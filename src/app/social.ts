import type { PetOSSimulation } from "../core/simulation.js";
import type { EpisodicMemory } from "../core/types.js";
import { petBadge } from "./petBadge.js";

export function friendship(score:number){
  if(score<-.08)return "Rivals";
  if(score<-.005)return "A little wary";
  if(score<.008)return "Getting acquainted";
  if(score<.1)return "Warming up";
  if(score<.32)return "Friends";
  if(score<.58)return "Close friends";
  return "Inseparable";
}

export function memoryLabel(m:EpisodicMemory,other?:string){
  if(m.kind==="social"){
    const who=other??"a friend";
    switch(m.note.split(" ")[0]){
      case "play":return "Played with "+who;
      case "greet":return "Said hello to "+who;
      case "cuddle":return "Snuggled up to "+who;
      case "fight":return "Had a scuffle with "+who;
      case "share":return "Shared a cozy spot with "+who;
      case "steal":return "Had a tug of war with "+who;
      default:return "Spent time with "+who;
    }
  }
  switch(m.note){
    case "The user gave affectionate attention":return "Got a few head scratches";
    case "Was grabbed without warning":return "Got a surprise lift";
    case "Investigated a desktop surface":return "Found a spot to explore";
    case "Settled down to sleep":return "Curled up for a nap";
    default:return m.note;
  }
}

interface Moment {petId:string;atMs:number;message:string;detail?:string}

export function recentMoments(items:Moment[],limit=10){
  const result:Moment[]=[];
  for(const event of [...items].sort((a,b)=>b.atMs-a.atMs)){
    if(result.some(r=>r.petId===event.petId&&r.message===event.message&&r.atMs-event.atMs<300_000))continue;
    result.push(event);
    if(result.length===limit)break;
  }
  return result;
}

function el<K extends keyof HTMLElementTagNameMap>(tag:K,text?:string){
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  return node;
}

const time=new Intl.DateTimeFormat(undefined,{hour:"numeric",minute:"2-digit"});
const day=new Intl.DateTimeFormat(undefined,{month:"short",day:"numeric"});

export class Journal {
  private signature="";
  private roster=-1;
  private selected="";
  private current?:PetOSSimulation;
  private picker=document.querySelector<HTMLSelectElement>("#diary-companion")!;
  constructor(){
    this.picker.addEventListener("change",()=>{
      this.selected=this.picker.value;
      if(this.current)this.render(this.current);
    });
  }
  render(sim:PetOSSimulation){
    if(this.current!==sim){this.roster=-1;this.signature="";}
    this.current=sim;
    const pets=[...sim.pets.values()];
    const missing=!!this.selected&&!sim.pets.has(this.selected);
    if(this.roster!==sim.rosterVersion||this.picker.value!==this.selected){
      this.roster=sim.rosterVersion;
      const option=(id:string,name:string)=>{
        const item=el("option",name);item.value=id;return item;
      };
      const choices=[option("","All companions"),...pets.map(pet=>option(pet.state.id,pet.state.name))];
      if(missing)choices.push(option(this.selected,"Companion unavailable"));
      this.picker.replaceChildren(...choices);
      this.picker.value=this.selected;
    }
    const status=document.querySelector<HTMLElement>("#diary-scope-status")!;
    const scope=missing?"This companion is no longer in the room. Choose another companion to see their diary.":"";
    if(status.textContent!==scope)status.textContent=scope;
    const shown=this.selected?pets.filter(p=>p.state.id===this.selected):pets;
    const memories:Moment[]=[],milestones:Moment[]=[];
    const pairs:{a:string;b:string;stage:string}[]=[];
    for(const [index,p] of shown.entries()){
      const {id:petId,adoptedAtMs}=p.state;
      for(const other of this.selected?[]:shown.slice(index+1)){
        const peer=other.state.id;
        const score=(p.memory.relationshipWith(peer)+other.memory.relationshipWith(petId))/2;
        pairs.push({a:petId,b:peer,stage:friendship(score)});
      }
      if(adoptedAtMs>0)milestones.push({petId,atMs:adoptedAtMs,message:"Moved in"});
      for(const e of p.diary.recent)milestones.push({petId,atMs:e.atMs,message:e.title.replace(/^[^\p{L}\p{N}]+/u,""),detail:e.detail});
      for(const m of p.memory.recent(undefined,16)){
        if(milestones.some(e=>e.petId===petId&&e.detail===m.note))continue;
        memories.push({petId,atMs:m.atMs,message:memoryLabel(m,this.selected?undefined:sim.pets.get(m.subjectId??"")?.state.name)});
      }
    }
    const recent=recentMoments(memories),awards=recentMoments(milestones);
    const today=new Date().toDateString(),key=JSON.stringify([today,sim.rosterVersion,this.selected,pairs,recent,awards]);
    if(key===this.signature)return;
    this.signature=key;
    const face=(id:string)=>petBadge(sim.pets.get(id)!.state.species,sim.appearances.get(id)!);
    const graph=document.querySelector("#social-graph")!;
    const previous=graph.scrollTop;
    graph.replaceChildren();
    if(!this.selected&&!pairs.length)graph.append(el("small","Add a second pet to see their friendship grow."));
    for(const {a,b,stage} of pairs){
      const row=el("div"),faces=el("span"),copy=el("div");
      row.className="bond-row";
      faces.append(face(a),face(b));
      copy.append(el("strong",sim.pets.get(a)!.state.name+" & "+sim.pets.get(b)!.state.name),el("small",stage));
      row.append(faces,copy);
      graph.append(row);
    }
    (graph.parentElement!.querySelector("h2")!).hidden=!!this.selected;
    graph.scrollTop=previous;
    function timeline(target:string,items:Moment[],empty:string){
      const list=document.querySelector(target)!;
      list.replaceChildren();
      if(!items.length)list.append(el("small",empty));
      for(const {petId,atMs,message,detail} of items){
        const row=el("div"),copy=el("div"),date=new Date(atMs);
        row.className="log-row";
        const stamp=el("time",date.toDateString()===today?time.format(date):day.format(date));
        stamp.dateTime=date.toISOString();stamp.title=date.toLocaleString();
        copy.append(el("strong",sim.pets.get(petId)!.state.name),el("small",message));
        if(detail)copy.append(el("small",detail));
        row.append(face(petId),copy,stamp);
        list.append(row);
      }
    }
    timeline("#life-log",recent,missing?"No entries for this companion.":"No recent memories yet.");
    timeline("#diary-list",awards,missing?"No entries for this companion.":"Every new friend gets a spot here.");
  }
}

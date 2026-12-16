import {installTiles} from "./icons.js";
import {companionNote,temperament} from "../core/companions.js";
import { companionFrame } from "./pixelCat.js";
import {asset} from "./assets.js";
import type { PetOSSimulation } from "../core/simulation.js";
import type { PetOSSettings, PetState } from "../core/types.js";
import { renderPetPreview } from "./renderer.js";
import type { SettingsUI } from "./ui.js";
import type { InteractionKind } from "./interaction.js";
import { petBadge } from "./petBadge.js";

const apps = {
  pets: ["My pets", "pets.exe", 0], habitat: ["Habitat", "habitat.exe", 1],
  diary: ["Diary", "diary.txt", 2], photos: ["Photos", "photos.exe", 3],
  focus: ["Focus", "focus.exe", 4], settings: ["Settings", "settings.sys", 5],
  adopt: ["Manage pets", "adopt.exe", 7], create: ["Pet studio", "creator.exe", 0],
  packs: ["Pet packs", "packs.zip", 7]
} as const;
type App = keyof typeof apps;
const shortcuts: App[] = ["pets","habitat","diary","photos","focus"];
const moods: Record<string,string> = {
  walk:"Exploring", idle:"Watching", sit:"Relaxing", stretch:"Stretching", sleep:"Sleeping",
  groom:"Grooming", investigate:"Curious", eat:"Eating", drink:"Drinking", play_toy:"Playing",
  follow_pet:"Following", greet_pet:"Greeting", play_pet:"Playing", seek_user:"Visiting",
  run:"Running", hide:"Hiding", scratch:"Scratching", pounce:"Pouncing", stalk:"Stalking",
  chase_cursor:"Chasing", perch:"Perched", cuddle:"Cuddling", play_fight:"Wrestling", startle:"Surprised"
};
const get = <T extends HTMLElement=HTMLElement>(q:string)=>document.querySelector<T>(q)!;
const icon = (name:string)=>'<img alt="" src="'+asset("icons/"+name+".svg")+'">';
const art = (i:number)=>'<i aria-hidden="true" class="art a'+i+'"></i>';
const shortcut = (key:App)=>'<button data-open="'+key+'" aria-label="'+apps[key][0]+'" title="'+apps[key][0]+'">'+art(apps[key][2])+'<span>'+apps[key][0]+'</span></button>';
const gauges=[
  {label:"Fullness",color:"#80d5a0",symbol:"M1 5h2V3h3V2h4v1h1V2h2v7h-2V8h-1v1H6V8H3V7H1z",detail:"M4 4h1v1H4zM8 4h1v3H8z"},
  {label:"Hydration",color:"#77cafa",symbol:"M6 1h2v2h1v1h1v2h1v4h-1v1H9v1H5v-1H4v-1H3V6h1V4h1V3h1z",detail:"M5 6h1V5h1v2H6v2H5z"},
  {label:"Energy",color:"#ffc75a",symbol:"M7 1h4L8 6h3v1l-6 6H4l2-5H3V7z",detail:"M7 3h1L6 7H5z"},
  {label:"Happiness",color:"#ff93aa",symbol:"M2 3h1V2h3v1h2V2h3v1h1v4h-1v1h-1v1H9v1H8v1H6v-1H5V9H4V8H3V7H2z",detail:"M4 4h2v1H5v1H4z"}
];
function gaugeIcon(g:typeof gauges[number]){
  return '<svg aria-hidden="true" viewBox="0 0 14 14" shape-rendering="crispEdges"><path stroke="currentColor" stroke-width="1.6" fill="none" d="'+g.symbol+'"/><path fill="'+g.color+'" d="'+g.symbol+'"/><path fill="#fff" d="'+g.detail+'"/></svg>';
}
let noticeTimer=0;
export function notify(message:string) {
  const el=get("#notice");
  el.hidden=false;
  el.textContent=message;
  clearTimeout(noticeTimer);
  noticeTimer=window.setTimeout(()=>el.hidden=true,2600);
}

export function setupDesktop(sim:PetOSSimulation, settings:PetOSSettings, ui:SettingsUI,
  care:(id:string,action:InteractionKind)=>void, cancel:()=>void) {
  installTiles();
  const panel=get("#settings-panel"), task=get("#task"), start=get("#start"), menu=get("#start-menu");
  const portrait=get<HTMLCanvasElement>("#portrait canvas");
  let current:App="pets", selected="", minimized=false, moved=false;
  get("#shortcuts").innerHTML=shortcuts.map(shortcut).join("");
  menu.innerHTML=[...shortcuts,"adopt","settings"].map(key=>shortcut(key as App)).join("");
  get("#meters").innerHTML=gauges.map(g=>
    '<label style="--fill:'+g.color+'">'+gaugeIcon(g)+g.label+'<span aria-hidden="true"></span>'+
    '<i><meter aria-label="'+g.label+'" min="0" max="100" value="0"></meter></i></label>').join("");
  const sun=gaugeIcon({label:"Wake",color:"#ffbb54",symbol:"M6 1h2v2H6z M6 11h2v2H6z M1 6h2v2H1z M11 6h2v2h-2z M5 4h4v1h1v4H9v1H5V9H4V5h1z M2 2h2v2H2z M10 10h2v2h-2z M2 10h2v2H2z M10 2h2v2h-2z",detail:"M5 6h1V5h1v1H6v1H5z"});
  const careIcons:Record<string,string>={Feed:art(8),Water:art(12),Play:art(9),Brush:art(10),Call:art(11),Nap:art(13)};
  get("#care").innerHTML=Object.entries(careIcons).map(([label,image])=>
    '<button data-care="'+label.toLowerCase()+'">'+image+label+'</button>').join("");
  const restButton=get<HTMLButtonElement>("[data-care=nap]");
  function setMenu(open:boolean){
    menu.hidden=!open;
    start.setAttribute("aria-expanded",String(open));
  }
  start.onclick=()=>setMenu(menu.hidden);
  document.addEventListener("pointerdown",e=>{
    const el=e.target as Node;
    if(!menu.contains(el)&&!start.contains(el))setMenu(false);
  });
  function position(x:number,y:number) {
    moved=true;
    panel.style.left=Math.max(4,Math.min(innerWidth-panel.offsetWidth-7,x))+"px";
    panel.style.top=Math.max(4,Math.min(innerHeight-panel.offsetHeight-52,y))+"px";
    panel.style.transform="none";
  }
  function resetPosition() {
    moved=false;
    panel.style.left=panel.style.top=panel.style.transform="";
  }
  const bar=get("#titlebar"), grip=get("#grip");
  let offset:{x:number;y:number}|null=null;
  bar.onpointerdown=e=>{
    if(e.button!==0||panel.classList.contains("large")||((e.target as HTMLElement).closest("button")&&!grip.contains(e.target as Node)))return;
    bar.setPointerCapture(e.pointerId);
    const rect=panel.getBoundingClientRect();
    offset={x:e.clientX-rect.left,y:e.clientY-rect.top};
  };
  bar.onpointermove=e=>{if(offset)position(e.clientX-offset.x,e.clientY-offset.y);};
  bar.onlostpointercapture=()=>offset=null;
  grip.onkeydown=e=>{
    const delta:Record<string,number[]>={ArrowUp:[0,-16],ArrowDown:[0,16],ArrowLeft:[-16,0],ArrowRight:[16,0]};
    const d=delta[e.key];if(!d)return;
    e.preventDefault();
    const rect=panel.getBoundingClientRect();
    position(rect.left+d[0]!,rect.top+d[1]!);
  };
  const maximize=get("#maximize");
  maximize.onclick=()=>{
    const large=panel.classList.toggle("large");
    maximize.title=large?"Restore":"Maximize";
    maximize.setAttribute("aria-label",maximize.title);
    resetPosition();
  };
  window.addEventListener("resize",resetPosition);
  const shortcutsBar=get("#shortcuts");
  function markTabs(){
    for(const button of shortcutsBar.querySelectorAll("button")){
      const active=button.dataset.open===current;
      button.setAttribute("aria-pressed",String(active&&!panel.hidden));
      button.classList.toggle("minimized",active&&minimized);
    }
    task.hidden=shortcuts.includes(current)||panel.hidden&&!minimized;
  }
  function open(app:App) {
    cancel();
    setMenu(false);minimized=false;
    if(app!==current||!moved)resetPosition();
    current=app;
    panel.dataset.page=app;
    get("#titlebar h1").textContent=apps[app][0];
    task.innerHTML=art(apps[app][2])+apps[app][0];
    task.setAttribute("aria-label",apps[app][0]);
    task.hidden=false;
    task.setAttribute("aria-pressed","true");
    panel.querySelectorAll<HTMLElement>("[data-app]").forEach(el=>el.hidden=el.dataset.app!==app);
    get("#window-content").scrollTop=0;
    ui.open();markTabs();
    lastPortrait=-Infinity;
    refresh();
  }
  function close(minimize=false){
    minimized=minimize;
    setMenu(false);
    task.hidden=!minimized;
    task.setAttribute("aria-pressed","false");
    ui.close();markTabs();
  }
  get("#minimize").onclick=()=>close(true);
  get("#settings-close").onclick=()=>{task.hidden=true;minimized=false;markTabs();};
  get("#settings-open").onclick=()=>open("settings");
  task.onclick=()=>minimized?open(current):close(true);
  document.addEventListener("click",e=>{
    const app=(e.target as HTMLElement).closest<HTMLElement>("[data-open]")?.dataset.open as App|undefined;
    if(app&&app===current&&!panel.hidden&&shortcutsBar.contains(e.target as Node))close(true);
    else if(app)open(app);
  });
  const choice=()=>sim.pets.get(selected)??sim.pets.values().next().value;
  get("#edit-pet").onclick=()=>{
    const state=choice()?.state;
    if(!state)return;
    const look=sim.appearances.get(state.id);
    if(!look||look.sheet)return;
    ui.editPet(state,look);
    open("create");
  };
  get("#creator-cancel").onclick=()=>open(get("#creator-species").hidden?"pets":"adopt");
  let lineup=-1;
  function refreshPicker(){
    const picker=get("#pet-picker");
    const keys=[...sim.pets.keys()],signature=sim.rosterVersion;
    if(signature!==lineup){
      lineup=signature;
      picker.replaceChildren();
      if(keys.length>1&&keys.length<=4){
        for(const id of keys){
          const pet=sim.pets.get(id)!.state,look=sim.appearances.get(id)!;
          const b=document.createElement("button");
          b.title=pet.name;b.dataset.pet=id;b.setAttribute("aria-label","Show "+pet.name);
          b.append(petBadge(pet.species,look));
          b.onclick=()=>{selected=id;refresh();};
          picker.append(b);
        }
      }
    }
    for(const b of picker.querySelectorAll("button")){
      const pressed=String(b.dataset.pet===selected);
      if(b.getAttribute("aria-pressed")!==pressed)b.setAttribute("aria-pressed",pressed);
    }
    const count=get("#count"),text=(keys.indexOf(selected)+1)+" / "+keys.length;
    if(count.textContent!==text)count.textContent=text;
  }
  function cycle(step:number){
    const keys=[...sim.pets.keys()];
    selected=keys[(keys.indexOf(choice()?.state.id??"")+step+keys.length)%keys.length]??"";
    refresh();
  }
  get("#prev").onclick=()=>cycle(-1);
  get("#next").onclick=()=>cycle(1);
  get("#care").onclick=e=>{
    const kind=(e.target as HTMLElement).closest("button")?.dataset.care;
    const pet=choice();
    if(kind&&pet)care(pet.state.id,kind as InteractionKind);
    refresh();
  };
  get("#portrait").onclick=()=>{const pet=choice();if(pet)care(pet.state.id,"pet");};
  get("#pause").onclick=()=>{get("#enabled-toggle").click();refresh();};
  get("#mute").onclick=()=>{get("#sound-toggle").click();refresh();};
  function trayButton(selector:string,name:string,title:string){
    const btn=get(selector);
    if(btn.title===title)return;
    btn.innerHTML=icon(name);btn.title=title;btn.setAttribute("aria-label",title);
  }
  const clock=new Intl.DateTimeFormat("en-US",{hour:"numeric",minute:"2-digit"});
  function refresh(){
    const time=clock.format(new Date());
    if(get("#clock").textContent!==time)get("#clock").textContent=time;
    trayButton("#pause",settings.enabled?"pause-solid":"play",settings.enabled?"Pause pets":"Resume pets");
    trayButton("#mute",settings.sound?"volume-3":"volume-x",settings.sound?"Mute sounds":"Enable sounds");
    if(panel.hidden)return;
    if(current!=="pets"){
      if(current==="adopt"||current==="diary")ui.refreshPets(sim);
      return;
    }
    const pet=choice();
    if(!pet){open("adopt");return;}
    const state:PetState=pet.state;
    selected=state.id;
    const restAction=pet.napping?"wake":"nap";
    if(restButton.dataset.care!==restAction){
      restButton.dataset.care=restAction;
      restButton.innerHTML=pet.napping?sun+"Wake":art(13)+"Nap";
    }

    if(get("#pet-title").textContent!==state.name)get("#pet-title").textContent=state.name;
    get("#pet-title").title=state.name;
    const note=temperament(state.personality)+" · "+companionNote(state);
    if(get("#pet-trait").textContent!==note)get("#pet-trait").textContent=note;
    const pat="Pet "+state.name;
    if(get("#portrait").getAttribute("aria-label")!==pat){
      get("#portrait").setAttribute("aria-label",pat);get("#portrait").title=pat+" · Tap twice to knead";
    }
    get("#play-trick").hidden=state.species!=="cat"||!!sim.appearances.get(state.id)?.sheet;
    get("#care").querySelectorAll<HTMLButtonElement>("button").forEach(b=>b.disabled=!settings.enabled);
    get("#edit-pet").hidden=!!sim.appearances.get(state.id)?.sheet;
    refreshPicker();
    get<HTMLButtonElement>("#prev").disabled=get<HTMLButtonElement>("#next").disabled=sim.pets.size<2;
    const speed=Math.abs(state.body.velocity.x);
    const makingBiscuits=state.behavior==="sit"&&!settings.reducedMotion&&Date.now()-(state.kneadingSinceMs??-Infinity)<2100;
    const activity=state.body.held?"Held":!state.body.grounded?(state.species==="bird"?"Flying":state.species==="rabbit"?"Hopping":"Jumping"):
      speed>110?"Running":speed>8?"Walking":makingBiscuits?"Kneading":state.behavior==="walk"?"Watching":moods[state.behavior]??state.behavior.replaceAll("_"," ");
    const label=get("#portrait span"),text=settings.enabled?activity:"Paused";
    if(label.textContent!==text)label.textContent=text;
    const stats=[1-state.drives.hunger,1-state.drives.thirst,1-state.drives.fatigue,(1+state.affect.valence)/2];
    document.querySelectorAll<HTMLMeterElement>("#meters meter").forEach((el,i)=>{
      const n=Math.round(stats[i]!*100);
      if(el.title!==n+"%"){
        el.value=n;el.title=n+"%";el.style.setProperty("--amount",el.title);
        el.closest("label")!.querySelector("span")!.textContent=el.title;
      }
    });

  }
  // Portrait and desktop share the same pet state and animation cadence.
  let lastPortrait=-Infinity,shown="";
  let shownFrame:Uint8Array|undefined;
  function animatePortrait(t:number){
    requestAnimationFrame(animatePortrait);
    if(document.hidden||panel.hidden||current!=="pets")return;
    const pet=choice();
    if(!pet)return;
    const state=pet.state,art=sim.appearances.get(state.id);
    const frame=companionFrame(state);
    if(!art)return;
    if(shown===state.id&&lastPortrait!==-Infinity){
      if(!art.sheet&&frame&&frame===shownFrame)return;
      if(art.sheet&&(!settings.enabled||t-lastPortrait<(settings.maxFps===30?32:15)))return;
    }
    shown=state.id;
    shownFrame=frame;
    lastPortrait=t;
    renderPetPreview(portrait,state.species,art,state.behavior,t,state,settings.reducedMotion);
  }
  requestAnimationFrame(animatePortrait);
  window.setInterval(()=>{if(!document.hidden)refresh();},150);
  return {open,close,choice,select(id:string){selected=id;refresh();},escape(){
    if(!menu.hidden)setMenu(false);
    else if(!panel.hidden)close();
  }};
}

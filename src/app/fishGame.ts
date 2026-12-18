import {FishChase,FISH_GOAL,type Lane} from "../core/fishChase.js";
import type {Pet} from "../core/pet.js";
import type {PetOSSettings} from "../core/types.js";
import {palette,tiles} from "./icons.js";

const get=<T extends HTMLElement=HTMLElement>(id:string)=>document.querySelector<T>("#"+id)!;

/** Paint the entire toy, including its folding title bar, at native pixel
 * resolution. No native window handle, desktop API or screenshot is used. */
function paintToy(canvas:HTMLCanvasElement,game:FishChase){
  const c=canvas.getContext("2d")!;
  c.clearRect(0,0,64,64);
  const px=(x:number,y:number,w:number,h:number,color:string)=>{
    c.fillStyle=color;
    c.fillRect(Math.round(32+x),Math.round(32+y),w,h);
  };
  const {folding:q,reduced}=game;
  const fold=reduced?0:Math.min(1,q*2.5);
  const w=Math.round(18-12*fold),h=Math.round(14-12*fold);
  const ink="#35213c",paper="#fff6d9";
  if(fold<1){
    px(-w+1,-h+1,w*2+1,h*2+1,"#54314c");
    px(-w,-h,w*2+1,h*2+1,ink);
    px(-w+1,-h+1,w*2-1,h*2-1,"#afe9e6");
    px(-w+1,-h+1,w*2-1,Math.min(5,h),"#ff967b");
    px(-w+1,-h+Math.min(5,h),w*2-1,1,ink);
    if(h>8){
      px(w-6,-h+2,4,2,paper);
      px(w-6,-h+3,4,1,ink);
      for(let i=0;i<3;i++)px(-w+2+i*3,-h+2,2,2,i===0?ink:paper);
      px(-w+1,h-4,2*w-2,4,"#67bdd4");
      for(let i=0;i<4;i++)px(-w+2+i*7,h-5,3,1,"#67bdd4");
      px(-w+4,h-8,2,2,paper);
      px(w-4,h-12,1,1,paper);
    }
  }
  if(q<.84||reduced){
    const fish=tiles[14]!;
    const wave=reduced?0:Math.round(Math.sin(game.progress/114));
    for(let y=0;y<fish.length;y++){
      const row=fish[y]!;
      for(let x=0;x<row.length;x++){
        const color=palette[row[x]!];
        if(color)px((x-8)*game.facing,y-3+(x>12?wave:0)-3*fold,1,1,color);
      }
    }
  }
  if(!reduced&&q>0&&q<.97){
    const radius=6+Math.sqrt(q)*22;
    for(let i=0;i<7;i++){
      const a=i*Math.PI*2/7+.23;
      const x=Math.cos(a)*radius,y=Math.sin(a)*radius;
      const n=q>.62?1:2;
      px(x-n,y,n*2+1,1,"#ffe784");px(x,y-n,1,n*2+1,"#fff9c5");
    }
  }
  const unit=Math.max(1,Math.round(devicePixelRatio*(innerWidth<550?1:2)));
  const size=64*unit/devicePixelRatio;
  const {x,y}=game.location();
  const snap=(value:number)=>Math.round(value*devicePixelRatio)/devicePixelRatio;
  canvas.style.width=size+"px";
  canvas.style.height=size+"px";
  canvas.style.left=snap(x-size/2)+"px";
  canvas.style.top=snap(y-size/2)+"px";
}

interface Hooks{
  select:()=>Pet|undefined;
  lane:()=>Lane;
  begin:()=>void;
  finish:()=>void;
  caught:(scored:number,pet:Pet)=>void;
  notify:(text:string)=>void;
}

export function setupFishChase(canvas:HTMLCanvasElement,settings:PetOSSettings,hooks:Hooks){
  const start=get<HTMLButtonElement>("play-trick"),hud=get("chase");
  const throwButton=get<HTMLButtonElement>("toss-fish"),stop=get<HTMLButtonElement>("chase-end");
  const caption=get("chase-caption"),score=get("fish-score");
  const toy=get<HTMLCanvasElement>("paper-fish");
  const slots=Array.from(score.querySelectorAll("i"));
  let game:FishChase|null=null;
  function feedback(){
    if(!game)return;
    const {phase,pet,caught,waiting}=game;
    const name=pet.state.name;
    hud.dataset.phase=phase;
    const finished=phase==="finished";
    get("chase-name").textContent=finished?"Perfect catch!":"Fish chase";
    score.setAttribute("aria-label",caught+" of "+FISH_GOAL+" fish caught");
    slots.forEach((slot,i)=>slot.classList.toggle("caught",i<caught));
    caption.textContent=finished?name+" caught all three! Saved in Diary.":
      waiting?"Toss another fish or tap anywhere in the room.":
      phase==="fold"?name+" caught one!":
      game.gentle?name+" is waiting for the fish to get closer…":name+" is on the prowl…";
    throwButton.textContent=finished?"Play again":"Toss fish";
    throwButton.setAttribute("aria-disabled",String(!waiting));
    stop.textContent=finished?"Done":"Stop";
    toy.hidden=!game.visible;
  }
  function toss(x?:number){
    if(game?.toss(Date.now(),hooks.lane(),x))feedback();
  }
  function end(open=false){
    if(!game)return;
    game.cancel(Date.now());
    game=null;
    hud.hidden=toy.hidden=true;
    delete document.body.dataset.game;
    if(open){
      hooks.finish();
      start.focus({preventScroll:true});
    }
  }
  start.onclick=()=>{
    if(!settings.enabled){hooks.notify("Resume pets to play");return;}
    const pet=hooks.select();
    if(!pet||pet.state.species!=="cat")return;
    hooks.begin();
    game=new FishChase(pet,settings.reducedMotion);
    hud.hidden=false;
    document.body.dataset.game="fish";
    toss();
    throwButton.focus({preventScroll:true});
  };
  throwButton.onclick=()=>toss();
  stop.onclick=()=>end(true);
  canvas.addEventListener("pointerdown",e=>{
    if(!game)return;
    e.stopImmediatePropagation();
    if(e.isPrimary&&e.button===0)toss(e.clientX);
  },true);
  canvas.addEventListener("contextmenu",e=>{
    if(game){e.preventDefault();e.stopImmediatePropagation();}
  },true);
  window.addEventListener("keydown",e=>{
    if(!game||e.defaultPrevented)return;
    if(e.code==="Escape"){e.preventDefault();end(true);return;}
    if(e.code==="ArrowLeft"||e.code==="ArrowRight"){
      e.preventDefault();
      if(!e.repeat)toss(e.code==="ArrowLeft"?0:innerWidth);
    }
  });
  window.addEventListener("resize",()=>end());
  return {
    end,
    get active(){return game!==null;},
    get gaze(){return game?.visible?game.location():undefined;},
    update(now:number,dt:number){
      if(!game)return;
      const last=game.phase;
      if(game.tick(now,dt))hooks.caught(game.caught,game.pet);
      if(last!==game.phase)feedback();
      if(game.visible)paintToy(toy,game);
    }
  };
}

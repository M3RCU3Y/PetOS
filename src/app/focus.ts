import {focusAction,focusAt,minutes,type FocusAction} from "../core/focus.js";
import type {PetOSSettings} from "../core/types.js";
import type {PetOSSimulation} from "../core/simulation.js";
import {renderPetPreview} from "./renderer.js";

export function setupFocus(s:PetOSSettings,sim:PetOSSimulation,save:()=>void) {
  const get=<T extends HTMLElement=HTMLElement>(id:string)=>document.querySelector<T>("#focus-"+id)!;
  const work=get<HTMLInputElement>("work"),rest=get<HTMLInputElement>("break");
  const toggle=get("toggle"),stop=get("stop"),chip=get("chip"),track=get("track").firstElementChild as HTMLElement;
  const pet=get<HTMLCanvasElement>("pet"),label=get("label"),timer=get("status"),hint=get("hint");
  if(s.focusMode&&s.focusStartedAt===undefined)focusAction(s,"start",Date.now());
  const values=()=>{
    work.value=String(s.focusWorkMinutes);
    rest.value=String(s.focusBreakMinutes);
  };
  values();
  let key="",lastPose=-Infinity;
  function configure(){
    if(s.focusMode)return;
    s.focusWorkMinutes=minutes(work.valueAsNumber,120,25);
    s.focusBreakMinutes=minutes(rest.valueAsNumber,60,5);
    values();save();
  }
  work.onchange=rest.onchange=configure;
  function act(action:FocusAction){
    focusAction(s,action,Date.now());
    save();
  }
  toggle.onclick=()=>act(!s.focusMode?"start":s.focusPausedAt!==undefined?"resume":"pause");
  stop.onclick=()=>act("stop");
  return function update(now:number) {
    const {phase,paused,onBreak,remaining,total,text}=focusAt(s,now);
    const mode=paused?"Paused":!s.focusMode?"Ready":onBreak?"Break":"Focus";
    if(key!==mode+text){
      key=mode+text;
      timer.textContent=text;
      label.textContent=mode;
      chip.hidden=!s.focusMode;
      chip.textContent=text;
      chip.title=mode+" · "+text;
      chip.setAttribute("aria-label","Open timer, "+chip.title);
      chip.classList.toggle("break",onBreak);
      track.style.width=remaining*100/total+"%";
      toggle.textContent=!s.focusMode?"Start focus":paused?"Resume":"Pause";
      stop.hidden=!s.focusMode;
      work.disabled=rest.disabled=s.focusMode;
      hint.textContent=paused?"Resume when you’re ready.":!s.focusMode?
        "Pets settle down during work and visit on breaks.":onBreak?"Stretch your legs or give a pet a scratch.":
        "Quiet time. Your next break lasts "+s.focusBreakMinutes+(s.focusBreakMinutes===1?" minute.":" minutes.");
    }
    if(!document.hidden&&now-lastPose>=100&&pet.offsetWidth){
      const friend=sim.pets.values().next().value;
      lastPose=now;
      const look=friend&&sim.appearances.get(friend.state.id);
      if(friend&&look){
        const still=s.reducedMotion||paused||!s.enabled;
        renderPetPreview(pet,friend.state.species,look,onBreak?"sit":"sleep",still?0:performance.now(),undefined,still);
      }else pet.getContext("2d")?.clearRect(0,0,pet.width,pet.height);
    }
    return phase;
  };
}

import {fitPreview,renderPetPreview} from "./renderer.js";
import type {PetAppearance,PetOSSettings,PetState} from "../core/types.js";

type WelcomeSubject={state:PetState;appearance:PetAppearance};

/** A welcome, not an adoption wizard: the pet already exists. */
export function setupOnboarding(desktopReady:()=>boolean,settings:PetOSSettings,hasYarn:()=>boolean,
  chooseSubject:()=>WelcomeSubject|undefined,finish:(greetId:string|null,first:boolean)=>void){
  const dialog=document.querySelector<HTMLDialogElement>("#onboarding-room")!;
  const canvas=dialog.querySelector<HTMLCanvasElement>("#onboarding-preview")!;
  const greet=dialog.querySelector<HTMLButtonElement>("#onboarding-accept")!;
  const skip=dialog.querySelector<HTMLButtonElement>("#onboarding-skip")!;
  const look=dialog.querySelector<HTMLElement>(".welcome-look")!;
  const label=look.querySelector<HTMLElement>("span")!;
  const modeNote=dialog.querySelector<HTMLElement>("#onboarding-mode-note")!;
  let subject:WelcomeSubject|undefined;
  let raf=0,opener:HTMLElement|null=null,awaitingClose=false,isFirst=false,last=-Infinity;
  function paint(t:number){
    if(!dialog.open||!subject)return;
    if(!document.hidden&&(!settings.reducedMotion&&t-last>48||last===-Infinity)){
      last=t;
      fitPreview(canvas);
      renderPetPreview(canvas,subject.state.species,subject.appearance,"sit",t,undefined,settings.reducedMotion);
    }
    if(!settings.reducedMotion)raf=requestAnimationFrame(paint);
  }
  function completeClose(hi:boolean,restoreFocus=true){
    if(!awaitingClose)return;
    awaitingClose=false;
    cancelAnimationFrame(raf);
    if(restoreFocus&&opener?.isConnected&&!opener.closest("[hidden]"))opener.focus({preventScroll:true});
    finish(hi&&isFirst&&restoreFocus?subject?.state.id??null:null,isFirst&&restoreFocus);
    subject=undefined;
  }
  function close(hi:boolean,restoreFocus=true){
    if(!dialog.open)return;
    dialog.close();
    // Focus belongs to the dismissal gesture, not the queued close event:
    // a player may already have started their next keyboard command.
    completeClose(hi,restoreFocus);
  }
  greet.onclick=()=>close(true);
  skip.onclick=()=>close(false);
  dialog.addEventListener("cancel",e=>{e.preventDefault();close(false);});
  dialog.addEventListener("close",()=>{if(!dialog.open)completeClose(false);});
  new ResizeObserver(()=>{if(dialog.open){last=-Infinity;cancelAnimationFrame(raf);paint(performance.now());}}).observe(canvas);
  return {
    get open(){return dialog.open;},
    show(first=false){
      if(dialog.open)return;
      isFirst=first;
      subject=chooseSubject();
      const name=subject?.state.name;
      look.hidden=!subject;
      label.textContent=name??"";
      modeNote.textContent=desktopReady()?
        "If you use Desktop pets, choose Open pet room from the PetOS tray to come back.":
        "The Room keeps your companions company while PetOS is open.";
      const title=dialog.querySelector("#onboarding-title")!;
      const description=dialog.querySelector("#onboarding-description")!;
      title.textContent=first?(name?"Meet "+name:"Welcome to the loft"):"Life in the loft";
      description.textContent=first?
        (!name?"Your room is ready. Visit Manage pets when you’d like to add a companion.":
          !settings.enabled?"Your companions are paused. You can resume whenever you’re ready.":
          hasYarn()?"A quiet room and nowhere you need to be. Say hello, then try Play to roll the yarn.":
          "Say hello, catch a paper fish, or just let your companions do their thing.") :
        "My pets brings you to care and Fish chase. Habitat changes the scenery. There are no streaks or chores to catch up on.";
      greet.textContent=first&&name?"Say hello to "+name:"Back to the room";
      skip.hidden=!first||!name;
      opener=document.activeElement instanceof HTMLElement?document.activeElement:null;
      awaitingClose=true;
      dialog.showModal();
      last=-Infinity;
      paint(performance.now());
    },
    hide(){close(false,false);},
  };
}

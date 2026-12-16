import type {PetOSSettings} from "./types.js";

export type FocusAction="start"|"pause"|"resume"|"stop";
export function minutes(value:number,limit:number,fallback:number){
  return Number.isFinite(value)&&value>0?Math.max(1,Math.min(limit,Math.round(value))):fallback;
}
export function focusAction(s:PetOSSettings,action:FocusAction,now:number){
  if(action==="start"){
    s.focusMode=true;s.focusStartedAt=now;delete s.focusPausedAt;
  }else if(action==="stop"){
    s.focusMode=false;delete s.focusStartedAt;delete s.focusPausedAt;
  }else if(s.focusMode&&action==="pause"){
    s.focusPausedAt??=now;
  }else if(s.focusMode&&action==="resume"&&s.focusPausedAt!==undefined){
    s.focusStartedAt=(s.focusStartedAt??s.focusPausedAt)+Math.max(0,now-s.focusPausedAt);
    delete s.focusPausedAt;
  }
}

// Anchor both phases to the session start. Hidden tabs, sleep and reloads
// can skip any number of ticks without shifting the next break.
export function focusAt(s:PetOSSettings,now:number){
  const work=minutes(s.focusWorkMinutes,120,25)*60;
  const rest=minutes(s.focusBreakMinutes,60,5)*60;
  const paused=s.focusMode&&s.focusPausedAt!==undefined;
  const elapsed=s.focusMode?Math.max(0,Math.floor(((s.focusPausedAt??now)-(s.focusStartedAt??now))/1000)):0;
  const offset=elapsed%(work+rest),onBreak=offset>=work;
  const total=onBreak?rest:work;
  const remaining=(onBreak?work+rest:work)-offset;
  const phase=!s.focusMode||paused?"idle" as const:onBreak?"break" as const:"work" as const;
  const text=String(Math.floor(remaining/60)).padStart(2,"0")+":"+String(remaining%60).padStart(2,"0");
  return {phase,paused,onBreak,remaining,total,text};
}

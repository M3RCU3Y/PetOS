export type DesktopSampleStatus="not tried"|"waiting"|"received"|"scale mismatch"|"no reply";
export function matchingDisplayScale(dpr:number,reported:number):boolean {
  return Number.isFinite(dpr)&&dpr>0&&Number.isFinite(reported)&&reported>0&&Math.abs(dpr-reported)/reported<.06;
}
export function localDesktopCheck(input:{native:boolean;trayReady:boolean;drawn:boolean;sample:DesktopSampleStatus}):string[] {
  const sample:Record<DesktopSampleStatus,string>={
    "not tried":"No desktop display sample yet.",
    waiting:"Waiting for a display sample.",
    received:"The PetOS bridge returned a display sample.",
    "scale mismatch":"Waiting for the local display scale to match the bridge.",
    "no reply":"The bridge did not provide a current display sample."
  };
  return [
    input.native?"PetOS desktop bridge detected.":"Browser mode: desktop bridge features aren’t available.",
    input.trayReady?"PetOS received the tray event subscription.":"Tray event subscription not confirmed.",
    input.drawn?"PetOS drew a frame in this session.":"A PetOS frame hasn’t been drawn in this session.",
    sample[input.sample],
    "This doesn’t test real Windows click-through, tray clicks, display transitions, or sleep/resume."
  ];
}

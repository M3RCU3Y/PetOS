// This is a local wall-clock schedule, not an elapsed ten-hour timer.
// Both occurrences of a repeated DST hour are quiet; a skipped hour
// needs no special handling because the next real local hour is used.
export function quietHoursActive(enabled:boolean,now=new Date()):boolean{
  const hour=now.getHours();
  return enabled&&(hour>=22||hour<8);
}

export function describeSoundPreferences(sound:boolean,volume:number,scheduled:boolean,now:Date){
  const active=quietHoursActive(scheduled,now);
  const schedule=active?"Quiet hours active now.":scheduled?"Quiet hours scheduled.":"Quiet hours off.";
  const status=(!sound?"Muted manually. ":!volume?"Volume is zero. ":"")+schedule;
  const label=sound?(active?"Mute sounds manually (quiet hours are active)":"Mute sounds"):
    active?"Enable sounds (quiet hours still apply)":"Enable sounds";
  return {status,label,silent:!sound||!volume||active};
}

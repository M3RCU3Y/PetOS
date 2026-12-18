import type { PetAppearance, PetState } from "../core/types.js";
import type { IllustratedCatPose } from "./illustratedCat.js";

/** Authored vector geometry. All coordinates are local to the floor anchor.
 * Markings are clipped inside their parent part and move with that part. */
export const CAT_MODEL = {
  body: "M-25 -22 C-26 -34 -15 -37 -3 -35 C8 -36 20 -29 21 -19 L18 -10 C9 -6 -12 -7 -22 -12 Z",
  head: "M-13 -7 L-13 -20 Q-12 -23 -9 -20 L-3 -15 Q3 -17 8 -14 L15 -21 Q17 -22 17 -18 L18 -6 Q22 0 16 7 L12 10 Q3 14 -7 9 L-13 6 L-16 1 Z",
  headScale: .92, bodyScale: 1,
};
type Pose = { sit:number; sleep:number; tuck:number; dip:number; crouch:number; arch:number; bow:number; rotation:number; offset:number; reach:number; eye:number };
type Track = { pose:Pose; time:number; phase:number };
const tracks = new WeakMap<CanvasRenderingContext2D, Map<string,Track>>();
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
function color(hex:string, factor:number):string {
  const raw=hex.replace("#",""); const full=raw.length===3?raw.split("").map(x=>x+x).join(""):raw;
  const n=parseInt(full,16);return `rgb(${[n>>16&255,n>>8&255,n&255].map(v=>Math.round(Math.min(255,v*factor))).join(",")})`;
}
function shape(c:CanvasRenderingContext2D,path:string,fill:string,stroke:string,width=.8):void {
  const p=new Path2D(path);c.fillStyle=fill;c.fill(p);c.strokeStyle=stroke;c.lineWidth=width;c.stroke(p);
}
function oval(c:CanvasRenderingContext2D,x:number,y:number,rx:number,ry:number,fill:string):void {
  c.fillStyle=fill;c.beginPath();c.ellipse(x,y,rx,Math.max(.05,ry),0,0,Math.PI*2);c.fill();
}
function line(c:CanvasRenderingContext2D,path:string,stroke:string,width:number):void {
  c.strokeStyle=stroke;c.lineWidth=width;c.stroke(new Path2D(path));
}
export function sampleRigPose(p:PetState,q:IllustratedCatPose):Pose {
  return {sit:q.sitting?1:0,sleep:q.lying?1:0,tuck:q.loaf?1:0,dip:q.headDip,crouch:q.crouch,
    arch:q.arch,bow:q.bow,rotation:q.vertical?-1.15:q.hanging?1.25:0,offset:q.peeking?24:0,
    reach:q.pawReach,eye:q.eyeOpen};
}

/** Continuous articulation: no frame crops, crossfades, or silhouette swaps. */
export function drawRigCat(c:CanvasRenderingContext2D,p:PetState,a:PetAppearance,q:IllustratedCatPose,t:number,reduced=false):void {
  let map=tracks.get(c);if(!map){map=new Map();tracks.set(c,map);}
  const target=sampleRigPose(p,q);let state=map.get(p.id);
  if(!state){state={pose:{...target},time:t,phase:0};map.set(p.id,state);}
  const dt=Math.max(0,Math.min(64,t-state.time));state.time=t;
  const blend=reduced?1:1-Math.exp(-dt/105);
  for(const key of Object.keys(target) as (keyof Pose)[])state.pose[key]=mix(state.pose[key],target[key],blend);
  const r=state.pose,speed=Math.abs(p.body.velocity.x),moving=p.body.grounded&&speed>8;
  state.phase+=dt/1000*(moving?speed/5.6:0);
  const phase=state.phase,quiet=Math.max(r.sleep,r.tuck,r.sit),stride=moving&&!reduced?(1-quiet)*8.8:0;
  const breath=reduced?0:Math.sin(t/820)*.27;
  const ink=color(a.coat,.48),dark=color(a.coat,.70),light=color(a.coat,1.12);
  const point=a.markings==="patched",white=a.markings==="tuxedo";
  c.save();c.lineCap="round";c.lineJoin="round";c.translate(0,r.offset);c.rotate(r.rotation);
  const bodyY=r.crouch*7+r.sleep*12+r.tuck*6-r.arch*4+breath;
  c.save();c.translate(-r.sit*5,bodyY);c.scale(CAT_MODEL.bodyScale*(1+r.bow*.14),1-r.sleep*.22);
  // Tail is a connected spline, animated at the tip rather than a rotating image.
  const sway=reduced?0:Math.sin(t/(q.tailFast?220:650))*Math.min(5,q.tailWagAmp);
  const tailTop=-47+quiet*27-q.tailLift*5;
  const tail=`M-22 -19 C-37 -23 -37 ${tailTop+8} -32 ${tailTop} C-28 ${tailTop-6} ${-23+sway} ${tailTop-3} ${-27+sway} ${tailTop+2}`;
  line(c,tail,ink,7.8);line(c,tail,point?a.accent:light,6.2);
  // Back legs are shaded and offset to establish a three-quarter view.
  function leg(x:number,offset:number,back:boolean):void {
    // During stance, a paw travels backwards at world speed, cancelling the
    // moving body's translation. Only the returning paw lifts off the floor.
    const cycle=((phase+offset)%(Math.PI*2))/(Math.PI*2);
    const swing=Math.max(0,(cycle-.5)*2),ease=swing*swing*(3-2*swing);
    const step=cycle<.5?stride*(1-4*cycle):stride*(-1+2*ease);
    const lift=cycle<.5?0:Math.sin(swing*Math.PI)*stride*.55;
    const floor=-bodyY-2-lift;
    const toe=x+step+(x>0?r.reach*8:0)+r.sleep*6;
    const fur=back?dark:a.coat;
    const outline=`M${x-4} -17 Q${x-7} -10 ${toe-4} ${floor-3} Q${toe-5} ${floor+3} ${toe+3} ${floor+2} Q${toe+7} ${floor+1} ${toe+4} ${floor-3} L${x+4} -17`;
    c.fillStyle=fur;c.fill(new Path2D(outline+" Z"));line(c,outline,ink,.7);
    if(white||point)oval(c,toe,floor,4,2,back?color(a.accent,.83):a.accent);
    line(c,`M${toe+1} ${floor} l0 1.5`,ink,.45);
  }
  leg(-13,Math.PI,true);leg(14,0,true);
  c.save();c.translate(0,-r.sit*4);c.scale(1-r.sit*.17,1+r.sit*.13);
  const bodyPath=new Path2D(CAT_MODEL.body);
  const fill=c.createLinearGradient(0,-36,0,-7);fill.addColorStop(0,light);fill.addColorStop(.6,a.coat);fill.addColorStop(1,dark);
  c.fillStyle=fill;c.fill(bodyPath);c.strokeStyle=ink;c.lineWidth=.85;c.stroke(bodyPath);
  c.save();c.clip(bodyPath);
  if(white)oval(c,17,-16,11,18,a.accent);
  if(point){oval(c,-17,-19,12,16,a.accent);}
  if(a.markings==="tabby"){
    for(let i=0;i<5;i++){const x=-19+i*7;line(c,`M${x} -36 q-6 8 1 12 q5 4 0 10`,dark,2.6);}
    line(c,"M-18 -31 Q-5 -39 10 -28",dark,1.7);
  }
  c.restore();c.restore();leg(-18,0,false);leg(9,Math.PI,false);
  c.restore();
  // A single head keeps its features and markings through every behavior.
  c.save();c.translate(16-r.sit*7-r.sleep*3+r.dip*4,-32+bodyY+r.dip*12-r.sit*7+r.sleep*4+r.bow*5+q.headBob*.25);
  c.rotate(r.sleep*.19+r.dip*.15);c.scale(CAT_MODEL.headScale,CAT_MODEL.headScale);
  shape(c,CAT_MODEL.head,point?a.accent:light,ink,.85);
  shape(c,"M-11 -17 L-10 -9 L-4 -13 Z","#bc8b85",ink,.4);
  shape(c,"M14 -18 L9 -12 L15 -9 Z","#bc8b85",ink,.4);
  if(a.markings==="tabby"){
    line(c,"M-4 -14 L-2 -8 M2 -15 L2 -9 M7 -14 L5 -8",dark,1.7);
    line(c,"M-13 -2 l5 2 M17 -1 l-4 2",dark,1.5);
  }
  oval(c,1,5,6,3,white?a.accent:color(point?a.accent:a.coat,1.22));oval(c,9,5,5,3,white?a.accent:color(point?a.accent:a.coat,1.22));
  for(const x of [-4,11]){
    if(r.eye<.18)line(c,`M${x-2.4} 0 q2.4 2 4.8 0`,ink,.9);
    else {oval(c,x,0,2.5,2*r.eye,ink);oval(c,x,.15,1.8,1.5*r.eye,a.eye);oval(c,x+q.pupilX*.6,.1, .65,1.65*r.eye,"#302e2b");oval(c,x-.6,-.65,.5,.45,"#fff5e6");}
  }
  shape(c,"M3 3 L7 3 L5 5 Z","#a97775",ink,.35);
  line(c,"M5 5 v1.5 m0 0 q-2 2 -3 0 m3 0 q2 2 3 0",ink,.45);
  line(c,"M-6 5 l-10 -1 M-6 7 l-9 2 M13 5 l8 -1 M13 7 l8 2",color(a.accent,.7),.45);
  if(q.licking)oval(c,6,8,1.2,1.8,"#d59596");
  if(q.carry)oval(c,7,12,4,4,"#be8574");
  if(q.party)shape(c,"M-5 -15 L2 -34 L10 -15 Z","#bd8d72",ink,.65);
  c.restore();c.restore();
  if(map.size>64)for(const[id,track]of map)if(t-track.time>60000)map.delete(id);
}

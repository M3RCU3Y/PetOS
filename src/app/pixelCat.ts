import type {PetAppearance,PetState} from "../core/types.js";
import type {IllustratedCatPose} from "./illustratedCat.js";
import {catHead,catPalette,drawCatPixels,strideLength,type Pose} from "./catDrawing.js";
import {companionPalette,companionPixels} from "./companionDrawing.js";
export {catPalette} from "./catDrawing.js";

export const PIXEL_CAT={width:64,height:48,anchorX:32,anchorY:44};
export const CAT_CLIPS={
  idle:{frames:8,fps:3},walk:{frames:12,fps:17},run:{frames:12,fps:34},
  sit:{frames:8,fps:3},sleep:{frames:8,fps:2},groom:{frames:8,fps:8},
  eat:{frames:8,fps:7},investigate:{frames:12,fps:6},stalk:{frames:12,fps:10},pounce:{frames:6,fps:12},
  climb:{frames:8,fps:10},hang:{frames:6,fps:4},peek:{frames:6,fps:4},
  stretch:{frames:8,fps:4},startle:{frames:6,fps:8},scratch:{frames:8,fps:12},
  play:{frames:8,fps:8},wave:{frames:12,fps:10},
  knead:{frames:12,fps:16},yawn:{frames:12,fps:10},
  blink:{frames:12,fps:9},ear_flick:{frames:12,fps:10},loaf:{frames:8,fps:3},
  hungry:{frames:12,fps:7},drink:{frames:8,fps:9},swat:{frames:12,fps:12}
};
export type CatClip=keyof typeof CAT_CLIPS;
const {abs,cos,sin,PI,min,max}=Math;
const TAU=2*PI;
/** A quick swivel, a listening hold, then a soft return. */
export function earFlickEnvelope(t:number):number{
  if(t<=0||t>=1)return 0;
  if(t<.22)return t/.22;
  if(t<=.54)return 1;
  const u=(t-.54)/.46;
  return 1-u*u*(3-2*u);
}
const aliases:Record<string,CatClip>={perch:"sit",hide:"stalk",play_toy:"play",cuddle:"sleep",jump:"pounce"};
export function resolvePixelClip(p:PetState,q?:IllustratedCatPose):CatClip{
  if(p.body.held)return "hang";
  if(p.behavior==="climb"||p.behavior==="hang"||p.behavior==="peek")return p.behavior;
  if(!p.body.grounded)return "pounce";
  if(p.behavior==="sleep")return "sleep";
  if(abs(p.body.velocity.x)>8)return p.behavior==="stalk"?"stalk":abs(p.body.velocity.x)>110?"run":"walk";
  if(q?.loaf)return "loaf";
  if(p.behavior==="walk"||p.behavior==="run"||p.behavior==="pounce")return "idle";
  return Object.hasOwn(CAT_CLIPS,p.behavior)?p.behavior as CatClip:aliases[p.behavior]??"idle";
}

export function poseFor(clip:CatClip,step:number,clock:number,moving:boolean):Pose{
  const wave=sin(clock),paw=(1-cos(clock))/2;
  const greeting=clip==="wave"?min(1,paw*2)*(.88+.12*cos(clock*2)):0;
  const kneading=clip==="knead",yawning=clip==="yawn",loaf=clip==="loaf";
  const curious=clip==="investigate",hungry=clip==="hungry",lap=clip==="drink",bat=clip==="swat";
  // A little anticipation, one quick swat, then a much slower recovery.
  const extension=bat?max(0,sin(min(1,max(0,(step-.24)/.63))*PI))**.65:0;
  const lick=hungry?max(0,sin((step-.42)*TAU*1.8))*(step>.42?1:0):lap?paw:0;
  return {turn:0,step,walk:+moving,run:+(clip==="run"),sit:+(clip==="sit"||clip==="groom"||clip==="wave"||kneading||yawning||hungry||clip==="blink"||clip==="ear_flick"),
    curl:loaf?.76:+(clip==="sleep"),low:bat?.48*(1-extension):+(clip==="stalk"),bow:clip==="stretch"?.83+paw*.17:0,
    lift:clip==="scratch"?.48+.52*paw:clip==="play"?paw*.65:bat?extension*.69:0,
    reach:clip==="scratch"?.81:clip==="play"?paw:extension,groom:clip==="groom"?.9+.1*wave:0,
    hang:+(clip==="hang"),air:+(clip==="pounce"),peek:+(clip==="peek"),climb:+(clip==="climb"),
    wag:wave,tip:cos(clock),breath:moving?0:wave*.57,blink:clip==="sleep"?1:clip==="blink"?min(1,paw**3*1.48):yawning?min(1,paw*2.1):loaf?paw*.45:0,
    gaze:curious?.44:hungry?wave*.89:0,ears:clip==="sleep"?.38:+(clip==="startle"),
    flick:clip==="ear_flick"?earFlickEnvelope((step-.12)/.69):0,lick,
    dip:curious?.16+paw*.22:lap?.83+paw*.14:hungry?.08+max(0,wave)*.12:kneading?.21-.09*abs(wave):clip==="eat"?.86+paw*.14:clip==="groom"?.4+paw*.25:0,
    arch:+(clip==="startle"),joy:clip==="groom"||kneading?1:greeting,carry:false,party:false,
    wave:greeting,knead:kneading?wave:0,yawn:yawning?paw:0,tilt:curious?.78+wave*.28:hungry?wave*.65:kneading?wave*.6:greeting,flight:clip==="pounce"?-cos(clock):0,land:0,tailUp:+(moving||bat)};
}

export function pixelCatFrame(a:PetAppearance,clip:CatClip,frame:number){
  const n=CAT_CLIPS[clip].frames;
  const step=((frame%n)+n)%n/n;
  return drawCatPixels(a,poseFor(clip,step,step*TAU,["walk","run","stalk"].includes(clip)));
}
export function frameRgba(a:PetAppearance,clip:CatClip,frame:number){
  const indices=pixelCatFrame(a,clip,frame),palette=catPalette(a).map(c=>parseInt(c.slice(1),16));
  const rgba=new Uint8ClampedArray(64*48*4);
  indices.forEach((index,i)=>{
    if(!index)return;
    const n=palette[index]!;
    rgba[i*4]=n>>16;rgba[i*4+1]=(n>>8)&255;rgba[i*4+2]=n&255;rgba[i*4+3]=255;
  });
  return rgba;
}

// Only the optional workshop export assembles a sheet. No images are loaded,
// cropped, scaled or swapped while a cat is on the desktop.
export function pixelCatAtlas(a:PetAppearance):HTMLCanvasElement {
  const canvas=document.createElement("canvas");
  canvas.width=64*12;canvas.height=48*Object.keys(CAT_CLIPS).length;
  const c=canvas.getContext("2d")!;
  Object.entries(CAT_CLIPS).forEach(([clip,info],row)=>{
    for(let i=0;i<info.frames;i++){
      const image=c.createImageData(64,48);
      image.data.set(frameRgba(a,clip as CatClip,i));
      c.putImageData(image,i*64,row*48);
    }
  });
  return canvas;
}

function paint(c:CanvasRenderingContext2D,pixels:Uint8Array,colors:string[]){
  // Batch contiguous runs of a single colour rather than paint individual dots.
  let last=0;
  for(let i=0;i<pixels.length;){
    const col=pixels[i]!;
    if(!col){i++;continue;}
    const start=i++;
    while(i%64&&pixels[i]===col)i++;
    if(col!==last){c.fillStyle=colors[col]!;last=col;}
    c.fillRect(start%64-32,(start>>6)-44,i-start,1);
  }
}
export function paintPixelFrame(c:CanvasRenderingContext2D,a:PetAppearance,clip:CatClip,frame:number,x:number,y:number,scale=1,facing=1){
  c.save();c.translate(Math.round(x),Math.round(y));c.scale(facing*scale,scale);
  paint(c,pixelCatFrame(a,clip,frame),catPalette(a));c.restore();
}

export function paintCatHead(c:CanvasRenderingContext2D,a:PetAppearance){
  c.save();c.translate(16,29);
  paint(c,catHead(a,poseFor("idle",0,0,false)),catPalette(a));
  c.restore();
}
export function paintFriendHead(c:CanvasRenderingContext2D,type:Exclude<PetState["species"],"cat">,a:PetAppearance){
  c.save();
  c.translate(16,type==="rabbit"?28:27);
  paint(c,companionPixels(type,poseFor("idle",0,0,false),true),companionPalette(type,a));
  c.restore();
}

interface Track {
  time:number;x:number;pose:Pose;facing:number;turnAt:number;clock:number;step:number;walking:boolean;
  fallingSpeed:number;landAt:number;impact:number;
}
const displayed=new WeakMap<PetState,{facing:number;pixels:Uint8Array;colors:string[];unit:number}>();
/** Use the frame identity to skip duplicate paints of a paused portrait. */
export function companionFrame(p:PetState){return displayed.get(p)?.pixels;}
export function pixelHit(p:PetState,dx:number,dy:number,padding=3):boolean|undefined{
  const pose=displayed.get(p);
  if(!pose)return undefined;
  const x=32+Math.floor(dx*pose.facing/pose.unit),y=44+Math.floor(dy/pose.unit);
  const r=Math.ceil(padding/pose.unit);
  for(let j=max(0,y-r);j<=min(47,y+r);j++)
    for(let i=max(0,x-r);i<=min(63,x+r);i++)
      if(pose.pixels[j*64+i])return true;
  return false;
}
const tracks=new WeakMap<CanvasRenderingContext2D,Map<string,Track>>();
const channels=["walk","run","sit","curl","low","bow","lift","reach","groom","hang","air","peek","climb",
  "wag","flick","breath","blink","gaze","ears","tip","dip","arch","joy","tilt","wave","knead","yawn","tailUp","lick"] as const;

export function advanceCat(track:Track|undefined,p:PetState,pose:IllustratedCatPose,t:number,scale:number,reduced:boolean):Track{
  const b=p.body, speed=abs(b.velocity.x), dt=track?min(80,max(0,t-track.time)):0;
  const moving=p.behavior!=="sleep"&&b.grounded&&!b.held&&speed>(track?.walking?3:6);
  const clip=moving&&speed<=8?"walk":resolvePixelClip(p,pose);
  const seed=Array.from(p.id).reduce((h,c)=>(Math.imul(h,31)+c.charCodeAt(0))>>>0,1)%3031;
  const clock=reduced?0:(track?.clock??seed/450)+dt/(pose.tailFast?345:470);
  const action=clip==="drink"?clock*4.6:clip==="groom"||clip==="eat"?clock*3:clip==="scratch"?clock*5:clip==="play"?clock*3.5:clock;
  const distance=track?abs(b.position.x-track.x):0;
  const travelled=p.id.startsWith("preview:")?speed*dt/1000:min(distance,speed*.08+1);
  // Integrate displacement in coat pixels. The painter uses the same
  // stride length, including during a walk-to-run transition.
  const stride=strideLength(track?.pose.run??+(clip==="run"));
  const step=reduced?0:((track?.step??0)+(moving?travelled/(stride*scale):clip==="climb"?dt/620:0))%1;
  const next=poseFor(clip,step,action,moving);
  next.wag=sin(clock)*min(1,pose.tailWagAmp/2.5);next.tip=cos(clock*1.3);next.breath=moving?0:.6*sin(clock*.93);
  next.flick=reduced?0:pose.earTwitch;
  next.ears=clip==="sleep"?max(.38,pose.earBack):pose.earBack;
  next.gaze=reduced||moving&&clip!=="stalk"?0:pose.pupilX*b.facing;
  next.blink=clip==="sleep"?1:reduced?0:1-pose.eyeOpen;
  next.joy=clip==="groom"||pose.bow===.25?1:0;
  next.carry=pose.carry;next.party=!!pose.party;
  if(!moving&&clip==="idle"){next.low=pose.crouch;next.bow=pose.bow;next.dip=pose.headDip+pose.headBob*.1;}
  if(!reduced&&(clip==="idle"||clip==="sit"))next.dip+=(pose.pupilY??0)*.09;
  if(clip==="scratch")next.lift=pose.pawReach;
  // A hungry cat tests the air, glances down, then licks its lips. Leave
  // long quiet holds between gestures and keep meals visually separate.
  if((clip==="sit"||clip==="idle")&&!moving&&!reduced&&p.drives?.hunger>.55&&!pose.greeting&&pose.kneading===undefined){
    const sniff=(clock/3.15)%7;
    if(sniff<1){
      const want=poseFor("hungry",sniff,sniff*TAU,false);
      next.dip=want.dip;next.gaze=want.gaze;next.tilt=want.tilt;next.lick=want.lick;
    }
  }
  if(!reduced&&pose.bat&&b.grounded&&!b.held){
    next.lift=Math.max(next.lift,pose.bat*.66);
    next.reach=Math.max(next.reach,pose.bat);
    next.dip=Math.max(next.dip,pose.bat*.19);
    next.tailUp=1;
  }
  if(clip==="investigate"&&reduced){next.gaze=.44;next.tilt=.88;}
  if((!reduced||(p.greetingSinceMs!==undefined&&pose.greeting!==undefined))&&!moving&&(clip==="idle"||clip==="sit")){
    next.wave=pose.greeting??0;
    if(next.wave>0){next.sit=1;next.bow=0;next.dip=0;}
    next.tilt=next.wave>0?next.wave:next.gaze*.95;
  }
  if(!reduced&&!moving&&clip==="sit"&&pose.kneading!==undefined){
    next.knead=pose.kneading;
    next.wave=0;next.joy=1;
    next.tilt=next.knead*.7;
    next.dip=.21-.09*abs(next.knead);
  }
  if(!reduced&&clip==="stretch"&&pose.yawn!==undefined){
    next.yawn=pose.yawn;
    next.blink=min(1,next.yawn*2.1);
    next.joy=0;
    next.sit=min(1,next.yawn*2.6);
    next.bow*=1-next.sit;
  }
  // A falling kitten reaches with the front feet before the hind feet.
  // Record the incoming speed since physics zeroes it on contact.
  const fallingSpeed=clip==="pounce"&&!reduced?max(0,b.velocity.y):0;
  let landAt=track?.landAt??-Infinity,impact=track?.impact??0;
  if(b.grounded&&track&&track.fallingSpeed>25&&!b.held&&!reduced&&t-track.time<150){
    landAt=t;impact=min(1,track.fallingSpeed/270);
  }
  if(pose.greetingBlink!==undefined&&!moving&&clip==="sit")next.blink=Math.max(next.blink,pose.greetingBlink);
  if(reduced||!b.grounded||b.held)impact=0;
  const recovery=min(1,max(0,(t-landAt)/240));
  next.land=impact*(1-recovery)**2*(1+2*recovery);
  next.flight=reduced?0:min(1,max(-1,b.velocity.y/250));
  if(reduced){next.lick=0;next.reach=0;next.lift=0;next.breath=0;next.dip=clip==="eat"||clip==="drink"?.94:clip==="investigate"?.22:0;next.bow=clip==="stretch"?1:0;}
  // Show a stable contact pose without a looping or tweened swat.
  if(reduced&&pose.bat&&b.grounded&&!b.held){
    next.reach=pose.bat;next.lift=pose.bat*.40;
  }
  // The playful lean banks the cheek with open, squinty eyes and a gently
  // curled tail. The patient version stays planted and eases its eyes shut.
  // Both are holds, never loops, when reduced motion is enabled.
  if(pose.stroke&&!moving&&(clip==="idle"||clip==="sit")){
    const {kind,amount:f}=pose.stroke,lean=kind==="lean";
    next.joy=0;next.wave=0;
    next.dip=f*(lean?.42:.16);
    next.tilt=f*(lean?.92:0);
    next.gaze=f*(lean?.38:0);
    next.blink=Math.max(next.blink,f*(lean?.58:1));
    next.bow=f*(lean?.12:0);
    next.wag=lean?next.wag*(1-f)+f*.39:next.wag*(1-f);
    next.tip=lean?next.tip*(1-f)+f*.58:next.tip*(1-f);
  }
  let facing=track?.facing??b.facing,turnAt=track?.turnAt??t;
  if(b.facing===facing)turnAt=t;
  // Centre the head and bring the tail behind the body before changing
  // sides. A one-frame target reversal leaves the cat facing the same way.
  if(pose.nookSniff!==undefined&&!moving){
    next.dip=pose.nookSniff;next.low=.38;next.gaze=0;next.blink=.24;
  }
  if(pose.nookCurl!==undefined&&!moving){
    next.curl=pose.nookCurl;next.sit=1-pose.nookCurl;next.blink=pose.nookCurl*.75;
  }
  let turn=track?.pose.turn??0;
  if(reduced||b.held){facing=b.facing;turn=0;}
  else if(b.facing!==facing&&t-turnAt>35){
    turn=min(1,turn+dt/95);
    if(turn===1){facing=b.facing;turnAt=t;}
  }else turn=max(0,turn-dt/105);
  next.turn=turn;
  if(track&&!reduced){
    for(const key of channels){
      const ms=key==="blink"?22:key==="flick"||key==="lick"?36:key==="air"||key==="walk"||key==="lift"||key==="wave"||key==="knead"?48:
        key==="curl"||key==="sit"?120:key==="tailUp"?165:78;
      const d=next[key]-track.pose[key];
      if(abs(d)>.0001)next[key]-=d*Math.exp(-dt/ms);
    }
  }
  if(b.grounded)next.air=0;
  return {time:t,x:b.position.x,pose:next,facing,turnAt,clock,step,walking:moving,fallingSpeed,landAt,impact};
}

function animatePixels(c:CanvasRenderingContext2D,p:PetState,a:PetAppearance,q:IllustratedCatPose,t:number,reduced=false){
  let live=tracks.get(c);
  if(!live){live=new Map();tracks.set(c,live);}
  const unit=a.scale*2;
  const track=advanceCat(live.get(p.id),p,q,t,unit,reduced);
  live.set(p.id,track);
  if(live.size>64)for(const [id,v] of live)if(t-v.time>60000)live.delete(id);
  return track;
}
function display(c:CanvasRenderingContext2D,p:PetState,facing:number,pixels:Uint8Array,colors:string[],unit:number){
  displayed.set(p,{facing,pixels,colors,unit});
  c.save();c.scale(facing,1);
  paint(c,pixels,colors);c.restore();
}
export function drawPixelCat(c:CanvasRenderingContext2D,p:PetState,a:PetAppearance,q:IllustratedCatPose,t:number,reduced=false){
  const track=animatePixels(c,p,a,q,t,reduced);
  display(c,p,track.facing,drawCatPixels(a,track.pose),catPalette(a),a.scale*2);
}
export function drawPixelFriend(c:CanvasRenderingContext2D,p:PetState,a:PetAppearance,q:IllustratedCatPose,t:number,reduced=false){
  if(p.species==="cat")return;
  const {pose,facing}=animatePixels(c,p,a,q,t,reduced);
  if(p.species==="bird"&&!reduced&&pose.air)pose.wag=sin(t/59);
  display(c,p,facing,companionPixels(p.species,pose),companionPalette(p.species,a),a.scale*2);
}

// Reuse the exact pose already drawn in the habitat, including blinks and gait.
export function paintPortrait(c:CanvasRenderingContext2D,p:PetState,a:PetAppearance,x:number,y:number){
  const current=displayed.get(p);
  if(!current)return false;
  const scale=Math.round(a.scale*2);
  c.save();c.translate(Math.round(x),Math.round(y));c.scale(current.facing*scale,scale);
  paint(c,current.pixels,current.colors);c.restore();
  return true;
}

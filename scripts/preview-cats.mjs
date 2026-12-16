// Run after the web build. FFmpeg encodes the preview only. All poses and
// colour runs come from the same live painter as the desktop and portrait.
import {execFileSync} from "node:child_process";
import {paintHarbor,animateHarbor} from "../dist/src/app/harbor.js";
import {buildPreviewState,drawPetEffects,paintPixelCompanion} from "../dist/src/app/renderer.js";
import {drawCozyObjectBack,drawCozyObjectFront} from "../dist/src/app/cozyHabitat.js";

const friends=process.argv.includes("--friends");

const w=friends?414:294,h=friends?240:84,floor=friends?216:h-11,fps=30,count=fps*9;
const rgb=Buffer.alloc(w*h*3*count);
let frame=0;
function pixel(x,y,col){
  if(x<0||x>=w||y<0||y>=h)return;
  const i=((frame*h+y)*w+x)*3;
  rgb[i]=col>>16;rgb[i+1]=col>>8;rgb[i+2]=col;
}
function box(x,y,width,height,color){
  for(let j=y;j<y+height;j++)for(let i=x;i<x+width;i++)pixel(i,j,color);
}
function skyline(t){
  for(let y=0;y<h;y++)box(0,y,w,1,0x12234b+Math.floor(y/4)*0x030406);
  for(let j=1;j<w/5;j++){
    const x=j*47%w,y=j*67%40+3;
    pixel(x,y,0x8ab9f9);
    if(j%8===0){
      const c=Math.cos(t*Math.PI*2/3+j)>0?0x90c9fd:0x5271a8;
      box(x-1,y,3,1,c);box(x,y-1,1,3,c);pixel(x,y,0xfff4ce);
    }
  }
  for(let j=0;j<=Math.ceil(w/17);j++){
    const y=34+(j*17%22),x=j*17-2;
    box(x,y,16,floor-y,0x203b6e);box(x+3,y-3,8,4,0x203b6e);
    for(let a=0;a<3;a++)for(let b=0;b<7;b++){
      const win=(j*29+a*37+b*11)%11;
      box(x+2+5*a,y+3+5*b,3,2,win===0?0xf5c487:win<4?0x385b90:0x182f5c);
    }
  }
  box(0,floor,w,h-floor,0x17274d);box(0,floor,w,1,0x95e3ff);box(0,floor+1,w,2,0x4864a6);
  for(let j=0;j<w/24;j++)box(j*24,floor+4,1,6,0x294479);
}

// The desktop paints integer, single-row runs at two device pixels per unit.
const stack=[];
let origin;
const canvas={
  getTransform:()=>({a:1}),
  save(){stack.push(origin);origin={...origin};},
  restore(){origin=stack.pop();},
  setTransform(a,b,c,d,x,y){origin={x:Math.round(x/2),y:Math.round(y/2),dir:1};},
  scale(x){origin.dir*=Math.sign(x);},
  fillRect(x,y,length,height){
    if(height!==1)throw Error("Expected a pixel row");
    const color=parseInt(this.fillStyle.slice(1),16);
    const left=origin.x+(origin.dir===1?x:-x-length);
    box(left,origin.y+y,length,1,color);
  }
};

const looks=["orange","colorpoint","gray"].map(art=>({art,scale:1,coat:"#ffc48b",accent:"#fff1df",eye:"#aa6841"}));
const cats=["Mochi","Sora","Pepper"].map(id=>({...buildPreviewState("cat","idle"),id}));
// Two seconds of walking with gentle acceleration and braking.
function progress(t){
  if(t<=0)return 0;
  if(t>=2.2)return 1;
  return t<.2?t*t/.8:t>2?1-(2.2-t)**2/.8:(t-.1)/2;
}
// Miniature animation stage. The renderer sends its ordinary fillRect
// commands here at one buffer pixel per logical fur or furniture pixel.
const furniture={
  globalAlpha:1,x:0,y:0,
  getTransform:()=>({a:.5}),save(){},restore(){this.globalAlpha=1;},
  setTransform(a,b,c,d,x,y){this.x=x;this.y=y;},
  fillRect(x,y,width,height){
    const color=parseInt(this.fillStyle.slice(1,7),16);
    const opacity=this.globalAlpha*(this.fillStyle.length===9?parseInt(this.fillStyle.slice(-2),16)/255:1);
    x+=this.x;y+=this.y;
    if(opacity===1){box(x,y,width,height,color);return;}
    for(let j=y;j<y+height;j++)for(let i=x;i<x+width;i++){
      if(i<0||i>=w||j<0||j>=h)continue;
      const k=((frame*h+j)*w+i)*3;
      for(let ch=0;ch<3;ch++)rgb[k+ch]=Math.round(rgb[k+ch]*(1-opacity)+((color>>(16-ch*8))&255)*opacity);
    }
  }
};
const lighting=process.argv.includes("--moonlight")?"moonlight":"sunset";
if(friends)paintHarbor(furniture,lighting,w,h,floor);
const shore=friends?Buffer.from(rgb.subarray(0,w*h*3)):null;
const group=[
  ["cat","Poppy",{art:"custom",markings:"calico",coat:"#fff1db",accent:"#564053",eye:"#c47a45",charm:"bow"}],
  ["cat","Mochi",{art:"orange"}],
  ["bird","Skye",{coat:"#639dda",accent:"#aee9f3",eye:"#72503e"}],
  ["cat","Sora",{art:"colorpoint",charm:"daisy"}],
  ["dog","Toffee",{coat:"#e3a05b",accent:"#fff2d4",eye:"#977144"}],
  ["rabbit","Clover",{coat:"#f8e5d0",accent:"#ffccac",eye:"#976554"}]
].map(([species,id,look])=>({pet:{...buildPreviewState(species,"idle"),id},look:{...looks[0],art:"custom",...look}}));

function playTogether(t,ms){
  shore.copy(rgb,frame*w*h*3);
  furniture.x=furniture.y=0;
  // A gentle oscillation keeps the water and boat continuous at the loop.
  animateHarbor(furniture,lighting,w,floor,6+1.43*Math.sin(t*Math.PI*2/9));
  const shot=(start)=>Math.max(0,Math.min(1,(t-start)/.86));
  const yarnX=96+13*(1-(1-shot(2.48))**3)-13*(1-(1-shot(4.05))**3);
  const props=[["ball",11,yarnX],["perch",16,185],["bed",38,239],["plant",20,400]]
    .map(([kind,radius,x])=>({kind,radius,position:{x:x*2,y:floor*2}}));
  for(const o of props)drawCozyObjectBack(furniture,o,o.position,ms);
  function paint(j,x,y,facing,pose,stroke=-10,bat=-10){
    const {pet,look}=group[j],b=pet.body;
    b.velocity={x:(x*2-b.position.x)*fps,y:(y*2-b.position.y)*fps};
    b.position={x:x*2,y:y*2};
    b.grounded=pose!=="jump";b.facing=facing;
    pet.behavior=pose;
    pet.lastPettingMs=pet.lastInteractionMs=stroke>=0?Date.now()-stroke*1000:0;
    pet.lastBatMs=bat>=0?Date.now()-bat*1000:0;
    if(j===1&&t>=5.45&&t<7.55)pet.kneadingSinceMs=Date.now()-(t-5.45)*1000;
    else delete pet.kneadingSinceMs;
    if(j===3&&pose==="stretch")pet.behaviorSinceMs=Date.now()-(t-5.1)*1000;
    if(y===floor)box(Math.round(x)-15,floor,30,1,0x8a516a);
    paintPixelCompanion(canvas,pet,look,b.position,ms);
    drawPetEffects(furniture,pet,look,b.position,ms,{});
  }
  const travel=progress(t-.25)-progress(t-5.05);
  paint(0,38+40*travel,floor,t>4.7&&t<7.9?-1:1,t>2.4&&t<3.05?"play_toy":t>3.25&&t<4.65?"sit":"idle",t-3.36,t-2.48);
  paint(1,128,floor,-1,t>3.7&&t<4.48?"play_toy":"sit",t-1.25,t-4.05);
  const flight=Math.max(0,Math.min(1,(t-4.3)/.83));
  paint(2,185+Math.sin(2*Math.PI*flight)*5,floor-14-52*flight*(1-flight),t>4.7&&t<7?-1:1,
    flight>0&&flight<1?"jump":t>1.1&&t<2.4?"groom":"idle");
  paint(3,239,floor-6,-1,t>5.1&&t<6.8?"stretch":t>=6.8&&t<7.75?"groom":"sleep");
  paint(4,302,floor,1,t>1.7&&t<3.25?"stretch":t>5.4&&t<7.9?"idle":"sit",t-4.05);
  const jump=Math.max(0,Math.min(1,(t-2.75)/.42)),home=Math.max(0,Math.min(1,(t-6.6)/.42));
  const lift=jump*(1-jump)+home*(1-home);
  paint(5,360-7*(jump-home),floor-38*lift,t>6.15&&t<7.52?1:-1,lift?"jump":t>3.5&&t<5.7?"groom":"idle");
  for(const o of props)drawCozyObjectFront(furniture,o,o.position,ms);
}
for(let i=-45;i<count;i++){
  frame=Math.max(0,i);
  const t=i/fps;
  if(friends){playTogether(t,6500+i*1000/fps);continue;}
  skyline(t);
  for(const [j,cat] of cats.entries()){
    const b=cat.body;
    const jump=t-1.1,air=j===2&&jump>0&&jump<.64;
    const x=j===0?42+54*(progress(t-.55)-progress(t-4.95)):
      j===1?150:249-36*(progress(t-.18)-progress(t-5.7));
    const y=air?floor-212*jump*(.64-jump):floor;
    b.velocity={x:(x*2-b.position.x)*fps,y:air?424*(2*jump-.64):0};
    b.position={x:x*2,y:y*2};b.grounded=!air;
    b.facing=j===0?(t>4.6&&t<7.9?-1:1):j===1?1:t>5.35&&t<8.25?1:-1;
    cat.behavior=j===0?(t>.55&&t<2.75||t>4.95&&t<7.15?"walk":"sit"):
      j===1?(t>.9&&t<3.05?"groom":t>5.7&&t<7.4?"stretch":"sit"):
      air?"jump":t>2.85&&t<4.95?"sleep":Math.abs(b.velocity.x)>1?"walk":"idle";
    const stroke=j===0?t-3.05:j===1?t-4.1:-1;
    cat.lastPettingMs=cat.lastInteractionMs=stroke>=0?Date.now()-stroke*1000:0;
    if(!air)box(Math.round(x)-16,floor,32,1,0x375787);
    paintPixelCompanion(canvas,cat,looks[j],b.position,6500+i*1000/fps);
  }
}
execFileSync("ffmpeg",["-loglevel","error","-threads","1","-filter_complex_threads","1",
  "-f","rawvideo","-pixel_format","rgb24","-video_size",w+"x"+h,"-framerate",String(fps),"-i","pipe:0",
  "-filter_complex","split[a][b];[a]palettegen[p];[b]scale=iw*3:ih*3:flags=neighbor[q];[q][p]paletteuse=dither=none",
  "-loop","0","-y",friends?"PetOS-friends.gif":"PetOS-cats.gif"],{input:rgb});

import type { PetAppearance } from "../core/types.js";

// Coordinates are in coat pixels, relative to the floor between the paws.
// All contours and detail marks move with their own joint.
const W=64, H=48;
const {round:r, sin, cos, PI, min, max}=Math;
export const ink=1, deep=2, stripe=3, shade=4, fur=5, light=6, rim=7,
      sockShade=8, cream=9, milk=10, blush=11, rose=12, inner=13,
      eye=14, iris=15, glint=16, white=17, accent=18, patch=19, nose=20,
      dusk=21, velvet=22, peach=23, bounce=24;
const lid=25,apricot=26,ginger=27,lavender=28,yellow=29,leaf=30,stem=31,pinnaLight=32;

export function darkCoat(hex:string){
  const n=parseInt(hex.slice(1),16);
  return ((n>>16)*.25+((n>>8)&255)*.65+(n&255)*.1)<86;
}

export function mix(a:string,b:string,t:number){
  const x=parseInt(a.slice(1),16),y=parseInt(b.slice(1),16);
  return "#"+[16,8,0].map(k=>r(((x>>k)&255)*(1-t)+((y>>k)&255)*t).toString(16).padStart(2,"0")).join("");
}

export function catPalette(a:PetAppearance):string[]{
  const honey=a.art==="orange", silver=a.art==="gray", point=a.art==="colorpoint";
  // A warm coat needs red in the shadows. Neutral gray stripes make a
  // ginger tabby look muddy. Retain the original orange pack's swatch.
  const gingerCoat=a.markings==="tabby"&&!silver&&!point&&!darkCoat(a.coat)
    &&parseInt(a.coat.slice(1,3),16)-parseInt(a.coat.slice(5),16)>70;
  const base=honey?"#ffc48b":silver?"#b9c2d6":point?"#ffead0":a.coat;
  const bars=honey?"#d67b4b":silver?"#6d769b":point?"#996961":a.markings==="point"?a.accent:gingerCoat?mix(base,"#942938",.57):mix(base,"#513751",.52);
  const eyes=point?"#559ade":honey?"#b25a31":silver?"#ba7942":a.eye;
  const shadow=honey?"#eb965d":silver?"#9099b9":point?"#dfb391":mix(base,bars,.52);
  const bib=a.art==="custom"&&a.markings!=="patched"&&a.markings!=="point"&&a.markings!=="calico"
    ?a.markings==="tuxedo"?a.accent:mix(a.accent,"#fff5e5",.34)
    :"#fff1df";
  return ["#000000",gingerCoat?"#56283a":honey?"#5e3434":silver?"#343048":"#483142",
    honey?"#a05539":silver?"#535677":point?"#654051":mix(bars,"#402336",.54),bars,
    shadow,
    base,mix(base,"#fff3d6",.44),mix(base,"#fff9ea",.76),
    mix(bib,point?"#a56560":"#b37c7b",.32),bib,"#fffbef",
    "#ffab9a","#cb696d","#ffccae","#2c1b2b",eyes,mix(eyes,"#fff4bf",.56),
    "#ffffff",point?"#b8877b":a.accent,point?"#805868":mix(a.accent,"#432943",.35),"#854149",
    mix(shadow,"#804657",.35),mix(bib,"#955966",.48),"#ff927c",mix(base,shadow,.52),
    darkCoat(a.markings==="point"?a.accent:base)?"#ffedc4":"#2c1b2b",
    "#ffb367","#d67747","#775a73","#ffca56","#96dd83","#388079",
    mix(point?"#b8877b":a.markings==="point"?a.accent:base,"#fff0d9",.37)];
}

export class Pen {
  pixels=new Uint8Array(W*H);
  dot(x:number,y:number,c:number){
    if(x>=-32&&x<32&&y>=-44&&y<4)this.pixels[(y+44)*W+x+32]=c;
  }
  seam(x:number,y:number,c:number){
    if(this.pixels[(y+44)*W+x+32])this.dot(x,y,c);
  }
  span(x:number,end:number,y:number,c:number){
    if(y< -44||y>=4||end<x||end< -32||x>=32)return;
    const i=(y+44)*W+32;
    this.pixels.fill(c,i+max(-32,x),i+min(31,end)+1);
  }
  // Rigid hand-drawn clusters for eyes, ears and paws keep their exact shape.
  stamp(x:number,y:number,rows:string[],colors:Record<string,number>,dir=1){
    for(let j=0;j<rows.length;j++){
      const row=rows[j]!;
      for(let i=0;i<row.length;i++){
        const c=colors[row[i]!]!;
        if(c)this.dot(x+dir*i,y+j,c);
      }
    }
  }
  oval(cx:number,cy:number,rx:number,ry:number,c:number){
    for(let j=-ry;j<=ry;j++){
      const w=Math.floor((rx+.38)*Math.sqrt(1-(j/(ry+.42))**2));
      this.span(cx-w,cx+w,cy+j,c);
    }
  }
  // One unbroken outer keyline around the union of the painted parts.
  finish(){
    const out=this.pixels.slice();
    for(let i=W+1;i<out.length-W-1;i++){
      if(!this.pixels[i]&&(this.pixels[i-1]!>ink||this.pixels[i+1]!>ink||this.pixels[i-W]!>ink||this.pixels[i+W]!>ink))out[i]=ink;
    }
    // Close single-pixel slivers between crossing paws and inside the
    // tail curl. Otherwise the wallpaper flashes through for one frame.
    for(let i=W+1;i<44*W-1;i++){
      if(!out[i]&&out[i-1]&&out[i+1]&&out[i-W]&&out[i+W])out[i]=ink;
    }
    out.fill(0,44*W);
    return out;
  }
}

export interface Pose {
  turn:number; step:number; walk:number; run:number; sit:number; curl:number; low:number; bow:number;
  lift:number; reach:number; groom:number; hang:number; air:number; peek:number; climb:number;
  wag:number; flick:number; breath:number; blink:number; gaze:number; ears:number; tip:number;
  dip:number; arch:number; joy:number; carry:boolean; party:boolean;
  wave:number; knead:number; yawn:number; tilt:number; flight:number; land:number; tailUp:number; lick:number;
}
type Point=[number,number];
type Pattern=NonNullable<PetAppearance["markings"]>;

function drawFace(p:Pen,x:number,y:number,pose:Pose,pattern:Pattern,a:PetAppearance){
  const folded=a.ears==="folded", tufted=a.ears==="tufted";
  const tabby=pattern==="tabby",point=pattern==="point",patches=pattern==="patched";
  const dot=(dx:number,dy:number,col:number)=>p.dot(x+dx,y+dy,col);
  const bar=(start:number,end:number,dy:number,col:number)=>p.span(x+start,x+end,y+dy,col);
  const profile=pose.walk*(1-pose.turn);
  const tilt=r(pose.tilt);
  const aim=r(profile*1.55+pose.gaze*1.15+pose.dip*.5);
  const mid=aim;
  // Draw from the outside of the pinna towards the crown. The lobes
  // stay rooted in the skull when an ear swivels to follow a sound.
  const ear=(s:number)=>{
    const turn=pose.ears;
    const outside=point?patch:pattern==="calico"?(s<0?accent:apricot):patches&&s<0?accent:fur;
    const dark=outside!==fur;
    const colours={"#":ink,h:dark?accent:rim,l:dark?outside:light,f:outside,
      s:dark?deep:shade,d:dark?ink:deep,p:blush,r:rose,w:inner,t:cream,
      e:point||outside===fur?pinnaLight:accent};
    if(folded){
      p.stamp(x+s*13,y-13+s*tilt,[
        "...####","..#hhll#",".#hllffl","#hlffssf","#llfsddf","#lfddpsf","#sdrpsf.",".dsff..."
      ],colours,-s);
    }else if(turn>.72){
      p.stamp(x+s*15,y-12+s*tilt,[
        "..######..","#hhllfff##","#lrrrpppff#",".#srrppwwlf",".#ssrrwpff.","..#ssfllf..","...#sfff..."
      ],colours,-s);
    }else if(turn>.32){
      p.stamp(x+s*14,y-15+s*tilt,[
        ".###.....","#hll###..","#lffllf#.","#lrrrflf#","#frrpppff#",".sfrppwwfl",".sfrpwttff",".ssfllfff.","..ssfllf.."
      ],colours,-s);
    }else{
      const upright=[
        "..eh......",".ehlf.....",".elflf....","hllrflf...","lfrprflf..",
        "lfrwprflf.","lfrrpppflf","sfrrpwplff","ssfrptwllf","ssffwtllff",".sflflfff.",".sflff...."
      ];
      // Only the near pinna tip swivels, at most two pixels. Leave the
      // two bases and forehead unchanged, including their inner-ear inset.
      const flick=s<0?Math.min(1,Math.max(0,pose.flick)):0;
      upright.forEach((row,j)=>{
        const shift=r(flick*Math.max(0,2-j*.39));
        p.stamp(x+s*(12+shift),y-18+s*tilt+j,[row],colours,-s);
      });
      // Keep both tuft pixels in the silhouette, but light only the leading
      // tip: two equal blocks read as a square cap at room size.
      if(tufted)p.stamp(x+s*11,y-19+s*tilt,[
        "e..s.","e.hsf","sllff","slff.","sf..."
      ],colours,-s);
    }
  };
  if(!folded){ear(-1);ear(1);}
  const widths=[5,8,9,10,11,12,12,12,13,13,13,14,14,13,13,12,11,10,8,5];
  widths.forEach((w,j)=>{
    const v=j-11;
    bar(-w,w,v,v>4?shade:v< -8?light:fur);
    if(j>3&&j<16)bar(-w,-w+1,v,shade);
    if(j<12)bar(w-1,w,v,j<4?rim:light);
    if(j<5)dot(-w,v,rim);
  });
  bar(-4,4,-11,rim);bar(-6,-3,-10,rim);
  if(!folded){
    for(const side of [-1,1]){
      if(pose.ears>.32)continue;
      const col=point?accent:pattern==="calico"?(side<0?accent:apricot):patches&&side<0?accent:fur;
      p.stamp(x+side*11,y-11,["sprfl.", "spttfl","sfffl.",".sf..."],{s:col,p:blush,r:rose,t:inner,f:col,l:col===fur?light:col},-side);
    }
  }
  if(tabby){
    for(const s of [-1,0,1]){
      const k=aim+s*4;
      p.stamp(x+k-(s<0?-1:1),y-10,["llh","sds","sds",".sb",s===0?".s.":"..."],{l:light,h:rim,s:shade,d:stripe,b:bounce},s<0?-1:1);
    }
    for(const s of [-1,1]){
      p.stamp(x+s*12,y-4,["ss..","dds.",".sbs","....","dd..","ssb."],{s:shade,d:stripe,b:bounce},-s);
      bar(aim+s*6-1,aim+s*6+1,-5,light);
    }
  }else if(point){
    [2,4,6,8,9,10,10,10,10,9,8,6,4].forEach((w,j)=>{
      bar(mid-w,min(12,mid+w),j-7,accent);
      if(j>1&&j<11)bar(mid-w+1,min(11,mid+w-1),j-7,stripe);
      if(j>=5&&j<10)bar(mid-w+2,min(11,mid+w-2),j-7,patch);
    });
  }else if(pattern==="calico"){
    for(let j=0;j<10;j++){
      const w=widths[j]!;
      bar(-w+1,-1-Math.floor(j*.55),j-11,accent);
      bar(2+Math.floor(j*.57),w-1,j-11,apricot);
    }
    p.stamp(x+7,y-8,[".ggg.","...gg","...gg","...g."],{g:ginger});
    p.stamp(x-12,y-5,[".dd.","ddd.","dd..","d..."],{d:patch});
  }else if(patches){
    for(let j=0;j<12;j++)bar(-min(widths[j+1]!,10),aim-1-Math.floor(j/3),j-10,j>8?patch:accent);
    p.oval(x+7,y-5,3,2,shade);
  }else if(pattern==="tuxedo"){
    for(let j=0;j<10;j++)bar(mid-Math.floor(j/3),mid+Math.floor(j/3),j-6,cream);
  }
  if(folded){ear(-1);ear(1);}
  if(point){
    for(const s of [-1,1]){
      dot(s*13,-2,light);dot(s*12,-1,light);dot(s*12,2,light);
      dot(s*12,4,cream);dot(s*11,5,cream);
    }
  }
  // Rounded cheeks and a pair of soft whisker pads. Keep the light
  // catching both eyes from the same direction as the head turns.
  if(a.build==="plush"){
    for(const side of [-1,1]){
      p.stamp(x+side*14,y-3,["..ll.",".lll.","lfb..",".fff.","llff.",".lll.",".cll.",".ccc.","..ccc","...cc"],{l:light,b:bounce,f:fur,c:cream},-side);
    }
  }
  bar(-5,5,8,sockShade);bar(-8,8,7,cream);bar(-10,10,6,cream);
  bar(-11,11,5,cream);bar(-11,11,4,point?accent:light);
  bar(mid-5,mid+5,4,cream);bar(mid-4,mid+4,3,cream);
  bar(mid-2,mid+2,2,cream);
  if(tabby||pattern==="tuxedo"||pattern==="calico"){
    p.stamp(x+mid-5,y-1,[".....c.....","....ccc....","...ccwcc...","..ccwwwcc..",".cccwwwccc.","cccwwwwwccc"],
      {c:cream,w:milk});
  }
  for(const s of [-1,1]){
    const cx=mid+s*6,dy=s*tilt;
    p.stamp(x+s*14,y,[".ll","sll",".ss",".ll","..c","..c"],{s:point?shade:bounce,l:light,c:cream},-s);
    if(tabby||pattern==="uniform"){
      bar(cx-2,cx,-6+dy,light);bar(cx-1,cx+1,-5+dy,rim);
    }
    if(pose.blink>.74||pose.joy>.63){
      // The calico patch stops above the lid. A patched coat continues
      // across the left eye, so only that one needs the accent contrast.
      const color=patches&&s<0?(darkCoat(a.accent)?milk:eye):lid;
      bar(cx-1,cx+1,dy+(pose.joy>.63?-1:1),color);
      dot(cx-2,dy,color);dot(cx+2,dy,color);
      dot(cx+3*s,dy-1,deep);
    }else{
      const squint=pose.blink>.33;
      const rows=squint?[".###.","#W###","#ii*#",".ddd."]:
        [".###.","#WW##","#W###","####i","#i#i#","#i*i#",".###."];
      p.stamp(x+cx-2,y+dy+(squint?-2:-4),rows,{"#":eye,d:point?ink:deep,W:white,i:iris,"*":glint});
    }
    // Blush sits beside the eye, clear of its dark lower lid.
    const cheek=cx+s*3;
    bar(cheek-1,cheek+1,3+dy,blush);bar(cheek-1,cheek+1,4+dy,blush);
    dot(cheek,3+dy,peach);dot(cheek-s,4+dy,inner);
    const pad=mid+2*s;
    bar(pad-1,pad+1,4,milk);bar(pad-1,pad+1,5,milk);
    dot(pad+s*2,3,sockShade);
    for(let i=11;i<=15;i++){
      dot(s*i,1-(i>13?1:0),i<13?deep:ink);
      if(i>=12)dot(s*i,3+(i>13?1:0),i<14?deep:ink);
    }
  }
  bar(mid-1,mid+1,1,nose);dot(mid,1,blush);dot(mid,2,nose);
  dot(mid,3,ink);dot(mid-1,4,ink);dot(mid+1,4,ink);
  dot(mid-2,4,ink);dot(mid+2,4,ink);dot(mid-3,3,nose);dot(mid+3,3,nose);
  // A little pink tongue appears at the top of a yawn. The changing
  // height is all inside the muzzle, so the chin stays connected.
  if(pose.yawn>.24){
    const height=r(4*pose.yawn);
    bar(mid-2,mid+2,4,ink);
    for(let j=1;j<=height;j++){
      const w=j===height?1:2;
      bar(mid-w,mid+w,4+j,ink);
      if(j<height)bar(mid-1,mid+1,4+j,j===height-1?blush:rose);
    }
    if(height===4){dot(mid-1,5,milk);dot(mid+1,5,milk);}
  }else if(pose.lick>.16){
    if(pose.dip>.65){
      const length=r(pose.lick*3);
      for(let j=0;j<=length;j++){
        bar(mid-1,mid+1,5+j,rose);dot(mid,5+j,blush);
      }
    }else{
      const x=mid+1+r(pose.lick*2);
      bar(mid+1,x,4,rose);bar(x-1,x,3,blush);dot(x-1,2,peach);
    }
  }else if(pose.groom>.85||pose.dip>.9&&pose.tip>.1){bar(mid-1,mid+1,5,rose);dot(mid,6,blush);}
  if(pose.carry){
    p.oval(x+mid,y+7,3,3,ink);p.oval(x+mid,y+7,2,2,rose);bar(mid-1,mid,6,blush);
  }
  const u=x-9-r(pose.ears),v=y-9-tilt;
  if(a.charm==="bow")p.stamp(u-5,v-3,[
    ".##.....##.","#pp##.##pp#","#hrr###rrh#","#rpprhrppr#","#rrdprpdrr#","#prr###rrp#",".###...###."
  ],{"#":ink,p:blush,h:milk,r:rose,d:lavender});
  if(a.charm==="daisy")p.stamp(u-4,v-4,[
    "...###...","..#www#..",".##whw##.","#wwyyyww#","#whygyhw#","#wwyyyww#",".##whw##.","..#www#..","...###..."
  ],{"#":deep,w:milk,h:white,y:yellow,g:ginger});
  if(a.charm==="sprout"&&!pose.party)p.stamp(x-5,y-17,[
    "........###","###....#hl#","#hl##.#lll#","#lll##llss#",".#ssl#ss##.","..##ss##...","....#s#...."
  ],{"#":ink,l:leaf,h:milk,s:stem});
  if(pose.party)p.stamp(x-3,y-18,["...*","..***","...r","..rrr","..grg",".ggggg",".yyggy","rrrrrrr","*******"],{"*":milk,r:rose,y:light,g:iris});
}

export function catHead(a:PetAppearance,pose:Pose){
  const p=new Pen();
  drawFace(p,0,-10,pose,a.art==="colorpoint"?"point":a.markings??"tabby",a);
  return p.finish();
}

function drawTail(p:Pen,root:Point,pose:Pose,pattern:Pattern,front:boolean,appearance:PetAppearance){
  const {art,tail}=appearance;
  const {sit,curl,low,wag,tip,run,air,hang,arch}=pose;
  const flat=max(sit,curl),out=max(low,run,air),down=max(hang,pose.climb);
  if(front&&flat<.55)return;
  const [x,y]=root;
  const controls:Point[]=[root,[x-14,y-2],[x-12+wag*3,-36+tip*2],[x-4+wag*4,-29+tip*3]];
  const blend=(amount:number,points:Point[])=>points.forEach(([u,v],i)=>{
    const q=controls[i+1]!;
    q[0]+=(u-q[0])*amount;q[1]+=(v-q[1])*amount;
  });
  if(tail==="low")blend(.94,[[x-10,y-1],[-21,-3+wag*3],[-26+wag,-9+tip*2]]);
  if(tail==="low")blend(pose.tailUp,[[x-12,y-2],[-28,y-5+wag*2],[-26+wag,y-9+tip*2]]);
  if(art==="colorpoint")blend(1,[[-26,y+4],[-29+wag*2,-28],[-21+wag*3,-32+tip*3]]);
  if(tail==="hook"||art==="orange"&&!tail){
    // A question-mark tail. The tip answers the root a beat later.
    blend(1,[[x-16,y+3],[-28+wag*2,-35+tip*2],[-20+wag*2,-34+tip*2]]);
  }
  blend(out,[[x-5,y+2],[-26,y-7],[-27,y-3+4*tip]]);
  blend(arch,[[x-8,y-4],[-26,-31],[-24,-34]]);
  blend(down,[[x-7,y+2],[-18,-1],[-19+tip*3,-9]]);
  blend(flat,[[x-15,-8],[-20,-1],[-8+tip*2,-4+wag]]);
  blend(curl,[[-24,-6],[-15,-2],[-3+tip*2,-4]]);
  blend(pose.turn,[[x-3,y],[-5,-16],[-3,-14]]);
  if(tail==="bob"){
    blend(1,[[x-4,y+1],[x-8,y+1],[x-9,y-2+tip*2]]);
    if(front)return;
  }
  // Lay down the stroke, then paint a continuous band of colour along it.
  const radius=2+r(max(arch,(tail==='plume'||tail==='bob'||!tail&&art==='colorpoint')?1-flat:0));
  const track:Point[]=[];
  for(let i=0;i<=36;i++){
    const t=i/36,b=1-t;
    const value=(k:0|1)=>r(b*b*b*root[k]+3*b*b*t*controls[1]![k]+3*b*t*t*controls[2]![k]+t*t*t*controls[3]![k]);
    const px=max(-30+radius,min(29-radius,value(0)));
    const py=max(-42+radius,min(-2-radius,value(1)));
    track.push([px,py]);
  }
  if((tail==="hook"||art==="orange"&&!tail)&&!front){
    const lift=(1-flat)*(1-out)*(1-down)*(1-arch)*(1-pose.turn);
    const [u,v]=track.at(-1)!;
    for(let i=1;i<=8;i++){
      const angle=i*PI/10;
      track.push([u+r(sin(angle)*lift*4),v+r((1-cos(angle))*lift*2.7)]);
    }
  }
  const start=front?16:0;
  for(let i=start;i<track.length;i++){
    const [u,v]=track[i]!;
    p.oval(u,v,radius+1,radius+1,ink);
  }
  for(let i=start;i<track.length;i++){
    const [u,v]=track[i]!;
    const band=pattern==="tabby"&&(i>=6&&i<=10||i>=16&&i<=20||i>=24&&i<=28);
    const col=pattern==="point"?(i>28?accent:patch):pattern==="calico"?(i<16?apricot:i<31?accent:cream):band?stripe:i>=32&&pattern!=="uniform"?cream:fur;
    p.oval(u,v,radius,radius,col===cream?sockShade:col===fur?shade:col===accent?patch:deep);
    p.oval(u,v-1,radius,radius-1,col);
    if(pattern==="point"&&i>19)p.oval(u,v-1,2,1,i>30?bounce:stripe);
    p.dot(u,v-radius,col===cream?milk:col===fur?light:pattern==="point"?accent:shade);
  }
}

// Length of a complete left-right stride in logical coat pixels.
export function strideLength(run:number){return 20+8*run;}

// Cats walk in a four-beat lateral sequence. A hind paw sets down just
// after the forepaw on its side lifts. The other side is half a cycle away.
export function pawPath(step:number,front:boolean,far:boolean,run:number){
  const phase=(step+(far?.5:0)+(front?.76-.20*run:0))%1;
  const stance=.61-.11*run;
  const length=strideLength(run),reach=length*stance/2;
  if(phase<=stance)return {offset:reach-phase*length,rise:0};
  const t=(phase-stance)/(1-stance);
  // Leave and rejoin the ground with the same horizontal speed as a
  // planted paw. This softens the change of direction on the return arc.
  return {offset:-reach+length*(t*t*(3-2*t)-(1-stance)*t),
    rise:(2.6+1.7*run)*sin(PI*t)**1.55};
}

// The toe is the contact point. The rear ankle (hock) stays behind it,
// even on the forward reach. The knee rolls under the coat above it.
function paw(p:Pen,x:number,y:number,far:boolean){
  p.stamp(x-3,y-2,[
    "..ss...",
    ".bmmms.",
    "bmhhmm#",
    ".bmmsm#",
    ".#####."
  ],{"#":ink,s:far?velvet:sockShade,b:far?deep:velvet,m:far?sockShade:cream,h:far?cream:milk});
}

export function leg(p:Pen,root:Point,end:Point,front:boolean,far:boolean,pattern:Pattern){
  const [x,y]=root,[u,v]=end;
  const point=pattern==="point";
  const outer=far?ink:deep;
  const core=point?(far?deep:patch):far?dusk:fur;
  const shadow=point?deep:far?deep:shade;
  const shine=point?accent:far?shade:light;
  const dx=u-x,dy=v-y;
  // Each row spans the limb once, so a bent knee never leaves a disc
  // or an internal seam. Use shorter, rounder cuffs on lifted feet.
  const knee=x+dx*.32+(front?-1.1:1.25);
  const ankle=u-(front?.6:1.9)-dx*.06;
  const upper=front?3:7;
  const rows=max(1,dy);
  for(let i=0;i<rows;i++){
    const t=i/rows;
    // A quadratic arc through the knee, then the short foot below it.
    const a=min(1,t/.79),b=1-a;
    const pivot=b*b*x+2*b*a*knee+a*a*ankle+max(0,(t-.79)/.21)*(u-ankle);
    const taper=min(1,max(0,(t-.24)/.51));
    const half=2+(upper-2)*(1-taper*taper*(3-2*taper))-(i===rows-1 ? .5 : 0);
    const left=r(pivot-half),right=r(pivot+half),row=y+i;
    // On a colourpoint, shade into the darker stockings below the knee.
    const fade=point&&dy>6&&t<(front?.46:.67);
    const coat=fade?(t<(front?.33:.49)?fur:shade):core;
    if(far||t>.56){
      // Only add a seam where this leg actually overlaps another part.
      // Exposed edges get a single outline in Pen.finish().
      const edge=fade?shade:outer;
      p.seam(left-1,row,edge);
      p.seam(right+1,row,edge);
    }
    p.span(left,right,row,fade?shade:shadow);
    p.span(left+1,right,row,coat);
    if(!far&&front&&t<.75)p.span(right-1,right,row,fade?bounce:shine);
    if(!front&&!far){
      if(t<.4)p.span(left,left+1,row,bounce);
      if(t>.2&&t<.65){
        p.dot(right,row,t>.39?shade:bounce);
        if(t>.37)p.dot(right-1,row,bounce);
      }
      if(t>.54&&t<.77)p.dot(left,row,point?accent:stripe);
    }
    if(!far&&pattern==="tabby"&&row===v-4){
      p.span(left,left+2,row,stripe);
      p.dot(left+3,row,bounce);
    }
  }
  // A reaching foreleg can lie horizontal or even lift above the shoulder.
  if(dy<8&&Math.abs(dx)>2){
    const n=Math.abs(dx);
    for(let i=0;i<=n;i++){
      const cx=x+Math.sign(dx)*i,cy=y+r(dy*i/n);
      p.oval(cx,cy,2,2,shadow);
      p.oval(cx,cy-1,2,1,core);
    }
  }
  paw(p,u,v,far);
}

function flank(p:Pen,hip:Point,hind:Point,pattern:Pattern,rest:number){
  const [x,y]=hip;
  const shift=r((hind[0]-x)*.16*(1-rest));
  const middle=x+shift;
  // Scalloped breeches blend straight into the hock. Reserve the bright
  // rim for the top of the rump so the thigh reads as part of the body.
  p.span(x-6,x+5,y-3,fur);
  p.span(x-6,x+6,y-2,fur);
  p.span(x-6,x+6,y-1,fur);
  if(pattern==="point"){
    p.stamp(middle-7,y-5,[
      "..bbll",".bbll.","bbl...","bl....","b.....","bb....","bb....",".bb..."
    ],{b:bounce,l:light});
  }
  if(pattern==="tabby"){
    p.stamp(middle-7,y-3,[
      "..sssb.",
      ".sddsb.",
      "sddsb..",
      "ssb....",
      ".......",
      ".sdsb..",
      "..ss..."
    ],{s:shade,d:stripe,b:bounce});
  }
  p.stamp(middle+2,y-2,[".lb.","ll.."],{l:light,b:bounce});
  if(pattern==="patched"||pattern==="calico")p.stamp(middle-5,y-4,["aaaaaa","aaaaaa","aaaaa.","aaaa..",".pp..."],{a:accent,p:patch});
  p.stamp(middle-2,y-1,["..l","ll."],{l:light});
}

// Show the underside of the raised paw on a greeting. The pads move as
// one cluster so they stay readable even at the smallest desktop scale.
function wavingPaw(p:Pen,x:number,y:number){
  p.stamp(x-4,y-4,[
    "...###...",
    ".##mmm##.",
    "#mwmpmwm#",
    "#mpmmmpm#",
    "#mmmprmm#",
    "#mmprrrm#",
    ".smrpprs.",
    "..sssss..",
    "...ddd..."
  ],{"#":deep,m:cream,w:milk,p:blush,r:rose,s:sockShade,d:deep});
}

export function drawCatPixels(a:PetAppearance,q:Pose){
  const p=new Pen(), pattern:Pattern=a.art==="colorpoint"?"point":a.markings??"tabby";
  const {step,walk,run,sit,curl,low,bow,air,arch,hang,climb,peek}=q;
  const up=max(hang,climb),rest=max(curl,sit),fold=max(curl,low*.67);
  const side=1-q.turn;
  const forward=max(q.turn,sit);
  const press=q.land*(1-rest);
  const wipe=q.groom*min(1,max(0,(.61-q.dip)*5));
  // The back rolls as weight changes legs. Keep the gaze level on a walk.
  const roll=sin(2*PI*step)*walk*.65, bound=run*walk*(1-cos(4*PI*step))*.7;
  const plush=a.build==="plush", lean=a.build==="sleek";
  const shape=(plush?1:lean?-1:0)*(1-rest)*(1-up);
  const hip:Point=[r((-11+shape*2+sit*9+curl*4+up*9)*side),r(-17+shape*1.4+sit*8+fold*8+up*6-bound-bow-arch*2+press*3)];
  const shoulder:Point=[r((8-sit*7-curl*5-up*8+air*2)*side),r(-16-sit+fold*8+bow*5-up*5-roll-bound-arch*2+press*5)];
  const [hx,hy]=hip,[sx,sy]=shoulder;
  const haunch:Point=[hx,hy+r(roll)];
  const headX=min(15,r((12-shape-11*sit-5*curl-11*up+bow*2+q.dip+air*2-11*peek+walk+q.wave*2)*side));
  const headRoom=(a.ears==="tufted"?-23:-24)+Math.abs(r(q.tilt));
  const headY=max(headRoom,r(-22+shape+fold*11-sit*2+bow*9+q.dip*12-up*3+peek*13-arch*2-q.breath+q.joy*1.5-2*q.yawn-bound+press*5+air*q.flight*2));
  if(peek>.6){
    drawFace(p,headX,headY,q,pattern,a);
    for(const s of [-1,1]){p.oval(s*8,-3,3,1,cream);p.dot(s*8,-2,sockShade);}
    return p.finish();
  }
  function foot(front:boolean,far:boolean):Point{
    const path=pawPath(step,front,far,run);
    const stance=front?sx+1+bow*6+curl*3:hx+1+curl*2;
    const spread=(far?1:-1)*(2.8-2.2*walk);
    let x=stance+spread+path.offset*walk;
    let y=-3-path.rise*walk;
    x+=press*(front?2:-2);
    x=x*(1-forward)+forward*(far?1:-1)*(front?4:6+sit*2);
    if(front&&q.knead){
      const lift=max(0,q.knead*(far?1:-1));
      y-=lift*5;
      x+=lift*(far?.85:-.85);
    }
    if(front&&!far){
      x+=q.reach*19+q.groom*8+wipe*5-q.wave*6;
      y-=q.lift*9+q.groom*10+q.wave*13;
    }
    if(air){
      const stretch=front?max(0,q.flight):max(0,-q.flight);
      x+=air*(front?1:-1)*(1+6*stretch);
      y-=air*((far?7:5)-stretch*5);
    }
    if(up){
      x=x*(1-up)+up*((far?5:-5)+(front?2:0));
      y+=up*(front?-6:1)-climb*(front?7:3)*(1+sin((2*PI)*step+(far?PI:0)));
    }
    return [r(x),r(min(-3,y))];
  }
  const hind=foot(false,false),fore=foot(true,false);
  const farFore=foot(true,true);
  const left:Point=[sx-r(4*forward),sy],right:Point=[sx+r(3*forward),sy];
  const tailRoot:Point=[hx-3,hy+1];
  drawTail(p,tailRoot,q,pattern,false,a);
  leg(p,hip,foot(false,true),false,true,pattern);
  leg(p,right,farFore,true,true,pattern);
  // One coat over a continuous spine, with small scallops along the bib.
  const center=r((hx+sx)/2);
  const spineY=r((hy+sy)/2-arch*3-q.breath);
  const backY=spineY-8;
  const spineWidth=14-r(max(5*up+3*sit,5*q.turn));
  if(plush&&rest<.5&&up<.3){
    p.oval(center,spineY,spineWidth,10,shade);
    p.oval(center,spineY-1,spineWidth,9,fur);
  }
  p.oval(center,spineY,spineWidth,8,shade);
  p.oval(center,spineY-1,spineWidth,7,fur);
  p.oval(hx,hy,8,9,shade);p.oval(hx,hy-1,8,8,fur);
  p.oval(sx,sy,7,8,shade);p.oval(sx,sy-1,7,7,fur);
  if(up>.3){p.oval(0,-15,8,10,fur);p.oval(1,-14,5,8,cream);}
  p.span(hx-3,hx+3,hy-9,light);
  p.span(hx-3,hx+3,hy-8,light);
  p.span(hx-5,hx-2,hy-7,light);
  if(up<.3&&rest<.45&&q.turn<.5){
    // Join the shoulders to the rump with one arched, sunlit back.
    p.span(hx-2,hx+10,hy-9,light);
    p.span(hx+1,hx+7,hy-10,light);
    p.span(hx+1,hx+3,hy-10,rim);
    p.span(hx,hx+12,hy-8,light);
    p.span(hx+4,hx+13,hy-7,fur);
    p.span(hx+6,hx+13,hy-6,fur);
    p.stamp(hx+4,hy-6,["l...ll..","..llbb..","..lb...b","..b...bb",".....bb.","..bbbb.."],{l:light,b:bounce});
  }
  p.stamp(hx-7,hy-6,["..hl",".hl.","hl.."],{h:rim,l:light});
  if(pattern==="tabby"){
    for(let j=0;j<3;j++){
      const x=hx-1+j*5;
      const y=j===0?hy-8:min(hy-8,backY);
      p.stamp(x-1,y,[".hll",".sds","sdds",".sdd",".bds","..ss",j===1?"..sb":"...."],{h:rim,l:light,s:shade,d:stripe,b:bounce});
    }
  }else if(pattern==="calico"){
    p.oval(hx+1,hy-4,5,4,accent);
    p.oval(hx+9,hy-3,5,5,apricot);
    p.stamp(hx+7,hy-7,["..ggg.","....g.","......",".gg...","..gg.."],{g:ginger});
    p.oval(sx-2,sy-4,3,3,patch);
  }else if(pattern==="patched"){
    p.oval(hx,hy-2,5,4,accent);p.oval(hx+5,hy-4,3,2,patch);
  }
  if(arch<.5&&up<.3){
    p.oval(center+1,spineY+4,7,3,shade);
    p.oval(center+2,spineY+5,7,2,sockShade);
    p.oval(center+2,spineY+4,6,2,cream);
    p.stamp(center-3,spineY+2,[
      "fbbffbbff","ffllffllf","clllcllll","ccwwcccwc",".ccccccc.","...ssc..."
    ],{f:fur,b:bounce,l:light,c:cream,w:milk,s:sockShade});
  }
  p.oval(sx+1,sy+1,6,7,sockShade);p.oval(sx+2,sy,6,7,cream);
  p.oval(sx+3,sy-2,5,6,milk);
  if(curl>.4)p.oval(hx+4,-6,10,4,shade);

  leg(p,haunch,hind,false,false,pattern);
  if(up<.5&&q.turn<.7)flank(p,hip,hind,pattern,rest);
  if(forward>.5){
    // Tucked back feet frame the light chest. The two forelegs now
    // pass in front of the chest together instead of merging into one.
    if(sit>.55){
      for(const s of [-1,1]){
        p.oval(s*7,-7,5,5,shade);
        p.oval(s*7,-8,4,4,fur);
        p.stamp(s*11,-9,[".ll","lf.","ss.",".sb"],{l:light,f:fur,s:pattern==="tabby"?stripe:shade,b:bounce},-s);
        paw(p,s*9,-3,false);
      }
    }
    p.oval(0,-10,6,8,sockShade);
    p.oval(0,-11,5,8,cream);
    leg(p,right,farFore,true,false,pattern);
  }
  leg(p,left,fore,true,false,pattern);
  p.oval(sx,sy,4,4,fur);
  p.oval(sx+3,sy-1,3,4,cream);
  p.oval(sx+1,sy-1,3,3,cream);
  p.stamp(sx-2,sy-1,[
    "ccwwwwcccc","cccwwwwwc.","sccwwwwcc.","..ccwwccc.",".s.ccccs..","....cc....","....s....."
  ],{w:milk,c:cream,s:sockShade});
  if(pattern==="tabby"&&sit<.5){
    p.stamp(sx-4,sy+1,["ssb.",".dds","..sb"],{d:stripe,s:shade,b:bounce});
  }
  drawTail(p,tailRoot,q,pattern,true,a);
  drawFace(p,headX,headY,q,pattern,a);
  if(q.wave>.42)wavingPaw(p,fore[0],fore[1]);
  if(q.reach>.26&&q.groom<.3&&q.hang<.3&&q.turn<.4){
    // The near paw sweeps *in front* of the chin. Show the underside
    // at full extension, with a warm rim and three little toe beans.
    const u=min(26,fore[0]),v=max(-11,fore[1]);
    const length=max(1,u-sx);
    for(let i=0;i<=length;i++){
      const y=r(-6+(v+6)*i/length);
      p.oval(sx+i,y,2,2,shade);
      p.oval(sx+i,y-1,2,1,i<length*.63?fur:light);
    }
    p.stamp(u-3,v-3,["..ddd..",".dwwmd.","dwwmmmd","dwmmmsd","dmmsmsd",".dsssd.","..ddd.."],
      {d:deep,w:milk,m:cream,s:sockShade});
    if(q.reach>.76)p.stamp(u-2,v-1,["r.r.r",".ppp.",".rrr."],{r:rose,p:blush});
  }
  if(Math.abs(q.knead)>.45){
    const [x,y]=q.knead>0?farFore:fore;
    p.stamp(x-3,y-2,["..ddd..",".dwwwd.","dwmrmwd","dwrprwd",".dmmmd.","..ddd.."],
      {d:deep,m:cream,w:milk,r:rose,p:blush});
  }
  if(curl>.64&&curl<.89){
    // One continuous bib in a loaf, with only the two toes peeking out.
    p.oval(headX-4,-5,9,3,cream);
    p.span(headX-10,headX+3,-2,sockShade);
    for(const dx of [-6,1])paw(p,headX+dx,-3,false);
  }
  if(curl>=.89){
    // Rest the chin on two folded paws, just above the floor.
    for(const dx of [-4,4]){
      p.stamp(headX+dx-3,-5,["..sss..",".smmms.","smwwmms","smmsmms",".ddddd."],
        {m:cream,s:sockShade,w:milk,d:deep});
    }
  }
  if(q.groom>.48){
    const [u,v]=fore;
    // Alternate between licking the paw and wiping the cheek.
    const top=max(v-3,headY+6)-r(4*wipe);
    p.stamp(u-3,top,["..ddd..",".dmmmd.","dmwwmmd","dmmsmmd",".smmms.","..sss.."],
      {m:cream,s:sockShade,w:milk,d:deep});
  }
  return p.finish();
}

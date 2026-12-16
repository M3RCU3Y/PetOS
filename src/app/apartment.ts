// A little room above the last train home. All positions below are logical
// pixels. The wallpaper, street and furniture are drawn once per resize.
import {brush,dice,mix,type Brush} from "./harbor.js";

const {round:r,min,max,floor,sin,abs,PI,sqrt}=Math;
const ink="#291e3e", wine="#452940",wood="#91444d",toast="#d67c59",honey="#ffbf6c",peach="#ffdf9c",milk="#fff5cf";
export type ApartmentLight="room"|"rooftop";
type Nib=ReturnType<typeof brush>;
type Rect={x:number;y:number;width:number;height:number};

export function windowFrame(w:number,deck:number):Rect {
  const margin=min(119,max(8,r(w*.18)));
  const x=margin+min(16,r(w*.025)),y=r(deck*.118);
  return {x,y,width:w-x-margin,height:r(deck*.663)-y};
}

function glimmer(b:Nib,x:number,y:number,c:string){
  b.put(x-1,y,c,3);b.put(x,y-2,c,1,5);b.put(x,y,milk);
}

function mountain(x:number,amplitude:number){
  return r(amplitude*(.23*sin(x*.035)+.44*sin(x*.059+.7)+.07*sin(x*.23)+.024*sin(x*1.2)));
}

function city(b:Nib,view:Rect,blue:boolean){
  const {put,oval,line}=b,{x,y,width:w,height:h}=view;
  const color=(a:string,c:string)=>blue?c:a;
  const random=dice(72);
  const palette=blue?["#142252","#293c84","#485fab","#7686d3","#b2b7e9","#ffbdad"]:
    ["#271c57","#3f347e","#6a57ac","#a077cb","#e694b6","#ffb883"];
  const band=(v:number)=>{
    const k=min(.999,max(0,v))*(palette.length-1);
    return mix(palette[floor(k)]!,palette[floor(k)+1]!,k%1);
  };
  for(let i=0;i<h;i++){
    const t=floor(i/3)*3/(h*.79);
    put(x,y+i,band(t),w);
    if(i%3===2)for(let j=0;j<w;j+=2)put(x+j,y+i,band(t+1.6/(h*.79)));
  }
  for(let i=0;i<w*.32;i++){
    const u=x+random(w),v=y+random(r(h*.55));
    if(i%29===0&&u>x+3&&u<x+w-3&&v>y+3)glimmer(b,u,v,"#ffeace");
    else put(u,v,random(4)>1?"#bac5ff":milk);
  }
  const moon=r(w*(blue?.79:.755))+x,night=y+r(h*.264),radius=min(blue?18:13,max(6,r(w*.057)));
  // A soft halo, with the actual sky showing through the crescent.
  for(let row=-radius;row<=radius;row++)for(let col=-radius;col<=radius;col++){
    const d=Math.hypot(row,col);
    if(d>radius||Math.hypot(row+radius*.33,col+radius*.44)<radius*.9)continue;
    put(moon+col,night+row,d>radius-1?"#ffde96":milk);
  }
  // Cloud banks are clusters with flat undersides, lit from below.
  for(let i=0;i<10;i++){
    const u=x+random(w),v=y+r(h*(.20+i*.05))+random(7);
    if(abs(u-moon)<radius+24&&abs(v-night)<radius+5)continue;
    const tone=band((v-y)/(.79*h)),edge=mix(tone,blue?"#dce2ff":"#ffdcc0",.49);
    const body=mix(tone,blue?"#95a8ee":"#ffbfd8",.29);
    for(let j=-24;j<=24;j++){
      const tall=r(max(0,1-(j/24)**2)*(4+2*sin(j*.25+i)+1.2*sin(j*.42)-.4*random(2)));
      if(tall<1)continue;
      put(u+j,v-tall,body,1,tall);
      if(random(9)>0)put(u+j,v,edge);
    }
    put(u-10,v+3,body,26);put(u+19,v+3,edge,5);
  }
  const end=y+h,horizon=y+r(h*.72);
  for(let level=0;level<2;level++){
    const col=level===0?color("#9461a1","#586aaa"):color("#694988","#354e91");
    for(let j=0;j<w;j++){
      const v=horizon+mountain(j+level*87,14)+level*10;
      put(x+j,v,col,1,end-v);
    }
  }
  const rail=end-r(h*.235);
  const houseColors=blue?["#4c64a3","#30437f","#1b2d5e"]:["#674785","#463369","#2c244e"];
  for(let level=0;level<3;level++){
    const wall=houseColors[level]!,shadow=mix(wall,ink,.29);
    const edge=mix(wall,blue?"#b1c8ff":"#ffbaad",.36);
    for(let j=0;j<w;){
      const a=x+j,width=level===2?14+random(25):6+random(13),ht=random(max(6,r(h*.19)));
      const roof=min(end-4,rail-ht+level*r(h*.096)+random(8));
      const depth=end-roof;
      put(a,roof,wall,width,depth);
      put(a+width-3,roof,shadow,3,depth);
      if(random(3)===0){put(a+3,roof-3,shadow,4,3);put(a+4,roof-7,wall,1,4);}
      if(level===2&&random(2)===1){
        for(let k=0;k<6;k++)put(a+k,roof-k,shadow,width-2*k);
        line(a,roof-1,a+6,roof-7,edge);
        line(a+6,roof-7,a+width-6,roof-7,edge);
      }else put(a,roof,edge,width);
      for(let sx=2;sx<width-3;sx+=4+level){
        for(let sy=3;sy<depth-3;sy+=4+level){
          const lit=random(10)>6;
          put(a+sx,roof+sy,lit?(random(2)===0?honey:peach):edge,level===2?3:2,level===2?3:1);
          if(level===2)put(a+sx,roof+sy,lit?milk:wall,1,2);
        }
      }
      j+=width+random(3);
    }
  }
  const mastX=x+r(w*.22),base=rail+2,top=base-r(h*.43);
  for(const s of [-1,1]){
    line(mastX+s*8,base,mastX,top,color("#87497f","#253c74"));
    line(mastX+s*5,base-5,mastX-s*3,base-16,color("#87497f","#253c74"));
  }
  put(mastX,top-7,"#5d477c",1,11);put(mastX-1,top-7,"#ff747a",3);
  put(mastX-3,top+9,"#734b80",7,4);put(mastX-2,top+10,peach,5);
  for(let j=0;j<w;j+=42){
    const u=x+j;
    put(u,rail,ink,5,end-rail);put(u,rail,"#60446c",1,end-rail);
    line(u,rail+13,u+13,rail,ink,2);
    line(u+39,rail+13,u+26,rail,ink,2);
  }
  put(x,rail-1,ink,w,5);put(x,rail-1,blue?"#919ce6":"#fca180",w);
  put(x,rail+1,"#654875",w);
  // A low hedge breaks up the bases of the houses.
  for(let j=0;j<w;j+=3){
    const u=x+j,v=end-1-r(4*sin(j*.07)**2)-random(3);
    oval(u,v,4,3,blue?"#17244e":ink);
    put(u,v-3,blue?"#34487b":"#533663",2);
  }
}

function plant(b:Nib,x:number,y:number,size:number,seed=2){
  const {put,oval,line}=b;
  const random=dice(seed),lift=y-r(size*.6);
  const leaves=["#28605c","#3c8a6b","#6fb579","#a3d07a"];
  for(let i=0;i<15;i++){
    const angle=PI*(1.05+random(190)*.0048);
    const dist=size*(.55+random(42)/100);
    const dx=r(Math.cos(angle)*dist),dy=r(sin(angle)*dist);
    const u=x+dx,v=lift+dy;
    line(x,lift,u,v,"#324859");
    const center=leaves[1+random(2)]!;
    for(let k=-3;k<4;k++){
      const span=r(4*(1-abs(k)/4));
      put(u-span+r(k*dx/7),v+k,leaves[0]!,span*2+2,2);
      put(u-span+r(k*dx/7),v+k,center,span*2,1);
      put(u-span+r(k*dx/7),v+k,leaves[3]!,1);
    }
    line(u-1,v-1,u+1,v+1,"#42795f");
  }
  const half=r(size*.52);
  for(let j=0;j<y-lift;j++){
    const d=half-floor(j/4);
    put(x-d,lift+j,wine,d*2+1);
    put(x-d+1,lift+j,"#b75c5f",d*2-1);
    put(x-d+3,lift+j,"#f39268",d+1);
    if(j%6===3)put(x-d+1,lift+j,peach,d*2-1);
  }
  put(x-half-1,lift,wine,half*2+3,4);put(x-half,lift+1,toast,half*2+1,2);
  put(x-half+2,lift+1,peach,half);put(x-half+2,y,wine,half*2-3);
}

function shelf(b:Nib,x:number,y:number,w:number){
  const {put,oval,stamp}=b;
  const books=["#d57664","#c58191","#545697","#679995","#efac67","#a25770","#70ad93"];
  const random=dice(637);
  put(x-2,y-3,ink,w+4,87);
  put(x,y,wine,w,82);
  put(x+1,y+3,wood,w-2,76);
  put(x+4,y+3,"#502d4c",w-8,76);
  for(let j=0;j<3;j++){
    const bottom=y+25+j*26;
    put(x+4,bottom-23,"#321f40",w-8,6);
    put(x-1,bottom,wood,w+2,4);put(x-1,bottom,toast,w+2);put(x+2,bottom+1,"#b85e57",w-4);
    for(let k=5;k<w-8;){
      const height=12+random(9),width=3+random(4),col=books[random(books.length)]!;
      if(k+width>w-4)break;
      if(j===1&&k>w/2)break;
      put(x+k,bottom-height,col,width,height);
      put(x+k,bottom-height,mix(col,milk,.38),1,height);
      put(x+k,bottom-height+3,peach,width);put(x+k,bottom-4,mix(col,ink,.34),width);
      k+=width+1;
    }
    if(j===1){
      const u=x+r(w*.78),v=bottom-9;
      // Small lucky cat on the second shelf.
      stamp(u-8,v-10,[
        "..bb......bb....","..bwb....bwb....","..bwpbbbbpwb....","..bwwwwwwwwb....",
        ".bwwwwwyyyywb...","bwwwwwwwwwwwb...","bwwbwwwwbwwwb...","bwppwwrwwppwb..b",
        ".bwwwwbwwwwb..bw","..brrrrrrrb..bww","..bwwwywwwbbbbwb","..bwwyyywwwwwwb.",
        ".bwwyyyyywwwbb..",".bwwyybyywwb....",".bwwwyyywwwb....",".bwwwwwwwwwb....",
        "..bbbbbbbbb....."
      ],{b:wine,w:milk,p:"#ff9a81",y:honey,r:"#ec5f60"});
      oval(u+1,bottom-1,8,1,"#b64e58");
    }
  }
  put(x-3,y-2,wood,w+6,5);put(x-3,y-3,toast,w+6);put(x-2,y-2,"#f9a071",w+4);
  plant(b,x+r(w*.7),y-4,17,3);
  if(w>=48){
    const u=x+14,v=y-13;
    oval(u,v,10,10,ink);oval(u,v,9,9,toast);oval(u,v,7,7,peach);
    put(u-1,v-5,wine,2,6);put(u,v,wine,5,1);
    put(u-6,v-10,wine,4,2);put(u+3,v-10,wine,4,2);
  }
}

function lamp(b:Nib,x:number,y:number){
  const {put,oval,line}=b;
  // Bedside table and drawers.
  put(x-23,y-40,ink,47,41);put(x-21,y-37,wood,43,33);
  for(let j=0;j<2;j++){
    const top=y-36+j*15;
    put(x-20,top,wine,41,14);put(x-19,top+1,"#b45d58",39,12);
    put(x-19,top+1,toast,39);put(x-3,top+6,wine,7,3);put(x-2,top+6,honey,5,2);
  }
  put(x-17,y-3,"#532847",35,4);
  put(x-25,y-42,ink,51,5);put(x-24,y-41,toast,49,3);put(x-23,y-41,peach,47);
  // Ceramic foot, toggle chain, pleated lampshade and piping.
  oval(x,y-45,11,3,wine);oval(x,y-46,9,2,toast);
  put(x-2,y-68,wine,5,22);put(x-1,y-65,honey,2,17);
  line(x+10,y-65,x+10,y-53,peach);oval(x+10,y-52,1,2,honey);
  for(let j=0;j<23;j++){
    const d=10+floor(j*.37);
    put(x-d-1,y-85+j,wine,2*d+3);
    put(x-d,y-85+j,mix("#ff9956",peach,j/22),2*d+1);
    put(x-r(d*.61),y-85+j,mix("#ffce68",milk,j/22),r(d*1.18));
    put(x-r(d*.55),y-85+j,peach,2);
    put(x+d-2,y-85+j,"#ed8351",2);
  }
  put(x-11,y-86,wine,23,2);put(x-9,y-85,honey,19);
  put(x-19,y-63,wine,39,3);put(x-17,y-63,peach,35);put(x-14,y-60,honey,29);
  glimmer(b,x,y-74,milk);glimmer(b,x-7,y-69,"#ffeb9d");glimmer(b,x+7,y-69,"#ffeb9d");
}

function curtain(b:Nib,v:Rect,side:number){
  const {put,line}=b;
  const x=side===1?v.x:v.x+v.width-1,edgeY=v.y+v.height;
  const size=min(35,floor(v.width*.13));
  for(let j=-7;j<v.height+4;j++){
    const f=j/v.height;
    const width=r(size*(f<.62?.22+.83*Math.cos(Math.max(0,f)/.62*PI*.5):.22+(f-.62)*.79));
    const left=side===1?x-8:x-width;
    put(left,v.y+j,"#5d3059",width+9);
    for(let k=-7;k<width-1;k++){
      const q=(k+9)/(width+9),d=sin(23*q+.8);
      const col=d>.5?"#ce6d79":d>.02?"#b35770":d>-.84?"#934769":"#7c395d";
      put(x+side*k,v.y+j,col);
    }
    put(x+side*(width-2),v.y+j,"#f59885");
    if(j%9===1)put(x+side*(width-4),v.y+j,peach,2,2);
  }
  const y=v.y+r(v.height*.62);
  const u=side===1?x-9:x-10;
  put(u,y,wine,20,6);put(u+1,y+1,honey,18,3);put(u+2,y+1,peach,16);
  line(x+side*6,y+4,x+side*10,y+18,wine,2);line(x+side*6,y+4,x+side*10,y+17,honey);
  put(x+side*10-2,y+16,toast,5,6);put(x+side*10-1,y+16,honey,2,6);
  put(x-8,edgeY+3,wine,17);
}

function wall(b:Nib,w:number,deck:number){
  const {put,oval}=b;
  const bottom=deck-42;
  // Dusky plum wallpaper. The pool of amber light belongs to the lamp.
  for(let y=0;y<bottom;y++){
    const color=mix("#432647","#9a4a62",y/(bottom-1));
    put(0,y,color,w);
    if(w>298){
      const cy=bottom-77,cx=w-r(min(119,w*.18)/2);
      for(let k=6;k>0;k--){
        const radius=k*14,dy=y-cy;
        if(abs(dy)>=radius)continue;
        const dx=r(sqrt(radius*radius-dy*dy));
        put(cx-dx,y,mix(color,"#ff9655",(7-k)*.091),2*dx+1);
      }
    }
  }
  for(let x=7;x<w;x+=13){
    for(let y=11+(x%2)*8;y<bottom-8;y+=16){
      put(x,y,"#a65a74",1,3);put(x-1,y+1,"#a65a74",3);
      put(x+1,y,"#63324f");put(x-1,y+2,"#63324f");
    }
  }
  put(0,0,wine,w,6);put(0,5,wood,w);put(0,6,toast,w);
  put(0,bottom-16,"#552742",w,18);put(0,bottom-16,toast,w,2);
  put(0,bottom-14,wood,w,2);
  for(let x=3;x<w;x+=12)put(x,bottom-12,"#713653",10,10);
  put(0,bottom-2,toast,w);put(0,bottom-1,ink,w);
  if(w>=345){
    const x=w-r(min(119,w*.18)/2),y=36;
    const frame=(u:number,v:number,size:number)=>{
      put(u,v,wine,size+4,size+4);put(u+1,v+1,toast,size+2,size+2);
      put(u+2,v+2,peach,size,size);put(u+4,v+4,"#6c4f99",size-4,size-4);
    };
    frame(x-13,y,24);
    oval(x+1,y+18,5,4,honey);
    for(const dx of [-6,-2,2,6])oval(x+1+dx,y+10+abs(dx)*.34,1,2,peach);
  }
}

function floorboards(b:Nib,w:number,h:number,deck:number){
  const {put}=b,start=deck-42;
  const random=dice(87);
  for(let y=start;y<h;y+=10){
    const base=mix("#854452","#b95955",max(0,r(10*(y-start)/60)/10));
    put(0,y,base,w,10);put(0,y,wine,w);
    put(0,y+1,mix(base,honey,.39),w);
    for(let x=-random(35);x<w;x+=46+random(19)){
      put(x,y+1,wine,1,9);put(x+1,y+1,toast,1,8);
      for(let j=0;j<6;j++){
        const a=x+2+random(33),v=y+2+random(7);
        put(a,v,mix(base,j%3?wine:honey,.22),2+random(10));
      }
    }
  }
  // Woven berry rug. The paws land on the broad quiet centre band.
  const pad=min(53,r(w*.115)),width=w-2*pad;
  for(let y=-13;y<=10;y++){
    const dx=r(max(0,abs(y)-6)**1.35);
    const x=pad+dx;
    put(x-1,deck+y+1,"#6b304d",width-2*dx+2,2);
    put(x,deck+y,abs(y)>10?"#e0887c":"#bd5868",width-2*dx);
    if(y===-10||y===7)put(x+2,deck+y,"#f5ac85",width-2*dx-4);
    if(y%3===0)for(const side of [-1,1])put(side<0?x-5:w-x,deck+y,"#fdba84",5);
  }
  for(let j=pad+13;j<w-pad-12;j+=15){
    put(j,deck+5,"#de7b76",4);put(j+1,deck+4,"#e38c7d",2);
    put(j,deck-8,"#f19b79",4);put(j+1,deck-7,"#f5ad82",2);
  }
}

function lights(b:Nib,w:number){
  const {put,oval}=b;
  const sag=(u:number)=>r(8+10*abs(sin(u*PI/102)));
  for(let x=0;x<w;x++)put(x,sag(x),ink,1,2);
  for(let x=11,i=0;x<w;x+=21,i++){
    const y=sag(x);
    put(x-1,y+1,wine,3,4);oval(x,y+6,3,3,"#bd705b");
    oval(x,y+6,2,2,i%3===0?"#ff9990":honey);
    put(x-1,y+5,milk,2,2);put(x,y+7,peach);
  }
}

export function paintApartment(c:CanvasRenderingContext2D,light:ApartmentLight,w:number,h:number,deck:number){
  const b=brush(c),{put,line}=b;
  if(light==="rooftop"){
    c.save();c.beginPath();c.rect(0,0,w,deck);c.clip();
    city(b,{x:0,y:0,width:w,height:deck},true);
    c.restore();
    for(const x of [25,w-48]){
      put(x,deck-131,"#172046",4,131);put(x-11,deck-123,"#172046",27,3);
      put(x-4,deck-116,"#172046",14,3);
      for(const j of [-9,0,12])put(x+j,deck-126,"#172046",2,5);
      line(x,deck-86,x+7,deck-77,"#172046",2);
    }
    for(let i=0;i<w;i++){
      const t=(i-25)/(w-73);
      const pos=deck-122+r(100*t*(1-t));
      put(i,pos,"#182149");put(i,pos+8,"#20265b");
    }
    put(0,deck,"#212750",w,h-deck);put(0,deck,"#c5f4ff",w);
    put(0,deck+1,"#5786c1",w,2);put(0,deck+5,"#131b3b",w,2);
    return;
  }
  wall(b,w,deck);
  const v=windowFrame(w,deck),{x,y,width,height}=v,sill=y+height;
  put(x-10,y-8,ink,width+20,height+17);
  put(x-8,y-6,wood,width+16,height+13);
  put(x-5,y-4,"#4b2846",width+10,height+10);
  c.save();c.beginPath();c.rect(x,y,width,height);c.clip();
  city(b,v,false);
  c.restore();
  for(const fraction of [.30,.7]){
    const u=x+r(width*fraction);
    put(u-2,y,ink,5,height);put(u-1,y,"#8f5068",3,height);put(u-1,y,"#d6877e",1,height);
  }
  const row=y+r(height*.32);
  put(x,row,ink,width,5);put(x,row+1,"#915478",width,3);put(x,row+1,"#e59882",width);
  put(x-13,sill,ink,width+26,9);put(x-12,sill+1,toast,width+24,6);put(x-11,sill+1,peach,width+22);
  put(x-12,sill+4,wood,width+24,3);
  curtain(b,v,-1);curtain(b,v,1);
  put(x-13,y-10,ink,width+26,4);put(x-10,y-9,toast,width+20,2);
  floorboards(b,w,h,deck);
  if(w>270)shelf(b,3,deck-114,min(115,x-15));
  if(w>305)lamp(b,w-r((w-x-width)*.52),deck-35);
  if(width>136)plant(b,x+r(width*.16),sill,16,13);
  if(width>206){
    plant(b,x+r(width*.87),sill,12,17);
    const u=x+r(width*.79);
    for(let k=0;k<3;k++){
      const left=u-14+k*2;
      put(left,sill-4-k*4,wine,23,4);put(left,sill-3-k*4,peach,21,2);
      put(left,sill-4-k*4,["#6e91ad","#af506c","#719e83"][k]!,22,1);
    }
    put(u-7,sill-22,wine,13,10);put(u-6,sill-21,"#77b3a4",11,8);
    put(u-4,sill-20,milk,2,5);put(u+6,sill-20,wine,4,6);
    put(u+6,sill-19,peach,3,4);put(u+6,sill-19,wine,2,3);
    put(u-5,sill-22,peach,10);
  }
  lights(b,w);
}

export function animateApartment(c:CanvasRenderingContext2D,light:ApartmentLight,w:number,deck:number,t:number){
  const room=light==="room";
  const {x,y,width,height}=room?windowFrame(w,deck):{x:0,y:0,width:w,height:deck};
  const b=brush(c),{put}=b;
  const rail=y+height-r(height*.235);
  const margin=room?min(26,floor(width*.10)):0;
  // Clip the train between the mullions. Steam rises from the cocoa mug.
  c.save();c.beginPath();
  if(room){
    c.rect(x+margin,rail-12,r(width*.30)-margin-2,11);
    c.rect(x+r(width*.30)+3,rail-12,r(width*.70)-r(width*.30)-5,11);
    c.rect(x+r(width*.70)+3,rail-12,width-r(width*.70)-margin-3,11);
  }else c.rect(0,rail-12,w,11);
  c.clip();
  const train=x+floor((width*.74+t*16)%(width+355));
  for(let j=0;j<4;j++){
    const u=train-32*j;
    put(u,rail-9,ink,32,8);put(u+1,rail-10,"#ab7b99",28);
    put(u+1,rail-8,"#7f6a96",29,5);put(u+1,rail-4,"#fc9075",29);
    for(let k=0;k<6;k++){
      put(u+2+k*5,rail-8,wine,4,4);
      put(u+2+k*5,rail-7,honey,3,3);put(u+2+k*5,rail-7,milk,3);
    }
    if(j===0)put(u+31,rail-5,milk,2,2);
  }
  c.restore();
  if(room&&width>206){
    for(let j=0;j<2;j++){
      const u=x+r(width*.79)-3+j*4;
      c.globalAlpha=.46;
      for(let k=0;k<8;k++){
        if(sin(t*2+j+k*.6)>.7)continue;
        put(u+sin(t*2+j+k*.7),y+height-24-k,"#fff0cc");
      }
    }
    c.globalAlpha=1;
  }
  if(room)for(let i=0,u=11;u<w;u+=21,i++){
    if(sin(t*1.4+i*7.1)>.89)glimmer(b,u,r(14+10*abs(sin(u*PI/102))),milk);
  }
}

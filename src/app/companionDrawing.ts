import type {PetAppearance,Species} from "../core/types.js";
import {
  type Pose,Pen,mix,leg,pawPath,darkCoat,ink,deep,stripe,shade,fur,light,rim,cream,sockShade,
  milk,blush,rose,inner,eye,iris,glint,white,accent,patch,velvet,peach,bounce
} from "./catDrawing.js";

type Friend=Exclude<Species,"cat">;
type Point=[number,number];
const {round:r,sin,cos,PI,min,max}=Math;
const gold=25,sun=26,sea=27,teal=28,lid=29;
const TAU=2*PI;

export function companionPalette(type:Friend,a:PetAppearance){
  const base=a.coat,bib=mix(a.accent,"#fffaeb",.63);
  const edge=type==="bird"?"#252545":type==="rabbit"?"#523548":"#452739";
  const shadow=mix(base,edge,.29);
  return ["#000000",edge,mix(base,edge,.75),mix(base,edge,.49),shadow,base,
    mix(base,"#fff4c9",.37),mix(base,"#fff9db",.64),
    mix(bib,"#995362",.32),bib,"#fffae9",
    "#ffae9f","#db6176","#ffd4bc","#25192e",a.eye,mix(a.eye,"#ffe9ab",.55),
    "#ffffff",a.accent,mix(a.accent,edge,.38),"#914458",mix(base,edge,.44),
    mix(bib,"#783f55",.57),"#ff907a",mix(base,shadow,.48),
    "#e48343","#ffce60","#65e9cb","#227d8e",type!=="bird"&&darkCoat(base)?"#ffedc4":"#25192e"];
}

function buttonEyes(p:Pen,x:number,y:number,q:Pose,distance:number){
  for(const s of [-1,1]){
    const cx=x+distance*s,cy=y+r(s*q.tilt);
    if(q.blink>.67||q.joy>.57){
      p.span(cx-1,cx+1,cy+(q.joy>.57?-1:1),lid);
      p.dot(cx-2,cy,lid);p.dot(cx+2,cy,lid);
    }else{
      const sleepy=q.blink>.34;
      p.stamp(cx-2,cy-(sleepy?1:3),sleepy?[".ddd.","#w###",".i+i.",".###."]:
        [".ddd.","#ww##","#w###","####i","#i#i#","di+id",".###."],
        {d:deep,"#":eye,w:white,i:iris,"+":glint});
    }
    p.span(cx+s*3-1,cx+s*3+1,cy+3,blush);
    p.span(cx+s*3-1,cx+s*3+1,cy+4,blush);
    p.dot(cx+s*3,cy+3,peach);
  }
}

function puppyHead(p:Pen,x:number,y:number,q:Pose,small=false){
  const mid=x+r(q.gaze*1.4);
  p.oval(x,y-1,12,10,shade);
  p.oval(x,y-2,12,9,fur);
  p.oval(x,y-5,9,5,light);
  p.oval(x,y-3,10,6,fur);
  p.stamp(x-8,y-10,["...lllllll...","..lhhllllll..",".lhlll.......","ll...l......."],{l:light,h:rim});
  p.oval(x,y+3,11,5,sockShade);p.oval(x,y+2,11,5,cream);
  p.oval(x,y,11,4,fur);
  for(const s of [-1,1]){
    const flop=r(q.wag*1.35+q.walk*sin(TAU*q.step)*1.2+s*q.flick*.48);
    // The floppy ear stays anchored to the crown. The lower lobe follows
    // the step a beat later and swings away from the cheek.
    p.stamp(x+s*(small?7:8),y-9,[
      ".ddddd..","dsllssd.","fsshhhsd","fssllssd","fsbsssbd",".ssbssbd",".dssbsbd",".dssssbd"
    ],{d:deep,s:shade,h:light,l:fur,f:fur,b:stripe},s);
    const u=x+s*(small?11:13),v=y-1+flop;
    p.oval(u,v,3,5,deep);p.oval(u,v-1,3,4,stripe);
    p.oval(u,v-2,2,3,shade);p.span(u-1,u,v-4,fur);
    p.dot(u+s,v+1,shade);
    const brow=mid+5*s;
    p.span(brow-1,brow+1,y-5,cream);p.span(brow-1,brow+1,y-4,light);
  }
  p.stamp(mid-2,y-9,["..l..","..l..",".lcl.",".lcl.",".lcl.",".ccc.",".ccc.","lcccl","ccccc"],{l:light,c:cream});
  p.oval(mid,y+4,6,3,cream);
  p.oval(mid-2,y+4,3,2,milk);p.oval(mid+2,y+4,3,2,milk);
  p.stamp(mid-3,y+4,["d..d..d",".dd.dd."],{d:deep});
  if(q.curl<.4&&(q.joy>.2||q.walk>.3||q.dip>.85||q.wag>.25)){
    p.stamp(mid-2,y+6,["drrrd","drprd",".drd."],{d:deep,r:rose,p:blush});
  }
  p.stamp(mid-2,y+1,[".ddd.","#lh##",".###.","..#.."],{d:deep,"#":eye,l:glint,h:milk});
  buttonEyes(p,mid,y,q,5);
}

function puppy(p:Pen,q:Pose){
  const rest=q.sit,front=max(rest,q.turn,q.hang),side=1-front;
  const wave=sin(TAU*q.step),bounceY=r(q.walk*cos(2*TAU*q.step)*.7-q.breath+q.land*2);
  const hip:Point=[r(-10*side),r(-16+7*max(rest,q.curl)+3*q.hang-q.air*2)+bounceY];
  const shoulder:Point=[r(9*side),r(-16+7*q.curl+q.bow*5-q.hang*3-q.air*2)+bounceY];
  const [hx,hy]=hip,[sx,sy]=shoulder;
  const folded=max(q.curl,q.sit);
  // Plumed tail. A smaller high-frequency wag is layered on the sweep.
  const angle=(q.wag*4+q.tip*1.2)*(1-.72*folded);
  for(let i=0;i<=18;i++){
    const f=i/18;
    const x=hx-4-r((11+3*folded-4*q.curl)*f+sin(f*PI)*4);
    const width=2+r(1.7*sin(PI*f));
    const y=min(-width-2,hy+r(f*(angle-13+16*folded)+sin(PI*f)*3));
    p.oval(x,y,width,width,i>13?sockShade:shade);
    p.oval(x,y-1,width-1,width-1,i>13?milk:fur);
    p.dot(x,y-width,i>13?cream:light);
    if(i===16||i===17)p.dot(x+1,y-1,white);
  }
  function paw(frontLeg:boolean,far:boolean):Point{
    const {offset,rise}=pawPath(q.step,frontLeg,far,q.run);
    const s=far?1:-1;
    const baseline=(frontLeg?sx:hx)+1+s*(2.6-q.walk*2)+offset*q.walk;
    const x=baseline*(1-front)+s*(frontLeg?5:9)*front+(frontLeg?1:-1)*q.air*4;
    const lift=frontLeg&&!far?max(7*q.lift,8*q.groom,10*q.wave):0;
    return [r(x+q.bow*(frontLeg?4:0)+(frontLeg&&!far?5*q.reach:0)),min(-3,r(-3-rise*q.walk-lift-q.air*4))];
  }
  if(folded<.65)leg(p,hip,paw(false,true),false,true,"uniform");
  leg(p,[sx+r(front*4),sy],paw(true,true),true,true,"uniform");
  const cx=r((sx+hx)*.5),cy=r((hy+sy)*.5);
  p.oval(cx,cy,r(15-5*front),8,shade);
  p.oval(cx,cy-1,r(15-5*front),7,fur);
  p.oval(hx,hy,9,8,shade);p.oval(hx,hy-1,9,7,fur);
  p.span(hx-3,sx+2,cy-8,light);p.span(hx-1,sx,cy-9,light);
  p.span(hx-3,hx+2,hy-8,rim);
  p.oval(cx+2,cy+4,9,3,cream);
  p.stamp(hx-6,hy-5,[".lllhh.","lll....","l..ll..","...ll.."],{l:light,h:rim});
  if(front<.5){
    leg(p,hip,paw(false,false),false,false,"uniform");
    p.oval(hx,hy,7,6,fur);
    p.stamp(hx-6,hy-4,[".lll...","ll.....","..ll...","....l.."],{l:light});
    p.stamp(hx+2,hy-6,[".lhhl....","lll..ll..",".....llll",".......l."],{l:light,h:rim});
    p.stamp(hx+3,hy,[".....b","...bb.","..bb..","...b.."],{b:bounce});
  }else{
    for(const s of [-1,1]){
      p.oval(s*7,-7,5,5,shade);p.oval(s*7,-8,4,4,fur);
      p.oval(s*9,-3,3,2,sockShade);p.oval(s*9,-3,2,1,cream);
    }
  }
  p.oval(sx,sy+2,8,8,sockShade);p.oval(sx,sy,8,9,cream);
  p.oval(sx,sy,6,7,milk);
  if(front>=.48){
    p.oval(0,-11,6,7,cream);
    p.oval(0,-13,4,6,milk);
    leg(p,[sx+4,sy+1],paw(true,true),true,false,"uniform");
  }
  leg(p,[sx-r(front*4),sy],paw(true,false),true,false,"uniform");
  if(q.curl>.5){
    p.oval(1,-4,13,3,sockShade);p.oval(2,-5,12,3,cream);
    p.oval(9,-3,4,2,milk);p.oval(1,-3,4,2,milk);
  }
  const x=r(11*side-q.curl*5+q.gaze),y=r(-24+q.curl*12+q.bow*8+q.dip*10-q.sit-q.air+q.land*2+wave*q.walk*.5)+bounceY;
  if(q.curl<.5&&q.dip<.65){
    p.span(sx-6,sx+6,y+9,teal);p.span(sx-5,sx+6,y+10,sea);
    p.stamp(sx-1,y+10,[".ddd.","dyyyd","dywyd",".ggg."],{d:deep,y:sun,w:milk,g:gold});
  }
  puppyHead(p,x,y,q);
}

function bunnyHead(p:Pen,x:number,y:number,q:Pose,small=false){
  const mid=x+r(q.gaze),fold=max(q.curl,q.dip*.48,q.low*.35);
  for(const s of [-1,1]){
    // Pink-lined ears share a base with the skull and lean backwards as
    // the rabbit crouches. Slightly different timing keeps them soft.
    const length=(small?10:13)+(s<0?0:1);
    const lean=(small?2:3)*s+q.flick*s+q.wag-q.walk*2-13*fold+q.tilt;
    const at=(i:number):Point=>[x+s*5+r(lean*i/length),y-6-r(i*(1-fold*.83))];
    for(let i=length;i>=0;i--){
      const [cx,cy]=at(i);
      const width=i<2?2:i===length?2:3;
      p.oval(cx,cy,width,2,s===-1?shade:fur);
      p.oval(cx,cy-1,width-1,1,light);
    }
    for(let i=length-1;i>1;i--){
      const [cx,cy]=at(i);
      if(fold>.6){p.oval(cx,cy,1,1,blush);p.dot(cx,cy,inner);}
      else{
        p.span(cx-1,cx+1,cy,blush);
        p.dot(cx-1,cy,peach);p.dot(cx+1,cy,inner);
        if(i===length-3)p.dot(cx,cy,milk);
      }
    }
  }
  p.oval(x,y-1,11,9,shade);
  p.oval(x,y-2,11,8,light);
  p.oval(x,y-1,11,8,fur);
  p.oval(x,y+3,12,5,sockShade);
  p.oval(x,y+2,12,5,cream);
  p.oval(x,y,11,5,fur);
  p.stamp(mid-5,y-9,["..llhlll...","lllhhlll...","..ll.l..ll.",".........l."],{l:light,h:rim});
  p.stamp(mid-3,y-6,["...l...","..lcl..","..lcl..",".llcll.",".lcccl.","llcccll"],{l:light,c:cream});
  for(const s of [-1,1]){
    p.span(mid+5*s-1,mid+5*s+1,y-5,light);
    p.dot(mid+s*10,y+1,light);
  }
  p.oval(mid,y+4,6,3,cream);
  p.oval(mid,y+4,4,2,milk);
  buttonEyes(p,mid,y,q,5);
  p.stamp(mid-3,y+1,["..prp..","...d...",".d.d.d.","..d.d..","...w..."],{p:peach,r:rose,d:deep,w:white});
  if(q.dip>.8||q.groom>.5)p.dot(mid,y+5,rose);
  for(const s of [-1,1]){
    p.dot(x+s*10,y+5,velvet);
    p.dot(x+s*12,y+4,deep);
    p.dot(x+s*13,y+4,deep);
  }
}

function bunny(p:Pen,q:Pose){
  const front=max(q.turn,q.sit,q.hang),side=1-front,cycle=sin(TAU*q.step);
  const hop=max(0,cycle)*q.walk*(1-q.air)*.45;
  const bodyY=min(-10,r(-12+q.curl*2-q.air*2+q.land*3-q.breath-hop*2));
  const hip=r(-8*side),head=r(8*side-q.curl*4);
  const tx=hip-11,ty=bodyY+1+r(q.wag);
  p.oval(tx,ty,5,4,sockShade);p.oval(tx-1,ty-1,4,4,cream);
  p.oval(tx-1,ty-2,3,2,milk);p.dot(tx-4,ty-2,white);
  p.oval(tx-4,ty-1,2,2,cream);p.oval(tx+1,ty-3,2,2,milk);
  p.oval(-1,bodyY,14-r(4*front),9,shade);
  p.oval(-1,bodyY-1,14-r(4*front),8,fur);
  p.oval(hip,bodyY,9,10,shade);p.oval(hip,bodyY-1,9,9,fur);
  p.stamp(hip-7,bodyY-9,["....lhhl","..lllhll",".ll...ll",".l..l...","l..ll..."],{l:light,h:rim});
  p.oval(head,bodyY+3,8,8,sockShade);p.oval(head,bodyY+2,7,8,cream);
  for(const s of [-1,1]){
    if(s<0||front>.5){
      const x=hip+r(s*5*front);
      p.oval(x,bodyY+3,7,7,shade);
      p.oval(x,bodyY+2,7,6,fur);
      p.stamp(x-5,bodyY-2,["..lll",".l..l","ll...","l...."],{l:light});
      p.stamp(x+2,bodyY-1,["llbb..","..lsb.","...bsb","....bb",".....b"],{l:light,s:shade,b:bounce});
      const toe=x+r(1+q.walk*cycle*3-4*q.air),floor=-3-r(hop*3+q.air*2);
      p.oval(toe,floor,5,2,sockShade);
      p.oval(toe+1,floor-1,4,1,cream);p.dot(toe+3,floor,velvet);
      p.dot(toe+1,floor,sockShade);
    }
  }
  for(const s of [-1,1]){
    const x=head+s*4+r(2*hop+q.air*2+(s===-1?q.reach*4:0));
    const lift=r(3*hop+4*q.air+(s===-1?6*q.groom+4*q.lift:0));
    p.oval(x,-6-lift,3,4,velvet);
    p.oval(x,-6-lift,2,3,cream);
    p.oval(x,-3-lift,3,2,sockShade);p.oval(x,-4-lift,3,1,milk);
    p.dot(x+1,-3-lift,cream);
  }
  const y=max(-20,r(-18-q.sit*2+q.curl*7+q.dip*7+q.bow*4+q.land*2-q.breath-hop*2));
  bunnyHead(p,head,y,q);
}

function finchHead(p:Pen,x:number,y:number,q:Pose){
  const mid=x+r(q.gaze);
  p.stamp(x-6,y-12,["..ll..ll.","..hlflfl.","...ffff..","..fffff.."],{l:light,h:rim,f:fur});
  p.oval(x,y-1,11,9,shade);
  p.oval(x,y-2,11,8,light);
  p.oval(x,y-1,11,8,fur);
  p.stamp(x-8,y-8,["..llllll..",".lhhll..l.","ll..l.....","...l......"],{l:light,h:rim});
  p.oval(x,y+3,10,5,cream);
  for(const s of [-1,1]){
    p.oval(mid+s*5,y+1,5,4,cream);p.oval(mid+s*5,y+2,4,3,milk);
  }
  buttonEyes(p,mid,y,q,5);
  p.stamp(mid-3,y+1,["..ggg..",".gyyyg.","gyyywyg",".dgggd.","..ddd.."],
    {g:gold,y:sun,w:milk,d:deep});
  if(q.joy>.5||q.dip>.7)p.span(mid-1,mid+1,y+4,rose);
}

function finch(p:Pen,q:Pose){
  const front=max(q.turn,q.sit*.6),side=1-front,tip=r(q.tip*2);
  const bounceY=r(-max(0,sin(TAU*q.step))*q.walk*2+q.curl*2+q.land*2-q.breath);
  const cx=r(-2*side),cy=-13+bounceY;
  for(const s of [-1,1]){
    const toe=cx+s*4,lift=r(max(0,s*sin(TAU*q.step))*q.walk*3+q.air*4);
    for(let y=Math.min(-4-lift,cy+7);y<=-4-lift;y++)p.span(toe,toe+1,y,gold);p.span(toe-2,toe+2,-3-lift,gold);
    p.span(toe-2,toe+2,-2-lift,sun);p.dot(toe,-2-lift,gold);
  }
  for(let i=0;i<13;i++){
    const x=cx-r((9+i)*side),y=cy+3+r((tip-2)*i/12);
    p.span(x-1,x+1,y+1,stripe);p.span(x-1,x+1,y,shade);
    p.span(x-1,x+1,y-1,accent);p.span(x-1,x+1,y-2,fur);
    p.dot(x,y-3,light);
  }
  p.oval(cx,cy,12,9,shade);p.oval(cx,cy-1,12,8,fur);
  p.oval(cx+2,cy+3,9,5,sockShade);p.oval(cx+2,cy+2,9,5,cream);
  p.oval(cx+3,cy+2,6,4,milk);
  p.stamp(cx-1,cy+2,["s..ss...","..s...s.","...s...."],{s:cream});
  for(const s of [-1,1]){
    const flap=max(q.air,q.lift*.55);
    if(s===1&&front<.2&&flap<.2)continue;
    for(let i=0;i<11;i++){
      const f=i/10,w=4-r(2*f);
      const x=cx+s*r(6+(9+4*flap)*f),y=cy+r(3*f+flap*f*(q.wag*12-7)-q.groom*6);
      p.oval(x,y,w,w,stripe);
      p.oval(x,y-1,w,w-1,i>7?shade:fur);
      p.dot(x,y-w,light);
    }
    if(flap<.35){
      p.stamp(cx+s*7,cy-1-r(q.groom*6),[".hl....","ll..h..","...ll..",".a...ll","aaa..aa",".aaaaa."],{h:rim,l:light,a:accent},s);
    }
  }
  finchHead(p,r(3*side),cy-9+r(6*q.curl+q.dip*5+q.tilt),q);
}

export function companionPixels(type:Friend,q:Pose,badge=false){
  const p=new Pen();
  if(badge){
    if(type==="dog")puppyHead(p,0,-10,q,true);
    else if(type==="rabbit")bunnyHead(p,0,-8,q,true);
    else finchHead(p,0,-10,q);
  }else if(type==="dog")puppy(p,q);
  else if(type==="rabbit")bunny(p,q);
  else finch(p,q);
  return p.finish();
}

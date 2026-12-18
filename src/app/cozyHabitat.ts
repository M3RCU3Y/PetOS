import type { PetState, Vec2, WorldObject } from "../core/types.js";
import { objectSize } from "../core/habitat.js";

// One logical pixel is two desktop pixels, just like a cat's coat. All
// coordinates are relative to the middle of the object's bottom edge.
const ink="#29203d", plum="#653657", pink="#eb7090", rose="#ac446b",
  petal="#ffafb1", peach="#ffdbb4", cream="#fffae2", gold="#ffb546",
  toast="#b96540", wood="#e89454", brown="#753f3a", honey="#ffcb79",
  sea="#67c8c0", teal="#31778a", mint="#b2f3d6", navy="#363c72",
  blue="#637bcd", sky="#98c3f5", ice="#d4f6ff", violet="#866abb";
const {round,sin,max,min}=Math;

class Brush {
  constructor(private readonly c:CanvasRenderingContext2D,private readonly unit:number){}
  rect(x:number,y:number,w:number,h:number,col:string){
    if(this.c.fillStyle!==col)this.c.fillStyle=col;
    const u=this.unit,left=round(x*u),top=round(y*u);
    this.c.fillRect(left,top,round((x+w)*u)-left,round((y+h)*u)-top);
  }
  row(x:number,y:number,w:number,col:string){this.rect(x,y,w,1,col);}
  dot(x:number,y:number,col:string){this.rect(x,y,1,1,col);}
  // Each half-width describes one row from the top of a shape down.
  shape(x:number,y:number,widths:number[],col:string){
    widths.forEach((n,i)=>this.row(x-n,y+i,n*2+1,col));
  }
  stamp(x:number,y:number,rows:string[],colors:Record<string,string>,dir=1){
    rows.forEach((line,j)=>{
      for(let i=0;i<line.length;){
        const key=line[i]!,start=i++;
        while(line[i]===key)i++;
        const color=colors[key];
        if(color)this.row(x+(dir===1?start:1-i),y+j,i-start,color);
      }
    });
  }
}

function cushion(p:Brush,front:boolean){
  if(!front){
    // Velvet ears, a piped backrest and a pale, quilted pillow.
    for(const s of [-1,1])p.stamp(s*15,-19,[
      ".###.....","#hpp##...","#hffpp#..","#pfrrfp#.","#frbbrfp#","#frrrrrf#"
    ],{"#":ink,h:cream,p:petal,f:pink,r:rose,b:plum},-s);
    p.shape(0,-16,[8,13,16,17,18,18,19,19,18,18,17,16,15,13,10],ink);
    p.shape(0,-15,[8,13,16,17,17,18,18,17,17,16,15,14,11],rose);
    p.shape(0,-15,[8,13,16,16,14],pink);
    p.row(-7,-15,12,petal);p.row(-11,-14,4,petal);
    p.shape(0,-12,[7,11,13,15,15,14,11,8],plum);
    p.shape(0,-11,[6,10,13,14,13,11,7],peach);
    p.shape(0,-11,[5,9,11,10,7],cream);
    for(const x of [-7,0,7])p.stamp(x-1,-10,[".b.","bsb",".c."],{b:peach,s:wood,c:cream});
    return;
  }
  p.shape(0,-7,[18,18,18,17,16,14,11],ink);
  p.shape(0,-7,[17,17,17,16,15,13],rose);
  p.shape(0,-7,[16,17,15,13,10],pink);
  for(const s of [-1,1]){
    p.stamp(s*18,-10,["..ppp.",".phhhp","phpppp","pppfff","ffrr..","rr...."],{p:petal,h:cream,f:pink,r:rose},-s);
    p.stamp(s*9,-6,[".p...p","p.p.p.","...p.."],{p:petal},-s);
  }
  p.row(-11,-7,23,petal);
  p.stamp(-3,-7,[".dd.dd.","dhyhyyd","dyyyytd",".dyytd.","..dtd..","...d..."],{d:plum,h:cream,y:gold,t:toast});
}

function dish(p:Brush,water:boolean,front:boolean,t:number){
  const trim=water?teal:navy,side=water?sea:blue,lip=water?mint:sky;
  if(!front){
    p.shape(0,-10,[5,8,9,9,9,8,8,8,7,7],ink);
    p.shape(0,-9,[5,8,8,8,7],lip);
    p.shape(0,-8,[6,7,6],trim);
    if(water){
      p.row(-6,-7,13,sky);p.row(-4,-8,9,sea);
      p.row(-4+round(sin(t/650)),-8,4,ice);p.row(3,-7,2,cream);
    }else{
      p.stamp(-6,-13,[
        ".....###.....","..###yyy##...","..#hytyth##..","##ytbrtyyyy#.","#yrryhbrhyt##","tyybrttybrtyt",".bryytbryytb."
      ],{"#":ink,h:peach,r:toast,b:brown,y:honey,t:wood});
    }
    return;
  }
  p.shape(0,-7,[9,9,8,8,8,7,7],ink);
  p.shape(0,-7,[8,8,7,7,7,6],trim);
  p.shape(0,-7,[8,7,6,6,5],side);
  p.row(-8,-7,17,lip);p.row(-7,-7,5,cream);p.rect(-6,-6,2,2,lip);
  p.stamp(-2,-6,["..c..","c...c","..c..",".ccc."],{c:cream});
}

function parcel(p:Brush,front:boolean){
  if(!front){
    p.rect(-16,-18,33,17,ink);
    p.rect(-15,-17,31,15,brown);
    p.rect(-11,-16,23,5,"#42253e");
    for(const s of [-1,1])p.stamp(s*17,-23,[
      "....####..........","...#hyyy####......","..#hyyyyyyyy####..",".#hyyyyyyyyyyyyy##",
      "#hyyyyyyyyyyyyyyt#","#yyyyyyyyyyttrrr#.","#yyytttrrrr#####..",".###rr#####......."
    ],{"#":ink,h:cream,y:honey,t:wood,r:toast},-s);
    return;
  }
  p.rect(-16,-13,33,13,ink);p.rect(-15,-12,31,11,toast);
  p.rect(-15,-12,23,10,wood);p.rect(-14,-12,21,8,"#f9ad60");
  p.row(-15,-12,31,honey);p.rect(8,-12,1,11,brown);
  p.rect(-7,-12,5,10,honey);p.rect(-6,-12,2,9,peach);
  p.stamp(-2,-10,[".ccccc.","ccccccc","ccbbcbc","cbbybbc","ccbbcbc","ccccccc",".ccccc."],
    {c:cream,b:teal,y:honey});
  p.stamp(10,-7,[".b..b.","bbbbbb",".b..b.",".b..b."],{b:brown});
}

function yarn(p:Brush){
  p.stamp(-6,-13,[
    "....#####....","..##ppphh##..",".#pfhhhpffr#.",".#hhppffpfb#.",
    "#hppffppfbrb#","#hffppfrbfrb#","#pffrbrphpfr#","#frrbphppfrb#",
    "#rbbphrffrbb#",".#bphrbrbbf#.",".#ffbrrffrb#.","..##brrrb##..","....#####...."
  ],{"#":ink,b:plum,r:rose,f:pink,p:petal,h:cream});
  p.stamp(4,-5,["f...........","rf....ff....",".rffffrrff..","..rrrr..rrf.","..........r."],{f:pink,r:rose});
}

function post(p:Brush,perch:boolean,t:number){
  const height=perch?16:33;
  p.shape(0,-6,[8,11,12,12,11,8],ink);
  p.shape(0,-5,[8,10,11,9],teal);
  p.shape(0,-5,[7,10,8],sea);p.row(-8,-4,5,mint);p.row(5,-4,3,mint);
  const x=perch?0:-2;
  p.rect(x-4,-height+4,9,height-7,ink);p.rect(x-3,-height+4,7,height-8,toast);
  p.rect(x-2,-height+5,4,height-9,honey);p.rect(x-2,-height+5,1,height-10,peach);
  if(!perch){
    for(let i=-height+8;i< -5;i+=3){
      p.row(x-3,i,3,wood);p.row(x,i-1,4,toast);p.row(x-1,i,3,cream);
    }
    const dx=round(2*sin(t/620)),end=9+dx;
    for(let i=0;i<10;i++)p.dot(9+round(i*dx/10),-height+6+i,peach);
    p.shape(end,-height+14,[1,2,3,3,3,2,1],ink);
    p.shape(end,-height+15,[1,2,2,2,1],rose);
    p.shape(end,-height+15,[1,2,1],pink);p.dot(end-1,-height+16,cream);
  }
  p.shape(0,-height,[6,9,10,10,10,9,6],ink);
  p.shape(0,-height+1,[6,9,9,9,7],perch?toast:teal);
  p.shape(0,-height+1,[6,9,8],perch?honey:sea);
  p.row(-6,-height+2,12,perch?peach:mint);p.row(-5,-height+2,4,cream);
  p.dot(-7,-height+4,perch?wood:mint);
}

function plant(p:Brush,t:number){
  const shades={"#":ink,d:"#26607a",m:"#339282",g:"#6cc585",l:"#b0ed94",w:cream};
  for(const s of [-1,1]){
    p.stamp(s*10,-21+round(sin(t/1200)*s),[
      ".####......","#llgg##....","#glgggg#...","#mglgmgm#..",".#mgllgdm#.",".#dmmglmd#.","..##ddmgl#.","....####gm#","........#g#"
    ],shades,-s);
  }
  p.stamp(-3,-26,["...##...","..#lw#..",".#glgg#.","#glglgm#","#mglggd#","#mgllmd#",".#mlmd#.","..#gd#..","..#gm#..","...gm...","...gm..."],shades);
  for(const s of [-1,1])p.stamp(s*11,-15,["...####.....",".##glgg##...","#glwllggm#..","#gggmmdggm#.",".#####dddmg#","......######"],shades,-s);
  p.shape(0,-12,[9,9,9,8,8,8,7,7,7,7,6,6],ink);
  p.shape(0,-11,[8,8,7,7,7,6,6,6,6,5],toast);
  p.shape(-1,-9,[6,6,6,5,5,5,4],wood);
  p.row(-8,-11,17,honey);p.row(-7,-11,6,peach);p.row(-7,-9,15,brown);
  p.stamp(-3,-7,[".cc.cc.","ccccccc",".ccccc.","..ccc..","...c..."],{c:cream});
}

function tunnel(p:Brush,front:boolean){
  if(front){
    p.row(-14,-2,29,navy);p.row(-13,-1,27,ink);
    p.row(-10,-2,21,violet);p.row(-6,-2,12,sky);
    return;
  }
  for(const s of [-1,1])p.stamp(13*s,-22,[
    ".###....","#ppp##..","#pbbbp#.","#pbrrbp#","#pbrbbp#",".#pbbp#."
  ],{"#":ink,p:sky,b:violet,r:petal},-s);
  p.shape(0,-21,[4,7,9,10,11,12,13,13,14,14,15,15,15,15,15,15,15,15,15,15,13],ink);
  p.shape(0,-20,[4,7,8,10,11,12,12,13,13,14,14,14,14,14,14,14,14,14,14],blue);
  p.shape(0,-20,[4,7,8,10,10,11,9],sky);
  p.row(-4,-20,8,ice);p.row(-8,-18,4,ice);
  p.shape(0,-16,[3,6,8,9,10,11,11,12,12,12,12,12,12,12],navy);
  p.shape(0,-15,[3,6,8,9,9,10,10,11,11,11,11,11,11],violet);
  p.shape(0,-14,[3,5,7,8,8,9,9,10,10,10,10,10],ink);
  p.shape(0,-12,[3,5,6,7,7,8,8,8,8,8],navy);
  p.stamp(-2,-20,["..c..",".cyc.","cyyyc",".cyc.","..c.."],{c:cream,y:gold});
}

// Only the occupant goes behind a rim. A passing pet, especially a small
// kitten on a crowded screen, should stay fully visible in front of it.
export function behindRim(p:PetState,o:WorldObject){
  if(p.body.held||!p.body.grounded)return false;
  if(o.kind!=="bowl"&&o.kind!=="box"&&o.kind!=="bed"&&o.kind!=="tunnel")return false;
  const dx=Math.abs(o.position.x-p.body.position.x);
  const dy=o.position.y-p.body.position.y;
  const {half,surface}=objectSize(o);
  if(dx>half+Math.max(12,half*.7)||dy< -3||dy>surface+8)return false;
  if(p.body.surfaceId==="object:"+o.id)return true;
  if(p.behaviorTargetId!==o.id)return false;
  if(o.kind==="bowl")return p.behavior==="eat"||p.behavior==="drink";
  return dx<half&&["sleep","cuddle","hide","perch"].includes(p.behavior);
}

function paintObject(c:CanvasRenderingContext2D,o:WorldObject,pos:Vec2,t:number,front:boolean){
  if(front&&o.kind!=="bowl"&&o.kind!=="box"&&o.kind!=="bed"&&o.kind!=="tunnel")return;
  const dpr=c.getTransform().a;
  const unit=max(1,2*dpr*objectSize(o).scale);
  c.save();
  c.setTransform(1,0,0,1,round(pos.x*dpr),round(pos.y*dpr));
  const p=new Brush(c,unit);
  if(!front){
    const half=max(3,min(19,round(o.radius*dpr/unit)));
    p.row(-half,0,2*half+1,"#17204288");
  }
  switch(o.kind){
    case "bed":cushion(p,front);break;
    case "ball":case "toy":yarn(p);break;
    case "box":parcel(p,front);break;
    case "bowl":dish(p,o.contents==="water",front,t);break;
    case "plant":plant(p,t);break;
    case "scratcher":case "perch":post(p,o.kind==="perch",t);break;
    case "tunnel":tunnel(p,front);break;
  }
  c.restore();
}
export function drawCozyObjectBack(c:CanvasRenderingContext2D,o:WorldObject,pos:Vec2,t:number){
  paintObject(c,o,pos,t,false);
}
export function drawCozyObjectFront(c:CanvasRenderingContext2D,o:WorldObject,pos:Vec2,t:number){
  paintObject(c,o,pos,t,true);
}

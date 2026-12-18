import {paintApartment,animateApartment,windowFrame} from "./apartment.js";
import {animateHarbor,paintHarbor} from "./harbor.js";
import type {PetOSSettings} from "../core/types.js";

type Weather=NonNullable<PetOSSettings["weather"]>;
const icons:Record<Weather,string[]>={
  clear:[
    "....####......","...#yy#....#..","..#wy#....#y#.",".#wy#......#..",
    ".#wy#.........","#wyy#...#.....","#wyyy#........","#wyyy#......#.",
    ".#yyyy##..##y#",".#yyyyyy##yy#.","..#yyooyyyy#..","...#yooooo#...",
    "....######...."
  ],
  rainy:[
    ".....####.....","....#wwww#....","..##wwwwww#...","..#wwwibbb##..",
    ".#wwwiiibbiw#.","#wwwiiiiiiiiw#","#iiiiiiiiiiii#",".############.",
    "..............","...b....b...b.","..b....b...b..",".....b........",".b..b.....b...",
  ],
  snowy:[
    "......##......","...#..##..#...","..#b######b#..",".#bw##ii##wb#.",
    "..##wbwwbw##..","..#iwwwwwwi#..","##iwwwwwwwwi##","##iwwwwwwwwi##",
    "..#iwwwwwwi#..","..##wbwwbw##..",".#bw##ii##wb#.","..#b######b#..",
    "...#..##..#...","......##......"
  ]
};
export function setupSky(settings:PetOSSettings,save:()=>void){
  const buttons=document.querySelectorAll<HTMLButtonElement>("[data-weather]");
  const colors:Record<string,string>={"#":"#183457",w:"#fffce7",i:"#a6e3f7",b:"#3680bc",y:"#ffda73",o:"#e4884b"};
  const refresh=()=>buttons.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.weather===(settings.weather??"rainy"))));
  for(const b of buttons){
    const kind=b.dataset.weather as Weather;
    const c=document.createElement("canvas");c.width=c.height=14;
    const ctx=c.getContext("2d")!;
    icons[kind].forEach((line,j)=>[...line].forEach((key,i)=>{
      if(key!=="."){ctx.fillStyle=colors[key]!;ctx.fillRect(i,j,1,1);}
    }));
    c.setAttribute("aria-hidden","true");b.prepend(c);
    b.onclick=()=>{settings.weather=kind;refresh();save();};
  }
  refresh();
  const sea=document.querySelector<HTMLCanvasElement>("#harbor")!;
  const scenes=document.querySelectorAll<HTMLButtonElement>("[data-scene]");
  type Scene=NonNullable<PetOSSettings["scene"]>;
  const postcards=new Map<string,string>();
  const mark=()=>{
    const scene=settings.scene??"room";
    scenes.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.scene===scene)));
    document.body.dataset.scene=scene;
    document.body.style.setProperty("--postcard",postcards.get(scene)!);
  };
  function prepare(c:CanvasRenderingContext2D,scene:Scene,width:number,deck:number){
    if(scene==="room"||scene==="rooftop")paintApartment(c,scene,width,288,deck);
    else paintHarbor(c,scene,width,288,deck);
  }
  function detail(c:CanvasRenderingContext2D,scene:Scene,width:number,deck:number,t:number){
    if(scene==="room"||scene==="rooftop")animateApartment(c,scene,width,deck,t);
    else animateHarbor(c,scene,width,deck,t);
  }
  for(const button of scenes){
    const light=button.dataset.scene as Scene;
    const thumb=document.createElement("canvas");thumb.width=512;thumb.height=288;
    thumb.setAttribute("aria-hidden","true");
    const c=thumb.getContext("2d")!;
    prepare(c,light,512,260);
    detail(c,light,512,260,0);
    postcards.set(light,"url("+thumb.toDataURL("image/png")+")");
    button.prepend(thumb);
    button.onclick=()=>{settings.scene=light;mark();save();};
  }
  mark();
  const base=document.createElement("canvas");
  let backdrop="",last=-Infinity,frozen=false;
  return (now:number,width:number,height:number,floor:number,quiet:boolean)=>{
    const light=settings.scene??"room";
    const lock=settings.reducedMotion||quiet||!settings.enabled;
    const w=Math.max(90,Math.min(1600,Math.round(width*288/height)));
    const deck=Math.max(145,Math.min(286,Math.round(floor*288/height)));
    const key=[light,w,deck,settings.weather].join("/");
    if(key!==backdrop){
      base.width=sea.width=w;
      base.height=sea.height=288;
      prepare(base.getContext("2d")!,light,w,deck);
      backdrop=key;last=-Infinity;
    }
    if(!sea.hidden&&Number.isFinite(last)&&frozen===lock&&(lock||now-last<100))return;
    const ctx=sea.getContext("2d")!;
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(base,0,0);
    const t=lock?0:now;
    detail(ctx,light,w,deck,t*.001);
    ctx.save();
    if(light==="room"){
      // Keep the rain behind the glass. Window rails remain dry.
      const {x,y,width:u,height:v}=windowFrame(w,deck);
      ctx.beginPath();
      for(const [a,b] of [[.08,.30],[.30,.70],[.70,.92]] as const){
        const left=x+Math.round(u*a)+3;
        const width=Math.round(u*b)-Math.round(u*a)-5;
        const rail=Math.round(v*.32);
        ctx.rect(left,y,width,rail);
        ctx.rect(left,y+rail+5,width,v-rail-5);
      }
      ctx.clip();
    }
    ctx.scale(.5,.5);
    drawSky(ctx,settings.weather??"rainy",t,w*2,deck*2);
    ctx.restore();
    last=now;frozen=lock;
    if(sea.hidden)sea.hidden=false;
  };
}

const seeds=Array.from({length:220},(_,i)=>{
  const random=(prime:number)=>((Math.imul(i+1,prime)>>>0)/4294967296);
  return {x:random(0x9e3779b1),y:random(0x713dd435),depth:random(0x513c3d3d),phase:random(0x9ddfea09)*6.28};
});

// Draw behind the animals and stop at the actual roof. A seed travels from
// sky to ledge as a single drop, finishing in a two-frame splash.
export function drawSky(c:CanvasRenderingContext2D,sky:Weather,time:number,width:number,floor:number){
  const t=time*.001;
  const count=Math.min(seeds.length,Math.ceil(width*floor/(sky==="clear"?50000:sky==="snowy"?11700:7800)));
  c.save();
  for(let i=0;i<count;i++){
    const {x,y,depth,phase}=seeds[i]!;
    if(sky==="clear"){
      const glint=Math.sin(phase+t*(.55+depth*.65));
      const px=Math.round(x*width),py=Math.round(y*floor*.41);
      c.globalAlpha=.52+.3*glint;
      c.fillStyle=depth>.6?"#fff6cc":"#bbecff";
      c.fillRect(px,py,2,2);
      if(glint>.92){c.fillRect(px-2,py,6,2);c.fillRect(px,py-2,2,6);}
    }else if(sky==="snowy"){
      const px=Math.round(x*width+Math.sin(t*.95+phase)*18+Math.sin(t*.45)*11);
      const py=Math.round((y*floor+t*(22+depth*56))%floor);
      const size=depth<.4?1:depth<.8?2:3;
      c.globalAlpha=.4+depth*.5;c.fillStyle="#e1f8ff";
      c.fillRect(px,py,size,size);
      if(depth>.91){c.fillRect(px-2,py+1,7,1);c.fillRect(px+1,py-2,1,7);}
    }else{
      const travel=y*floor+t*(157+depth*205);
      const py=Math.round((travel%(floor+42))-12);
      const px=Math.round((x*width+(floor-Math.min(floor,py))*.065)%width);
      c.fillStyle="#aaddff";c.globalAlpha=.20+depth*.34;
      if(py<floor){
        const len=depth<.4?3:depth<.8?5:7;
        c.fillRect(px,py-len,depth>.77?2:1,len);
        if(depth>.7)c.fillRect(px+1,py-len-3,1,3);
      }else if(depth>.47){
        const d=py-floor<14?2:4;
        c.fillRect(px-d,floor-2,2,1);c.fillRect(px+d,floor-2,2,1);
        if(d===2)c.fillRect(px,floor-3,1,1);
      }
    }
  }
  c.restore();
}

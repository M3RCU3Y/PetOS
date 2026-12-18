// A small, resolution-independent stage. All scenery is plotted in whole
// pixels. The still layer is only rebuilt when the view or palette changes.
export type HarborLight="sunset"|"moonlight";
export type Brush=Pick<CanvasRenderingContext2D,"fillRect"|"fillStyle">;
const {round:r,sin,cos,abs,min,max,sqrt,floor}=Math;

export function mix(a:string,b:string,t:number){
  const x=parseInt(a.slice(1),16),y=parseInt(b.slice(1),16);
  let result="#";
  for(const shift of [16,8,0]){
    const v=(x>>shift)&255;
    result+=r(v+(((y>>shift)&255)-v)*min(1,max(0,t))).toString(16).padStart(2,"0");
  }
  return result;
}

export function dice(seed:number){
  return (n:number)=>{
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    return floor(seed/4294967296*n);
  };
}

export function brush(c:Brush){
  function put(x:number,y:number,color:string,w=1,h=1){
    c.fillStyle=color;
    c.fillRect(r(x),r(y),max(1,r(w)),max(1,r(h)));
  }
  function oval(x:number,y:number,rx:number,ry:number,color:string){
    for(let j=-ry;j<=ry;j++){
      const d=r(rx*sqrt(1-(j/(ry+.35))**2));
      put(x-d,y+j,color,d*2+1);
    }
  }
  function line(x1:number,y1:number,x2:number,y2:number,color:string,thickness=1){
    const n=max(1,abs(x2-x1),abs(y2-y1));
    for(let j=0;j<=n;j++)put(x1+(x2-x1)*j/n,y1+(y2-y1)*j/n,color,thickness,thickness);
  }
  function stamp(x:number,y:number,rows:string[],ink:Record<string,string>){
    rows.forEach((row,j)=>{
      for(let i=0;i<row.length;i++){
        const col=ink[row[i]!];
        if(col)put(x+i,y+j,col);
      }
    });
  }
  return {put,oval,line,stamp};
}

export function harborGeometry(w:number,deck:number){
  // The lighthouse and the sun flank the desktop window. On a phone both
  // stay in frame, regardless of how much sky the aspect ratio allows.
  const sea=r(deck*.62),sunX=r(w*(w<296?.39:.255)),sunY=r(deck*.385);
  const towerX=r(w*(w<296?.81:.83)),towerY=sea-7;
  return {sea,sunX,sunY,towerX,towerY,radius:min(21,r(w*.091))};
}

// Keep the bright distant moon trail, but soften its foreground ink
// where one-pixel whiskers, pale fur and the furniture meet the pier.
function nearPierMoonlight(color:string,y:number,deck:number):string{
  const depth=deck-y;
  if(depth>=34)return color;
  return mix("#455b87",color,.18+.82*max(0,depth)/34);
}

export function paintHarbor(c:Brush,light:HarborLight,w:number,h:number,deck:number){
  const {put,oval,line,stamp}=brush(c);
  const {sea,sunX,sunY,radius,towerX,towerY}=harborGeometry(w,deck);
  const moon=light==="moonlight",random=dice(50186);
  const choose=(dusk:string,night:string)=>moon?night:dusk;
  const sky=moon?["#171438","#32316d","#445daa","#6b9cd3","#8ed6d9"]:
    ["#62549e","#ae78bb","#f399a6","#ffc29c","#ffe5a3"];
  const ocean=moon?["#639cd0","#355fa6","#253976","#191e4e"]:
    ["#ffb096","#db86a2","#916caa","#45458b"];
  const glint=choose("#fff2b7","#fff7d6"),glow=choose("#ffcc86","#bcf2f0");
  function sample(colors:string[],t:number){
    const position=max(0,min(.99999,t))*(colors.length-1),k=floor(position);
    return mix(colors[k]!,colors[k+1]!,position-k);
  }
  // Gradients are broken up with a sparse checker at each band.
  for(let y=0;y<sea;y++){
    const k=y-y%4;
    put(0,y,sample(sky,k/sea),w);
    if(y%4===3){
      const half=sample(sky,(k+2)/sea);
      for(let x=0;x<w;x+=2)put(x,y,half);
    }
  }
  for(let i=0;i<w*.25;i++){
    const x=random(w),y=random(r(sea*.68));
    if(!moon&&y>sea*.34)continue;
    const star=i%5===0?glint:choose("#e4aed7","#90a7e0");
    put(x,y,star);
    if(i%13===0){put(x-1,y,star,3);put(x,y-1,star,1,3);put(x,y,"#ffffff");}
  }

  const sunColor=choose("#fff6c8","#fffce4");
  for(let j=-radius-12;j<=radius+12;j++){
    for(let i=-radius-12;i<=radius+12;i++){
      const d=sqrt(i*i+j*j);
      if(d>radius+12)continue;
      const background=sample(sky,(sunY+j)/sea);
      const amount=(1-min(1,max(0,(d-radius)/12)))**2;
      const color=d<=radius?sunColor:mix(background,glow,amount*(moon?.42:.85));
      put(sunX+i,sunY+j,color);
    }
  }
  if(moon){
    const shade="#e2e3ce";
    for(const [x,y,size] of [[-.55,.28,.21],[-.62,-.09,.08],[-.25,.53,.07],[.55,-.53,.14]] as const)
      oval(sunX+r(x*radius),sunY+r(y*radius),r(radius*size),r(radius*size),shade);
  }else{
    for(let i=0;i<4;i++)put(sunX-radius-5+random(10),sunY+radius-6+i*2,"#ffcf96",radius*2+random(10));
  }

  // Soft banks of clouds with an illuminated lower edge and long wisps.
  function cloud(x:number,y:number,size:number){
    const a=mix(sample(sky,y/sea),choose("#874f9a","#242b65"),.45);
    const b=mix(a,choose("#ffae9d","#819ae1"),.55);
    const edge=mix(b,choose("#ffe7a0","#cff5ed"),.66);
    const lobes=Array.from({length:7},(_,i)=>({
      x:r(x+(i-3)*size*.75),rx:r(size*.67)+random(5),ry:r((4-abs(3-i))*.3*size)+random(4)
    }));
    // Trace the whole silhouette before colouring it, so overlapping
    // lobes share the same light edge.
    for(let px=x-size*4;px<=x+size*4;px++){
      const height=max(...lobes.map(p=>r(p.ry*sqrt(max(0,1-((px-p.x)/p.rx)**2)))));
      if(height<1)continue;
      const ty=y-height,rough=random(5)===0?1:0;
      put(px,ty,b,1,height);
      put(px,ty+1+rough,a,1,max(1,height-2-rough));
      if(height>5){
        const light=r(height*(.22+.12*sin(px*.35)))+rough;
        put(px,ty,b,1,light);
      }
      if(px<x-4||rough)put(px,ty,edge);
      put(px,y-1,edge);
    }
    put(x-size*3,y-2,b,size*5,1);
    for(let i=0;i<size*1.45;i++){
      const d=random(5*size)-size*3;
      put(x+d,y-random(r(size*.38)+1)-2,i%3===0?b:a,random(5)+2);
    }
    for(let i=0;i<19;i++){
      const px=x-size*4+random(7*size),py=y+random(7)-3;
      put(px,py,i%4===0?edge:i%3===1?a:b,random(size)+2);
    }
  }
  cloud(r(w*.73),r(sea*.30),min(17,r(w*.045)));
  cloud(r(w*.09),r(sea*.46),min(12,r(w*.04)));
  cloud(w-7,r(sea*.55),16);
  if(w>250)cloud(r(w*.53),r(sea*.72),6);
  if(w>330)cloud(r(w*.28),r(sea*.18),6);
  for(let i=0;i<w*.11;i++){
    const y=sea-6-random(41);
    const x=random(w),width=3+random(18);
    if(y<sunY-radius||y>sunY+radius||x>sunX+radius||x+width<sunX-radius)
      put(x,y,mix(sample(sky,y/sea),glow,.56),width);
  }

  // Three overlapping headlands and the offshore haze between them.
  for(let layer=0;layer<3;layer++){
    const high=choose(["#d4879f","#aa709b","#795589"][layer]!,["#608bc1","#4b66a5","#343e80"][layer]!);
    const haze=mix(high,choose("#ffd79f","#91d6e2"),.27);
    for(let x=0;x<w;x++){
      const d=abs(x-sunX)/w;
      const peaks=10+6*sin(x/37+layer*1.7)+4*sin(x/19+layer)+2*cos(x/6+layer);
      const m=r(max(0,peaks*(.19+d)+d*41+12-layer*12+random(3)*.6));
      if(m>0){
        put(x,sea-m,high,1,m);
        const foot=r(m*.36+sin(x/11+layer)*1.6);
        if(foot>0)put(x,sea-foot,haze,1,foot);
        if(m>8&&layer===2&&x%11===0)put(x,sea-3,glow,1+random(2));
      }
    }
  }
  for(let y=sea;y<deck;y++){
    const t=(y-sea)/(deck-sea),base=sample(ocean,t);
    put(0,y,base,w);
    const pale=mix(base,glow,.30),dark=mix(base,choose("#905380","#172858"),.24);
    for(let i=0;i<w/16;i++)put(random(w),y,i%3===0?pale:dark,1+random(3+r(9*t)));
    const reach=radius*.65+t*17;
    const reflected=(color:string)=>moon?nearPierMoonlight(color,y,deck):color;
    put(sunX-reach*.6+random(6),y,reflected(mix(base,glow,.55)),r(reach)+random(5));
    for(let i=0;i<7;i++){
      const x=sunX+r((random(100)/50-1)*reach);
      put(x,y,i%3===1?reflected(glint):i%3===2?reflected(glow):base,random(9)+1);
    }
  }

  const rock=choose("#5d4678","#202a5a"),rockLight=choose("#a06080","#45568a");
  const deep=choose("#342755","#151536"),tree=choose("#4d3a68","#1e2450");
  const grass=choose("#936182","#426191"),leaf=choose("#634566","#2c3769");
  const lamp="#ffcf71",shine="#fff6bf";
  function pine(x:number,y:number,size:number){
    put(x,y-size,tree,1,size);
    for(let j=1;j<size-2;j++){
      const d=floor(j*.25+sin(j*1.8)*.75);
      put(x-d,y-size+j,tree,d*2+1);
      if(j%3===0)put(x-d,y-size+j,grass,r(d*.6));
    }
  }
  function cottage(x:number,y:number,size:number,side=false){
    const wall=choose("#f5ad87","#6886ae"),shadow=choose("#b76d7d","#3c5086");
    const width=size*2+1;
    put(x-size,y-size,rock,width,size);
    put(x-size+1,y-size,wall,width-2,size-1);
    put(x+2,y-size,shadow,size-1,size-1);
    for(let j=0;j<r(size*.68);j++){
      put(x-size-2+j,y-size-j,deep,width+4-j*2);
      put(x-size-1+j,y-size-j-1,side?rockLight:choose("#aa4565","#4b4672"),width+2-j*2);
    }
    put(x-size-1,y-size-1,deep,width+2,2);
    for(let j=0;j<width-3;j+=4){
      put(x-size+2+j,y-size+2,rock,3,4);
      put(x-size+2+j,y-size+2,j%3===0?shine:lamp,2,3);
    }
    put(x+3,y-size-r(size*.68),deep,2,4);
  }
  // A sleeping fishing village on the far bank.
  const village=r(w*.178);
  for(let x=0;x<village;x++){
    const height=r(3+10*(village-x)/village+3*sin(x*.11));
    put(x,sea-height,rock,1,height+5);
    if(x%3===0)put(x,sea+5,rockLight,3,1+random(3));
  }
  for(let x=-1;x<village-6;x+=6){
    const y=sea-r((village-x)/village*8);
    pine(x,y,12+random(10));
    if(x%4===1)cottage(x,y+4,5+random(3),true);
    if(x%3===2)for(let j=0;j<6;j++)put(x-3+random(6),sea+6+random(12),j===0?lamp:rockLight,2+random(4));
  }

  function island(x:number,y:number){
    for(let i=-51;i<w-x;i++){
      const d=1-min(1,abs(i)/53);
      const top=y+1+r((1-d)*11+sin(i*.15)*1.5)+random(2);
      const base=sea+9+r(d*4)+random(2);
      put(x+i,top,rock,1,base-top);
      put(x+i,top,grass,1,3);
      if(i%4===0)put(x+i,base-rockHeight(i),rockLight,2,2);
      if(i%3===0)put(x+i,base,deep,5);
      if(i%4===2)put(x+i-2,base+2+random(6),rock,2+random(5));
    }
    function rockHeight(i:number){return 3+r(sin(i*.21)*2);}
    for(let i=11;i<w-x;i+=5){
      const base=y+7+random(3);
      put(x+i-3,base-4,rock,6,sea+8-base+4);
      pine(x+i,base,10+random(19));
    }
    for(let i=-36;i<-11;i+=4)pine(x+i,y+6,r(15+i*.18)+random(7));
    cottage(x+15,y+4,8);
    if(w>250)cottage(x+34,y+8,6,true);
    for(let i=0;i<17;i++){
      const u=x-44+random(84),v=y+8+random(10);
      put(u,v,i%3===1?rockLight:deep,2+random(5));
    }
    for(let j=0;j<4;j++)put(x-42+j*4,y+7-j,choose("#f0958e","#819cc7"),4);
    // Red and ivory lighthouse, white rail and tiny weather vane.
    const white=choose("#ffedc8","#bed7df"),lip=choose("#c78694","#6c81a0");
    const red=choose("#d5485f","#af5274"),redShade=choose("#963f60","#6f3d69");
    for(let j=0;j<35;j++){
      const half=8-floor(j/10),stripe=(j>=2&&j<=8)||(j>=18&&j<=24);
      put(x-half,y-j,deep,2*half+1);
      put(x-half+1,y-j,stripe?red:white,2*half-1);
      put(x+2,y-j,stripe?redShade:lip,half-2);
    }
    for(let j=0;j<3;j++)put(x-2,y-5-j*11,deep,2,4);
    put(x-4,y-17,shine,1,6);put(x-3,y-31,shine,1,5);
    put(x-9,y-35,deep,19,2);
    put(x-9,y-36,white,19);
    put(x-9,y-38,deep,19);
    for(let i=-9;i<=9;i+=3)put(x+i,y-38,deep,1,4);
    put(x-5,y-47,deep,11,11);
    put(x-4,y-46,lamp,9,8);
    put(x-3,y-45,shine,6,6);
    put(x-2,y-46,rock,1,8);put(x+2,y-46,rock,1,8);
    for(let j=0;j<=6;j++){
      put(x-8+j,y-47-j,deep,17-j*2);
      put(x-6+j,y-47-j,red,13-j*2);
      put(x+1,y-47-j,redShade,max(1,6-j));
      if(j<5)put(x-6+j,y-47-j,lamp);
    }
    put(x,y-59,deep,1,6);put(x+1,y-59,red,5,2);
    put(x-9,y+1,deep,19,2);
    put(x-2,y-6,deep,5,7);put(x-1,y-5,redShade,3,6);put(x-1,y-2,lamp);
  }
  island(towerX,towerY);

  // The timber pier has a light rim exactly at the simulation's walkY.
  const timber=choose("#4d2d52","#181934"),board=choose("#86485d","#2e3056");
  put(0,deck,timber,w,h-deck);
  for(let x=-15;x<w;x+=32){
    put(x,deck+5,board,31,h-deck-6);
    put(x,deck+6,rockLight,31);
    put(x,deck+7,timber,1,h-deck-7);
    for(let i=0;i<6;i++)put(x+random(19),deck+8+random(max(1,h-deck-8)),timber,random(12)+1);
    put(x+3,deck+7,deep,2,2);put(x+3,deck+7,rockLight);
  }
  put(0,deck,choose("#ffdc9b","#96cfe1"),w);
  put(0,deck+1,choose("#dd8069","#4f759c"),w,2);
  put(0,deck+3,deep,w,2);
  // A frame of blossoms well above the companions.
  const branch=choose("#4a2f55","#1a173d"),petal=choose("#ed809e","#854983");
  const pink=choose("#ffa3ad","#c36f9b"),lightPink=choose("#ffd6be","#ffa8b1");
  function bough(x:number,dir:1|-1,n:number){
    for(let i=0;i<n;i++){
      const px=x+i*dir,y=r(4+14*(1-i/n)+6*sin(i/n*4));
      put(px,y-3,branch,1,1+r((1-i/n)*7));
      if(i%14===0&&i+20<n){
        line(px,y,px+dir*13,y+7,branch,2);line(px+dir*10,y+6,px+dir*11,y+10,branch);
        put(px+dir*14,y+7,pink,2,2);put(px+dir*12,y+10,lightPink,2);
      }
    }
    for(let i=0;i<n*1.35;i++){
      const u=random(n),px=x+u*dir,py=r(random(25)*(1-u/n*.8)+sin(u*.16)*4);
      const q=3+random(5);
      oval(px,py,q,q-2,i%3===0?leaf:rockLight);
      oval(px,py-2,q-1,q-2,i%3===0?grass:petal);
      for(let j=0;j<4;j++){
        const bx=px-4+random(8),by=py-5+random(7);
        put(bx,by,pink,3,2);
        if(j===2){put(bx+1,by-1,lightPink,1,3);put(bx,by,lightPink,3);put(bx+1,by,petal);}
      }
    }
    for(let i=0;i<n*.3;i++){
      const u=random(n),px=x+dir*u,py=r((1-u/n)*26)+random(13);
      put(px,py,i%2?leaf:pink,2);
      if(i%3)put(px+dir,py-1,i%2?grass:lightPink);
    }
  }
  bough(0,1,min(86,r(w*.18)));
  bough(w-1,-1,min(145,r(w*.31)));
  if(w>220){
    const x=w-r(min(60,w*.125)),y=45;
    put(x,y-30,branch,1,27);
    stamp(x-6,y-4,[
      "....#####....","..##ooooo##..",".#orrlllrro#.","#orrllwllrro#",
      "#orrlwwwlrro#","#orrllwllrro#","#orrllwllrro#","#orrlwwwlrro#",
      "#orrllwllrro#","#orrllwllrro#",".#orrlllrro#.","..##ooooo##..",
      "....#####....","......r......",".....ror.....",".....ror.....",".....r.r....."
    ],{"#":branch,r:"#e05359",o:"#b83c5b",l:"#ffb462",w:"#fff2a4"});
  }
}

// A few accents move at low cadence over the cached painting. Coordinates
// depend on absolute time so the water never jumps on a slow display.
export function animateHarbor(c:Brush,light:HarborLight,w:number,deck:number,t:number){
  const {put,stamp}=brush(c),random=dice(732);
  const {sea,sunX,towerX,towerY,radius}=harborGeometry(w,deck);
  const moon=light==="moonlight",pale=moon?"#b8eeff":"#ffe0a6";
  const glint=moon?"#fff9d4":"#fffccf";
  for(let i=0;i<w*.62;i++){
    const u=random(251)/251,phase=random(100)*.1;
    const x=i%4===0?sunX+random(radius*2)-radius:random(w);
    const wave=sin(phase*1.3+t*(.62+u*.7)),length=r((wave-.2)*(4+u*10));
    const y=sea+3+r(u*(deck-sea-5));
    if(length<1||y<sea+20&&(x<w*.2||x>towerX-57))continue;
    const px=x+r(sin(phase+t*.72)*4);
    const reflection=abs(px-sunX)<radius+4;
    const reflected=(color:string)=>moon?nearPierMoonlight(color,y,deck):color;
    put(px,y,reflection?reflected(glint):moon?"#689fce":"#ffb298",length);
    if(wave>.93&&reflection)put(px+2,y-1,reflected(pale));
    if(wave>.99&&i%5===0){
      put(px+1,y-2,reflected(glint),1,5);put(px-1,y,reflected(glint),5);
    }
  }
  for(let i=0;i<7;i++){
    const rise=t*.9+i*1.93;
    const y=sea+20+i*3;
    put(towerX+r(4*sin(rise)),y,i%3===1?"#ffdc81":"#da7b74",3+r(cos(rise)*2));
    put(towerX+9+r(4*cos(rise)),y-4,moon?"#5778a3":"#d27599",5);
  }
  // A warm rotating light and the two glinting windows of the lantern room.
  const flash=cos(t*.94);
  if(flash>.45){
    put(towerX-3,towerY-44,glint,7,4);
    if(flash>.9){
      const d=r((flash-.9)*120);
      put(towerX-d,towerY-43,glint,d*2+1);
      put(towerX,towerY-43-r(d*.52),glint,1,d);
    }
  }
  // A small boat rocking in the middle distance with a reflected sail.
  if(w>=225){
    const x=r(w*.56+sin(t*.088)*min(34,w*.05)),y=sea+19+r(sin(t*1.7));
    const sail=moon?"#a3c3de":"#fff0c8",sailShade=moon?"#6586ac":"#df9895";
    for(let j=0;j<6;j++)put(x-7+r(sin(t+j)*2),y+3+j*2,j%2?sail:sailShade,12-j+random(4));
    stamp(x-12,y-20,[
      "............drrrr.........",
      "............dr............",
      "...........wd.............",
      "..........wwd.w...........",
      "..........wwd.ww..........",
      ".........wwwd.ww..........",
      "........wwwwd.www.........",
      "........wwwwd.wwww........",
      ".......wwwwsd.wwww........",
      "......wwwwwsd.wwwww.......",
      "......wwwwssd.wwwwww......",
      ".....wwwwwssd.wwwwww......",
      "....wwwwwsssd.wwwwwww.....",
      "....wwwwssssd.wwwwwwww....",
      "...wwwwsssssd.sssssssss...",
      "..wwssssssssd.............",
      ".sssssssssssd..ddd........",
      "............d.ddwddd......",
      "ddddddddddddddddddddddddd.",
      ".drrrrrrrrrrrrrrrrrrrrdd..",
      "..dddddddddddddddddddd...."
    ],{d:moon?"#242452":"#5f3864",w:sail,s:sailShade,r:"#e16f6b"});
  }
  // A tiny flock, offsetting the wings of the birds by half a beat.
  for(let j=0;j<3;j++){
    const x=r((t*4.6+w*.31+12*j)%(w+54))-22;
    const y=r(sea*.49+sin(t*.43+j)*3+(j===1?6:j===2?-2:0));
    const ink=moon?"#ccd7f2":"#8e517e";
    const pose=sin(t*3+j*2);
    stamp(x,y,pose>.42?["bb.....bb","..b...b..","...bbb..."]:pose<-.42?
      ["...bbb...","..b...b..","bb.....bb"]:["bbb...bbb","...bbb..."],{b:ink});
  }
  for(let i=0;i<r(w/40);i++){
    const u=(random(96)*.01+t*(.035+random(30)*.001))%1;
    const side=i%2?-1:1,phase=t*(1+(i%3)*.25)+2*i;
    const x=r((side===1?0:w)+side*(random(57)+u*32+9*sin(phase)));
    const y=r(18+u*(deck-22)+sin(phase*2));
    put(x,y,moon?"#ee82af":"#ff9bac",2);
    put(x+r(sin(phase)*1.5),y-1,moon?"#ffd5d5":"#ffded1");
  }
}


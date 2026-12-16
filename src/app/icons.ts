// Small desktop objects use the same one-pixel outlines as the pets. A
// color run becomes an SVG path, so the UI has no atlas or image requests.
export const palette:Record<string,string>={
  "#":"#35213c",m:"#67405c",s:"#984867",p:"#e96180",r:"#ff89a0",l:"#ffbec4",
  o:"#ea8744",b:"#995242",c:"#ffb268",y:"#ffce65",h:"#ffe59b",w:"#fff5d9",
  W:"#ffffff",i:"#b49aa7",a:"#544779",v:"#8577bc",e:"#c9bcff",d:"#28617a",
  g:"#369484",t:"#63cfac",k:"#c2f2bd",n:"#5289c0",u:"#79cbf8",f:"#ccf4ff"
};

export const tiles: Record<number,string[]> = {
  1:[ // Habitat
    ".......#....##..","......#l#..#po#.",".....#lpr##ppp#.","....#lrppr#ppp#.",
    "...#lrrpprr#sp#.","..#lrrssssrr#p#.",".#lrrshhhyssrr#.","#rrsswwwwwhhsrr#",
    ".#s#wwwwwwwh#s#.","..#wywwhhwwyh#..","..#wyw#tt#wyh#..","..#wy#ktgg#yh#..",
    "..#wy#ttgg#yh#..",".#kty#tggd#gtk#.","#gtgg######ttgg#",".##############."
  ],
  2:[ // Diary
    "....#########...", "..##lrppppppr#..",".#ri#rrppppps#..",".#p#rppwwppps#..",
    ".#p#pphyyypps#..",".#p#pphyyyps###.",".#p#pppypp#ohhy#",".#p#pppppp#oywy#",
    ".#p#pppppps####.",".#s#pppppppps#..",".#s#sssssssss#..",".#s##########...",
    ".#siwwwwwwww#...",".#mww#rr#wwww#..","..###prp######..",".....#.#........"
  ],
  3:[ // Camera
    ".....######.....","..##.#wwww#.###.",".#yy#weeeewe#i#.","################",
    "#Wwwww####wwwww#","#wwww#faea#wwvy#","#ttt#fa##aa#ttt#","#gtg#a#uf#a#gtg#",
    "#gtg#a#nu#a#gtg#","#gtg#aa##av#gtg#","#gggg#avva#gggg#","#ddddd####ddddd#",
    ".##############."
  ],
  4:[ // Focus
    "..###......###..",".#rpp#....#rpp#.","#rppsp####rrppp#",".#ss#wyhyyh#ss#.",
    "..##yh#####yh#..","..#yh#wwwfw#y#..",".#yh#www#www#y#.",".#yw#www#www#o#.",
    ".#yh#w###www#o#.",".#yy#wwwwwww#o#.","..#yo#wwwfw#o#..","..#oyy#####oo#..",
    "...##oooooo##...","..#ap######pa#..","..###......###.."
  ],
  5:["......####......","..##..#vv#..##..",".#ee##evve##ee#.","..#evvvvvvvev#..","..#vvv####vvv#..",
    "##evv#....#vve##","#eevv#....#vvve#","#eevv#....#vvve#","##avv#....#vva##","..#avv####vva#..",
    "..#vaavvvvaav#..",".#aa##avva##aa#.","..##..#aa#..##..","......####......"],
  6:[ // Heart
    "..####..####..",".#lrrr##rrrr#.","#lwwrrrppprrp#","#lwrppppppppp#","#rrppppppppps#",
    "#rpppppppppps#",".#ppppppppss#.","..#ppppppss#..","...#ppppss#...","....#ppss#....",".....#ss#.....","......##......"
  ],
  7:[ // Paw
    "....##....##....","...#rr#..#rr#...","...#rp#..#rp#...",".##.##....##.##.",
    "#rr#..####..#rr#","#rp#.#lrrr#.#pp#",".##.#lrrppr#.##.","...#lrrppppr#...","..#rrrppppppp#..",
    "..#rpppppppps#..","..#pppsssspss#..","...###....###..."
  ],
  8:[ // A little fish in a bowl
    "......#........#","....##u####...#u#","...#fffuuuu###un#","..#uw#uuuunununn#",
    "...#uuuunnd###un#","..###nn###yyy##u#",".#hyy##hyyycyo##.","#k###########gt#.",
    "#ktggggggggggtg#.","#ttttk###kttttg#.","#tttk#www#kttgg#.","#gtt#wwwww#tggg#.",
    "#gggg##w##ggggd#.",".#dddd###ddddd#..","..############..."
  ],
  9:[ // Yarn
    ".....######.....","...##lrrrrr##...","..#lwlpspprrp#..",".#lwlpsppssrrp#.",
    ".#lrpsprrssprp#.","#lrpsrrrsppsppp#","#lpsrrssrpsrpps#","#rsrrssppsrppps#",
    "#psrssppsrpppss#","#psspppsrppssps#",".#spppsrppssps#.",".#pppsppsspps#..",
    "..##ppssppss#...","....########.##.","...#prrrpr###rp#","..###...##...##."
  ],
  10:[ // Brush
    ".........####...","........#wyyy#..",".......#wooboy#.","......#woowoboy#",
    ".....#woowowoby#",".....#yowowwooy#",".....#ybowoocy#.",".....#cybobcy#..",
    ".....#ocyycy#...","....#clbo###....","...#clo##.......","..#clo#.........",
    ".#clo#..........","#cyo#...........","#co#............",".##............."
  ],
  11:[ // Call
    "......####......","......#yo#......",".....######.....","....#wyyyyy#....",
    "...#wyyhhyyo#...","...#wyhyyyyo#...","...#whyyyoyo#...","...#yhyyyoyo#...",
    "..#hyhyyyoyyo#..","..#hyhyyyoyyo#..",".#wyyyyyyyyyyo#.","#y############o#",
    "#yooooooooooooo#",".#####oooo#####.","......#yo#......",".......##......."
  ],
  12:[ // Water
    ".......##.......","......#fu#......",".....#fuu#......","....#fuuun#.....",
    "....#uuuun#.....",".....#nnn#......","..#######.####..",".#wfuuuuuffuun#.",
    "#ffunuuuuuuunun#","#n############n#","#uufuuuffuuuunn#","#uuuuufWWfuunnn#",
    "#nuuun#ff#unnnd#",".#nnnnn##nnnnd#.","..############.."
  ],
  13:[ // Nap
    "......###.......","....##wh#...#...","...#whhy#..#h#..","..#whhy#..#hwh#.",
    ".#whhy#....#h#..",".#whhy#.....#...",".#yhhy#.........",".#yyhy#....#....",
    ".#yyyyy#..#y#..#","..#yyyyy##.#..#h","..#yyyyyyy####hy","...#yoyyyyyyyyo#",
    "....#ooooooooo#.",".....##ooooo##..",".......#####...."
  ],
  14:[ // Paper fish
    "......#####.....","....##whyyy#...#", "...#whyyyyyo#.#y","..#wy#yyoyooy#yy",
    ".#whyyyoyoooyyyo","#ccyyoyooooyyoyo",".#cyoyoooyyoo#yo","..#oooooyyoo#.#o","...##oooooo#...#",".....######....."
  ]
};

export function tilePath(rows:string[]){
  const width=Math.max(...rows.map(row=>row.length)),size=Math.max(width,rows.length,16);
  const groups=new Map<string,string>();
  for(let y=0;y<rows.length;y++){
    const row=rows[y]!;
    let x=0;
    while(x<row.length){
      const start=x,key=row[x++]!;
      while(row[x]===key)x++;
      if(!palette[key])continue;
      const dx=start+Math.floor((size-width)/2),dy=y+Math.floor((size-rows.length)/2);
      groups.set(key,(groups.get(key)??"")+`M${dx} ${dy}h${x-start}v1H${dx}z`);
    }
  }
  const paths=[...groups.entries()].map(([key,d])=>`<path fill="${palette[key]}" d="${d}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" viewBox="0 0 ${size} ${size}">${paths}</svg>`;
}
export function installTiles(){
  for(const [index,rows] of Object.entries(tiles)){
    const svg=encodeURIComponent(tilePath(rows));
    document.documentElement.style.setProperty("--tile-"+index,`url("data:image/svg+xml,${svg}")`);
  }
}

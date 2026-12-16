// Run after TypeScript compilation. These are launch icons only. Every
// live pet continues to use the procedural painter at runtime.
import {writeFileSync} from "node:fs";
import {crc32,deflateSync} from "node:zlib";
import {paintCatHead} from "../dist/src/app/pixelCat.js";

const root=new URL("../",import.meta.url);
const large=Array(32*32).fill(0);
const portrait={
  save(){},restore(){},
  translate(x,y){this.x=x;this.y=y-2;},
  fillRect(u,v,w,h){
    for(let y=this.y+v;y<this.y+v+h;y++)for(let x=this.x+u;x<this.x+u+w;x++){
      if(x>=0&&x<32&&y>=0&&y<32)large[y*32+x]=parseInt(this.fillStyle.slice(1)+"ff",16);
    }
  }
};
paintCatHead(portrait,{art:"orange",markings:"tabby",scale:1,coat:"#ffc48b",accent:"#ffebd4",eye:"#b25a31"});

// At tray size, keep both eye glints and the folded ears unambiguous.
const colors={"#":0x37243eff,o:0xffbe7dff,l:0xffde9eff,s:0xd9744bff,w:0xfff9deff,p:0xff8993ff,e:0x955041ff,r:0xb65457ff};
const tiny=[
  "................",
  "..###......###..",
  ".#lll######lll#.",
  ".#loslloollsol#.",
  ".#ssosossososs#.",
  "..#ooosooosoo#..",
  ".#so##oooo##os#.",
  ".#o#w#owwo#w#o#.",
  ".#o###owwo###o#.",
  "#spp#ewwwwe#pps#",
  ".#ppwwwrrwwwpp#.",
  "#owwwr#rr#rwwwo#",
  ".##wwwwwwwwww##.",
  "...###wwww###...",
  "......####......",
  "................"
].flatMap(row=>{
  if(row.length!==16)throw Error("Check tray row "+row);
  return [...row].map(k=>colors[k]??0);
});
function chunk(name,data){
  const b=Buffer.alloc(12+data.length);
  b.writeUInt32BE(data.length);b.write(name,4,4,"ascii");data.copy(b,8);
  b.writeUInt32BE(crc32(b.subarray(4,-4)),b.length-4);
  return b;
}
function icon(size){
  const letters=size===16?tiny:large;
  const w=size===16?16:32;
  const raw=Buffer.alloc((4*size+1)*size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const at=Math.floor(y*w/size)*w+Math.floor(x*w/size);
    raw.writeUInt32BE(letters[at],y*(size*4+1)+1+4*x);
  }
  const header=Buffer.alloc(13);
  header.writeUInt32BE(size);header.writeUInt32BE(size,4);header[8]=8;header[9]=6;
  return Buffer.concat([Buffer.from("89504e470d0a1a0a","hex"),chunk("IHDR",header),
    chunk("IDAT",deflateSync(raw,{level:9})),chunk("IEND",Buffer.alloc(0))]);
}

const sizes=[16,32,48,64,128,256],images=sizes.map(icon);
const table=Buffer.alloc(6+16*sizes.length);
table.writeUInt16LE(1,2);table.writeUInt16LE(sizes.length,4);
let offset=table.length;
sizes.forEach((size,i)=>{
  const image=images[i],k=6+i*16;
  table[k]=table[k+1]=size%256;
  table.writeUInt16LE(1,k+4);table.writeUInt16LE(32,k+6);
  table.writeUInt32LE(image.length,k+8);table.writeUInt32LE(offset,k+12);
  offset+=image.length;
  if(size===32||size===128)writeFileSync(new URL("src-tauri/icons/"+size+"x"+size+".png",root),image);
});
writeFileSync(new URL("src-tauri/icons/icon.ico",root),Buffer.concat([table,...images]));
writeFileSync(new URL("web/sheets/petos-mark.png",root),images[1]);
writeFileSync(new URL("web/sheets/petos-tab.png",root),images[0]);

import type {PetAppearance} from '../core/types.js';

// Original ICYCOZY Scottish Fold sheet, copied at the user's request.
// See docs/REFERENCE-ART.md. The source file is preserved unchanged.
let sheet:HTMLCanvasElement|null=null;
let requested=false;
const SIZE=69;
export function isReferenceOrange(a:PetAppearance):boolean {
  const n=parseInt(a.coat.slice(1),16),r=n>>16&255,g=n>>8&255,b=n&255;
  return a.markings==='tabby'&&r>g*1.08&&g>b*1.08;
}
function load(){
  if(requested||typeof Image==='undefined')return;requested=true;
  const image=new Image();image.onload=()=>{
    const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
    const c=canvas.getContext('2d')!;c.drawImage(image,0,0);
    const data=c.getImageData(0,0,canvas.width,canvas.height);
    for(let i=0;i<data.data.length;i+=4){const r=data.data[i]!,g=data.data[i+1]!,b=data.data[i+2]!;
      // The site's artwork uses cyan chroma key, not a transparent background.
      if(g>140&&b>140&&g-r>70&&b-r>70)data.data[i+3]=0;
    }
    c.putImageData(data,0,0);sheet=canvas;
  };image.src=new URL('../../sheets/reference-orange-cat.png',import.meta.url).href;
}
export function drawReferenceOrange(c:CanvasRenderingContext2D,a:PetAppearance,clip:string,frame:number,x:number,y:number,scale:number,facing:number):boolean {
  if(!isReferenceOrange(a))return false;load();if(!sheet)return false;
  const moving=['walk','run','stalk'].includes(clip),col=((Math.floor(frame)%8)+8)%8;
  c.save();c.translate(Math.round(x),Math.round(y));c.scale(facing*scale,scale);c.imageSmoothingEnabled=false;
  const ox=-34,oy=-61;
  if(moving){
    // Preserve the source head/body. Added locomotion bends only the paw strips;
    // this is a local animation prototype, not an original ICYCOZY walk clip.
    c.drawImage(sheet,col*SIZE,0,SIZE,44,ox,oy,SIZE,44);
    const phase=(frame%12)/12*Math.PI*2;
    for(let row=44;row<SIZE;row++){
      const weight=Math.min(1,(row-44)/15);
      for(const [left,width,offset] of [[0,16,0],[16,12,0],[28,14,Math.PI],[42,18,0],[60,9,0]]){
        const leg=left!>=16&&left!<60,s=phase+offset!;
        const shift=leg?Math.round(Math.cos(s)*3*weight):0,lift=leg?Math.round(Math.max(0,Math.sin(s))*2*weight):0;
        c.drawImage(sheet,col*SIZE+left!,row,width!,1,ox+left!+shift,oy+row-lift,width!,1);
      }
    }
  }else c.drawImage(sheet,col*SIZE,0,SIZE,SIZE,ox,oy,SIZE,SIZE);
  c.restore();return true;
}
load();

import type {ObjectKind, PetState, Rect, Vec2, WorldObject, WorldSnapshot} from "./types.js";

/** The compact new-room preset keeps each kitten and prop in its own lane.
 * Only callers creating a new world may add these props. */
export function compactStarterRoom(area:Rect){
  const {x,y,width,height}=area;
  if(![x,y,width,height].every(Number.isFinite)||width<320||width>=640||height<180)return null;
  const along=(minimum:number,share:number)=>x+Math.round(minimum+(width-320)*share);
  const floor=y+height;
  const pets=[along(112,.31),along(222,.60),along(276,.83)].map(px=>({x:px,y:floor}));
  const props:Omit<WorldObject,"id">[]=[
    {kind:"bed",radius:30,comfort:.95,position:{x:along(49,.12),y:floor}},
    {kind:"ball",radius:11,position:{x:along(166,.43),y:floor}}
  ];
  const lanes=[...pets.map(p=>({x:p.x,half:26})),
    ...props.map(o=>({x:o.position.x,half:objectSize(o).half}))].sort((a,b)=>a.x-b.x);
  if(lanes.some((lane,i)=>lane.x-lane.half<x+8||lane.x+lane.half>x+width-8||
    (i>0&&lane.x-lane.half<lanes[i-1]!.x+lanes[i-1]!.half+2)))return null;
  return {pets,props};
}

// Pick a clear section of the occupied floor for new arrivals. Giving
// existing pets twice the weight of props avoids hiding a new kitten.
export function arrivalSpot(left:number,width:number,y:number,pets:Vec2[],objects:WorldObject[],fit=companionScale(width,pets.length+1)){
  const pad=edgePadding(width,pets.length+1,fit),middle=left+width/2;
  const near=(p:Vec2)=>Math.abs(p.y-y)<45&&p.x>=left&&p.x<=left+width;
  const peers=pets.filter(near),props=objects.filter(o=>near(o.position));
  let best=middle,quality=-Infinity;
  const slots=Math.max(1,Math.ceil((width-2*pad)/6));
  for(let i=0;i<=slots;i++){
    const x=left+pad+(width-2*pad)*i/slots;
    const space=peers.reduce((gap,p)=>Math.min(gap,Math.abs(p.x-x)),180);
    const clear=props.reduce((gap,o)=>Math.min(gap,Math.abs(o.position.x-x)-objectSize(o).half),70);
    const score=space*2+clear-Math.abs(x-middle)*.08;
    if(score>quality){quality=score;best=x;}
  }
  return Math.round(best);
}

// Leave room for the tails on narrow displays. The painter snaps this to
// the nearest number of physical pixels per coat pixel.
export function companionScale(width:number,count:number){
  return width<480 && count>=3?.66:1;
}
// Keep a fur pixel an integer number of device pixels, even on displays
// set to 125% scaling. Narrow habitats reserve one lane for each pet.
export function displayScale(width:number,count:number,size:1|2|3=2,dpr=1){
  const pixelRatio=Math.max(1,dpr||1);
  const maxSize=width<480&&count>=3?1.32:width<580&&count>=2?2:3;
  const room=Math.min(maxSize,width/(Math.max(1,count)*78));
  return Math.max(1,Math.round(Math.min(size,room)*pixelRatio))/(2*pixelRatio);
}
export function edgePadding(width:number,count:number,fit=companionScale(width,count)){
  return Math.min(width/2,Math.round(62*fit));
}

export function patrolRange(state:PetState,world:WorldSnapshot,left:number,right:number){
  const count=world.nearbyPets.length+1,width=right-left;
  const fit=world.petScale??companionScale(width,count);
  const pad=Math.min(edgePadding(width,count,fit),width/4);
  const start=left+pad,end=right-pad;
  if(count<2)return {left:start,right:end};
  const clearance=Math.min((end-start)/(count-1),97*fit);
  const pos=state.body.position;
  left=start;right=end;
  for(const peer of world.nearbyPets){
    const p=peer.position;
    if(Math.abs(p.y-pos.y)>Math.max(26,34*fit)||p.x<start-5||p.x>end+5)continue;
    if(p.x<pos.x||p.x===pos.x&&peer.id<state.id)left=Math.max(left,p.x+clearance);
    else right=Math.min(right,p.x-clearance);
  }
  if(left>right)left=right=Math.min(end,Math.max(start,(left+right)/2));
  return {left,right};
}

// Given left-to-right floor anchors, move only overlapping groups. Pool
// neighbours that would otherwise cross, keeping each group's centre.
export function spaceAnchors(xs:number[],left:number,right:number,requestedGap:number){
  const gap=Math.max(0,Math.min(requestedGap,(right-left)/Math.max(1,xs.length-1)));
  const groups:{center:number;count:number}[]=[];
  xs.forEach((x,i)=>{
    const g={center:x-i*gap,count:1};
    while(groups.length&&groups.at(-1)!.center>g.center){
      const p=groups.pop()!;
      g.center=(g.center*g.count+p.center*p.count)/(g.count+p.count);
      g.count+=p.count;
    }
    groups.push(g);
  });
  const end=right-gap*(xs.length-1),positions:number[]=[];
  for(const {center,count} of groups){
    const start=Math.min(end,Math.max(left,center));
    for(let i=0;i<count;i++)positions.push(start+positions.length*gap);
  }
  return positions;
}

// A paw sends the yarn rolling. Integrate friction in seconds and spend
// only the portion of this tick in which the yarn is still moving.
export function rollYarn(x:number,v:number,dt:number,left:number,right:number){
  const drag=218,dir=Math.sign(v);
  const t=Math.min(Math.abs(v)/drag,Math.max(0,dt));
  const next=x+v*t-dir*drag*t*t*.5;
  const speed=dir*Math.max(0,Math.abs(v)-drag*t);
  if(next<left||next>right){
    const edge=next<left?left:right;
    return {x:edge+(edge-next)*.54,v:-speed*.54};
  }
  return {x:next,v:speed};
}

// Measurements in desktop pixels at the standard radius. Position is the
// floor anchor, shared by drawing, hit testing, placement and walkable tops.
const sizes:Record<ObjectKind,{radius:number;half:number;height:number;surface?:number}>={
  bed:{radius:38,half:40,height:38,surface:12},
  box:{radius:34,half:36,height:46,surface:25},
  tunnel:{radius:30,half:32,height:44,surface:42},
  perch:{radius:16,half:26,height:32,surface:27},
  plant:{radius:20,half:24,height:52},
  scratcher:{radius:25,half:30,height:66},
  bowl:{radius:18,half:20,height:26},
  ball:{radius:11,half:14,height:26},
  toy:{radius:11,half:14,height:26}
};

export function objectSize(o:Pick<WorldObject,"kind"|"radius">){
  const size=sizes[o.kind]??sizes.toy;
  const scale=Math.min(2,Math.max(.5,o.radius/size.radius));
  return {scale,half:size.half*scale,height:size.height*scale,surface:(size.surface??0)*scale};
}
export function touchesObject(o:WorldObject,point:Vec2){
  const {half,height}=objectSize(o);
  const dy=o.position.y-point.y;
  return dy>=-5&&dy<=height+5&&Math.abs(point.x-o.position.x)<=half+5;
}

// Prefer the open side of the pet. Try both sides before moving a dish
// farther away, keeping its whole rim clear of any existing furniture.
export function careSpot(origin:Vec2,feeding:boolean,left:number,right:number,others:WorldObject[]){
  const sign=origin.x>(left+right)/2?-1:1;
  const pad=feeding?23:34;
  const limit=(x:number)=>Math.min(right-pad,Math.max(left+pad,x));
  let best=origin.x,quality=-Infinity;
  for(const reach of feeding?[48,96,144,192]:[180,130,85,45]){
    for(const side of [sign,-sign]){
      const x=limit(origin.x+side*reach);
      const space=others.reduce((distance,o)=>Math.abs(o.position.y-origin.y)>32?distance:
        Math.min(distance,Math.abs(o.position.x-x)-objectSize(o).half-pad),Math.abs(x-origin.x)-36);
      if(space>=0)return {x,y:origin.y};
      if(space>quality){quality=space;best=x;}
    }
  }
  return {x:best,y:origin.y};
}

// Keep free placement on the desktop, with a small magnetic zone along
// the rooftop so a drop near the baseline won't leave furniture hovering.
export function placeObject(point:Vec2,o:Pick<WorldObject,"kind"|"radius">,width:number,floor:number){
  const size=objectSize(o);
  const pad=Math.min(width/2,size.half+(o.kind==="ball"||o.kind==="toy"?18:0));
  return {
    x:Math.round(Math.max(pad,Math.min(width-pad,point.x))),
    y:Math.round(point.y>=floor-32?floor:Math.max(Math.min(size.height,floor),point.y))
  };
}

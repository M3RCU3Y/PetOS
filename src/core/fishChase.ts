import {edgePadding} from "./habitat.js";
import {clamp,lerp} from "./math.js";
import type {Pet} from "./pet.js";
import type {Vec2} from "./types.js";

export interface Lane {width:number;fit:number;count:number}
export type Phase="ready"|"hover"|"dash"|"fold"|"finished";
type Direction=-1|1;
export const FISH_GOAL=3;

/** A small simulated window in the room. The toy follows the pet's
 * current walking surface so pets on a bed or a shelf can play too. */
export class FishChase {
  phase:Phase="ready";
  caught=0;
  private age=0;
  private direction:Direction=1;
  private target=0;
  private from=0;
  private approach=0;
  private reach=0;
  private longest=0;
  private returning=false;
  private landingY=0;
  private hoverMs=410;
  get gentle(){
    const p=this.pet.state.personality;
    return p.energy<.38&&p.patience>.65;
  }
  constructor(readonly pet:Pet,readonly reduced:boolean){}
  get waiting(){return this.phase==="ready"||this.phase==="finished";}
  get visible(){return !this.waiting;}
  get folding(){return this.phase==="fold"?clamp(this.age/600):0;}
  get facing(){return this.direction;}
  get progress(){return this.age;}

  toss(now:number,lane:Lane,at?:number):boolean{
    if(!this.waiting||this.pet.state.body.held)return false;
    if(this.phase==="finished")this.caught=0;
    const {width,fit,count}=lane;
    const body=this.pet.state.body;
    this.hoverMs=this.reduced?120:this.gentle?710:410;
    const x=clamp(body.position.x,0,width);
    const pad=edgePadding(width,count,fit);
    this.reach=Math.min(58*fit,Math.max(15,width/4));
    const room=Math.max(4,width/2-pad);
    const preferred=Math.min(room,100+50*this.caught+55*this.pet.state.personality.playfulness);
    const nearerEdge=x>width/2?-1:1;
    const candidate=at??x+(preferred+this.reach)*nearerEdge;
    this.direction=candidate>x?1:-1;
    if(Math.abs(candidate-x)<this.reach+10||
        (this.direction>0?width-x:x)<pad+36)this.direction=nearerEdge;
    const distance=clamp(Math.abs(candidate-x)-this.reach,Math.min(36,room),this.reduced?65:380);
    this.approach=clamp(x+(this.gentle?0:distance)*this.direction,pad,width-pad);
    this.from=x;
    this.target=clamp(this.approach+this.direction*this.reach,29,width-29);
    this.phase="hover";
    this.age=0;
    this.returning=false;
    this.longest=1400+Math.abs(this.approach-x)*10;
    body.facing=this.direction;
    this.pet.invite(this.gentle?"sit":"stalk",now,this.hoverMs+250,undefined,{x:this.approach,y:body.position.y});
    return true;
  }

  /** Advance by simulated time, never by time spent away from the app.
   * Returns true exactly once on contact. A stranded toy flutters back. */
  tick(now:number,dt:number):boolean{
    if(!this.visible)return false;
    this.age+=clamp(dt,0,100);
    const body=this.pet.state.body;
    if(this.phase==="fold"){
      if(this.age>=650)this.phase=this.caught>=FISH_GOAL?"finished":"ready";
      return false;
    }
    if(this.phase==="hover"&&this.age>=this.hoverMs){
      this.phase="dash";
      this.age=0;
      this.pet.invite(this.gentle?"sit":this.reduced?"seek_user":"run",now,7000,undefined,
        {x:this.approach,y:body.position.y});
    }
    if(this.phase!=="dash")return false;
    const dx=this.approach-body.position.x;
    if(this.age>this.longest&&Math.abs(dx)>12){
      if(!this.returning){
        this.returning=true;
        this.pet.invite("sit",now,1450);
      }
      this.approach=lerp(this.approach,body.position.x,clamp(dt/120));
      this.target=this.approach+this.direction*this.reach;
    }
    if(Math.abs(dx)>12||!body.grounded||body.held)return false;
    body.facing=this.direction;
    this.caught++;
    this.phase="fold";
    this.age=0;
    this.landingY=body.position.y;
    this.pet.catchPaperFish(now,this.caught===FISH_GOAL);
    return true;
  }

  cancel(now:number){
    if(this.visible&&!this.pet.state.body.held){
      this.pet.invite("sit",now,920);
      this.pet.state.body.target=null;
      this.pet.state.behaviorTargetId=null;
    }
    this.phase="ready";
    this.caught=0;
    this.age=0;
  }

  location():Vec2{
    const floor=this.phase==="fold"?this.landingY:this.pet.state.body.position.y;
    const lift=Math.max(24,this.reach*.44);
    if(this.reduced)return {x:this.target,y:floor-lift};
    const arcs=this.phase==="hover"?clamp(this.age/this.hoverMs):1;
    const pulse=this.phase==="dash"?Math.sin(this.age/130)*3:0;
    return {x:lerp(this.from,this.target,1-(1-arcs)**2),
      y:floor-lift-Math.sin(arcs*Math.PI)*70-(1-arcs)*55+pulse-this.folding*25};
  }
}

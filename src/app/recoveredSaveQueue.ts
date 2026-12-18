export class RecoveredSaveQueue<T extends {saveSequence?:number}> {
  confirmed=0;
  waiting=false;
  private active=false;
  private pending:T|null=null;
  constructor(private readonly write:(value:T)=>Promise<void>,private readonly changed:()=>void){}
  submit(value:T):void{
    this.pending=value;
    if(!this.active)void this.flush();
  }
  private async flush(){
    const next=this.pending;if(!next)return;
    this.pending=null;
    this.active=true;this.waiting=false;
    const alarm=setTimeout(()=>{this.waiting=true;this.changed();},1500);
    try{await this.write(next);this.confirmed=next.saveSequence??0;}
    catch{/* The absence of a confirmed revision remains visible. */}
    finally{
      clearTimeout(alarm);this.waiting=false;this.active=false;this.changed();
      if(this.pending)void this.flush();
    }
  }
}
export function within<T>(work:Promise<T>,ms=1500):Promise<T|null>{
  return new Promise(resolve=>{
    const alarm=setTimeout(()=>resolve(null),ms);
    work.then(value=>{clearTimeout(alarm);resolve(value);},()=>{clearTimeout(alarm);resolve(null);});
  });
}

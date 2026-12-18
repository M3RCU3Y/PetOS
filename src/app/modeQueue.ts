export type ModeResult="applied"|"superseded"|"unknown"|"blocked";
type Job<T>={value:T;finish:(result:ModeResult)=>void};
export class ModeQueue<T>{
  private active=false;
  private pending:Job<T>|undefined;
  private fenced=false;
  private serial=0;
  constructor(private apply:(value:T)=>Promise<void>,private hide:()=>Promise<void>,private timeoutMs=1800){}
  request(value:T):Promise<ModeResult>{
    this.pending?.finish("superseded");
    const result=new Promise<ModeResult>(resolve=>{
      const job:Job<T>={value,finish:result=>{clearTimeout(timer);resolve(result);}};
      const timer=setTimeout(()=>{
        if(this.pending===job){this.pending=undefined;job.finish("blocked");}
      },this.timeoutMs*2);
      this.pending=job;
    });
    void this.pump();
    return result;
  }
  hidden(){
    ++this.serial;
    this.pending?.finish("superseded");
    this.pending=undefined;
    if(this.active)this.fenced=true;
  }
  private async pump(){
    if(this.active)return;
    this.active=true;
    try{
      while(this.pending||this.fenced){
        if(this.fenced){
          const own=this.serial;
          let expired=false;
          const timer=setTimeout(()=>{
            expired=true;
            this.pending?.finish("blocked");this.pending=undefined;
          },this.timeoutMs);
          try{
            await this.hide();
            this.fenced=false;
          }catch{
            this.pending?.finish("blocked");this.pending=undefined;
            return; // A new explicit request can retry owned Hide.
          }finally{clearTimeout(timer);}
          if(expired||own!==this.serial){
            this.pending?.finish("blocked");this.pending=undefined;
          }
          continue;
        }
        const job=this.pending!;
        this.pending=undefined;
        const own=this.serial;
        let expired=false;
        const timer=setTimeout(()=>{
          expired=true;this.fenced=true;job.finish("unknown");
          this.pending?.finish("blocked");this.pending=undefined;
        },this.timeoutMs);
        try{
          await this.apply(job.value);
          job.finish(own!==this.serial||this.pending?"superseded":"applied");
        }catch{
          this.fenced=true;
          job.finish("unknown");
        }finally{
          clearTimeout(timer);
          if(expired||own!==this.serial)this.fenced=true;
        }
      }
    }finally{this.active=false;}
  }
}

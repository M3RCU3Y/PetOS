export const GALLERY_KEY="petos:gallery:v1",GALLERY_MAX=6;
export interface GalleryPhoto{id:string;src:string}
export interface GallerySnapshot{token:string|null;lineage:string|null;revision:number;photos:GalleryPhoto[]}
export type GalleryFailure="unreadable"|"busy"|"readonly"|"quota"|"unconfirmed"|"stale"|"full";
export type GalleryPlan<T>={photos:GalleryPhoto[];value:T}|{why:GalleryFailure};
export type GalleryResult<T>={ok:true;snapshot:GallerySnapshot;value:T}|{ok:false;why:GalleryFailure};
const validId=(id:unknown):id is string=>typeof id==="string"&&/^[0-9a-z:-]{1,96}$/.test(id);
export const validPhoto=(src:unknown):src is string=>typeof src==="string"&&src.length<=2_500_000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(src);
export function parseGallery(token:string|null):GallerySnapshot|null{
  try{
    const raw:unknown=token===null?[]:JSON.parse(token);
    if(Array.isArray(raw))return raw.length<=GALLERY_MAX&&raw.every(validPhoto)?
      {token,lineage:null,revision:0,photos:raw.map((src,i)=>({id:"legacy:"+i,src}))}:null;
    const data=raw as {version?:unknown;lineage?:unknown;revision?:unknown;photos?:unknown}|null;
    if(data?.version!==2||!validId(data.lineage)||typeof data.revision!=="number"||!Number.isSafeInteger(data.revision)||
      data.revision<1||!Array.isArray(data.photos)||data.photos.length>GALLERY_MAX)return null;
    const ids=new Set<string>(),photos:GalleryPhoto[]=[];
    for(const photo of data.photos){
      if(!photo||!validId(photo.id)||!validPhoto(photo.src)||ids.has(photo.id))return null;
      ids.add(photo.id);photos.push({id:photo.id,src:photo.src});
    }
    return {token,lineage:data.lineage,revision:data.revision,photos};
  }catch{return null;}
}
export function readGallery():GallerySnapshot|null{
  try{return parseGallery(localStorage.getItem(GALLERY_KEY));}catch{return null;}
}
export async function transactGallery<T>(ready:()=>boolean,plan:(s:GallerySnapshot)=>GalleryPlan<T>):Promise<GalleryResult<T>>{
  try{
    if(!navigator.locks?.request)return {ok:false,why:"readonly"};
    return await navigator.locks.request(GALLERY_KEY,{signal:AbortSignal.timeout(1600)},()=>{
      if(!ready())return {ok:false,why:"stale"} as const;
      const current=readGallery();
      if(!current||current.revision>=Number.MAX_SAFE_INTEGER)return {ok:false,why:"unreadable"} as const;
      const next=plan(current);if("why" in next)return {ok:false,why:next.why} as const;
      const token=JSON.stringify({version:2,lineage:current.lineage??crypto.randomUUID(),revision:current.revision+1,photos:next.photos});
      const snapshot=parseGallery(token);
      if(!snapshot)return {ok:false,why:"unreadable"} as const;
      try{if(localStorage.getItem(GALLERY_KEY)!==current.token)return {ok:false,why:"stale"} as const;}
      catch{return {ok:false,why:"unreadable"} as const;}
      try{localStorage.setItem(GALLERY_KEY,token);}
      catch(error){return {ok:false,why:error instanceof DOMException&&error.name==="QuotaExceededError"?"quota":"readonly"} as const;}
      try{if(localStorage.getItem(GALLERY_KEY)!==token)return {ok:false,why:"unconfirmed"} as const;}
      catch{return {ok:false,why:"unconfirmed"} as const;}
      return {ok:true,snapshot,value:next.value} as const;
    });
  }catch{return {ok:false,why:"busy"};}
}
interface RemovedPhoto{photo:GalleryPhoto;newer:string|null;older:string|null}
export interface GalleryUndo extends RemovedPhoto{basis:GallerySnapshot}
export function removePhoto(current:GallerySnapshot,seen:GallerySnapshot,photo:GalleryPhoto):GalleryPlan<RemovedPhoto>{
  if(current.lineage!==seen.lineage||(!seen.lineage&&current.token!==seen.token)||current.revision<seen.revision||
    (current.revision===seen.revision&&current.token!==seen.token))return {why:"stale"};
  const index=current.photos.findIndex(item=>item.id===photo.id&&item.src===photo.src);
  if(index<0)return {why:"stale"};
  return {value:{photo,newer:current.photos[index-1]?.id??null,older:current.photos[index+1]?.id??null},
    photos:current.photos.filter((_,i)=>i!==index)};
}
export function restorePhoto(current:GallerySnapshot,undo:GalleryUndo):GalleryPlan<string>{
  const {basis,photo,newer,older}=undo;
  if(current.lineage!==basis.lineage||current.revision<basis.revision||
    (current.revision===basis.revision&&current.token!==basis.token)||current.photos.some(item=>item.id===photo.id))return {why:"stale"};
  if(current.photos.length>=GALLERY_MAX)return {why:"full"};
  const find=(id:string|null)=>{
    const anchor=basis.photos.find(item=>item.id===id);
    return anchor?current.photos.findIndex(item=>item.id===anchor.id&&item.src===anchor.src):-1;
  };
  const after=find(older),before=find(newer);
  if((after<0&&before<0&&(newer||older))||(after>=0&&before>=after))return {why:"stale"};
  const index=after>=0?after:before>=0?before+1:current.photos.length;
  return {value:photo.id,photos:[...current.photos.slice(0,index),photo,...current.photos.slice(index)]};
}

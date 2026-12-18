import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {BrowserPersistence,DEFAULT_SETTINGS,chooseStartupWorld,exportPortableWorld} from "../src/core/persistence.ts";
import {SCHEMA_DDL,loadStateFromDb,saveStateToDb} from "../src/app/sqlbridge.ts";
import {RecoveredSaveQueue} from "../src/app/recoveredSaveQueue.ts";
import {Pet} from "../src/core/pet.ts";
import {parseGallery,removePhoto,restorePhoto} from "../src/app/gallery.ts";
import {resolvePhotoSubject} from "../src/app/photography.ts";

const anchor={x:1920,y:-120,width:1000,height:700};
const make=(id,seq)=>({
  version:1,saveSequence:seq,pets:[{save:new Pet({id,name:id,species:"cat",nowMs:1000,x:2100,y:400}).save(),
  appearance:{coat:"#ffa352",accent:"#ffefc9",eye:"#709c74",scale:1}}],objects:[],
  areas:[anchor],settings:{...DEFAULT_SETTINGS,cortexApiKey:"not-for-backup",updateManifestUrl:"https://private.invalid/path"}
});
test("failed reset retains the active room and successful reset stages stable newer identities",()=>{
  const values=new Map();
  let denied="";
  globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>{if(k===denied)throw Error("denied");values.set(k,v);}};
  try{
    const p=new BrowserPersistence();
    const primary="petos:state:v1",old=make("existing",7),native=make("native",13),fresh=make("new-leo",0);
    assert.ok(p.save(old));const active=values.get(primary);
    denied=primary;assert.equal(p.stageReset(fresh,15,native),false);
    assert.equal(values.get(primary),active);
    denied="";assert.ok(p.stageReset(fresh,15,native));
    const picked=chooseStartupWorld(new BrowserPersistence().load(),make("late",15));
    assert.equal(picked.state.pets[0].save.state.id,"new-leo");assert.equal(picked.sequence,16);
    assert.equal(new BrowserPersistence().load().pets[0].save.state.id,"new-leo");
    const preview=p.readBeforeReset();
    assert.equal(preview.kind,"ready");
    assert.equal(preview.world.pets[0].save.state.id,"native");
    assert.doesNotMatch(preview.portable,/not-for-backup|private.invalid/);
    assert.ok(p.import(JSON.stringify(make("restored",999999)),17));
    assert.equal(p.load().saveSequence,17);
    assert.equal(chooseStartupWorld(p.load(),make("old-late",17)).state.pets[0].save.state.id,"restored");
    const beforeFuture=JSON.stringify({version:33,pets:[],objects:[]});
    values.set(primary,beforeFuture);
    assert.equal(p.stageReset(fresh,18,native),false);
    assert.equal(values.get(primary),beforeFuture);
  }finally{delete globalThis.localStorage;}
});

test("only witnessed reset previews publish; denied primary cannot replace the prior preview",()=>{
  const key="petos:state:v1",store=new Map();
  let deny="";
  globalThis.localStorage={
    getItem:k=>store.get(k)??null,removeItem:k=>store.delete(k),
    setItem(k,value){if(k===deny)throw Error("Denied fixture");store.set(k,value);}
  };
  try{
    const p=new BrowserPersistence();
    assert.ok(p.save(make("original",1)));
    deny=key+":reset-snapshot-a";
    assert.equal(p.stageReset(make("starter-1",2),1),false);
    assert.equal(p.readBeforeReset().kind,"none");
    assert.equal(p.load().pets[0].save.state.id,"original");
    deny=key;
    assert.equal(p.stageReset(make("starter-1",2),1),false);
    assert.equal(p.readBeforeReset().kind,"none");
    assert.equal(p.load().pets[0].save.state.id,"original");
    deny="";
    assert.equal(p.stageReset(make("starter-1",2),1),true);
    assert.equal(p.readBeforeReset().world.pets[0].save.state.id,"original");
    const first=store.get(key+":reset-confirmed");
    deny=key;
    assert.equal(p.stageReset(make("starter-2",3),2),false);
    assert.equal(store.get(key+":reset-confirmed"),first);
    assert.equal(p.readBeforeReset().world.pets[0].save.state.id,"original");
    deny=key+":reset-confirmed";
    assert.equal(p.stageReset(make("starter-2",3),2),true);
    const fresh=new BrowserPersistence();
    assert.equal(fresh.readBeforeReset().world.pets[0].save.state.id,"starter-1");
    assert.ok(fresh.save(make("playing-now",4)));
    assert.equal(new BrowserPersistence().readBeforeReset().world.pets[0].save.state.id,"starter-1");
    assert.ok(fresh.import(JSON.stringify(make("explicit import",5)),4));
    assert.equal(fresh.readBeforeReset().world.pets[0].save.state.id,"starter-1");
    const witness=JSON.parse(store.get(key)).resetReceipt;
    store.set(key+":reset-snapshot-"+witness.slot,JSON.stringify({receipt:{...witness,token:"other"},portable:"{}"}));
    assert.equal(fresh.readBeforeReset().kind,"unavailable");
    assert.equal(fresh.load().pets[0].save.state.id,"explicit import");
  }finally{delete globalThis.localStorage;}
});

test("portable export strips credentials, app IDs, machine geometry and private sprite source",()=>{
  const w=make("leo",7),record=w.pets[0];
  record.save.memories=[{id:"memory1",atMs:1000,kind:"play",app:"sensitive-app",surfaceId:"window:123",
    subjectId:"window:123",valence:.4,salience:.3,note:"Played with a toy"}];
  record.appearance.sheet={src:"file:///private/custom.png",frameWidth:64,frameHeight:64,default:{row:0,frames:1},animations:{}};
  const result=exportPortableWorld(w),copy=JSON.parse(result);
  assert.doesNotMatch(result,/not-for-backup|private.invalid|sensitive-app|window:123|file:\/\/\/private/);
  assert.equal(copy.areas,undefined);
  assert.equal(copy.saveSequence,undefined);
  assert.equal(copy.pets[0].save.state.body.position.x,180);
  assert.equal(copy.pets[0].save.memories[0].note,"Played with a toy");
  assert.equal(exportPortableWorld({...w,pets:[...w.pets,...w.pets]}),null);
});

test("real SQLite rejects late writes and a failed replacement never leaves a mixed room",async()=>{
  const native=new DatabaseSync(":memory:");
  const db={select:async(sql,params=[])=>native.prepare(sql).all(...params),
    execute:async(sql,params=[])=>{const result=native.prepare(sql).run(...params);return [result.changes,result.lastInsertRowid];}};
  for(const schema of SCHEMA_DDL)native.exec(schema);
  native.exec("INSERT INTO settings VALUES('legacy-test','unchanged')");
  await saveStateToDb(db,make("old",1));
  native.exec("CREATE TRIGGER fail_save BEFORE UPDATE ON world_snapshot BEGIN SELECT RAISE(ABORT,'interrupt');END;");
  await assert.rejects(()=>saveStateToDb(db,make("partial",2)));
  assert.equal((await loadStateFromDb(db)).pets[0].save.state.id,"old");
  native.exec("DROP TRIGGER fail_save");
  await saveStateToDb(db,make("new",3));
  await assert.rejects(()=>saveStateToDb(db,make("late",2)));
  assert.equal((await loadStateFromDb(db)).pets[0].save.state.id,"new");
  assert.equal(native.prepare("SELECT value_json FROM settings WHERE key='legacy-test'").get().value_json,"unchanged");
  native.exec("UPDATE world_snapshot SET world_json='bad'");
  await assert.rejects(()=>loadStateFromDb(db));native.close();
});

test("hung native write holds one physical slot and newest pending snapshot",async()=>{
  const calls=[];let settle;
  const q=new RecoveredSaveQueue(async s=>{calls.push(s.saveSequence);if(s.saveSequence===1)await new Promise(resolve=>settle=resolve);},()=>{});
  q.submit({saveSequence:1});for(let i=2;i<=100;i++)q.submit({saveSequence:i});
  assert.deepEqual(calls,[1]);settle();await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls,[1,100]);assert.equal(q.confirmed,100);
});

test("gallery remove and undo preserve newer exact photos; a different lineage refuses to write",()=>{
  const pic=id=>({id,src:"data:image/jpeg;base64,"+Buffer.from(id).toString("base64")});
  const album=(photos,revision,lineage="local")=>parseGallery(JSON.stringify({version:2,lineage,revision,photos}));
  const a=pic("a"),b=pic("b"),c=pic("c"),d=pic("d"),e=pic("e");
  const seen=album([a,b,c],1),newer=album([d,a,b,c],2);
  const remove=removePhoto(newer,seen,b);
  assert.deepEqual(remove.photos,[d,a,c]);
  const undo={...remove.value,basis:album(remove.photos,3)};
  assert.deepEqual(restorePhoto(album([e,d,a,c],4),undo).photos,[e,d,a,b,c]);
  assert.deepEqual(restorePhoto(album([e,d,a,c],4,"other"),undo),{why:"stale"});
  assert.deepEqual(restorePhoto(album([e,d],4),undo),{why:"stale"});
  assert.deepEqual(removePhoto(album([d,a,c],3),seen,b),{why:"stale"});
});
test("an absent pinned photo subject never becomes a room capture",()=>{
  assert.deepEqual(resolvePhotoSubject("removed",()=>undefined),{kind:"missing"});
  assert.deepEqual(resolvePhotoSubject("",()=>undefined),{kind:"room"});
});

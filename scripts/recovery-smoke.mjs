import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve,sep,extname} from "node:path";
import assert from "node:assert/strict";
import {stripTypeScriptTypes} from "node:module";
const {chromium}=await import(process.env.PETOS_PLAYWRIGHT||"playwright");
const root=process.cwd(),cache=new Map();
const MIME={".html":"text/html",".css":"text/css",".js":"text/javascript",".png":"image/png",".svg":"image/svg+xml",".json":"application/json"};
const server=createServer(async(req,res)=>{
  const name=new URL(req.url,"http://127.0.0.1").pathname.slice(1)||"index.html";
  const p=resolve(root,name.startsWith("src/")?name.replace(/\.js$/,".ts"):"web/"+name);
  if(!p.startsWith(root+sep))return res.writeHead(403).end();
  try{
    let body=cache.get(name);
    if(!body){body=await readFile(p);if(name.endsWith(".js"))body=stripTypeScriptTypes(body.toString(),{mode:"transform"});cache.set(name,body);}
    res.writeHead(200,{"content-type":MIME[extname(name)]??"application/octet-stream"}).end(body);
  }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH,headless:true,args:["--disable-gpu"]});
const page=await browser.newPage({viewport:{width:360,height:620},reducedMotion:"reduce",hasTouch:true});
const errors=[];page.on("pageerror",e=>errors.push(e.message));
const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")));
const text=(sel,query)=>page.waitForFunction(([s,q])=>document.querySelector(s).textContent.includes(q),[sel,query]);
try{
  await page.goto("http://127.0.0.1:"+server.address().port);
  await text("#pet-title","Leo");
  const onboard=page.locator("#onboarding-room");
  if(await onboard.isVisible())await page.keyboard.press("Escape");
  const old=await state();
  assert.equal(old.pets.filter(p=>p.save.state.name==="Leo").length,1);
  await page.locator("#start").focus();await page.keyboard.press("ArrowDown");await page.keyboard.press("ArrowDown");await page.keyboard.press("Enter");
  const bed=page.locator("[data-furniture=bed]");
  await bed.focus();await page.keyboard.press("Enter");
  await text("#keyboard-placement-title","Place bed");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.furniture),"bed");
  assert.deepEqual((await state()).objects,old.objects);
  await page.keyboard.press("Enter");
  for(let i=0;i<4;i++)await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  const withBed=await state();
  assert.equal(withBed.objects.length,old.objects.length+1);

  const newest=withBed.objects.at(-1);
  await page.locator("#move-furniture summary").tap();
  const move=page.locator(`[data-move-object="${newest.id}"]`);
  await move.focus();await page.keyboard.press("Enter");
  await text("#keyboard-placement-title","Move bed");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.moveObject),newest.id);
  assert.deepEqual((await state()).objects,withBed.objects);
  await move.tap();
  await text("#keyboard-placement-title","Move bed");
  for(let i=0;i<4;i++)await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await text("#furniture-move-status","Bed moved");
  const moved=(await state()).objects.find(o=>o.id===newest.id);
  assert.notDeepEqual(moved.position,newest.position);
  assert.deepEqual({...moved,position:newest.position},newest);
  await page.locator("#undo-furniture").focus();await page.keyboard.press("Enter");
  await text("#furniture-move-status","original spot");
  assert.deepEqual((await state()).objects,withBed.objects);
  assert.ok(!await page.locator("#undo-furniture").isVisible());
  await page.locator("#settings-open").click();
  if(await page.getByText("Backups & restore",{exact:true}).count()){
    const details=page.getByText("Backups & restore",{exact:true});
    if(!await details.evaluate(el=>el.parentElement.open))await details.click();
  }
  await page.evaluate(()=>{
    const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){
      if(window.__denyStage&&k==="petos:state:v1"&&JSON.parse(v).preferLocalImport)throw Error("fixture denied");
      return set.call(this,k,v);
    };
    window.__denyStage=true;
  });
  page.once("dialog",d=>d.accept());await page.locator("#reset-state").click();
  await text("#backup-status","current room hasn’t changed");
  assert.deepEqual((await state()).objects,withBed.objects);
  await page.evaluate(()=>window.__denyStage=false);
  page.once("dialog",d=>d.accept());await page.locator("#reset-state").click();
  await page.waitForFunction(oldId=>{
    const raw=JSON.parse(localStorage.getItem("petos:state:v1"));
    return raw?.pets.some(p=>p.save.state.name==="Leo"&&p.save.state.id!==oldId);
  },old.pets[0].save.state.id);
  const after=await state();
  assert.equal(after.pets.filter(p=>p.save.state.name==="Leo").length,1);
  assert.deepEqual(after.objects.map(o=>o.kind).sort(),["ball","bed"]);
  assert.ok(after.saveSequence>withBed.saveSequence);
  await onboard.waitFor({state:"visible"});await page.keyboard.press("Escape");
  await page.locator("#settings-open").click();
  const backups=page.getByText("Backups & restore",{exact:true});
  if(!await backups.evaluate(el=>el.parentElement.open))await backups.click();
  await page.locator("#before-reset summary").focus();await page.keyboard.press("Enter");
  await text("#before-reset-status","companion");
  await text("#before-reset-pets","Leo");
  await page.evaluate(()=>{
    const url=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;
    URL.createObjectURL=function(blob){window.beforeResetBlob=blob;return url.call(this,blob);};
    HTMLAnchorElement.prototype.click=function(){
      if(this.download.startsWith("petos-before-reset-")){window.beforeResetDownload=this.download;return;}
      return click.call(this);
    };
  });
  assert.ok(await page.evaluate(()=>window.beforeResetDownload===undefined));
  const exportPrior=page.locator("#before-reset-export");
  await exportPrior.focus();await page.keyboard.press("Enter");
  await text("#before-reset-status","Download requested");
  const preview=await page.evaluate(async()=>JSON.parse(await window.beforeResetBlob.text()));
  assert.equal(preview.pets.find(p=>p.save.state.name==="Leo").save.state.id,old.pets[0].save.state.id);
  assert.equal(preview.objects.length,withBed.objects.length);
  assert.equal((await state()).pets.find(p=>p.save.state.name==="Leo").save.state.id,after.pets[0].save.state.id);
  console.log("Recovery Chromium: previous-reset preview is inspectable and explicitly exportable by keyboard; current Leo remains unchanged.");
  assert.deepEqual(errors,[]);
  console.log("Recovery Chromium: 360px keyboard placement/cancel, denied reset preserving the room, and valid reset without duplicate Leo passed.");
  await page.close();
  // A native dialog close event may be queued behind the next user input.
  // Deliberately delay only that event, not Escape or the Start menu keys.
  const welcomeRace=await browser.newPage({viewport:{width:360,height:620},reducedMotion:"reduce"});
  await welcomeRace.addInitScript(()=>{
    const listen=EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener=function(name,fn,options){
      if(this instanceof HTMLDialogElement&&this.id==="onboarding-room"&&name==="close"&&typeof fn==="function"){
        return listen.call(this,name,function(event){
          window.deliveredWelcomeClose=()=>fn.call(this,event);
        },options);
      }
      return listen.call(this,name,fn,options);
    };
  });
  await welcomeRace.goto("http://127.0.0.1:"+server.address().port);
  await welcomeRace.locator("#onboarding-room").waitFor();
  await welcomeRace.keyboard.press("Escape");
  await welcomeRace.locator("#onboarding-room").waitFor({state:"hidden"});
  await welcomeRace.locator("#start").focus();await welcomeRace.keyboard.press("ArrowDown");
  await welcomeRace.waitForFunction(()=>typeof window.deliveredWelcomeClose==="function");
  const focusBefore=await welcomeRace.evaluate(()=>document.activeElement.textContent.trim());
  assert.equal(focusBefore,"My pets");
  await welcomeRace.evaluate(()=>window.deliveredWelcomeClose());
  assert.equal(await welcomeRace.evaluate(()=>document.activeElement.textContent.trim()),focusBefore,"a late welcome close must not steal newer keyboard focus");
  for(let i=0;i<3;i++)await welcomeRace.keyboard.press("ArrowDown");
  await welcomeRace.keyboard.press("Enter");
  await welcomeRace.waitForFunction(()=>document.querySelector("#settings-panel").dataset.page==="photos"&&
    !document.querySelector("#gallery-snap").disabled);
  console.log("Recovery Chromium: delaying the welcome close event no longer steals the Start-menu focus on the way to Photos.");
  await welcomeRace.close();

  const album=await browser.newContext({viewport:{width:360,height:620},reducedMotion:"reduce",hasTouch:true});
  await album.addInitScript(()=>{
    if(!localStorage.getItem("petos:gallery:v1")){
      const pad=document.createElement("canvas");pad.width=pad.height=26;
      const ctx=pad.getContext("2d");
      localStorage.setItem("petos:gallery:v1",JSON.stringify(["#a63737","#3261b4","#2ba767"].map(color=>{
        ctx.fillStyle=color;ctx.fillRect(0,0,26,26);return pad.toDataURL("image/jpeg");
      })));
    }
    window.addEventListener("storage",event=>{if(window.__holdAlbum&&event.key==="petos:gallery:v1")event.stopImmediatePropagation();},true);
  });
  const a=await album.newPage();a.on("pageerror",e=>errors.push(e.message));
  const rootUrl="http://127.0.0.1:"+server.address().port;
  const check=(p,sel,query)=>p.waitForFunction(([k,q])=>document.querySelector(k)?.textContent.includes(q),[sel,query]);
  const open=async(p,index)=>{
    await p.locator("#start").focus();
    for(let i=0;i<index;i++)await p.keyboard.press("ArrowDown");
    await p.keyboard.press("Enter");
  };
  const photoState=p=>p.evaluate(()=>JSON.parse(localStorage.getItem("petos:gallery:v1")));
  const take=async(p,touch)=>{
    await p.bringToFront();
    const earlier=await photoState(p);
    const button=p.locator("#gallery-snap");
    await p.waitForFunction(()=>!document.querySelector("#gallery-snap").disabled,null,{timeout:6500}).catch(async error=>{
      const snapshot=await p.evaluate(()=>({
        time:Math.round(performance.now()),focused:document.activeElement?.textContent.trim().slice(0,30),
        page:document.querySelector("#settings-panel").dataset.page,
        onboarding:document.querySelector("#onboarding-room").open,hidden:document.hidden,
        drawn:document.querySelector("#pet-canvas").dataset.drawn,
        preview:document.querySelector("#photo-unavailable").textContent,
        gallery:document.querySelector("#gallery-integrity").textContent,
      }));
      throw new Error("Photo capture not ready "+JSON.stringify(snapshot),{cause:error});
    });
    if(touch)await button.tap();else {await button.focus();await p.keyboard.press("Enter");}
    await p.waitForFunction(rev=>{const v=JSON.parse(localStorage.getItem("petos:gallery:v1"));return v.revision>rev;},earlier.revision??0);
    await check(p,"#photo-status","Snapshot saved on this device");
    return photoState(p);
  };
  await a.goto(rootUrl);await check(a,"#pet-title","Leo");
  if(await a.locator("#onboarding-room").isVisible())await a.keyboard.press("Escape");
  await open(a,4);
  const initial=await take(a,false),target=initial.photos.at(-1).id;
  await a.locator(`[data-photo-id="${target}"]`).focus();await a.keyboard.press("Enter");
  await a.evaluate(()=>window.__holdAlbum=true);
  const b=await album.newPage();b.on("pageerror",e=>errors.push(e.message));
  await b.goto(rootUrl);await check(b,"#pet-title","Leo");
  await b.setViewportSize({width:440,height:680});await open(b,4);
  const concurrent=await take(b,true);
  await a.bringToFront();await a.locator("#photo-remove").focus();await a.keyboard.press("Enter");
  await check(a,"#photo-status","Snapshot removed");
  assert.deepEqual((await photoState(a)).photos,concurrent.photos.filter(p=>p.id!==target));
  const newer=await take(b,true);
  await a.bringToFront();await a.locator("#photo-undo-remove").tap();await check(a,"#photo-status","Snapshot restored");
  const restored=await photoState(a);
  assert.deepEqual(restored.photos.map(p=>p.id),[...newer.photos.map(p=>p.id),target]);
  const stale=restored.photos[2].id;
  await b.bringToFront();await b.locator(`[data-photo-id="${stale}"]`).tap();
  await b.evaluate(()=>window.__holdAlbum=true);
  await a.bringToFront();await a.locator(`[data-photo-id="${stale}"]`).tap();await a.locator("#photo-remove").tap();
  await check(a,"#photo-status","Snapshot removed");
  let winner=await photoState(a);
  await b.bringToFront();await b.locator("#photo-remove").tap();
  await check(b,"#photo-status","Nothing was overwritten");
  assert.deepEqual(await photoState(b),winner);
  await b.evaluate(old=>localStorage.setItem("petos:gallery:v1",JSON.stringify({...old,lineage:"test-replacement"})),winner);
  await a.bringToFront();await a.locator("#photo-undo-remove").tap();
  await check(a,"#photo-status","Nothing was overwritten");
  const replacement=await photoState(a);
  assert.equal(replacement.lineage,"test-replacement");
  assert.deepEqual(replacement.photos,winner.photos);
  winner=replacement;

  await a.bringToFront();
  const select=a.locator("#photo-subject");
  await select.focus();await a.keyboard.press("Home");await a.keyboard.press("ArrowDown");await a.keyboard.press("ArrowDown");
  assert.match(await select.locator("option:checked").textContent(),/Sora/);
  await open(a,1);await a.getByRole("button",{name:"Manage pets"}).click();
  a.once("dialog",d=>d.accept());await a.getByRole("button",{name:"Remove Sora",exact:true}).click();
  await open(a,4);await check(a,"#photo-unavailable","Sora is no longer available");
  assert.ok(await a.locator("#gallery-snap").isDisabled());assert.ok(await a.locator("#photo-btn").isDisabled());
  await a.evaluate(()=>document.querySelector("#gallery-snap").dispatchEvent(new MouseEvent("click",{bubbles:true})));
  assert.deepEqual(await photoState(a),winner);
  await select.focus();await a.keyboard.press("Home");
  await take(a,true);
  assert.equal((await photoState(a)).photos.length,6);
  assert.deepEqual(errors,[]);
  await album.close();
  console.log("Recovery Chromium: synthetic two-view gallery capture/remove/undo, stale refusal and explicit refocus after missing cat passed.");
  const native=await browser.newPage({viewport:{width:360,height:620},reducedMotion:"reduce"});
  native.on("pageerror",e=>errors.push(e.message));
  const fakeDesktop=()=>{
    window.calls=[];window.inflight=[];window.holdOverlay=true;window.sampleCalls=0;window.worldFrames=0;
    const raf=window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame=fn=>{if(fn.name==="frame")window.worldFrames++;return raf(fn);};
    window.worldDraws=0;
    const matrix=CanvasRenderingContext2D.prototype.setTransform;
    CanvasRenderingContext2D.prototype.setTransform=function(...args){
      if(this.canvas.id==="pet-canvas")window.worldDraws++;
      return matrix.apply(this,args);
    };
    window.displayFixture={area:{x:-1800,y:-130,width:540,height:850},scale:1.5,ledge:null,cursor:null,fullscreen:false};
    window.__TAURI__={
      event:{listen:async(_name,signal)=>{window.tray=payload=>signal({payload});return ()=>{};}},
      core:{invoke:async(name,args)=>{
        if(name==="set_desktop_mode"){
          window.calls.push(args.mode);
          if(args.mode==="overlay"&&window.holdOverlay)return new Promise(resolve=>window.inflight.push(resolve));
        }else if(name==="get_desktop_snapshot"){
          window.sampleCalls++;
          if(window.holdSample)return new Promise(resolve=>{window.finishSample=()=>resolve(structuredClone(window.displayFixture));});
          return structuredClone(window.displayFixture);
        }else if(name==="hide_petos_window"){
          window.calls.push("owned hide");
        }else if(name==="plugin:sql|select")return [];
        else if(name==="plugin:sql|execute")return [1,0];
        else if(name==="get_autostart")return false;
      }}
    };
  };
  await native.addInitScript(fakeDesktop);
  await native.goto(rootUrl);await check(native,"#pet-title","Leo");
  if(await native.locator("#onboarding-room").isVisible())await native.keyboard.press("Escape");
  await native.locator("#return-overlay").press("Enter");
  await check(native,"#mode-handoff-title","Opening desktop pets");
  assert.equal(await native.locator("body").getAttribute("data-mode"),"room");
  await check(native,"#desktop-status","couldn’t confirm");
  await check(native,"#mode-handoff-title","Window change unconfirmed");
  await check(native,"#mode-handoff-copy","Hide pets");
  assert.ok(await native.locator("#handoff-room").isVisible());
  assert.equal(await native.locator("body").getAttribute("data-mode"),"room");
  assert.deepEqual(await native.evaluate(()=>window.calls),["room","overlay"]);
  await native.evaluate(()=>{
    window.tray("hide");window.tray("interact");window.tray("room");window.inflight.shift()();
  });
  await native.waitForFunction(()=>window.calls.length===4&&document.querySelector("#desktop-status").textContent==="");
  assert.deepEqual(await native.evaluate(()=>window.calls),["room","overlay","owned hide","room"]);
  await check(native,"#mode-handoff-title","Pet room");
  assert.equal(await native.locator("body").getAttribute("data-mode"),"room");
  assert.deepEqual(errors,[]);
  console.log("Recovery Chromium native mock: hung overlay returns to usable room; explicit Hide cleans up late show before latest Room, without overlapping native mutations.");
  const launchHandoff=async(view,touch)=>{
    const act=locator=>touch?locator.tap():locator.press("Enter");
    await view.evaluate(()=>window.holdOverlay=false);
    await act(view.locator("#return-overlay"));
    await view.waitForFunction(()=>document.body.dataset.mode==="overlay");
    await check(view,"#mode-handoff-title","Desktop pets · click-through");
    await check(view,"#mode-handoff-copy","Open pet room");
    assert.equal(await view.locator("#mode-handoff").evaluate(el=>getComputedStyle(el).pointerEvents),"none");
    assert.ok(await view.locator("#mode-handoff-actions").isHidden());
    await view.evaluate(()=>window.tray("interact"));
    await view.waitForFunction(()=>document.body.dataset.mode==="interact");
    await check(view,"#mode-handoff-title","Desktop interaction");
    assert.equal(await view.evaluate(()=>document.activeElement.id),"done");
    await act(view.locator("#interact-room"));
    await view.waitForFunction(()=>document.body.dataset.mode==="room");
    await check(view,"#mode-handoff-title","Pet room");
    assert.equal(await view.evaluate(()=>document.activeElement.id),"return-overlay");
  };
  await launchHandoff(native,false);
  const wideMode=await browser.newPage({viewport:{width:1120,height:760},hasTouch:true});
  wideMode.on("pageerror",e=>errors.push(e.message));
  await wideMode.addInitScript(fakeDesktop);
  await wideMode.goto(rootUrl);await check(wideMode,"#pet-title","Leo");
  if(await wideMode.locator("#onboarding-room").isVisible())await wideMode.keyboard.press("Escape");
  await launchHandoff(wideMode,true);
  await wideMode.close();

  const webRoom=await browser.newPage({viewport:{width:320,height:560},reducedMotion:"reduce"});
  webRoom.on("pageerror",e=>errors.push(e.message));
  await webRoom.goto(rootUrl);await check(webRoom,"#pet-title","Leo");
  if(await webRoom.locator("#onboarding-room").isVisible())await webRoom.keyboard.press("Escape");
  await webRoom.getByRole("button",{name:"Settings",exact:true}).click();
  await check(webRoom,"#desktop-unavailable","Windows app");
  assert.ok(await webRoom.locator("#desktop-unavailable").isVisible());
  assert.ok(await webRoom.locator("#return-overlay").isHidden());
  await webRoom.keyboard.press("Control+Shift+P");
  assert.equal(await webRoom.locator("body").getAttribute("data-mode"),"room");
  assert.ok(await webRoom.locator("#mode-handoff").isHidden());
  await webRoom.close();
  console.log("Recovery Chromium: Room/desktop handoff names confirmed modes, preserves click-through, returns by keyboard/touch, and does not offer native mode to the browser.");

  const previousSamples=await native.evaluate(()=>{
    window.holdOverlay=false;
    Object.defineProperty(window,"devicePixelRatio",{configurable:true,value:1});
    window.tray("overlay");
    return window.sampleCalls;
  });
  await native.waitForFunction(previous=>document.body.dataset.mode==="overlay"&&window.sampleCalls>previous,previousSamples);
  assert.equal(await native.locator("#pet-canvas").getAttribute("data-drawn"),null);
  await native.evaluate(()=>window.tray("room"));
  await native.waitForFunction(()=>document.body.dataset.mode==="room"&&document.querySelector("#pet-canvas").dataset.drawn==="1");
  await native.locator("#settings-open").click();
  if(!await native.getByText("Desktop help",{exact:true}).evaluate(e=>e.parentElement.open))await native.getByText("Desktop help",{exact:true}).click();
  await native.locator("#local-desktop-check").focus();await native.keyboard.press("Enter");
  await check(native,"#local-desktop-results","Waiting for the local display scale");
  assert.doesNotMatch(await native.locator("#local-desktop-results").textContent(),/-1800|850|cursor|private path/i);
  await native.evaluate(()=>{
    Object.defineProperty(window,"devicePixelRatio",{configurable:true,value:1.5});
    window.tray("overlay");
  });
  await native.waitForFunction(()=>document.body.dataset.mode==="overlay"&&document.querySelector("#pet-canvas").dataset.drawn==="1");
  await native.setViewportSize({width:420,height:700});
  await native.evaluate(()=>{
    window.displayFixture={...window.displayFixture,area:{x:900,y:40,width:840,height:1200},scale:2};
    Object.defineProperty(window,"devicePixelRatio",{configurable:true,value:2});
    window.dispatchEvent(new Event("resize"));
  });
  await native.waitForFunction(()=>document.querySelector("#pet-canvas").dataset.drawn==="1");
  await native.evaluate(()=>window.holdSample=true);
  await native.waitForFunction(()=>typeof window.finishSample==="function");
  const stalled=await native.evaluate(()=>[window.sampleCalls,window.worldDraws]);
  await native.waitForTimeout(660);
  const during=await native.evaluate(()=>[window.sampleCalls,window.worldDraws]);
  assert.equal(during[0],stalled[0]);assert.ok(during[1]-stalled[1]>4,"known stable layout keeps rendering during one hung sample");
  const pausedPaint=await native.evaluate(()=>{
    Object.defineProperty(document,"hidden",{configurable:true,value:true});
    document.dispatchEvent(new Event("visibilitychange"));
    return [window.worldFrames,window.sampleCalls];
  });
  await native.waitForTimeout(420);
  assert.deepEqual(await native.evaluate(()=>[window.worldFrames,window.sampleCalls]),pausedPaint);
  await native.evaluate(()=>{
    window.holdSample=false;window.finishSample();
    Object.defineProperty(document,"hidden",{configurable:true,value:false});
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await native.waitForFunction(([frames,calls])=>window.worldFrames>frames&&window.sampleCalls>calls&&document.querySelector("#pet-canvas").dataset.drawn==="1",pausedPaint);
  const slept=await native.evaluate(()=>{
    window.dispatchEvent(new PageTransitionEvent("pagehide",{persisted:true}));
    return [window.worldFrames,window.sampleCalls];
  });
  await native.waitForTimeout(370);
  assert.deepEqual(await native.evaluate(()=>[window.worldFrames,window.sampleCalls]),slept);
  await native.evaluate(()=>window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true})));
  await native.waitForFunction(([frames,calls])=>window.worldFrames>frames&&window.sampleCalls>calls,slept);
  await native.evaluate(()=>window.tray("hide"));
  const ownedStop=await native.evaluate(()=>window.worldFrames);
  await native.waitForTimeout(330);
  assert.equal(await native.evaluate(()=>window.worldFrames),ownedStop);
  await native.evaluate(()=>window.tray("room"));
  await native.waitForFunction(()=>document.body.dataset.mode==="room"&&document.querySelector("#pet-canvas").dataset.drawn==="1");
  await native.locator("#settings-open").click();
  if(!await native.getByText("Desktop help",{exact:true}).evaluate(e=>e.parentElement.open))await native.getByText("Desktop help",{exact:true}).click();
  await native.locator("#local-desktop-check").click();
  await check(native,"#local-desktop-results","bridge returned a display sample");
  await check(native,"#local-desktop-results","doesn’t test real Windows");
  assert.deepEqual(errors,[]);
  console.log("Recovery Chromium native mock: mixed-DPI transition waits for matching scale; hidden, page lifecycle suspend and owned Hide pause rendering, with room recovery.");
  await native.close();
  const reopened=await browser.newPage({viewport:{width:360,height:620},hasTouch:true,reducedMotion:"reduce"});
  await reopened.addInitScript(saved=>{if(!localStorage.getItem("petos:state:v1"))localStorage.setItem("petos:state:v1",JSON.stringify(saved));},withBed);
  await reopened.goto(rootUrl);await check(reopened,"#pet-title","Leo");
  if(await reopened.locator("#onboarding-room").isVisible())await reopened.keyboard.press("Escape");
  await open(reopened,2);
  await reopened.locator("#move-furniture summary").tap();
  await reopened.locator(`[data-move-object="${newest.id}"]`).tap();
  for(let i=0;i<4;i++)await reopened.getByRole("button",{name:"Move up",exact:true}).tap();
  await reopened.getByRole("button",{name:"Move here",exact:true}).tap();
  await check(reopened,"#furniture-move-status","moved");
  await reopened.locator("[data-furniture=ball]").tap();
  await reopened.locator("#pet-canvas").tap({position:{x:newest.position.x,y:newest.position.y}});
  await open(reopened,2);
  if(!await reopened.locator("#move-furniture").evaluate(e=>e.open))await reopened.locator("#move-furniture summary").tap();
  await reopened.locator("#undo-furniture").tap();
  await check(reopened,"#furniture-move-status","Nothing moved");
  const unchanged=await reopened.evaluate(id=>JSON.parse(localStorage.getItem("petos:state:v1")).objects.find(o=>o.id===id),newest.id);
  assert.notDeepEqual(unchanged.position,newest.position);
  await reopened.reload();await check(reopened,"#pet-title","Leo");
  await open(reopened,2);
  if(!await reopened.locator("#move-furniture").evaluate(e=>e.open))await reopened.locator("#move-furniture summary").tap();
  assert.ok(!await reopened.locator("#undo-furniture").isVisible());
  console.log("Recovery Chromium: touch and keyboard Move/Undo in a restored 360px room; occupied prior location refused, reload drops Undo.");
  await reopened.close();
  async function playFixture({mute=false,off=false,quiet=false,paused=false}={}){
    const view=await browser.newPage({viewport:{width:360,height:620},hasTouch:true,reducedMotion:"reduce"});
    view.on("pageerror",e=>errors.push(e.message));
    await view.addInitScript(({base,mute,off,quiet,paused})=>{
      const world=structuredClone(base),leo=world.pets.find(p=>p.save.state.name==="Leo");
      window.pawSounds=0;
      const scheduled=new WeakMap();
      const setValue=AudioParam.prototype.setValueAtTime;
      AudioParam.prototype.setValueAtTime=function(value,...args){
        scheduled.set(this,value);return setValue.call(this,value,...args);
      };
      const start=OscillatorNode.prototype.start;
      OscillatorNode.prototype.start=function(...args){
        if(this.type==="triangle"&&scheduled.get(this.frequency)>=655&&scheduled.get(this.frequency)<=706)window.pawSounds++;
        return start.apply(this,args);
      };
      if(quiet){
        const hour=Date.prototype.getHours;Date.prototype.getHours=function(){return isNaN(this.getTime())?hour.call(this):23;};
      }
      world.settings={...world.settings,sound:!mute,quietHours:quiet,enabled:!paused,welcomeSeen:true,selectedPetId:leo.save.state.id};
      world.viewport={width:360,height:620};
      world.pets=[leo];
      Object.assign(leo.save.state,{behavior:"sit",behaviorTargetId:null,ageSeconds:0,behaviorSinceMs:Date.now(),lastInteractionMs:Date.now()});
      Object.assign(leo.save.state.body,{position:{x:100,y:558},velocity:{x:0,y:0},grounded:true,held:false,surfaceId:"taskbar:room"});
      world.objects=off?[]:[{id:"fixture-yarn",kind:"ball",radius:11,position:{x:210,y:558}}];
      if(!localStorage.getItem("petos:state:v1"))localStorage.setItem("petos:state:v1",JSON.stringify(world));
    },{base:withBed,mute,off,quiet,paused});
    await view.goto(rootUrl);await check(view,"#pet-title","Leo");
    await view.waitForFunction(()=>document.querySelector("#pet-canvas")?.dataset.drawn==="1");
    return view;
  }
  const playing=await playFixture();
  const play=playing.locator("#care [data-care=play]");
  await play.focus();await playing.keyboard.press("Enter");
  await check(playing,"#notice","heading to the yarn");
  assert.equal(await playing.evaluate(()=>window.pawSounds),0);
  await check(playing,"#notice","tapped the yarn");
  assert.equal(await playing.evaluate(()=>window.pawSounds),1);
  await open(playing,3);
  await check(playing,"#life-log","Tapped the yarn");
  await playing.reload();await check(playing,"#pet-title","Leo");await open(playing,3);
  await check(playing,"#life-log","Tapped the yarn");
  assert.equal(await playing.getByText("Tapped the yarn",{exact:true}).count(),1);
  await playing.close();
  for(const opts of [{mute:true},{quiet:true},{off:true},{paused:true}]){
    const view=await playFixture(opts);
    const playButton=view.locator("#care [data-care=play]");
    if(opts.paused)assert.ok(await playButton.isDisabled());
    else{
      await playButton.tap();
      await check(view,"#notice",opts.off?"No free yarn":"tapped the yarn");
    }
    assert.equal(await view.evaluate(()=>window.pawSounds),0);
    await view.close();
  }
  const interrupted=await playFixture();
  await interrupted.locator("#care [data-care=play]").tap();
  await check(interrupted,"#notice","heading to the yarn");
  await interrupted.evaluate(()=>{
    Object.defineProperty(document,"hidden",{configurable:true,value:true});
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await interrupted.waitForTimeout(1600);
  assert.equal(await interrupted.evaluate(()=>window.pawSounds),0);
  assert.doesNotMatch(await interrupted.locator("#notice").textContent(),/tapped/);
  await interrupted.close();
  assert.deepEqual(errors,[]);
  console.log("Recovery Chromium: keyboard yarn contact started exactly one real oscillator; touch mute/quiet/no yarn/pause/background were silent.");
  const journal=await browser.newPage({viewport:{width:360,height:620},hasTouch:true,reducedMotion:"reduce"});
  await journal.addInitScript(saved=>{
    const base=structuredClone(saved);
    if(localStorage.getItem("petos:state:v1"))return;
    for(const p of base.pets){
      const {name,id}=p.save.state;
      p.save.memories=[{id:id+":memo",atMs:Date.now(),kind:"discovery",valence:.1,salience:.9,note:name+" fixture memory"}];
    }
    localStorage.setItem("petos:state:v1",JSON.stringify(base));
  },withBed);
  await journal.goto(rootUrl);await check(journal,"#pet-title","Leo");
  if(await journal.locator("#onboarding-room").isVisible())await journal.keyboard.press("Escape");
  await open(journal,3);await check(journal,"#life-log","Sora fixture memory");
  const diaryFilter=journal.locator("#diary-companion");
  await diaryFilter.focus();await journal.keyboard.press("Home");await journal.keyboard.press("ArrowDown");
  await check(journal,"#life-log","Leo fixture memory");
  assert.doesNotMatch(await journal.locator("#life-log, #diary-list, #social-graph").allTextContents().then(x=>x.join(" ")),/Sora/);
  // A touch-capable view can use the browser-native companion picker.
  await diaryFilter.tap();await diaryFilter.selectOption({label:"Sora"});
  await check(journal,"#life-log","Sora fixture memory");
  assert.doesNotMatch(await journal.locator("#life-log, #diary-list, #social-graph").allTextContents().then(x=>x.join(" ")),/Leo/);
  await open(journal,1);await journal.getByRole("button",{name:"Manage pets"}).click();
  journal.once("dialog",d=>d.accept());await journal.getByRole("button",{name:"Remove Sora",exact:true}).click();
  await open(journal,3);await check(journal,"#diary-scope-status","no longer");
  assert.doesNotMatch(await journal.locator("#life-log").textContent(),/fixture memory/);
  await diaryFilter.selectOption({label:"Leo"});await check(journal,"#life-log","Leo fixture memory");
  console.log("Recovery Chromium: narrow Diary preserves scoped data, stays empty for a removed companion, and a single factual yarn entry survives reload.");
  await journal.close();
  const scout=await browser.newPage({viewport:{width:360,height:620},hasTouch:true,reducedMotion:"reduce"});
  scout.on("pageerror",e=>errors.push(e.message));
  await scout.addInitScript(saved=>{
    if(localStorage.getItem("petos:state:v1"))return;
    const world=structuredClone(saved);
    const pepper=world.pets.find(p=>p.save.state.name==="Leo"),sora=world.pets.find(p=>p.save.state.name==="Sora");
    pepper.save.state.name="Pepper";pepper.save.state.personality.curiosity=.96;pepper.save.state.personality.boldness=.69;
    world.settings.selectedPetId=pepper.save.state.id;
    world.settings.welcomeSeen=true;
    world.viewport={width:360,height:620};
    world.objects=[];
    for(const [i,p] of [pepper,sora].entries()){
      const now=Date.now();
      Object.assign(p.save.state,{ageSeconds:0,behavior:"sit",behaviorTargetId:null,behaviorSinceMs:now,adoptedAtMs:now,lastInteractionMs:now});
      Object.assign(p.save.state.body,{position:{x:i===0?78:300,y:558},velocity:{x:0,y:0},grounded:true,held:false,surfaceId:"taskbar:room"});
    }
    localStorage.setItem("petos:state:v1",JSON.stringify(world));
  },withBed);
  await scout.goto(rootUrl);await check(scout,"#pet-title","Pepper");
  await open(scout,2);
  const perch=scout.locator("[data-furniture=perch]");
  await perch.focus();await scout.keyboard.press("Enter");
  await check(scout,"#keyboard-placement-title","Place perch");
  assert.doesNotMatch(await scout.locator("#notice").textContent(),/came over/);
  await scout.keyboard.press("Escape");
  assert.equal(await scout.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")).objects.length),0);
  await scout.keyboard.press("Enter");await scout.keyboard.press("Enter");
  await check(scout,"#notice","Perch placed");
  await check(scout,"#notice","Pepper came over to inspect the new perch");
  assert.equal(await scout.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")).objects.length),1);
  await scout.reload();await check(scout,"#pet-title","Pepper");
  assert.doesNotMatch(await scout.locator("#notice").textContent(),/came over/);
  assert.deepEqual(errors,[]);
  console.log("Recovery Chromium: Pepper alone visits committed furniture after approach, not on keyboard preview, cancellation, or reopening.");
  await scout.close();
  const greeting=await browser.newPage({viewport:{width:360,height:620},hasTouch:true,reducedMotion:"reduce"});
  greeting.on("pageerror",e=>errors.push(e.message));
  await greeting.addInitScript(saved=>{
    if(localStorage.getItem("petos:state:v1"))return;
    const world=structuredClone(saved);
    world.settings={...world.settings,enabled:true,welcomeSeen:true,reducedMotion:true,selectedPetId:world.pets[0].save.state.id};
    world.viewport={width:360,height:620};world.objects=[];world.pets=world.pets.filter(p=>["Leo","Sora"].includes(p.save.state.name));
    for(const [i,p] of world.pets.entries()){
      const now=Date.now();
      Object.assign(p.save.state,{ageSeconds:0,behavior:"sit",behaviorTargetId:null,behaviorSinceMs:now,adoptedAtMs:now,lastInteractionMs:now});
      Object.assign(p.save.state.body,{position:{x:i===0?85:270,y:558},velocity:{x:0,y:0},grounded:true,held:false,surfaceId:"taskbar:room"});
    }
    localStorage.setItem("petos:state:v1",JSON.stringify(world));
  },withBed);
  await greeting.goto(rootUrl);await check(greeting,"#pet-title","Leo");
  await greeting.locator("#pet-greeting summary").tap();
  await check(greeting,"#greeting-description","paw wave");
  const snapPortrait=()=>greeting.locator("#portrait canvas").evaluate(c=>c.toDataURL());
  const beforeWave=await snapPortrait();
  const teach=greeting.locator("#teach-greeting");
  await teach.focus();await greeting.keyboard.press("Enter");
  await check(greeting,"#greeting-reply","Leo learned the paw wave");
  assert.equal(await greeting.evaluate(()=>document.activeElement.dataset.care),"call");
  await greeting.waitForFunction(before=>document.querySelector("#portrait canvas").toDataURL()!==before,beforeWave);
  async function restoreSettledGreeting(name){
    // A later, settled moment of the same saved synthetic companions.
    await greeting.evaluate(()=>{
      const saved=JSON.parse(localStorage.getItem("petos:state:v1")),now=Date.now();
      for(const p of saved.pets){
        Object.assign(p.save.state,{ageSeconds:0,behavior:"sit",behaviorTargetId:null,behaviorSinceMs:now,adoptedAtMs:now,lastInteractionMs:now});
        Object.assign(p.save.state.body,{velocity:{x:0,y:0},grounded:true,held:false,surfaceId:"taskbar:room"});
      }
      localStorage.setItem("petos:state:v1",JSON.stringify(saved));
    });
    await greeting.reload();await check(greeting,"#pet-title",name);
    await greeting.locator("#pet-greeting summary").tap();
  }
  await restoreSettledGreeting("Leo");
  await greeting.locator("#care [data-care=call]").focus();await greeting.keyboard.press("Enter");
  await check(greeting,"#greeting-reply","Leo raised a paw");
  await greeting.locator("#next").tap();
  await check(greeting,"#greeting-description","slow blink");
  const beforeBlink=await snapPortrait();
  await teach.tap();
  await check(greeting,"#greeting-reply","Sora learned the slow blink");
  await greeting.waitForFunction(before=>document.querySelector("#portrait canvas").toDataURL()!==before,beforeBlink);
  await restoreSettledGreeting("Sora");
  await greeting.locator("#care [data-care=call]").tap();
  await check(greeting,"#greeting-reply","Sora gave a slow blink");
  await greeting.locator("#care [data-care=nap]").tap();
  await greeting.locator("#care [data-care=call]").tap();
  await check(greeting,"#greeting-reply","Sora is busy");
  assert.ok(await greeting.locator("#care [data-care=wake]").isVisible());
  const learned=await greeting.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")).pets.map(p=>[p.save.state.name,p.save.state.learnedGreeting,p.save.state.greetingSinceMs??null]));
  assert.deepEqual(learned,[["Leo","wave",null],["Sora","blink",null]]);
  await greeting.reload();await check(greeting,"#pet-title","Sora");
  await greeting.locator("#pet-greeting summary").tap();
  await check(greeting,"#greeting-description","Sora knows the slow blink");
  assert.equal(await greeting.locator("#greeting-reply").textContent(),"");
  assert.deepEqual(errors,[]);
  console.log("Recovery Chromium: Leo’s wave and Sora’s blink both change reduced-motion pixels, retain learning after reload, and leave a nap uninterrupted.");
  await greeting.close();
  async function favoriteNookFixture(blocked,width=360){
    const view=await browser.newPage({viewport:{width,height:620},hasTouch:true,reducedMotion:"reduce"});
    view.on("pageerror",e=>errors.push(e.message));
    await view.addInitScript(({base,blocked,width})=>{
      if(localStorage.getItem("petos:state:v1"))return;
      const world=structuredClone(base);
      world.settings={...world.settings,enabled:true,welcomeSeen:true,reducedMotion:true,selectedPetId:world.pets[0].save.state.id};
      world.viewport={width,height:620};
      world.objects=[{id:"favorite-bed-fixture",kind:"bed",radius:38,comfort:.95,position:{x:218,y:558}}];
      world.pets=world.pets.filter(p=>["Leo","Sora"].includes(p.save.state.name));
      for(const [i,p] of world.pets.entries()){
        const now=Date.now();
        Object.assign(p.save.state,{ageSeconds:0,behavior:i===1?"sleep":"sit",behaviorTargetId:null,behaviorSinceMs:now,adoptedAtMs:now,lastInteractionMs:now});
        Object.assign(p.save.state.body,{position:{x:i===0?85:blocked?218:width-27,y:i===1&&blocked?546:558},
          velocity:{x:0,y:0},grounded:true,held:false,surfaceId:i===1&&blocked?"object:favorite-bed-fixture":"taskbar:room"});
        if(i===0){
          p.save.objectPreferences={"favorite-bed-fixture":.45};
          Object.assign(p.save.state.drives,{fatigue:.24,hunger:.2,thirst:.19});
          p.save.state.affect.stress=0;
        }
      }
      localStorage.setItem("petos:state:v1",JSON.stringify(world));
    },{base:withBed,blocked,width});
    await view.goto(rootUrl);await check(view,"#pet-title","Leo");
    await view.waitForFunction(()=>document.querySelector("#pet-canvas")?.dataset.drawn==="1");
    // The learned action must already be present before the asynchronous
    // details toggle. A quick Tab must not skip it while waiting for a refresh.
    const staged=await view.evaluate(()=>({
      closed:!document.querySelector("#favorite-nook").open,
      buttonHidden:document.querySelector("#visit-nook").hidden,
      now:Math.round(performance.now()),
    }));
    assert.equal(staged.closed,true);
    assert.equal(staged.buttonHidden,false,"known nook action must exist before toggle: "+JSON.stringify(staged));
    const summary=view.locator("#favorite-nook summary");
    if(blocked)await summary.tap();
    else{
      await summary.focus();await view.keyboard.press("Enter");await view.keyboard.press("Tab");
      assert.equal(await view.evaluate(()=>document.activeElement.id),"visit-nook");
    }
    return view;
  }
  const nook=await favoriteNookFixture(false);
  await nook.evaluate(()=>{
    window.nookFrames={};
    new MutationObserver(()=>{
      const status=document.querySelector("#nook-result").textContent;
      window.nookFrames[status]=document.querySelector("#portrait canvas").toDataURL();
    }).observe(document.querySelector("#nook-result"),{childList:true});
  });
  await nook.locator("#visit-nook").focus();await nook.keyboard.press("Enter");
  await nook.waitForFunction(()=>Object.keys(window.nookFrames).some(s=>s.includes("resting")),null,{timeout:9500}).catch(async error=>{
    const status=await nook.evaluate(()=>({phases:Object.keys(window.nookFrames),result:document.querySelector("#nook-result").textContent,activity:document.querySelector("#portrait span").textContent}));
    throw new Error(JSON.stringify(status),{cause:error});
  });
  const seenNook=await nook.evaluate(()=>Object.keys(window.nookFrames));
  assert.ok(["heading","sniffing","settling"].every(word=>seenNook.some(value=>value.includes(word))));
  const sequence=await nook.evaluate(()=>Object.entries(window.nookFrames).filter(([s])=>s).map(([s,frame])=>[s,frame]));
  assert.equal(sequence.length,4);assert.ok(new Set(sequence.map(([,frame])=>frame)).size>=3);
  const nookSaved=await nook.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")).pets.find(p=>p.save.state.name==="Leo").save);
  assert.equal(nookSaved.state.body.surfaceId,"object:favorite-bed-fixture");
  assert.ok(nookSaved.memories.some(e=>e.note==="Settled in the favorite nook"));
  assert.equal(nookSaved.state.nookPhase,undefined);
  await nook.reload();await check(nook,"#pet-title","Leo");
  await nook.locator("#favorite-nook summary").tap();
  assert.equal(await nook.locator("#nook-result").textContent(),"");
  const blockedNook=await favoriteNookFixture(true);
  await blockedNook.locator("#visit-nook").tap();
  await check(blockedNook,"#nook-result","blocked or out of reach");
  assert.equal(await blockedNook.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")).pets.find(p=>p.save.state.name==="Leo").save.memories.some(e=>e.note==="Settled in the favorite nook")),false);
  assert.deepEqual(errors,[]);
  for(const width of [360,1120]){
    const view=await favoriteNookFixture(false,width);
    const act=l=>width===360?l.press("Enter"):l.tap();
    await act(view.locator("#visit-nook"));
    await check(view,"#nook-result","heading to the favorite nook");
    await act(view.locator('#care [data-care="call"]'));
    await check(view,"#notice","busy right now");
    await check(view,"#nook-result","heading to the favorite nook");
    await act(view.locator('#care [data-care="water"]'));
    await check(view,"#nook-result","trip to the favorite nook stopped");
    await check(view,"#notice","Fresh water for Leo");
    const saved=await view.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")).pets[0].save);
    assert.equal(saved.state.dailyMoment.kind,"water");
    assert.ok(!saved.memories.some(e=>e.note==="Settled in the favorite nook"));
    await view.close();
  }
  console.log("Recovery Chromium: 360px keyboard nook visits show approach/sniff/settle/rest with distinct reduced-motion frames; touch occupied nook honestly declines and restore does not replay.");
  await nook.close();await blockedNook.close();
  for(const [width,height,dpr] of [[320,600,1],[360,640,1],[440,800,1.25],[1120,760,1.5]]){
    const view=await browser.newPage({viewport:{width,height},deviceScaleFactor:dpr,hasTouch:width<450,reducedMotion:"reduce"});
    view.on("pageerror",e=>errors.push(e.message));
    await view.addInitScript(()=>{
      const NativeObserver=ResizeObserver;
      let holdingCreator=true;
      let recentCreator=null;
      window.releaseCreatorResize=()=>{
        holdingCreator=false;
        recentCreator?.();
      };
      window.ResizeObserver=class extends NativeObserver{
        constructor(callback){
          super((entries,observer)=>{
            if(holdingCreator&&entries.some(entry=>entry.target.id==="creator-preview"))
              recentCreator=()=>callback(entries,observer);
            else callback(entries,observer);
          });
        }
      };
    });
    await view.goto(rootUrl);await check(view,"#pet-title","Leo");
    if(await view.locator("#onboarding-room").isVisible())await view.keyboard.press("Escape");
    const careFits=await view.evaluate(()=>[...document.querySelectorAll("#care button")].every(button=>{
      const r=button.getBoundingClientRect();
      return r.x>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&r.width>=38;
    }));
    assert.ok(careFits,width+"px Room Care fits on-screen");
    const openEditor=async()=>{
      await view.locator("#edit-pet").focus();await view.keyboard.press("Enter");
      await check(view,"#creator-preview-caption","Leo");
    };
    await openEditor();
    const control=await view.evaluate(()=>{
      const pane=document.querySelector("#window-content"),cv=document.querySelector("#creator-preview");
      const r=cv.getBoundingClientRect();
      return {horizontal:pane.scrollWidth-pane.clientWidth,backing:[Math.abs(r.width*devicePixelRatio-cv.width),Math.abs(r.height*devicePixelRatio-cv.height)],stage:r.height,canvas:[cv.width,cv.height],css:[r.width,r.height],at:Math.round(performance.now())};
    });
    assert.equal(control.horizontal,0);
    assert.ok(Math.max(...control.backing)<.62,"initial editor paint independent of ResizeObserver: "+JSON.stringify({width,dpr,...control}));
    await view.evaluate(()=>window.releaseCreatorResize());
    if(width<=440)assert.ok(control.stage>=104);
    await view.locator("#creator-desktop-size").focus();await view.keyboard.press("Space");
    await view.waitForFunction(()=>/Actual room size|Scaled to fit/.test(document.querySelector("#creator-scale-caption").textContent)&&!document.querySelector("#creator-scale-caption").hidden);
    await view.locator("#creator-pose").selectOption("walk");
    const manual=view.locator("#creator-count");
    assert.match(await manual.textContent(),/^1/);
    await view.waitForTimeout(120);
    assert.match(await manual.textContent(),/^1/);
    assert.ok(await view.locator("#creator-playing").isDisabled());
    await view.locator("#creator-step").focus();await view.keyboard.press("Enter");
    assert.match(await manual.textContent(),/^2/);
    const measures=[];
    await view.locator("#settings-close").focus();
    for(let j=0;j<44;j++){
      await view.keyboard.press("Tab");
      const record=await view.evaluate(async()=>{
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r))));
        const focused=document.activeElement,pane=document.querySelector("#window-content"),footer=document.querySelector("#creator-actions"),card=document.querySelector("#creator-stage");
        if(!pane.contains(focused))return null;
        const r=focused.getBoundingClientRect(),p=pane.getBoundingClientRect(),f=footer.getBoundingClientRect(),c=card.getBoundingClientRect();
        const front=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        const underFooter=!footer.contains(focused)&&r.bottom>f.top+.8;
        const underPreview=getComputedStyle(card).position==="sticky"&&c.top<p.top+6&&
          !!(card.compareDocumentPosition(focused)&Node.DOCUMENT_POSITION_FOLLOWING)&&r.top<c.bottom-.8;
        return {id:focused.id||focused.textContent?.trim(),visible:r.left>=p.left-.8&&r.right<=p.right+.8&&
          r.top>=p.top-.8&&r.bottom<=p.bottom+.8&&!underFooter&&!underPreview&&
          !!front&&(front===focused||focused.contains(front)||front.contains(focused))};
      });
      if(!record)break;
      measures.push(record);
    }
    const targetIds=measures.map(x=>x.id);
    for(const id of ["creator-coat","creator-accent","creator-eye","creator-ears","creator-build","creator-tail","creator-charm","creator-create"])
      assert.ok(targetIds.includes(id),JSON.stringify({width,id,targetIds}));
    assert.deepEqual(measures.filter(x=>!x.visible),[],width+"px editor route");
    await view.locator("#personality summary").focus();await view.keyboard.press("Enter");
    await view.keyboard.press("Tab");
    await view.waitForFunction(()=>document.activeElement instanceof HTMLInputElement&&document.activeElement.type==="range");
    assert.equal(await view.evaluate(()=>getComputedStyle(document.activeElement).outlineColor),"rgb(84, 48, 82)");
    if(width===360){
      const original=await view.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")).pets[0].appearance.coat);
      await view.getByRole("button",{name:"Moon Tuxedo",exact:true}).tap();
      await view.locator("#creator-cancel").tap();
      assert.equal(await view.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")).pets[0].appearance.coat),original);
      await openEditor();
      await view.getByRole("button",{name:"Moon Tuxedo",exact:true}).tap();
      await view.locator("#creator-create").focus();await view.keyboard.press("Enter");
      assert.notEqual(await view.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")).pets[0].appearance.coat),original);
      await view.locator("#undo-pet-edit").focus();await view.keyboard.press("Enter");
      assert.equal(await view.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")).pets[0].appearance.coat),original);
    }
    await view.close();
  }
  assert.deepEqual(errors,[]);
  console.log("Recovery Chromium: actual-size Room/editor at 320/360/440/1120px has no clipped tab targets, correct physical canvas backing, reduced-motion steps, and safe touch edit/cancel/keyboard save/Undo.");
  const smallFresh=[];
  for(const width of [320,360,440]){
    const room=await browser.newPage({viewport:{width,height:620},hasTouch:width!==320,reducedMotion:"reduce"});
    room.on("pageerror",e=>errors.push(e.message));
    await room.goto(rootUrl);await check(room,"#pet-title","Leo");
    await room.locator("#onboarding-room").waitFor();
    const initial=await room.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")));
    smallFresh.push(initial);
    const objects=initial.objects,petCenters=initial.pets.map(p=>p.save.state.body.position.x);
    assert.deepEqual(objects.map(o=>o.kind).sort(),["ball","bed"]);
    assert.equal(initial.pets.filter(p=>p.save.state.name==="Leo").length,1);
    const ball=objects.find(o=>o.kind==="ball");
    assert.equal(ball.ownerPetId,undefined);
    const bounds=objects.map(o=>({x:o.position.x,half:o.kind==="bed"?32:14})).concat(petCenters.map(x=>({x,half:26}))).sort((a,b)=>a.x-b.x);
    assert.ok(bounds.every((o,i)=>o.x-o.half>=8&&o.x+o.half<=width-8&&(!i||o.x-o.half>=bounds[i-1].x+bounds[i-1].half+2)));
    assert.ok(objects.every(o=>o.position.y===initial.pets[0].save.state.body.position.y));
    if(width===320){
      await room.locator("#onboarding-accept").focus();await room.keyboard.press("Enter");
    }else await room.locator("#onboarding-accept").tap();
    const play=room.locator("#care [data-care=play]");
    await room.waitForFunction(()=>document.activeElement===document.querySelector("#care [data-care=play]"));
    if(width===320)await room.keyboard.press("Enter");else await play.tap();
    await check(room,"#notice","heading to the yarn");
    await check(room,"#notice","tapped the yarn");
    const after=await room.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")));
    assert.deepEqual(after.objects.map(o=>o.id).sort(),initial.objects.map(o=>o.id).sort());
    await room.reload();await check(room,"#pet-title","Leo");
    await room.waitForFunction(()=>document.querySelector("#pet-canvas").dataset.drawn==="1");
    const reloaded=await room.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")));
    assert.deepEqual(reloaded.objects.map(o=>o.id).sort(),initial.objects.map(o=>o.id).sort());
    await room.locator("#settings-open").click();
    const backupOptions=room.getByText("Backups & restore",{exact:true});
    if(!await backupOptions.evaluate(e=>e.parentElement.open))await backupOptions.click();
    room.once("dialog",d=>d.accept());
    await room.locator("#reset-state").click();
    await room.waitForFunction(oldId=>{
      const world=JSON.parse(localStorage.getItem("petos:state:v1"));
      return world?.pets.some(p=>p.save.state.name==="Leo"&&p.save.state.id!==oldId);
    },initial.pets[0].save.state.id);
    const reset=await room.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")));
    assert.deepEqual(reset.objects.map(o=>o.kind).sort(),["ball","bed"]);
    assert.equal(reset.pets.filter(p=>p.save.state.name==="Leo").length,1);
    await room.close();
  }
  const deliberatelyEmpty=await browser.newPage({viewport:{width:360,height:620},hasTouch:true,reducedMotion:"reduce"});
  await deliberatelyEmpty.addInitScript(world=>{
    if(localStorage.getItem("petos:state:v1"))return;
    world.objects=[];world.settings.welcomeSeen=true;
    localStorage.setItem("petos:state:v1",JSON.stringify(world));
  },smallFresh[1]);
  await deliberatelyEmpty.goto(rootUrl);await check(deliberatelyEmpty,"#pet-title","Leo");
  await deliberatelyEmpty.waitForFunction(()=>document.querySelector("#pet-canvas").dataset.drawn==="1");
  const empty=await deliberatelyEmpty.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")));
  assert.equal(empty.objects.length,0);
  await deliberatelyEmpty.locator("#care [data-care=play]").tap();
  await check(deliberatelyEmpty,"#notice","No free yarn");
  assert.equal(await deliberatelyEmpty.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")).objects.length),0);
  assert.deepEqual(errors,[]);
  console.log("Recovery Chromium: new and reset 320/360/440px rooms have collision-free starter lanes; Welcome focuses Play and contact succeeds; deliberately empty restored rooms stay empty.");
  const adopted=await browser.newPage({viewport:{width:360,height:620},hasTouch:true,reducedMotion:"reduce"});
  adopted.on("pageerror",e=>errors.push(e.message));
  await adopted.goto(rootUrl);await adopted.locator("#onboarding-room").waitFor();
  await adopted.keyboard.press("Escape");
  await adopted.getByRole("button",{name:"Manage pets"}).tap();
  await adopted.locator("#pet-name").fill("Miso");await adopted.locator("#add-pet").focus();
  await adopted.keyboard.press("Enter");
  await check(adopted,"#pet-title","Miso");
  await check(adopted,"#room-moment-label","Miso just moved in");
  assert.equal(await adopted.evaluate(()=>document.activeElement.id),"room-moment-action");
  const beforeHello=await adopted.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")));
  const miso=beforeHello.pets.find(p=>p.save.state.name==="Miso");
  assert.equal(miso.save.state.dailyMoment?.kind,undefined);
  await adopted.keyboard.press("Enter");await check(adopted,"#room-moment-label","You said hello to Miso");
  const afterHello=await adopted.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")));
  assert.equal(afterHello.pets.find(p=>p.save.state.name==="Miso").save.state.dailyMoment.kind,"hello");
  assert.deepEqual(afterHello.objects,beforeHello.objects);
  await adopted.close();
  const noYarn=await browser.newPage({viewport:{width:360,height:620},hasTouch:true,reducedMotion:"reduce"});
  noYarn.on("pageerror",e=>errors.push(e.message));
  await noYarn.addInitScript(state=>{
    if(localStorage.getItem("petos:state:v1"))return;
    const record=state.pets.find(p=>p.save.state.name==="Miso"),pet=record.save.state;
    Object.assign(pet.drives,{play:.91,hunger:.2,thirst:.2,fatigue:.2});
    pet.personality.playfulness=.95;pet.behavior="sit";pet.adoptedAtMs=Date.now()-86_400_000;delete pet.dailyMoment;
    Object.assign(pet.body,{position:{x:90,y:558},velocity:{x:0,y:0},held:false,grounded:true,surfaceId:"taskbar:room"});
    state.pets=[record];state.settings.welcomeSeen=true;state.objects=[];
    localStorage.setItem("petos:state:v1",JSON.stringify(state));
  },beforeHello);
  await noYarn.goto(rootUrl);await check(noYarn,"#pet-title","Miso");
  await check(noYarn,"#room-moment-label","No free yarn within Miso’s reach");
  const cue=noYarn.locator("#room-moment-action");
  assert.equal(await cue.textContent(),"Open Habitat");
  await cue.tap();
  assert.equal(await noYarn.evaluate(()=>document.activeElement.dataset.furniture),"ball");
  assert.equal(await noYarn.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")).objects.length),0);
  await noYarn.locator("#furniture-palette [data-furniture=ball]").tap();
  await noYarn.locator("#pet-canvas").tap({position:{x:175,y:558}});
  await check(noYarn,"#notice","Ball placed");
  await noYarn.locator('#shortcuts [data-open="pets"]').tap();
  await check(noYarn,"#room-moment-label","There’s free yarn nearby");
  assert.equal(await cue.textContent(),"Roll the yarn");
  await cue.tap();await check(noYarn,"#notice","Miso tapped the yarn");
  const finalMiso=await noYarn.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")));
  assert.equal(finalMiso.objects.length,1);
  assert.equal(finalMiso.pets[0].save.state.dailyMoment.kind,"play");
  await noYarn.close();
  assert.deepEqual(errors,[]);
  console.log("Recovery Chromium: adopting Miso focuses first hello without mutating care; empty-room guidance opens Habitat without placing anything, then explicit touch placement enables real contact.");
  const focusRoom=await browser.newPage({viewport:{width:360,height:620},hasTouch:true,reducedMotion:"reduce"});
  focusRoom.on("pageerror",e=>errors.push(e.message));
  await focusRoom.addInitScript(()=>{
    window.photoCopies=0;
    const fill=CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect=function(...args){
      if(this.canvas.id==="photo-live")window.photoCopies++;
      return fill.apply(this,args);
    };
  });
  await focusRoom.goto(rootUrl);await check(focusRoom,"#pet-title","Leo");
  if(await focusRoom.locator("#onboarding-room").isVisible())await focusRoom.keyboard.press("Escape");
  await focusRoom.locator("#next").focus();await focusRoom.keyboard.press("Enter");
  await check(focusRoom,"#pet-title","Sora");
  const savedChoice=()=>focusRoom.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")).settings.selectedPetId);
  const soraId=await savedChoice();
  await focusRoom.reload();await check(focusRoom,"#pet-title","Sora");
  const frameSubject=focusRoom.locator("#photo-subject");
  const selectedFrame=async()=>frameSubject.locator("option:checked").textContent();
  const reopenPhotos=async()=>{
    await open(focusRoom,4);
    await focusRoom.waitForFunction(()=>document.querySelector("#settings-panel").dataset.page==="photos"&&
      !document.querySelector("#gallery-snap").disabled);
  };
  await reopenPhotos();
  assert.equal(await selectedFrame(),"Care selection · Sora");
  assert.equal(await savedChoice(),soraId);

  // Hold the album lock, switch to a different subject explicitly, then
  // release it. No stale image may be written under the newer selection.
  await focusRoom.evaluate(()=>{
    void navigator.locks.request("petos:gallery:v1",()=>new Promise(resolve=>{window.releasePhotoScopeFixture=resolve;}));
  });
  await focusRoom.waitForFunction(()=>typeof window.releasePhotoScopeFixture==="function");
  await focusRoom.locator("#gallery-snap").focus();await focusRoom.keyboard.press("Enter");
  await frameSubject.tap();await frameSubject.selectOption({label:"Follow Pepper"});
  await focusRoom.evaluate(()=>window.releasePhotoScopeFixture());
  await check(focusRoom,"#photo-status","Nothing was overwritten");
  assert.equal(await focusRoom.evaluate(()=>localStorage.getItem("petos:gallery:v1")),null);
  assert.equal(await savedChoice(),soraId);

  await open(focusRoom,1);await check(focusRoom,"#pet-title","Sora");
  await focusRoom.locator("#prev").tap();await check(focusRoom,"#pet-title","Leo");
  await reopenPhotos();assert.equal(await selectedFrame(),"Follow Pepper");
  await frameSubject.focus();await focusRoom.keyboard.press("End");
  assert.equal(await selectedFrame(),"Care selection · Leo");
  await open(focusRoom,1);await focusRoom.locator("#next").focus();await focusRoom.keyboard.press("Enter");
  await check(focusRoom,"#pet-title","Sora");
  await reopenPhotos();
  assert.equal(await selectedFrame(),"Care selection · Sora");
  await frameSubject.selectOption({label:"Whole habitat"});
  await open(focusRoom,1);await focusRoom.locator("#prev").tap();await check(focusRoom,"#pet-title","Leo");
  await reopenPhotos();assert.equal(await selectedFrame(),"Whole habitat");
  await focusRoom.reload();await check(focusRoom,"#pet-title","Leo");
  await reopenPhotos();assert.equal(await selectedFrame(),"Care selection · Leo");
  assert.equal(await focusRoom.evaluate(()=>localStorage.getItem("petos:gallery:v1")),null);
  await focusRoom.locator("#pause").tap();
  await focusRoom.waitForFunction(()=>document.querySelector("#pause").getAttribute("aria-label")==="Resume pets");
  await focusRoom.waitForTimeout(280);
  const pausedCopies=await focusRoom.evaluate(()=>window.photoCopies);
  await focusRoom.waitForTimeout(700);
  assert.equal(await focusRoom.evaluate(()=>window.photoCopies),pausedCopies,"paused canvas must not recopy unchanged live view");
  const oldPixels=await focusRoom.locator("#photo-live").evaluate(canvas=>canvas.toDataURL());
  await frameSubject.tap();await frameSubject.selectOption({label:"Follow Pepper"});
  await focusRoom.waitForFunction(count=>window.photoCopies>count,pausedCopies);
  const refocused=await focusRoom.evaluate(()=>window.photoCopies);
  assert.notEqual(await focusRoom.locator("#photo-live").evaluate(canvas=>canvas.toDataURL()),oldPixels);
  await focusRoom.waitForTimeout(500);
  assert.equal(await focusRoom.evaluate(()=>window.photoCopies),refocused,"one manual reframe should not restart a paused loop");
  await focusRoom.locator("#gallery-snap").focus();await focusRoom.keyboard.press("Enter");
  await check(focusRoom,"#photo-status","Snapshot saved on this device");
  assert.equal(await focusRoom.evaluate(()=>JSON.parse(localStorage.getItem("petos:gallery:v1")).photos.length),1);
  await focusRoom.locator("#pause").tap();
  await focusRoom.waitForFunction(count=>window.photoCopies>count,refocused);
  console.log("Recovery Chromium: paused Photos does not re-copy unchanged pixels; manual reframe still changes the preview, keyboard shutter works, and Resume restores live updates.");
  await focusRoom.close();
  assert.deepEqual(errors,[]);
  console.log("Recovery Chromium: saved Sora resumes as the default Photo subject, explicit Pepper/Whole habitat remain pinned per visit, and a changed subject while save waits writes no snapshot.");
  for(const [width,height,motion] of [[320,560,"no-preference"],[320,560,"reduce"],[1120,680,"no-preference"],[1120,680,"reduce"]]){
    const room=await browser.newPage({viewport:{width,height},hasTouch:true,reducedMotion:motion});
    room.on("pageerror",e=>errors.push(e.message));
    await room.goto(rootUrl);await room.locator("#onboarding-room").waitFor();
    await room.keyboard.press("Escape");
    await open(room,1);await check(room,"#pet-title","Leo");
    if(width===320){
      await room.locator("#next").focus();await room.keyboard.press("Enter");
    }else await room.getByRole("button",{name:"Show Sora"}).tap();
    await check(room,"#pet-title","Sora");
    await room.locator("#pause").tap();
    await room.waitForFunction(()=>document.querySelector("#pause").getAttribute("aria-label")==="Resume pets"&&document.querySelector("#pet-canvas").dataset.drawn);
    const find=room.getByRole("button",{name:"Find Sora in room"});
    const before=await room.evaluate(()=>localStorage.getItem("petos:state:v1"));
    const savedSora=JSON.parse(before).pets.find(p=>p.save.state.name==="Sora").save.state;
    if(width===320){await find.focus();await room.keyboard.press("Enter");}
    else await find.tap();
    await check(room,"#room-locate-status","Sora is marked in this room");
    assert.ok(!await room.locator("#settings-panel").isVisible());
    assert.ok(await room.locator("#room-locate-pin").isVisible());
    assert.equal(await room.evaluate(()=>document.activeElement.id),"room-locate-back");
    const point=await room.locator("#room-locate-pin").evaluate(el=>[parseInt(el.style.left),parseInt(el.style.top)]);
    assert.deepEqual(point,[Math.floor(savedSora.body.position.x),Math.floor(savedSora.body.position.y)]);
    assert.equal(await room.evaluate(()=>localStorage.getItem("petos:state:v1")),before);
    if(width===320)await room.keyboard.press("Escape");
    else await room.locator("#room-locate-back").tap();
    await check(room,"#pet-title","Sora");
    assert.ok(!await room.locator("#room-locate-pin").isVisible());
    assert.equal(await room.evaluate(()=>document.activeElement.id),"locate-pet");
    await room.evaluate(()=>{
      Object.defineProperty(document,"hidden",{configurable:true,value:true});
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await room.keyboard.press("Enter");
    await check(room,"#notice","Sora isn’t visible in this room view");
    assert.ok(await room.locator("#settings-panel").isVisible());
    assert.ok(!await room.locator("#room-locate-pin").isVisible());
    await room.close();
  }
  for(const [width,height,touch] of [[320,560,false],[1120,760,true]]){
    const editor=await browser.newPage({viewport:{width,height},hasTouch:touch,reducedMotion:"reduce"});
    editor.on("pageerror",e=>errors.push(e.message));
    await editor.goto(rootUrl);await check(editor,"#pet-title","Leo");
    if(await editor.locator("#onboarding-room").isVisible())await editor.keyboard.press("Escape");
    await open(editor,1);
    const act=async l=>touch?l.tap():l.press("Enter");
    await act(width===320?editor.locator("#next"):editor.getByRole("button",{name:"Show Sora"}));
    await check(editor,"#pet-title","Sora");
    await act(editor.locator("#pause"));
    const raw=()=>editor.evaluate(()=>localStorage.getItem("petos:state:v1"));
    const before=await raw();
    const sora=JSON.parse(before).pets.find(p=>p.save.state.name==="Sora");
    await act(editor.locator("#edit-pet"));
    await check(editor,"#creator-coat-caption","Original coat · Colorpoint");
    const colors=()=>Promise.all(["coat","accent","eye","markings"].map(k=>editor.locator("#creator-"+k).inputValue()));
    const original=await colors();
    const paint=()=>editor.locator("#creator-preview").evaluate(c=>c.getContext("2d")
      .getImageData(0,0,c.width,c.height).data.reduce((h,v)=>Math.imul(h^v,16777619),2166136261)>>>0);
    const fit=await paint(),size=editor.locator("#creator-desktop-size");
    if(touch)await size.tap();else await size.press("Space");
    await check(editor,"#creator-scale-caption","Actual room size");
    const native=await paint();
    assert.notEqual(native,fit);
    const restore=editor.getByRole("button",{name:"Restore original coat"});
    assert.equal(await restore.getAttribute("aria-disabled"),"true");
    await act(editor.getByRole("button",{name:"Midnight",exact:true}));
    await check(editor,"#creator-coat-caption","Midnight");assert.notEqual(await paint(),native);
    await act(editor.getByRole("button",{name:"Playful",exact:true}));
    await editor.locator("#creator-name").fill("Draft name");
    await editor.locator("#creator-ears").selectOption("folded");
    assert.equal(await restore.getAttribute("aria-disabled"),"false");
    await act(restore);
    await check(editor,"#creator-original-coat-status","Other edits are unchanged");
    assert.equal(await restore.getAttribute("aria-disabled"),"true");
    if(!touch)assert.equal(await editor.evaluate(()=>document.activeElement.id),"creator-original-coat");
    assert.equal(await editor.locator("#creator-name").inputValue(),"Draft name");
    assert.equal(await editor.getByRole("button",{name:"Playful",exact:true}).getAttribute("aria-pressed"),"true");
    assert.equal(await editor.locator("#creator-ears").inputValue(),"folded");
    assert.deepEqual(await colors(),original);
    await editor.locator("#creator-ears").selectOption("upright");
    assert.equal(await paint(),native);
    assert.equal(await raw(),before);
    await act(editor.locator("#creator-cancel"));
    assert.equal(await raw(),before);
    await act(editor.locator("#edit-pet"));
    await act(editor.getByRole("button",{name:"Midnight",exact:true}));
    await act(restore);
    await editor.locator("#creator-name").fill("Sora restored");
    await act(editor.locator("#creator-create"));
    await check(editor,"#pet-title","Sora restored");
    const after=JSON.parse(await raw()).pets.find(p=>p.save.state.id===sora.save.state.id);
    assert.deepEqual(after.appearance,sora.appearance);
    assert.deepEqual(after.save.state.personality,sora.save.state.personality);
    await editor.reload();
    await check(editor,"#pet-title","Sora restored");
    await editor.close();
  }
  console.log("Recovery Chromium: at 320px/desktop the original coat restores exact starter pixels by keyboard or touch, keeps other drafts, and persists original appearance only on explicit Save.");
  const fixtures=[
   ["America/Port_of_Spain",[["2026-12-18T01:59:00Z",false],["2026-12-18T02:00:00Z",true],["2026-12-18T04:00:00Z",true],["2026-12-18T12:00:00Z",false]]],
   ["America/New_York",[["2027-03-14T06:59:00Z",true],["2027-03-14T07:00:00Z",true],["2027-03-14T12:00:00Z",false],["2027-11-07T05:59:00Z",true],["2027-11-07T06:00:00Z",true],["2027-11-07T13:00:00Z",false]]],
  ];
  for(const [timezoneId,instants] of fixtures){
    const p=await browser.newPage({viewport:{width:320,height:600},timezoneId,hasTouch:true,reducedMotion:"reduce"});
    p.on("pageerror",e=>errors.push(e.message));
    await p.clock.install({time:new Date(instants[0][0])});
    await p.goto(rootUrl);
    await p.locator("#pet-title").waitFor();
    if(await p.locator("#onboarding-room").isVisible())await p.keyboard.press("Escape");
    await p.getByRole("button",{name:"Settings",exact:true}).click();
    const quiet=p.locator("#quiet-hours-toggle");
    if(!await quiet.isChecked())await quiet.press("Space");
    for(const [instant,active] of instants){
      await p.clock.setSystemTime(new Date(instant));
      const label=active?"Mute sounds manually (quiet hours are active)":"Mute sounds";
      await p.waitForFunction(expected=>document.querySelector("#mute")?.getAttribute("aria-label")===expected,label);
      await check(p,"#sound-status",active?"Quiet hours active now":"Quiet hours scheduled");
    }
    await p.locator("#mute").tap();
    const night=instants.find(v=>v[1]),morning=instants.at(-1);
    await p.clock.setSystemTime(new Date(night[0]));
    await check(p,"#sound-status","Muted manually. Quiet hours active now.");
    await p.clock.setSystemTime(new Date(morning[0]));
    await check(p,"#sound-status","Muted manually. Quiet hours scheduled.");
    await p.clock.setSystemTime(new Date(night[0]));
    await check(p,"#sound-status","Muted manually. Quiet hours active now.");
    await p.locator("#mute").tap();
    assert.match(await p.locator("#sound-status").textContent(),/Quiet hours active now/);
    await quiet.tap();
    assert.match(await p.locator("#sound-status").textContent(),/Quiet hours off/);
    await p.close();
  }

  const purr=await browser.newPage({viewport:{width:360,height:620},timezoneId:"America/Port_of_Spain",reducedMotion:"reduce"});
  await purr.clock.install({time:new Date("2026-12-18T01:58:00Z")});
  await purr.addInitScript(()=>{
    window.purrs=0;
    const values=new WeakMap(),set=AudioParam.prototype.setValueAtTime;
    AudioParam.prototype.setValueAtTime=function(value,...args){values.set(this,value);return set.call(this,value,...args);};
    const start=OscillatorNode.prototype.start;
    OscillatorNode.prototype.start=function(...args){
      if(this.type==="triangle"&&values.get(this.frequency)>=50&&values.get(this.frequency)<=54)window.purrs++;
      return start.apply(this,args);
    };
    const raf=window.requestAnimationFrame;
    window.requestAnimationFrame=function(fn){return window.freezeRoom&&fn.name==="frame"?0:raf.call(this,fn);};
  });
  purr.on("pageerror",e=>errors.push(e.message));
  await purr.goto(rootUrl);
  await purr.locator("#pet-title").waitFor();
  if(await purr.locator("#onboarding-room").isVisible())await purr.keyboard.press("Escape");
  await purr.getByRole("button",{name:"Settings",exact:true}).click();
  for(const selector of ["#quiet-hours-toggle","#sound-toggle"]){
    const button=purr.locator(selector);if(!await button.isChecked())await button.press("Space");
  }
  await purr.locator("#settings-close").click();
  await purr.locator("#start").press("ArrowDown");await purr.keyboard.press("Enter");
  await purr.clock.fastForward(20_000);
  await purr.evaluate(()=>window.freezeRoom=true);
  await purr.waitForTimeout(100);
  await purr.clock.setSystemTime(new Date("2026-12-18T02:00:00Z"));
  await purr.locator('[data-care="brush"]').press("Enter");
  const atBoundary=await purr.evaluate(()=>window.purrs);
  assert.equal(atBoundary,0);
  await purr.clock.setSystemTime(new Date("2026-12-18T12:00:00Z"));
  await purr.clock.fastForward(19_000);
  await purr.locator('[data-care="brush"]').press("Enter");
  assert.equal(await purr.evaluate(()=>window.purrs),atBoundary+1);
  await purr.close();
  console.log("Recovery Chromium: local-clock Quiet Hours cross midnight and both DST shifts; manual mute is independent, and held-paint 10 pm blocks an actual purr until 8 am.");
  for(const [width,height,motion,touch] of [[320,620,"reduce",false],[1120,760,"no-preference",true]]){
    const p=await browser.newPage({viewport:{width,height},reducedMotion:motion,hasTouch:touch});
    p.on("pageerror",e=>errors.push(e.message));
    await p.addInitScript(({base,width,height,motion})=>{
      const world=structuredClone(base),leo=world.pets.find(p=>p.save.state.name==="Leo");
      const floor=height-62;
      world.settings={...world.settings,welcomeSeen:true,enabled:true,sound:false,reducedMotion:motion==="reduce",selectedPetId:leo.save.state.id};
      world.viewport={width,height};world.pets=[leo];
      leo.save.state.behavior="sit";leo.save.state.behaviorSinceMs=Date.now();leo.save.state.lastInteractionMs=Date.now();
      leo.save.state.body={...leo.save.state.body,grounded:true,held:false,surfaceId:"taskbar:room",position:{x:52,y:floor},velocity:{x:0,y:0}};
      leo.save.state.dailyMoment={day:[new Date().getFullYear(),String(new Date().getMonth()+1).padStart(2,"0"),String(new Date().getDate()).padStart(2,"0")].join("-"),kind:"hello"};
      Object.assign(leo.save.state.drives,{hunger:.05,thirst:.05,fatigue:.05,play:.24});
      world.objects=[{id:"fixture-yarn",kind:"ball",radius:11,position:{x:265,y:floor}}];
      if(!localStorage.getItem("petos:state:v1"))localStorage.setItem("petos:state:v1",JSON.stringify(world));
    },{base:old,width,height,motion});
    const use=locator=>touch?locator.tap():locator.press("Enter");
    const play=p.locator('[data-care="play"]').first();
    const wait=(selector,text)=>p.waitForFunction(([s,t])=>document.querySelector(s)?.textContent.includes(t),[selector,text]);
    const savedPlay=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")).pets[0].save.state.dailyMoment?.kind);
    await p.goto(rootUrl);await wait("#room-moment-label","You said hello to Leo");
    await use(play);
    await wait("#notice","heading to the yarn");
    await wait("#room-moment-label","heading to the yarn");
    await use(p.locator("#pause"));
    await wait("#room-moment-label","Play stopped when you paused");
    await wait("#notice","Play stopped when you paused");
    assert.equal(await savedPlay(),"hello");
    await use(p.locator("#edit-pet"));
    await p.locator("#creator-stage").waitFor();
    await use(p.locator("#creator-cancel"));
    await use(p.locator('#shortcuts [data-open="habitat"]'));
    await p.locator("#furniture-palette").waitFor();
    await use(p.locator('#shortcuts [data-open="pets"]'));
    await p.locator("#room-moment-label").waitFor();
    await use(p.locator("#pause"));
    await wait("#room-moment-label","Play stopped when you paused");
    await wait("#room-moment-action","Try play again");
    assert.ok(await p.locator("#notice").isHidden());
    assert.equal(await savedPlay(),"hello");
    await use(p.locator("#room-moment-action"));
    await wait("#notice","tapped the yarn!");
    await wait("#room-moment-label","You played with Leo today");
    assert.equal(await savedPlay(),"play");
    await p.reload();
    await wait("#room-moment-label","You played with Leo today");
    assert.notEqual(await p.locator("#room-moment-action").textContent(),"Try play again");
    await p.close();
  }
  console.log("Recovery Chromium: at 320px and desktop, Care Play shows approach, cancels on pause, survives Studio/Habitat navigation as a retry prompt, and only records a real yarn tap.");
  for(const [touch,motion] of [[false,"reduce"],[true,"no-preference"]]){
    const p=await browser.newPage({viewport:{width:320,height:620},hasTouch:touch,reducedMotion:motion});
    p.on("pageerror",e=>errors.push(e.message));
    await p.addInitScript(()=>{
      const c=document.createElement("canvas");c.width=10;c.height=10;
      const ctx=c.getContext("2d");ctx.fillStyle="#e6a567";ctx.fillRect(0,0,10,10);
      localStorage.setItem("petos:gallery:v1",JSON.stringify({version:2,lineage:"ax-fixture",revision:1,photos:[{id:"ax-fixture:photo",src:c.toDataURL("image/jpeg") }]}));
    });
    await p.goto(rootUrl);await p.locator("#pet-title").waitFor();
    if(await p.locator("#onboarding-room").isVisible())await p.keyboard.press("Escape");
    const use=locator=>touch?locator.tap():locator.press("Enter");
    await use(p.locator("#pause"));
    const world=()=>p.evaluate(()=>[localStorage.getItem("petos:state:v1"),localStorage.getItem("petos:gallery:v1")]);
    const before=await world();
    const cdp=await p.context().newCDPSession(p);
    await cdp.send("Accessibility.enable");
    const ax=async()=>{
      const {nodes}=await cdp.send("Accessibility.getFullAXTree");
      return nodes.filter(n=>!n.ignored).map(n=>[n.role?.value,n.name?.value,n.properties?.some(k=>k.name==="focused"&&k.value?.value===true)??false]);
    };
    assert.ok((await ax()).some(n=>n[0]==="heading"&&n[1]==="Leo"));
    await use(p.getByRole("button",{name:"Settings",exact:true}));
    assert.ok((await ax()).some(n=>n[0]==="heading"&&n[1]==="Settings"));
    if(touch){
      await p.locator("#start").tap();await p.locator('#start-menu [data-open="photos"]').tap();
    }else{
      await p.locator("#start").focus();for(let i=0;i<4;i++)await p.keyboard.press("ArrowDown");
      await p.keyboard.press("Enter");
    }
    await p.locator("#gallery-snap").waitFor();
    const liveTree=await ax();
    assert.ok(!liveTree.some(n=>n[0]==="image"&&n[1]==="View snapshot 1"));
    assert.ok(liveTree.some(n=>n[0]==="combobox"&&n[1]==="Frame subject"));
    assert.ok(!liveTree.some(n=>n[1]==="Live view"));
    await use(p.getByRole("button",{name:"View snapshot 1"}));
    const printTree=await ax();
    assert.ok(!printTree.some(n=>n[0]==="combobox"&&n[1]==="Frame subject"));
    assert.ok(printTree.some(n=>n[0]==="button"&&n[1]==="Live view"));
    await use(p.getByRole("button",{name:"Live view"}));
    const returned=await ax();
    assert.ok(returned.some(n=>n[0]==="combobox"&&n[1]==="Frame subject"&&n[2]));
    assert.ok(!returned.some(n=>n[0]==="button"&&n[1]==="Live view"));
    await p.keyboard.press("Tab");
    assert.equal(await p.evaluate(()=>document.activeElement.id),"gallery-snap");
    assert.deepEqual(await world(),before);
    await p.close();
  }
  console.log("Recovery Chromium AX: Room → Settings → Photos at 320px has one thumbnail action name; returning Live restores subject focus for keyboard and touch without writing files or saves.");
  for(const [width,touch,motion] of [[320,false,"reduce"],[1120,true,"no-preference"]]){
    const studio=await browser.newPage({viewport:{width,height:620},hasTouch:touch,reducedMotion:motion});
    studio.on("pageerror",e=>errors.push(e.message));
    const act=l=>touch?l.tap():l.press("Enter");
    await studio.goto(rootUrl);
    await studio.locator("#onboarding-room").waitFor();
    await act(studio.locator("#onboarding-accept"));
    await check(studio,"#pet-title","Leo");
    await act(studio.locator("#pause"));
    const raw=()=>studio.evaluate(()=>localStorage.getItem("petos:state:v1"));
    const before=await raw();
    await act(studio.locator("#edit-pet"));
    await check(studio,"#creator-draft-note","draft until you choose Save changes");
    await act(studio.getByRole("button",{name:"Midnight",exact:true}));
    await studio.locator("#creator-name").fill("Studio draft");
    await studio.keyboard.down("Enter");
    assert.equal(await studio.evaluate(()=>document.activeElement.id),"creator-create");
    await studio.keyboard.down("Enter");
    await studio.keyboard.up("Enter");
    assert.equal(await studio.locator("#settings-panel").getAttribute("data-page"),"create");
    assert.equal(await raw(),before);
    await act(studio.locator("#creator-cancel"));
    await check(studio,"#pet-title","Leo");
    assert.equal(await raw(),before);
    await act(studio.locator("#edit-pet"));
    await studio.locator("#creator-name").fill("Intentional name");
    await act(studio.locator("#creator-create"));
    await check(studio,"#pet-title","Intentional name");
    const changed=JSON.parse(await raw()).pets.find(p=>p.save.state.name==="Intentional name");
    const original=JSON.parse(before).pets.find(p=>p.save.state.name==="Leo");
    assert.deepEqual(changed.appearance,original.appearance);
    await studio.close();
  }
  console.log("Recovery Chromium: Studio name Enter/repeat only moves to the explicit action; Cancel keeps the saved pet, and Save still works by keyboard/touch.");
  for(const [width,touch,motion] of [[320,false,"reduce"],[1120,true,"no-preference"]]){
    const welcome=await browser.newPage({viewport:{width,height:620},hasTouch:touch,reducedMotion:motion});
    welcome.on("pageerror",e=>errors.push(e.message));
    const act=l=>touch?l.tap():l.press("Enter");
    await welcome.addInitScript(({old,width})=>{
      const w=structuredClone(old),sora=w.pets.find(p=>p.save.state.name==="Sora");
      w.pets=w.pets.filter(p=>p.save.state.name!=="Leo").reverse();
      w.settings={...w.settings,welcomeSeen:false,selectedPetId:sora.save.state.id,sound:false,enabled:false};
      w.viewport={width,height:620};
      if(!localStorage.getItem("petos:state:v1"))localStorage.setItem("petos:state:v1",JSON.stringify(w));
    },{old,width});
    await welcome.goto(rootUrl);
    await welcome.locator("#onboarding-room").waitFor();
    await check(welcome,"#onboarding-title","Meet Sora");
    await check(welcome,"#onboarding-description","paused");
    await check(welcome,"#onboarding-accept","Say hello to Sora");
    await check(welcome,".welcome-look span","Sora");
    await welcome.waitForFunction(()=>{
      const c=document.querySelector("#onboarding-preview"),d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
      for(let i=0;i<d.length;i+=4)if(d[i]===255&&d[i+1]===234&&d[i+2]===208&&d[i+3]===255)return true;
      return false;
    });
    const raw=()=>welcome.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")));
    const before=await raw();
    await act(welcome.locator("#onboarding-accept"));
    await check(welcome,"#pet-title","Sora");
    assert.equal(await welcome.evaluate(()=>document.activeElement.id),"start");
    const after=await raw();
    assert.deepEqual(after.pets.map(p=>p.save.state.name),["Pepper","Sora"]);
    assert.equal(after.settings.selectedPetId,before.settings.selectedPetId);
    assert.equal(after.settings.enabled,false);
    assert.equal(after.settings.welcomeSeen,true);
    assert.deepEqual(after.pets.map(p=>p.save.memories),before.pets.map(p=>p.save.memories));
    assert.deepEqual(after.pets.map(p=>p.save.state.dailyMoment),before.pets.map(p=>p.save.state.dailyMoment));
    await welcome.reload();await check(welcome,"#pet-title","Sora");
    assert.ok(await welcome.locator("#onboarding-room").isHidden());
    await act(welcome.locator("#settings-open"));
    await act(welcome.locator("#room-guide"));
    await check(welcome,"#onboarding-title","Life in the loft");
    await check(welcome,".welcome-look span","Sora");
    await act(welcome.locator("#onboarding-accept"));
    assert.equal(await welcome.evaluate(()=>document.activeElement.id),"room-guide");
    assert.equal((await raw()).settings.selectedPetId,before.settings.selectedPetId);
    await welcome.close();
  }
  console.log("Recovery Chromium: restored Welcome previews and greets saved Sora, not the absent Leo or first roster pet; no companion/care changes and Guide restores its opener.");
  {
    const stroke=await browser.newPage({viewport:{width:320,height:620},reducedMotion:"reduce",hasTouch:true});
    stroke.on("pageerror",e=>errors.push(e.message));
    await stroke.goto(rootUrl);
    const poses=await stroke.evaluate(async()=>{
      const {paintPixelCompanion}=await import("/src/app/renderer.js");
      const {Pet}=await import("/src/core/pet.js");
      const {STARTERS}=await import("/src/core/companions.js");
      const {calmDesktop}=await import("/src/core/world.js");
      const now=1_800_000_000_000,realNow=Date.now;
      const output=[];
      const draw=(state,appearance,age,reduced)=>{
        Date.now=()=>now+age;
        const canvas=document.createElement("canvas");canvas.width=64;canvas.height=48;
        const c=canvas.getContext("2d");paintPixelCompanion(c,state,{...appearance,scale:.5},{x:32,y:44},550,undefined,reduced);
        return c.getImageData(0,0,64,48).data;
      };
      const difference=(a,b)=>{
        let d=0;
        for(let i=0;i<a.length;i+=4)if([0,1,2,3].some(k=>a[i+k]!==b[i+k]))d++;
        return d;
      };
      try{
        for(const {name,appearance,personality} of STARTERS.slice(0,2)){
          const pet=new Pet({id:"qa-stroke",name,species:"cat",nowMs:now-60_000,x:32,y:44,personality}),s=pet.state;
          Object.assign(s,{behavior:"sit",lastInteractionMs:now-6000,adoptedAtMs:now-60_000});
          Object.assign(s.body,{grounded:true,surfaceId:"taskbar:fixture",velocity:{x:0,y:0},facing:1});
          Object.assign(s.affect,{valence:.62,arousal:.30,stress:.12});
          const neutral=structuredClone(s);
          pet.receivePetting(calmDesktop(now),.55);
          const p240=draw(s,appearance,240,false),p560=draw(s,appearance,560,false);
          const r240=draw(s,appearance,240,true),r560=draw(s,appearance,560,true),r940=draw(s,appearance,940,true);
          output.push({name,motion:difference(p240,draw(neutral,appearance,240,false)),reduced:difference(r240,draw(neutral,appearance,240,true)),
            hold:difference(r240,r560)+difference(r560,r940),expired:difference(draw(s,appearance,1250,true),draw(neutral,appearance,1250,true)),
            replay:difference(draw(Pet.fromSave(pet.save()).state,appearance,240,true),draw(neutral,appearance,240,true))});
        }
      }finally{Date.now=realNow;}
      return output;
    });
    assert.deepEqual(poses.map(p=>p.name),["Leo","Sora"]);
    for(const p of poses){assert.ok(p.motion>100&&p.reduced>100,p.name);assert.deepEqual([p.hold,p.expired,p.replay],[0,0,0]);}
    assert.notEqual(poses[0].reduced,poses[1].reduced);
    await stroke.close();
  }
  console.log("Recovery Chromium: actual 1× Room renderer pixels show distinct playful/patient stroke poses, a frozen reduced-motion hold, and no replay on restore.");
  for(const [touch,motion] of [[false,"reduce"],[true,"no-preference"]]){
    const p=await browser.newPage({viewport:{width:320,height:620},hasTouch:touch,reducedMotion:motion});
    p.on("pageerror",e=>errors.push(e.message));
    const act=l=>touch?l.tap():l.press("Enter");
    const check=(s,t)=>p.waitForFunction(([s,t])=>document.querySelector(s)?.textContent.includes(t),[s,t]);
    await p.goto(rootUrl);
    await p.locator("#onboarding-room").waitFor();
    await act(p.locator("#onboarding-accept"));
    await check("#pet-title","Leo");
    await act(p.locator("#pause"));
    const raw=()=>p.evaluate(()=>localStorage.getItem("petos:state:v1"));
    const appearance=()=>p.locator("#creator-preview").evaluate(c=>c.getContext("2d").getImageData(0,0,c.width,c.height).data.reduce((h,v)=>Math.imul(h^v,16777619),2166136261)>>>0);
    const pose=p.locator("#creator-pose");
    for(const name of ["Leo","Sora","Pepper"]){
      if(name!=="Leo")await act(p.locator("#next"));
      await check("#pet-title",name);
      const prior=await raw();
      await act(p.locator("#edit-pet"));
      await p.locator("#creator-stage").waitFor();
      await p.locator("#creator-desktop-size").check();
      await check("#creator-scale-caption","Actual room size");
      await pose.selectOption("sit");
      const playing=p.locator("#creator-playing");
      if(await playing.isEnabled()&&await playing.textContent()==="Pause")await act(playing);
      const idle=await appearance();
      await pose.selectOption("investigate");
      assert.notEqual(await appearance(),idle);
      await act(p.locator("#creator-try-temperament"));
      assert.equal(await pose.inputValue(),"temperament");
      assert.equal(await p.evaluate(()=>document.activeElement.id),"creator-pose");
      assert.ok(await playing.isDisabled());
      await check("#creator-count","Still sample");
      await check("#creator-temperament-note",name==="Leo"?"leans into a stroke":name==="Sora"?"softens their eyes":"new furniture");
      assert.notEqual(await appearance(),idle);
      const sample=await appearance();
      await p.waitForTimeout(180);
      assert.equal(await appearance(),sample);
      if(name==="Pepper"){
        const hasGlint=await p.locator("#creator-preview").evaluate(c=>{
          const d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
          for(let i=0;i<d.length;i+=4)if(d[i]===255&&d[i+1]===233&&d[i+2]===162&&d[i+3]===255)return true;
          return false;
        });
        assert.ok(hasGlint,"same glint as verified furniture arrival");
        await act(p.getByRole("button",{name:"Gentle",exact:true}));
        await check("#creator-temperament-note","softens their eyes");
        assert.notEqual(await appearance(),sample);
        await pose.selectOption("sit");
        assert.ok(await p.locator("#creator-temperament-note").isHidden());
        assert.equal(await playing.isDisabled(),motion==="reduce");
      }
      assert.equal(await raw(),prior);
      await act(p.locator("#creator-cancel"));
      await check("#pet-title",name);
      assert.equal(await raw(),prior);
    }
    await p.close();
  }
  console.log("Recovery Chromium: 320px Studio previews real personality cues for all three cats at actual size without a saved edit or a live action.");
  for(const touch of [false,true]){
    const recap=await browser.newPage({viewport:{width:320,height:620},hasTouch:touch,reducedMotion:touch?"no-preference":"reduce"});
    const act=l=>touch?l.tap():l.press("Enter");
    await recap.goto(rootUrl);
    await check(recap,"#pet-title","Leo");
    if(await recap.locator("#onboarding-room").isVisible())await recap.keyboard.press("Escape");
    const summary=recap.getByText("Today together",{exact:true});
    for(const id of ["favorite-nook","pet-greeting","room-recap"]){
      const header=recap.locator("#"+id+" summary");
      await header.focus();
      const target=await header.evaluate(e=>{
        const r=e.getBoundingClientRect();
        return {height:r.height,hit:e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),focused:document.activeElement===e};
      });
      assert.ok(target.height>=38&&target.hit&&target.focused,id+" disclosure must be a reachable narrow target");
    }
    await act(summary);
    await check(recap,"#room-recap-intro","No moments recorded for Leo");
    await act(recap.getByRole("button",{name:"Pet Leo",exact:true}));
    await check(recap,"#room-recap-list","head scratches");
    await act(recap.locator("#care [data-care=water]"));
    await check(recap,"#room-recap-list","You put out water");
    await act(recap.locator("#pause"));
    const raw=()=>recap.evaluate(()=>localStorage.getItem("petos:state:v1"));
    const before=await raw();
    await act(summary);await act(summary);
    assert.equal(await raw(),before);
    await act(recap.locator("#next"));
    await check(recap,"#room-recap-intro","No moments recorded for Sora");
    assert.ok(await recap.locator("#room-recap-list").isHidden());
    await act(recap.locator("#prev"));await check(recap,"#room-recap-list","head scratches");
    await recap.reload();await check(recap,"#pet-title","Leo");
    await act(summary);
    await check(recap,"#room-recap-list","You put out water");
    assert.equal(await recap.locator("#room-recap-list li").filter({hasText:"head scratches"}).count(),1);
    await recap.close();
  }
  console.log("Recovery Chromium: Today together shows actual petting and water offered, survives reload, isolates other pets, and never writes on viewing.");
  for(const [width,height,motion,touch] of [[320,620,"reduce",false],[1120,760,"no-preference",true]]){
    const p=await browser.newPage({viewport:{width,height},reducedMotion:motion,hasTouch:touch});
    p.on("pageerror",e=>errors.push(e.message));
    await p.addInitScript(({base,width,height,motion})=>{
      const world=structuredClone(base),leo=world.pets.find(p=>p.save.state.name==="Leo");
      const floor=height-62;
      world.settings={...world.settings,welcomeSeen:true,enabled:true,sound:false,reducedMotion:motion==="reduce",selectedPetId:leo.save.state.id};
      world.viewport={width,height};world.pets.forEach((p,i)=>{if(i){p.save.state.body.position={x:110+i*39,y:floor};p.save.state.drives.play=.05;}});
      leo.save.state.behavior="sit";leo.save.state.behaviorSinceMs=Date.now();leo.save.state.lastInteractionMs=Date.now();
      leo.save.state.body={...leo.save.state.body,grounded:true,held:false,surfaceId:"taskbar:room",position:{x:52,y:floor},velocity:{x:0,y:0}};
      leo.save.state.dailyMoment={day:[new Date().getFullYear(),String(new Date().getMonth()+1).padStart(2,"0"),String(new Date().getDate()).padStart(2,"0")].join("-"),kind:"hello"};
      Object.assign(leo.save.state.drives,{hunger:.05,thirst:.05,fatigue:.05,play:.24});
      world.objects=[{id:"fixture-yarn",kind:"ball",radius:11,position:{x:265,y:floor}}];
      if(!localStorage.getItem("petos:state:v1"))localStorage.setItem("petos:state:v1",JSON.stringify(world));
    },{base:old,width,height,motion});
    const use=locator=>touch?locator.tap():locator.press("Enter");
    const play=p.locator('[data-care="play"]').first();
    const wait=(selector,text)=>p.waitForFunction(([s,t])=>document.querySelector(s)?.textContent.includes(t),[selector,text]);
    const savedPlay=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")).pets[0].save.state.dailyMoment?.kind);
    await p.goto(rootUrl);await wait("#room-moment-label","You said hello to Leo");
    await use(play);
    await wait("#notice","heading to the yarn");
    await wait("#room-moment-label","heading to the yarn");
    await use(p.locator('#care [data-care="water"]'));
    await p.waitForTimeout(230);
    const notice=await p.locator("#notice").textContent();
    assert.match(notice,/Fresh water for Leo/);
    assert.equal(await savedPlay(),"water");
    assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem("petos:state:v1")).pets.length),3);
    await p.close();
  }
  {
    const artPage=await browser.newPage();
    await artPage.goto(rootUrl);
    const result=await artPage.evaluate(async()=>{
      const {paintPixelCompanion,buildPreviewState}=await import("/src/app/renderer.js");
      const {LEO}=await import("/src/core/companions.js");
      const p=buildPreviewState("cat","play");p.behavior="play_toy";
      const now=Date.now(),time=Date.now;
      const draw=(age,reduced,batted)=>{
        const canvas=document.createElement("canvas");canvas.width=64;canvas.height=48;
        const c=canvas.getContext("2d");
        if(batted)p.lastBatMs=now;else delete p.lastBatMs;
        Date.now=()=>now+age;
        paintPixelCompanion(c,p,{...LEO,scale:.5},{x:32,y:44},550,undefined,reduced);
        return [...c.getImageData(0,0,64,48).data].join(",");
      };
      try{
        const idle=draw(80,true,false),bat=draw(80,true,true);
        return {changed:idle!==bat,fixed:bat===draw(250,true,true),ends:idle===draw(400,true,true),normal:draw(80,false,true)!==draw(80,false,false)};
      }finally{Date.now=time;}
    });
    assert.deepEqual(result,{changed:true,fixed:true,ends:true,normal:true});
    const pixels=await artPage.evaluate(async()=>{
      const {paintPixelCompanion,buildPreviewState}=await import("/src/app/renderer.js");
      const {LEO}=await import("/src/core/companions.js");
      const p=buildPreviewState("cat","idle");
      const sample=(behavior,reduced)=>{
        const c=document.createElement("canvas").getContext("2d");
        c.canvas.width=64;c.canvas.height=48;
        p.behavior=behavior;
        return Array.from({length:16},(_,i)=>{
          c.clearRect(0,0,64,48);
          paintPixelCompanion(c,p,{...LEO,scale:.5},{x:32,y:44},100+i*75,undefined,reduced);
          return c.getImageData(0,0,64,48).data;
        });
      };
      const diff=(a,b)=>a.reduce((n,v,i)=>n+Number(i%4===3&&(v!==b[i]||v>0&&(a[i-3]!==b[i-3]||a[i-2]!==b[i-2]||a[i-1]!==b[i-1]))),0);
      const reduced=sample("investigate",true),normal=sample("investigate",false);
      return {fromMeal:diff(reduced[0],sample("eat",true)[0]),fromIdle:diff(reduced[0],sample("idle",true)[0]),
        stable:reduced.every(a=>diff(a,reduced[0])===0),animated:normal.some(a=>diff(a,normal[0])>=12)};
    });
    assert.ok(pixels.fromMeal>=24&&pixels.fromIdle>=24&&pixels.stable&&pixels.animated,JSON.stringify(pixels));
    console.log(`Recovery Chromium: Leo’s quiet investigation changes ${pixels.fromMeal} pixels from a meal and ${pixels.fromIdle} from idle at 1×, moves normally and holds in reduced motion.`);
    await artPage.close();
  }
  assert.deepEqual(errors,[]);
  console.log("Recovery Chromium: at 320px and desktop in both motion modes, the selected companion can be located without moving or saving them; unavailable Room views show no marker.");
} finally {
  await browser.close();await new Promise(r=>server.close(r));
}

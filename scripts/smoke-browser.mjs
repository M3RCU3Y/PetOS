// Optional Chromium UI test. Run npm run offline first and install Playwright separately.
const { chromium }=await import(process.env.PETOS_PLAYWRIGHT||'playwright');
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const dist=resolve(root,'dist'),out=process.env.PETOS_SCREENSHOTS||resolve(root,'.petos-smoke');
await mkdir(out,{recursive:true});
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml'};
const server=createServer(async (req,res)=>{
  const path=resolve(dist,'.'+new URL(req.url,'http://127.0.0.1/').pathname.replace(/^\/$/,'/index.html'));
  if(!path.startsWith(dist+sep))return res.writeHead(403).end();
  try { const bytes=await readFile(path);res.writeHead(200,{'content-type':types[extname(path)]??'application/octet-stream'}).end(bytes); }
  catch { res.writeHead(404).end(); }
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH,headless:true,args:['--disable-gpu','--renderer-process-limit=2']});
const failures=[];
const external=[];
const select=(page,sel)=>page.locator(sel);
async function opened(page,welcome="skip"){
  await page.goto(origin+"/");
  await page.waitForFunction(()=>document.querySelector("#pet-title").textContent==="Leo");
  assert.equal(await page.locator("body").getAttribute("data-mode"),"room");
  if(welcome==="existing"){
    assert.ok(await page.locator("#onboarding-room").isHidden());
    return;
  }
  const intro=page.locator("#onboarding-room");
  await intro.waitFor({state:"visible"});
  assert.equal(await intro.getAttribute("aria-labelledby"),"onboarding-title");
  if(welcome==="greet"){
    await page.waitForFunction(()=>document.querySelector("#onboarding-preview").width>200);
    await shots(page,"PetOS-03-First-Launch");
    assert.equal(await page.evaluate(()=>document.activeElement.id),"onboarding-accept");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(()=>document.activeElement.id),"onboarding-skip");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Enter");
    await waitText(page,"#notice","Leo feels loved");
    await waitText(page,"#room-moment-label","You said hello to Leo today");
  }else{
    await page.keyboard.press("Escape");
  }
  await intro.waitFor({state:"hidden"});
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem("petos:state:v1")).settings.welcomeSeen===true);
  assert.equal((await state(page)).pets.filter(p=>p.save.state.name==="Leo").length,1);
}
async function createContext(opts){
  const ctx=await browser.newContext(opts);
  ctx.on('request',req=>{if(!req.url().startsWith(origin)&&!req.url().startsWith('data:')&&!req.url().startsWith('file:'))external.push(req.url());});
  return ctx;
}
const waitText=(page,sel,query)=>page.waitForFunction(([s,q])=>document.querySelector(s).textContent.includes(q),[sel,query]);
const state=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('petos:state:v1')));
async function shots(page,name){await page.screenshot({path:out+'/'+name+'.png'});}
try {
  const ctx=await createContext({viewport:{width:1366,height:768},deviceScaleFactor:1.25,reducedMotion:'reduce'});
  const page=await ctx.newPage();
  page.on('pageerror',err=>failures.push(err.message));
  await opened(page,"greet");
  await page.locator('#mute').click();
  await page.locator("#start").focus();
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.open),"pets");
  await page.keyboard.press("End");
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.open),"settings");
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(()=>document.activeElement.id),"start");
  await shots(page,'PetOS-03-Loft');
  await page.locator('#pause').click();
  const before=await state(page);
  await page.locator('#edit-pet').click();
  await page.waitForFunction(()=>document.querySelector('#creator-preview').width>200);
  const editor=select(page,'#settings-panel');
  assert.equal(await editor.getAttribute('data-page'),'create');
  assert.ok(await page.locator('#creator-playing').isDisabled(),"reduced motion stops play by default");
  await page.locator('#creator-pose').selectOption('ear_flick');
  await page.locator('#creator-step').click();
  await waitText(page,'#creator-count','2 / 12');
  const baseline=await page.locator('#creator-preview').evaluate(c=>c.toDataURL());
  await page.locator('#creator-step').click({clickCount:2});
  const stepped=await page.locator('#creator-preview').evaluate(c=>c.toDataURL());
  assert.notEqual(stepped,baseline,"stepping changes the pixels");
  await page.locator('[data-preview-background=dark]').click();
  assert.equal(await page.locator('#creator-stage').getAttribute('data-backdrop'),'dark');
  await page.locator('[data-preview-background=light]').click();
  assert.equal(await page.locator('#creator-stage').getAttribute('data-backdrop'),'light');
  await page.locator('#creator-desktop-size').check();
  await page.locator('#creator-pose').selectOption('walk');
  await waitText(page,'#creator-count','1 / 12');
  await page.locator('#creator-pose').selectOption('sleep');
  await waitText(page,'#creator-count','1 / 8');
  await page.locator('#creator-pose').selectOption('sit');
  await page.locator('[data-preview-background=loft]').click();
  await shots(page,'PetOS-03-Studio');
  await page.locator('#creator-name').fill('Do not save');
  await page.locator('#creator-ears').selectOption('folded');
  await page.locator('#creator-cancel').click();
  await waitText(page,'#pet-title','Leo');
  assert.equal((await state(page)).pets[0].appearance.ears,'upright');
  await page.locator('#edit-pet').click();
  assert.equal(await page.locator('#creator-name').inputValue(),'Leo');
  await page.locator('#creator-name').fill('Leo QA');
  await page.locator('#creator-ears').selectOption('tufted');
  await page.locator('[data-traits=Curious]').click();
  await page.locator('#creator-create').click();
  await waitText(page,'#pet-title','Leo QA');
  let after=await state(page);
  assert.equal(after.pets.length,3);
  assert.equal(after.pets[0].save.state.id,before.pets[0].save.state.id);
  assert.deepEqual(after.pets[0].save.state.drives,before.pets[0].save.state.drives);
  assert.equal(after.pets[0].appearance.ears,'tufted');
  assert.ok(after.pets[0].save.state.personality.curiosity>.9);
  assert.ok(await page.locator('#undo-pet-edit').isVisible());
  await page.locator('#undo-pet-edit').click();
  await waitText(page,'#pet-title','Leo');
  assert.equal((await state(page)).pets[0].appearance.ears,'upright');
  assert.deepEqual((await state(page)).pets[0].save.state.drives,before.pets[0].save.state.drives);
  assert.ok(await page.locator('#undo-pet-edit').isHidden());
  await page.locator('#edit-pet').click();
  await page.locator('#creator-name').fill('Leo QA');
  await page.locator('#creator-create').click();
  await waitText(page,'#pet-title','Leo QA');
  await page.reload();
  await waitText(page,'#pet-title','Leo QA');
  assert.ok(await page.locator('#onboarding-room').isHidden());
  assert.equal((await state(page)).pets.length,3);
  await page.locator('#pause').click();
  await page.locator('[data-care=feed]').click();
  await waitText(page,'#notice','A snack for Leo QA');
  await page.locator('[data-care=water]').click();
  await waitText(page,'#notice','Fresh water for Leo QA');
  await page.locator('[data-care=nap]').click();
  await waitText(page,'#notice','Sweet dreams');
  await page.waitForFunction(()=>document.querySelector('[data-care=wake]'));
  await page.locator('[data-care=wake]').click();
  after=await state(page);
  assert.ok(after.objects.some(o=>o.contents==='food')&&after.objects.some(o=>o.contents==='water'));
  await page.locator("#settings-open").click();
  await page.locator("#room-guide").click();
  await waitText(page,"#onboarding-title","Life in the loft");
  await page.keyboard.press("Escape");
  await page.locator("#onboarding-room").waitFor({state:"hidden"});
  assert.equal((await state(page)).pets.length,3);
  await ctx.close(); console.log("First launch, room, care, editor and undo OK.");
  // Game, non-reduced motion, unmodified starter preferences.
  const play=await createContext({viewport:{width:1366,height:768},deviceScaleFactor:1});
  const game=await play.newPage();game.on('pageerror',err=>failures.push(err.message));
  await opened(game);
  await game.locator('#play-trick').click();
  await waitText(game,'#chase-caption','on the prowl');
  for(let catchNo=1;catchNo<=3;catchNo++){
    await game.waitForFunction(n=>document.querySelector('#fish-score').getAttribute('aria-label')===n+' of 3 fish caught',catchNo,{timeout:13000});
    await game.waitForFunction(()=>document.querySelector('#toss-fish').getAttribute('aria-disabled')==='false');
    if(catchNo<3)await game.locator('#toss-fish').click();
  }
  await waitText(game,'#chase-caption','caught all three');
  await game.locator('#chase-end').click();
  await game.locator('[aria-label="Show Sora"]').click();
  await game.locator('#play-trick').click();
  await waitText(game,'#chase-caption','waiting for the fish');
  await game.waitForFunction(()=>document.querySelector('#fish-score').getAttribute('aria-label')==='1 of 3 fish caught');
  await game.keyboard.press('Escape');
  await game.waitForFunction(()=>document.querySelector('#chase').hidden);
  await play.close();
  console.log("Playful Leo and gentle Sora OK.");
  // Narrow desktop browser and keyboard access to the final actions.
  const narrow=await createContext({viewport:{width:360,height:620},deviceScaleFactor:1.5});
  const small=await narrow.newPage();small.on('pageerror',err=>failures.push(err.message));
  await opened(small);
  await small.locator('#edit-pet').click();
  await small.waitForFunction(()=>document.querySelector("#creator-preview").width>200);
  const compact=await small.locator("#creator-actions").boundingBox();
  const keyField=await small.locator("#creator-name").boundingBox();
  assert.ok(keyField.y<compact.y,"the first editor field is discoverable above the compact action footer");
  await shots(small,"PetOS-03-Narrow-Studio");
  await small.locator('#personality summary').click();
  await small.getByRole('slider',{name:'Patience'}).focus();
  await small.keyboard.press('End');
  assert.equal(await small.getByRole('slider',{name:'Patience'}).inputValue(),'1');
  await small.locator('#creator-create').scrollIntoViewIfNeeded();
  assert.ok(await small.locator('#creator-create').isVisible());
  assert.ok(await small.locator('#window-content').evaluate(el=>el.scrollWidth<=el.clientWidth), "no horizontal overflow at 360px");
  await small.locator('#creator-create').click();
  await waitText(small,'#pet-title','Leo');
  await narrow.close(); console.log("360px editor OK.");

  const priorText=await readFile(resolve(root,"tests/fixtures/petos-v0.2-world.json"),"utf8");
  const prior=JSON.parse(priorText);
  const upgraded=await createContext({viewport:{width:1140,height:700}});
  await upgraded.addInitScript(value=>{
    const key="petos:state:v1";
    if(!localStorage.getItem(key))localStorage.setItem(key,value);
  },priorText);
  const up=await upgraded.newPage();up.on("pageerror",err=>failures.push(err.message));
  await opened(up,"existing");
  let preserved=await state(up);
  assert.deepEqual(preserved.pets.map(p=>p.save.state.id),prior.pets.map(p=>p.save.state.id));
  assert.deepEqual(preserved.pets.map(p=>p.save.state.name),["Leo","Sora Archive","Pepper"]);
  assert.equal(preserved.pets[1].appearance.charm,"bow");
  assert.deepEqual(preserved.pets[0].save.state.drives,prior.pets[0].save.state.drives);
  await up.reload();
  await waitText(up,"#pet-title","Leo");
  assert.equal((await state(up)).pets.filter(p=>p.save.state.name==="Leo").length,1);
  await up.locator('[aria-label="Show Sora Archive"]').click();
  await waitText(up,"#pet-title","Sora Archive");
  await up.reload();
  await waitText(up,"#pet-title","Sora Archive");
  assert.deepEqual((await state(up)).pets.map(p=>p.save.state.id),prior.pets.map(p=>p.save.state.id));
  await upgraded.close();

  const protectedCtx=await createContext({viewport:{width:1015,height:700}});
  const newer=JSON.stringify({...prior,version:12});
  await protectedCtx.addInitScript(({primary,backup})=>{
    if(!localStorage.getItem("petos:state:v1")){
      localStorage.setItem("petos:state:v1",primary);
      localStorage.setItem("petos:state:v1:backup",backup);
    }
  },{primary:newer,backup:priorText});
  const guard=await protectedCtx.newPage();guard.on("pageerror",err=>failures.push(err.message));
  await opened(guard,"existing");
  await waitText(guard,"#storage-guard","newer PetOS");
  await guard.locator("#portrait").click();
  await guard.reload();
  await waitText(guard,"#storage-guard","newer PetOS");
  assert.equal(await guard.evaluate(()=>localStorage.getItem("petos:state:v1")),newer);
  assert.equal(await guard.evaluate(()=>localStorage.getItem("petos:state:v1:backup")),priorText);
  await protectedCtx.close();
  console.log("The exact v0.2 save upgrades and reloads without duplicate Leo; a newer save stays untouched.");

  const native=await createContext({viewport:{width:1280,height:800},deviceScaleFactor:1.25});
  await native.addInitScript(()=>{
    let listener=()=>{},mode='room',prank=false,demoOpen=false;
    const telemetry={full:false,calls:[],area:{x:-1600,y:0,width:1600,height:1000},scale:1.25};
    window.__qa=telemetry;
    window.__qaTray=action=>{if(action==='released'||action==='hide')mode='overlay';listener({payload:action});};
    window.__TAURI__={
      event:{listen:async (name,cb)=>{if(name==='petos://action')listener=cb;return ()=>{};}},
      core:{invoke:async (cmd,args)=>{
        if(!cmd.startsWith('plugin:sql|')&&cmd!=='log_event')telemetry.calls.push([cmd,args]);
        if(cmd==='plugin:sql|select')return [];
        if(cmd==='get_autostart')return false;
        if(cmd==='set_desktop_mode'){mode=args.mode;if(mode!=='room')prank=false;}
        if(cmd==='get_desktop_snapshot'){
          if(mode==='room')throw Error('room should not request native desktop geometry');
          return {area:telemetry.area,scale:telemetry.scale,ledge:null,cursor:null,fullscreen:telemetry.full};
        }
        if(cmd==='enable_sandbox_prank'){if(mode!=='room')throw Error('not in room');prank=args.enabled;}
        if(cmd==='sandbox_prank'){if(!prank)throw Error('should require opt-in');if(args.action==='open')demoOpen=true;else if(!demoOpen)throw Error('no sandbox');}
      }}
    };
  });
  const shell=await native.newPage();shell.on('pageerror',err=>failures.push(err.message));
  await shell.clock.install();
  await opened(shell);
  const nativeRoomStart=await state(shell);
  const startingId=nativeRoomStart.pets[0].save.state.id;
  await shell.locator('#settings-open').click();
  await shell.locator('#desktop-options summary').click();
  assert.ok(await shell.locator('#prank-open').isDisabled());
  await shell.locator('#prank-toggle').check();
  await waitText(shell,'#prank-status','Open the demo');
  await shell.locator('#prank-open').click();
  await waitText(shell,'#prank-status','Demo window is open');
  await shell.locator('#prank-minimize').click();
  await waitText(shell,'#prank-status','only the PetOS demo');
  await shell.locator('#prank-restore').click();
  await waitText(shell,'#prank-status','Demo window is open');
  await shell.locator('#go-desktop').click();
  await shell.waitForFunction(()=>document.body.dataset.mode==='overlay'&&!document.body.classList.contains('interaction'));
  assert.ok(await shell.locator('#settings-panel').isHidden());
  assert.deepEqual((await state(shell)).objects,nativeRoomStart.objects);
  await shell.waitForFunction(()=>{
    const c=document.querySelector("#pet-canvas"),height=Math.min(c.height,192);
    const alpha=c.getContext("2d").getImageData(0,c.height-height,c.width,height).data;
    return alpha.some((v,i)=>i%4===3&&v>0);
  });
  await shots(shell,"PetOS-03-Desktop-Simulation");
  await shell.evaluate(()=>window.__qa.full=true);
  await shell.waitForFunction(()=>document.body.classList.contains('quiet-screen'));
  await shell.evaluate(()=>window.__qaTray('interact'));
  await shell.waitForFunction(()=>document.body.dataset.mode==='interact'&&!document.querySelector('#done').hidden);
  await shell.keyboard.press('Escape');
  await shell.waitForFunction(()=>document.body.dataset.mode==='overlay');
  const nativeSession=await native.newCDPSession(shell);
  await nativeSession.send("Emulation.setDeviceMetricsOverride",{
    width:1024,height:680,deviceScaleFactor:1.5,mobile:false
  });
  await shell.evaluate(()=>{
    window.__qa.full=false;
    window.__qa.area={x:1920,y:-120,width:1536,height:1020};
    window.__qa.scale=1.5;
    window.__qaTray("next");
  });
  await shell.waitForFunction(()=>window.__qa.calls.some(([c,a])=>c==='set_desktop_mode'&&a.next));
  await shell.waitForFunction(()=>document.querySelector("#pet-canvas").width===1536);
  await shell.clock.fastForward(11_000);
  await shell.waitForFunction(()=>JSON.parse(localStorage.getItem("petos:state:v1")).areas[0].width===1024);
  await shell.evaluate(()=>window.__qaTray('interact'));
  await shell.waitForFunction(()=>document.body.dataset.mode==='interact');
  await shell.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await shell.waitForFunction(()=>document.body.dataset.mode==='overlay');
  await shell.evaluate(()=>window.__qaTray('interact'));
  await shell.waitForFunction(()=>document.body.dataset.mode==='interact');
  await shell.clock.fastForward(31_000);
  await shell.waitForFunction(()=>document.body.dataset.mode==='overlay');
  await shell.evaluate(()=>window.__qaTray("interact"));
  await shell.waitForFunction(()=>document.body.dataset.mode==="interact");
  const beforeRelease=await shell.evaluate(()=>window.__qa.calls.filter(([name])=>name==="set_desktop_mode").length);
  await shell.evaluate(()=>window.__qaTray("released"));
  await shell.waitForFunction(()=>document.body.dataset.mode==="overlay");
  assert.equal(await shell.evaluate(()=>window.__qa.calls.filter(([name])=>name==="set_desktop_mode").length),beforeRelease);
  await shell.evaluate(()=>{window.__qaTray("hide");window.__qaTray("released");});
  assert.equal(await shell.evaluate(()=>window.__qa.calls.filter(([name])=>name==="set_desktop_mode").length),beforeRelease);
  const priorCalls=await shell.evaluate(()=>window.__qa.calls);
  assert.deepEqual(priorCalls.filter(([cmd])=>cmd==="sandbox_prank").map(([,args])=>args.action),["open","minimize","restore"]);
  assert.ok(priorCalls.filter(([cmd])=>cmd==="get_desktop_snapshot").every(([,args])=>Object.keys(args).sort().join()==="follow,ledges"));
  await shell.reload();
  await shell.waitForFunction(()=>document.body.dataset.mode==="overlay");
  await shell.evaluate(()=>window.__qaTray("room"));
  await shell.waitForFunction(()=>document.body.dataset.mode==="room");
  await waitText(shell,'#pet-title','Leo');
  assert.equal((await state(shell)).pets[0].save.state.id,startingId);
  assert.equal((await state(shell)).pets.length,3);
  await shell.locator('#settings-open').click();
  if(!await shell.locator('#desktop-options').evaluate(el=>el.open))await shell.locator('#desktop-options summary').click();
  assert.equal(await shell.locator('#prank-toggle').isChecked(),false);
  assert.ok(await shell.locator('#prank-minimize').isDisabled());
  assert.deepEqual((await state(shell)).objects.map(obj=>obj.id),nativeRoomStart.objects.map(obj=>obj.id));
  const calls=await shell.evaluate(()=>window.__qa.calls);
  assert.deepEqual(calls.filter(([cmd])=>cmd==='sandbox_prank'),[]);
  assert.ok(calls.filter(([cmd])=>cmd==='get_desktop_snapshot').every(([,args])=>Object.keys(args).sort().join()==='follow,ledges'));
  await native.close();
  const offline=await createContext({viewport:{width:1130,height:700},reducedMotion:'reduce'});
  const file=await offline.newPage();
  file.on('pageerror',err=>failures.push(err.message));
  await file.goto(pathToFileURL(resolve(root,'PetOS.html')).href);
  await waitText(file,"#pet-title","Leo");
  await file.locator("#onboarding-room").waitFor({state:"visible"});
  await file.keyboard.press("Escape");
  await file.locator("#onboarding-room").waitFor({state:"hidden"});
  await file.locator('#edit-pet').click();
  await file.waitForFunction(()=>document.querySelector('#creator-preview').width>200);
  assert.equal(await file.locator('#creator-name').inputValue(),'Leo');
  await offline.close();
  assert.deepEqual(failures,[]);
  assert.deepEqual(external,[]);
  console.log('Chromium smoke passed: accessible welcome, care and undo, 1366×768 and 360×620, v0.2 upgrade and protected future save, playful Leo and gentle Sora, mocked Windows modes/DPI/restart/release/timeout and sandbox opt-in, standalone offline file, zero page exceptions or remote requests.');
} finally {
  await browser.close();
  await new Promise(done=>server.close(done));
}

import {LEO,TEMPERAMENTS,exploresNewFurniture} from "../core/companions.js";
import {CAT_CLIPS,paintPixelFrame,type CatClip} from "./pixelCat.js";
import {buildPreviewState,companionPixelUnit,fitPreview,paintPixelCompanion,renderPetPreview} from "./renderer.js";
import { extractPalette, extractMarkings } from "./photo.js";
import type { PetOSSimulation } from "../core/simulation.js";
import { petBadge } from "./petBadge.js";
import { Journal } from "./social.js";
import { BrowserPersistence } from "../core/persistence.js";
import { BUILTIN_PACKS, validatePackDetailed, type PetPack } from "../core/packs.js";
import { strokeTemperament } from "./strokeCue.js";
import { SPECIES,personalityFor } from "../core/species.js";
import {customizeCoat,editableCoat,type Coat,type Extras} from "./coatEditor.js";
import type { MarkingPattern, PetOSSettings, Species, PetAppearance, PetState, Personality } from "../core/types.js";

const SPECIES_DEFAULTS:Record<string,any>=Object.fromEntries(Object.entries(SPECIES).map(([k,v])=>[k,v.defaultPersonality]));
type HabitatKind="bed"|"ball"|"box"|"food"|"water"|"scratcher"|"plant"|"perch"|"tunnel";

export interface UIActions{
  onToggleDebug(enabled:boolean):void;onToggleEnabled(enabled:boolean):void;
  onAddPet(pack:PetPack,name:string):void;onRemovePet(id:string):void;onSelectPet(id:string):void;onAddObject(kind:HabitatKind):void;
  onToggleSound(enabled:boolean):void;onSoundVolume(volume:number):void;onToggleQuietHours(enabled:boolean):void;
  onCortexConfig(provider:"off"|"ollama"|"openai"|"openrouter"|"gemini"|"anthropic",apiKey:string,model:string):void;
  onToggleAutostart(enabled:boolean):void;
  onUpdateManifestUrl(url:string):void;onCheckUpdates():Promise<{status:"available"|"latest"|"error";message:string}>;
  onClose?():void;onImportPack(pack:PetPack):void;onExportState():void;onImportState(json:string):boolean;onReset():void;
  previewScale():number;
  onCreateCustomPet(config:{species:Species;name:string;appearance:PetAppearance;existingId?:string;personality:Partial<Personality>}):void;
}

export interface CreatorState extends Coat{species:Species;name:string;personality:Record<string,number>;}
const input=<T extends HTMLElement=HTMLInputElement>(name:string)=>document.querySelector<T>("#creator-"+name)!;

const PERSONALITY_TRAILS:Array<{key:string;label:string;left:string;right:string}>=[
  {key:"energy",label:"Energy",left:"sleepy",right:"energetic"},{key:"curiosity",label:"Curiosity",left:"cautious",right:"curious"},
  {key:"boldness",label:"Boldness",left:"shy",right:"bold"},{key:"sociability",label:"Sociability",left:"aloof",right:"social"},
  {key:"affection",label:"Affection",left:"independent",right:"clingy"},{key:"patience",label:"Patience",left:"restless",right:"patient"},
  {key:"playfulness",label:"Playfulness",left:"serious",right:"playful"},{key:"independence",label:"Independence",left:"dependent",right:"independent"},
  {key:"foodDrive",label:"Food drive",left:"picky",right:"foodie"}
];

const LOOK_PRESETS:Array<{name:string;coat:string;accent:string;eye:string;markings:MarkingPattern}>=[
  {name:"Leo’s ginger",coat:LEO.coat,accent:LEO.accent,eye:LEO.eye,markings:"tabby"},
  {name:"Moon Tuxedo",coat:"#292a31",accent:"#f0ece3",eye:"#8fc79c",markings:"tuxedo"},
  {name:"Cream Biscuit",coat:"#c9a77f",accent:"#f1dbc0",eye:"#91ad6c",markings:"uniform"},
  {name:"Cocoa Patch",coat:"#795340",accent:"#dfb887",eye:"#d8b85f",markings:"patched"},
  {name:"Silver Tabby",coat:"#777982",accent:"#d5d0c7",eye:"#a3c6a0",markings:"tabby"},
  {name:"Cloud Point",coat:"#ffead0",accent:"#916461",eye:"#559ade",markings:"point"},
  {name:"Midnight",coat:"#22242b",accent:"#8d7d74",eye:"#d1b962",markings:"uniform"},
  {name:"Apricot Calico",coat:"#fff1db",accent:"#564053",eye:"#c47a45",markings:"calico"}
];

export class SettingsUI{
  private panel:HTMLElement;private backdrop:HTMLElement;private petList:HTMLElement;private packSelect:HTMLSelectElement;
  private customPacks:PetPack[]=[];private packHashes=new Map<string,string>();private persistence:BrowserPersistence|null=null;
  private journal=new Journal();
  private rosterKey=-1;
  private editing:{id:string;appearance:PetAppearance;draft?:PetAppearance;traits:Record<string,number>}|null=null;
  private opener:HTMLElement|null=null;
  private previewStart=0;
  private previewPaused=false;
  private previewFrame=0;
  private previewKey="";
  private creatorState:CreatorState={...LOOK_PRESETS[0]!,species:"cat",name:"",personality:{...TEMPERAMENTS.Playful}};
  private examplesFor:Species|null=null;

  constructor(private readonly actions:UIActions,private readonly settings:PetOSSettings,persistence?:BrowserPersistence){
    this.persistence=persistence??null;
    this.panel=document.querySelector("#settings-panel")!;this.backdrop=document.querySelector("#settings-backdrop")!;this.petList=document.querySelector("#pet-list")!;this.packSelect=document.querySelector("#pack-select")!;
    this.panel.inert=true;this.packSelect.onchange=()=>this.showPack();this.renderPacks();this.bind(settings);this.bindCreatorStatic();this.bindCreatorSliders();this.startPreview();
  }

  private creatorAppearance():PetAppearance{
    const extras={
      ears:input<HTMLSelectElement>("ears").value as Extras["ears"],
      build:input<HTMLSelectElement>("build").value as Extras["build"],
      tail:input<HTMLSelectElement>("tail").value as Extras["tail"],
      charm:input<HTMLSelectElement>("charm").value as Extras["charm"]
    };
    return customizeCoat(this.creatorState.species,this.creatorState,extras,this.editing?.appearance);
  }
  editPet(pet:PetState,appearance:PetAppearance){
    this.editing={id:pet.id,appearance,traits:{...pet.personality}};
    this.creatorState={species:pet.species,name:pet.name,personality:{...pet.personality},...editableCoat(pet.species,appearance)};
    this.resetCreator(appearance);
    this.editing.draft=this.creatorAppearance();
  }
  private resetCreator(look?:PetAppearance){
    const {species,name}=this.creatorState;
    input<HTMLElement>("title").textContent=this.editing?"Edit pet":"Create a pet";
    input("create").textContent=this.editing?"Save changes":"Move in";
    input("draft-note").textContent=this.editing?
      "This is a draft until you choose Save changes.":"Preview your pet. Choose Move in to add them to the Room.";
    input("cancel").hidden=false;
    input("pose").value="idle";
    input("original-coat-status").textContent="";
    this.previewPaused=this.settings.reducedMotion;
    this.previewFrame=0;
    this.previewKey="";
    input("species").hidden=!!this.editing;
    input("name").value=name;
    input("ears").value=look?.ears??"upright";
    input("charm").value=look?.charm??"none";
    input("build").value=look?.build??"classic";
    input("tail").value=look?.tail??"hook";
    document.querySelector<HTMLDetailsElement>("#personality")!.open=false;
    this.displaySpecies(species);
    this.syncCreatorInputs();
  }
  private displaySpecies(species:Species){
    this.previewStart=performance.now();
    for(const b of this.panel.querySelectorAll<HTMLButtonElement>("button[data-species]")){
      b.setAttribute("aria-pressed",String(b.dataset.species===species));
    }
    input("markings").closest("label")!.hidden=species!=="cat";
    document.querySelector<HTMLElement>("#cat-extras")!.hidden=species!=="cat";
    input("motion").hidden=species!=="cat";
    input("try-temperament").hidden=species!=="cat";
    if(species!=="cat"&&input<HTMLSelectElement>("pose").value==="temperament")input<HTMLSelectElement>("pose").value="idle";
    input("scale-toggle").hidden=species!=="cat";
    this.bindCreatorSliders();
    this.updateCreatorCaption();
  }
  private updateCreatorCaption():void{
    const {species,coat,accent,eye,markings}=this.creatorState;
    const selected=LOOK_PRESETS.find(p=>p.coat===coat&&p.accent===accent&&p.eye===eye&&p.markings===markings);
    const presets=document.querySelector("#creator-looks")!;
    if(this.examplesFor!==species){
      this.examplesFor=species;
      presets.replaceChildren();
      for(const look of LOOK_PRESETS){
        const button=document.createElement("button");
        button.append(petBadge(species,{art:"custom",...look,scale:1}));
        button.title=look.name;button.setAttribute("aria-label",look.name);
        button.onclick=()=>this.applyLook(look);
        presets.append(button);
      }
    }
    for(const b of presets.querySelectorAll("button"))b.setAttribute("aria-pressed",String(selected?.name===b.title));
    const original=this.editing&&editableCoat(species,this.editing.appearance);
    const unchanged=!!original&&original.coat===coat&&original.accent===accent&&original.eye===eye&&original.markings===markings;
    const restore=input<HTMLButtonElement>("original-coat");
    restore.hidden=!original;
    if(!unchanged)input("original-coat-status").textContent="";
    restore.setAttribute("aria-disabled",String(!original||unchanged));
    const pattern=input<HTMLSelectElement>("markings").selectedOptions[0]?.textContent;
    const originalLabel=species==="cat"&&pattern?"Original coat · "+pattern:"Original coat";
    input("coat-caption").textContent=unchanged?(selected?.name??originalLabel):(selected?.name??"Custom coat");
    document.querySelector("#creator-markings-note")!.textContent="";
    this.previewKey="";
    this.paintPreview();
  }
  private syncCreatorInputs():void{
    document.querySelector<HTMLInputElement>("#creator-coat")!.value=this.creatorState.coat;
    document.querySelector<HTMLInputElement>("#creator-accent")!.value=this.creatorState.accent;
    document.querySelector<HTMLInputElement>("#creator-eye")!.value=this.creatorState.eye;
    const markings=document.querySelector<HTMLSelectElement>("#creator-markings");if(markings)markings.value=this.creatorState.markings??"uniform";
    this.updateCreatorCaption();
  }
  private applyLook(look:(typeof LOOK_PRESETS)[number]):void{
    this.creatorState.coat=look.coat;this.creatorState.accent=look.accent;this.creatorState.eye=look.eye;this.creatorState.markings=look.markings;
    this.syncCreatorInputs();
  }

  private paintPreview(){
    const canvas=input<HTMLCanvasElement>("preview"),t=performance.now();
    if(!canvas.clientWidth)return;
    const {species}=this.creatorState;
    const choice=input<HTMLSelectElement>("pose").value;
    const sample=species==="cat"&&choice==="temperament";
    const pose=sample?"sit":choice as CatClip||"idle";
    const {frames,fps}=CAT_CLIPS[pose];
    const paused=this.previewPaused||this.settings.reducedMotion;
    const frame=sample?0:paused?this.previewFrame:Math.floor((t-this.previewStart)*fps/1000)%frames;
    this.previewFrame=frame;
    const playing=input<HTMLButtonElement>("playing"),label=sample||paused?"Play":"Pause";
    if(playing.textContent!==label)playing.textContent=label;
    playing.disabled=sample||this.settings.reducedMotion;
    input<HTMLButtonElement>("step").disabled=sample;
    playing.title=sample?"A still example of the current draft.":this.settings.reducedMotion?"Reduce motion is on. Step through frames manually.":"";
    const count=sample?"Still sample":(frame+1)+" / "+frames;
    if(input("count").textContent!==count)input("count").textContent=count;
    fitPreview(canvas);
    if(species!=="cat"){
      input("scale-caption").hidden=true;
      input("temperament-note").hidden=true;
      const behaviors=["idle","sit","groom","walk","sleep"];
      const behavior=paused?"idle":behaviors[Math.floor((t-this.previewStart)/3600)%behaviors.length]!;
      renderPetPreview(canvas,species,this.creatorAppearance(),behavior,t,undefined,paused);
      return;
    }
    const appearance=this.creatorAppearance();
    const x=Math.round(canvas.width/2),y=Math.round(canvas.height*.87);
    const maxUnit=Math.max(1,Math.floor(Math.min(canvas.width/64,y/44)));
    const actual=input("desktop-size").checked;
    const desktopUnit=companionPixelUnit(appearance.scale*this.actions.previewScale(),devicePixelRatio);
    const unit=actual?Math.min(maxUnit,desktopUnit):maxUnit;
    const scaleCaption=input<HTMLElement>("scale-caption");
    scaleCaption.hidden=!actual;
    const scaleLabel=desktopUnit<=maxUnit?"· Actual room size":"· Scaled to fit this stage";
    if(scaleCaption.textContent!==scaleLabel)scaleCaption.textContent=scaleLabel;
    const traits=sample?personalityFor(species,this.creatorState.personality):null;
    const cue=traits?(exploresNewFurniture(traits)?"curious":strokeTemperament(traits)??"everyday"):null;
    const note=input("temperament-note");
    note.hidden=!cue;
    const cueCopy=cue==="curious"?"A curious cat may perk up after reaching new furniture."
      :cue==="lean"?"This playful cat leans into a stroke when relaxed."
      :cue==="restful"?"This gentle cat softens their eyes after a stroke."
      :cue?"This mix has no specialty pose. Here’s their ordinary sit.":"";
    if(note.textContent!==cueCopy)note.textContent=cueCopy;
    const key=[cue??pose,frame,canvas.width,canvas.height,unit].join("/");
    if(this.previewKey===key)return;
    this.previewKey=key;
    const ctx=canvas.getContext("2d")!;

    ctx.imageSmoothingEnabled=false;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle="#301e457a";
    ctx.fillRect(x-17*unit,y-2*unit,34*unit,3*unit);
    if(!cue||!traits){paintPixelFrame(ctx,appearance,pose,frame,x,y,unit);return;}
    const preview=buildPreviewState("cat","sit"),now=Date.now();
    preview.personality=traits;
    if(cue==="curious")preview.furnitureSeenMs=now;
    else if(cue==="lean"||cue==="restful")preview.strokeSeenMs=preview.lastPettingMs=preview.lastInteractionMs=now;
    const dpr=ctx.getTransform().a;
    paintPixelCompanion(ctx,preview,{...appearance,scale:unit/dpr/2},{x,y},t,undefined,true);
  }
  private revealCreatorFocus(target:HTMLElement){
    const pane=document.querySelector<HTMLElement>("#window-content")!;
    const stage=input<HTMLElement>("stage"),footer=input<HTMLElement>("actions");
    if(this.panel.dataset.page!=="create"||!pane.contains(target)||document.activeElement!==target||
      !target.matches(":focus-visible")||!target.getClientRects().length||footer.contains(target))return;
    const frame=pane.getBoundingClientRect(),focus=target.getBoundingClientRect();
    const buttons=footer.getBoundingClientRect(),preview=stage.getBoundingClientRect();
    const belowStage=(stage.compareDocumentPosition(target)&Node.DOCUMENT_POSITION_FOLLOWING)!==0;
    const sticky=belowStage&&getComputedStyle(stage).position==="sticky"&&preview.top<=frame.top+8;
    const top=sticky?preview.bottom+8:frame.top+8;
    const bottom=buttons.top<frame.bottom?buttons.top-8:frame.bottom-8;
    if(focus.top<top)pane.scrollTop+=focus.top-top;
    else if(focus.bottom>bottom)pane.scrollTop+=focus.bottom-bottom;
  }

  private startPreview(){
    this.panel.addEventListener("focusin",event=>{
      const target=event.target;
      if(!(target instanceof HTMLElement)||this.panel.dataset.page!=="create")return;
      requestAnimationFrame(()=>{this.revealCreatorFocus(target);requestAnimationFrame(()=>this.revealCreatorFocus(target));});
    });
    const pose=input<HTMLSelectElement>("pose");
    const clipGroups = [
      ["Everyday", ["idle","blink","ear_flick","sit","loaf","sleep","stretch","yawn","hungry","eat","drink","groom","knead"]],
      ["On the move", ["walk","run","stalk","pounce","climb","hang","peek"]],
      ["Play and reactions", ["play","swat","wave","scratch","startle","investigate"]],
    ] as const;
    pose.add(new Option("Temperament (still sample)","temperament"));
    input("try-temperament").onclick=()=>{
      pose.value="temperament";
      this.paintPreview();
      pose.focus();
    };
    for(const [name,clips] of clipGroups){
      const group=document.createElement("optgroup");group.label=name;
      for(const clip of clips){
        const label=clip.charAt(0).toUpperCase()+clip.slice(1).replaceAll("_"," ");
        group.append(new Option(label,clip));
      }
      pose.add(group);
    }
    pose.onchange=()=>{
      this.previewStart=performance.now();
      this.previewFrame=0;
      this.paintPreview();
    };
    input("playing").onclick=()=>{
      if(this.settings.reducedMotion||pose.value==="temperament")return;
      this.previewPaused=!this.previewPaused;
      this.previewStart=performance.now()-1000*this.previewFrame/CAT_CLIPS[pose.value as CatClip].fps;
      this.paintPreview();
    };
    input("step").onclick=()=>{
      if(pose.value==="temperament")return;
      this.previewPaused=true;
      this.previewFrame=(this.previewFrame+1)%CAT_CLIPS[pose.value as CatClip].frames;
      this.paintPreview();
    };
    for(const b of this.panel.querySelectorAll<HTMLButtonElement>("[data-preview-background]")){
      b.onclick=()=>{
        input("stage").dataset.backdrop=b.dataset.previewBackground;
        this.panel.querySelectorAll("[data-preview-background]").forEach(btn=>btn.setAttribute("aria-pressed",String(btn===b)));
      };
    }
    input("desktop-size").onchange=()=>this.paintPreview();
    new ResizeObserver(()=>{
      if(this.panel.dataset.page==="create")this.paintPreview();
    }).observe(input("preview"));
    window.setInterval(()=>{
      if(document.hidden||this.panel.hidden||this.panel.dataset.page!=="create"||this.settings.reducedMotion||this.previewPaused||pose.value==="temperament")return;
      this.paintPreview();
    },33);
  }

  open():void{
    const active=document.activeElement instanceof HTMLElement?document.activeElement:null;
    if(active&&!this.panel.contains(active)&&active!==document.body)this.opener=active;
    this.panel.inert=false;this.panel.hidden=false;this.panel.classList.add("open");this.backdrop.classList.add("open");
    // The first visible frame must use current backing pixels even with
    // reduced motion. The observer can deliver after the user sees the stage.
    if(this.panel.dataset.page==="create")this.paintPreview();
    if(active?.matches(":focus-visible"))this.panel.querySelector<HTMLElement>("h1")?.focus({preventScroll:true});
  }
  close():void{
    const wasKeyboard=this.panel.contains(document.activeElement)&&document.activeElement?.matches(":focus-visible");
    this.panel.classList.remove("open");this.backdrop.classList.remove("open");this.panel.inert=true;this.panel.hidden=true;
    if(wasKeyboard){
      const target=this.opener?.getClientRects().length?this.opener:document.querySelector("#settings-open");
      if(target instanceof HTMLElement)target.focus({preventScroll:true});
    }
    this.actions.onClose?.();
  }
  refreshPets(sim:PetOSSimulation){
    if(this.panel.hidden)return;
    if(this.panel.dataset.page==="diary")return this.journal.render(sim);
    if(this.panel.dataset.page!=="adopt")return;
    const pets=[...sim.pets.values()];
    const rosterKey=sim.rosterVersion;
    if(this.rosterKey===rosterKey)return;
    this.rosterKey=rosterKey;
    this.petList.replaceChildren();
    for(const pet of pets){
      const {name,id,species,adoptedAtMs}=pet.state;
      const row=document.createElement("div"),view=document.createElement("button"),remove=document.createElement("button");
      row.className="pet-row";
      const info=document.createElement("span"),when=document.createElement("small");
      when.textContent=species[0]!.toUpperCase()+species.slice(1)+(adoptedAtMs?" · Since "+new Date(adoptedAtMs).toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"}):"");
      info.textContent=name;info.append(when);
      view.append(petBadge(species,sim.appearances.get(id)!),info);
      view.setAttribute("aria-label","View "+name);
      view.onclick=()=>this.actions.onSelectPet(id);
      remove.textContent="×";remove.title="Remove "+name;
      remove.setAttribute("aria-label",remove.title);
      remove.onclick=()=>{if(confirm("Remove "+name+" and all their memories?"))this.actions.onRemovePet(id);};
      row.append(view,remove);
      this.petList.append(row);
    }
    if(!pets.length)this.petList.textContent="Choose a friend below or design your own.";
  }


  private bind(settings:PetOSSettings):void{
    const debug=document.querySelector<HTMLInputElement>("#debug-toggle")!,enabled=document.querySelector<HTMLInputElement>("#enabled-toggle")!;
    debug.checked=settings.debug;enabled.checked=settings.enabled;
    debug.addEventListener("change",()=>this.actions.onToggleDebug(debug.checked));enabled.addEventListener("change",()=>this.actions.onToggleEnabled(enabled.checked));
    document.querySelector("#settings-close")!.addEventListener("click",()=>this.close());this.backdrop.addEventListener("click",()=>this.close());
    document.querySelector("#add-pet")!.addEventListener("click",()=>{const pack=this.allPacks().find(p=>p.id===this.packSelect.value)??BUILTIN_PACKS[0]!;const input=document.querySelector<HTMLInputElement>("#pet-name")!;const name=input.value.trim()||pack.name.split(" ")[0]||"Pet";this.actions.onAddPet(pack,name);input.value="";});
    document.querySelector("#reset-state")!.addEventListener("click",()=>{if(confirm("Reset all PetOS pets, memories and objects?"))this.actions.onReset();});
    const soundToggle=document.querySelector<HTMLInputElement>("#sound-toggle")!;
    const volume=document.querySelector<HTMLInputElement>("#sound-volume")!;
    const readout=document.querySelector<HTMLOutputElement>("#volume-level")!;
    const displayVolume=()=>{
      volume.disabled=!soundToggle.checked;
      readout.value=Math.round(Number(volume.value)*100)+"%";
    };
    soundToggle.checked=settings.sound;
    volume.value=String(settings.soundVolume);
    displayVolume();
    soundToggle.onchange=()=>{displayVolume();this.actions.onToggleSound(soundToggle.checked);};
    volume.oninput=()=>{displayVolume();this.actions.onSoundVolume(Number(volume.value));};
    const quiet=document.querySelector<HTMLInputElement>("#quiet-hours-toggle")!;quiet.checked=settings.quietHours;quiet.addEventListener("change",()=>this.actions.onToggleQuietHours(quiet.checked));
    const autostart=document.querySelector<HTMLInputElement>("#autostart-toggle")!;if(autostart){autostart.checked=settings.autostart;autostart.addEventListener("change",()=>this.actions.onToggleAutostart(autostart.checked));}
    const updateUrl=document.querySelector<HTMLInputElement>("#update-url")!;
    const check=document.querySelector<HTMLButtonElement>("#update-check")!;
    const status=document.querySelector<HTMLElement>("#update-status")!;
    updateUrl.value=settings.updateManifestUrl;
    updateUrl.onchange=()=>this.actions.onUpdateManifestUrl(updateUrl.value.trim());
    check.onclick=async()=>{
      if(!updateUrl.checkValidity()){updateUrl.reportValidity();return;}
      this.actions.onUpdateManifestUrl(updateUrl.value.trim());
      status.textContent="Checking…";
      check.disabled=true;
      try{
        const result=await this.actions.onCheckUpdates();
        status.textContent=result.message;
        status.style.color=result.status==="available"?"#16644c":result.status==="error"?"#9d3336":"";
      }catch{status.textContent="Update check failed.";}
      finally{check.disabled=false;}
    };
    const provider=document.querySelector<HTMLSelectElement>("#cortex-provider")!;
    const fields=document.querySelector<HTMLElement>("#provider-fields")!;
    const key=document.querySelector<HTMLInputElement>("#cortex-key")!;
    const model=document.querySelector<HTMLInputElement>("#cortex-model")!;
    provider.value=settings.cortexProvider;
    key.value=settings.cortexApiKey;
    model.value=settings.cortexModel;
    const showFields=()=>{
      fields.hidden=provider.value==="off";
      key.closest("label")!.hidden=provider.value==="ollama";
    };
    showFields();
    const apply=()=>this.actions.onCortexConfig(provider.value as PetOSSettings["cortexProvider"],key.value.trim(),model.value.trim());
    provider.onchange=()=>{
      // Never pass a previous provider's key or model on to the next one.
      document.querySelector<HTMLInputElement>("#allow-provider")!.checked=false;
      key.value=model.value="";
      showFields();apply();
    };
    key.onchange=model.onchange=apply;
    document.querySelector("#export-state")?.addEventListener("click",()=>this.actions.onExportState());document.querySelector("#import-state")?.addEventListener("click",()=>document.querySelector<HTMLInputElement>("#import-file")?.click());
    const importFile=document.querySelector<HTMLInputElement>("#import-file")!;
    importFile.onchange=async()=>{
      const f=importFile.files?.[0];
      if(!f)return;
      const status=document.querySelector<HTMLElement>("#import-status")!;
      status.textContent="";
      try{
        const json=await f.text();
        const backup=BrowserPersistence.readBackup(json);
        if(!backup){status.textContent="Choose a complete PetOS backup. Your pets are unchanged.";return;}
        const count=backup.pets!.length;
        if(!confirm("Replace your pets, memories and furniture with this backup ("+count+" pet"+(count===1?"":"s")+")?"))return;
        if(this.actions.onImportState(json))location.reload();
        else status.textContent="Could not restore this file. Choose a PetOS backup.";
      }catch{status.textContent="This file could not be read.";}
      finally{importFile.value="";}
    };
    const file=document.querySelector<HTMLInputElement>("#pack-file")!;file.addEventListener("change",async()=>{const f=file.files?.[0];if(!f)return;try{const text=await f.text();const result=validatePackDetailed(JSON.parse(text));if(!result.pack)throw new Error(result.errors.join("; "));this.customPacks.push(result.pack);this.packHashes.set(result.pack.id,(await this.hashText(text)).slice(0,12));this.renderPacks();this.actions.onImportPack(result.pack);}catch{alert("That file is not a valid PetOS pet pack JSON.");}finally{file.value="";}});
  }


  private bindCreatorStatic(){
    for(const button of document.querySelectorAll('[data-open="create"]')){
      button.addEventListener("click",()=>{
        this.editing=null;
        this.creatorState={...LOOK_PRESETS[0]!,species:"cat",name:"",personality:{...TEMPERAMENTS.Playful}};
        this.resetCreator();
      });
    }
    for(const b of this.panel.querySelectorAll<HTMLButtonElement>("button[data-species]")){
      b.onclick=()=>{
        if(this.editing||this.creatorState.species===b.dataset.species)return;
        this.creatorState.species=b.dataset.species as Species;
        this.creatorState.personality={};
        this.displaySpecies(this.creatorState.species);
      };
    }
    this.syncCreatorInputs();
    for(const field of ["coat","accent","eye"] as const){
      const el=input(field);
      el.oninput=()=>{this.creatorState[field]=el.value;this.updateCreatorCaption();};
    }
    input("markings").onchange=()=>{
      this.creatorState.markings=input("markings").value as MarkingPattern;
      this.updateCreatorCaption();
    };
    for(const preset of this.panel.querySelectorAll<HTMLButtonElement>("[data-traits]")){
      preset.onclick=()=>{
        this.creatorState.personality={...TEMPERAMENTS[preset.dataset.traits!]};
        this.bindCreatorSliders();
      };
    }
    for(const control of ["ears","build","tail","charm"])input(control).onchange=()=>this.updateCreatorCaption();
    input("randomize").onclick=()=>{
      const choices=LOOK_PRESETS.filter(p=>p.name!==input("preview-caption").textContent);
      this.applyLook(choices[Math.floor(Math.random()*choices.length)]!);
    };
    const photoInput=input("photo");
    photoInput.onchange=async()=>{
      const f=photoInput.files?.[0],target=this.creatorState;
      if(!f)return;
      try{
        const [palette,detected]=await Promise.all([extractPalette(f),extractMarkings(f)]);
        if(target!==this.creatorState)return;
        Object.assign(target,palette,{markings:detected.pattern});
        this.syncCreatorInputs();
        input("markings-note").textContent="Sampled your photo. You can adjust the colors above.";
      }catch{input("markings-note").textContent="Could not read that photo. Try a PNG or JPEG.";}
      finally{photoInput.value="";}
    };
    input("original-coat").onclick=()=>{
      const button=input<HTMLButtonElement>("original-coat");
      if(!this.editing||button.getAttribute("aria-disabled")==="true")return;
      Object.assign(this.creatorState,editableCoat(this.creatorState.species,this.editing.appearance));
      this.syncCreatorInputs();
      input("original-coat-status").textContent="Coat restored in this draft. Other edits are unchanged.";
    };
    input("create").onclick=()=>{
      const {species,personality}=this.creatorState;
      const name=input("name").value.trim()||this.creatorState.name||"Buddy";
      const edit=this.editing,current=this.creatorAppearance();
      const appearance=edit?.draft&&JSON.stringify(edit.draft)===JSON.stringify(current)?edit.appearance:current;
      const traits=edit?Object.fromEntries(Object.entries(personality).filter(([key,v])=>v!==edit.traits[key])):personality;
      this.actions.onCreateCustomPet({species,name,personality:traits,appearance,
        ...(edit?{existingId:edit.id}:{})});
    };
    input("name").onkeydown=e=>{
      if(e.key!=="Enter"||e.isComposing)return;
      e.preventDefault();
      // An Enter held down must not activate Save on the following repeat.
      // Keep editing from text input separate from committing the whole draft.
      if(!e.repeat)input("create").focus();
    };
    input("create").onkeydown=e=>{
      if(e.key==="Enter"&&e.repeat)e.preventDefault();
    };
  }

  private syncTraits(){
    for(const button of this.panel.querySelectorAll<HTMLButtonElement>("[data-traits]")){
      const profile=TEMPERAMENTS[button.dataset.traits!]!;
      const same=Object.entries(profile).every(([key,value])=>this.creatorState.personality[key]===value);
      button.setAttribute("aria-pressed",String(same));
    }
    if(input<HTMLSelectElement>("pose").value==="temperament")this.paintPreview();
  }

  private bindCreatorSliders():void{
    const container=document.querySelector("#creator-sliders")!;
    const {personality,species}=this.creatorState;
    container.replaceChildren();
    for(const {key,label,left,right} of PERSONALITY_TRAILS){
      const row=document.createElement("div"),control=document.createElement("input");
      const title=document.createElement("label"),value=document.createElement("output");
      const scale=document.createElement("small");
      row.className="creator-slider";
      control.type="range";
      control.id="creator-"+key;
      control.dataset.trait=key;
      control.min="0";control.max="1";control.step=".01";
      control.value=String(personality[key]??SPECIES_DEFAULTS[species]?.[key]??.5);
      title.textContent=label;title.htmlFor=control.id;
      scale.textContent=left+" to "+right;
      control.setAttribute("aria-description",scale.textContent);
      value.htmlFor.add(control.id);
      const show=()=>{value.value=Math.round(Number(control.value)*100)+"%";};
      show();
      control.oninput=()=>{personality[key]=Number(control.value);show();this.syncTraits();};
      row.append(title,value,control,scale);
      container.append(row);
    }
    this.syncTraits();
  }

  private async hashText(text:string):Promise<string>{try{const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));return[...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,"0")).join("");}catch{return"unsigned";}}
  private allPacks():PetPack[]{
    // The bundled example sheet is for testing pack imports. Keep the
    // adoption list consistent with the live painter and coat editor.
    return [...BUILTIN_PACKS.filter(p=>!p.appearance.sheet),...this.customPacks];
  }
  private showPack(){
    const pack=this.allPacks().find(p=>p.id===this.packSelect.value);
    if(!pack)return;
    const preview=document.querySelector("#pack-preview")!;
    preview.replaceChildren(petBadge(pack.species,pack.appearance));
    preview.setAttribute("title",pack.description);
    document.querySelector<HTMLInputElement>("#pet-name")!.placeholder=pack.name.split(" ")[0]||"Pet name";
  }
  private renderPacks():void{const selected=this.packSelect?.value;this.packSelect.innerHTML="";for(const p of this.allPacks()){const option=document.createElement("option");option.value=p.id;option.textContent=/\b(cat|dog|rabbit|bird)\b/i.test(p.name)?p.name:`${p.name} · ${p.species}`;this.packSelect.append(option);}if(selected&&this.allPacks().some(p=>p.id===selected))this.packSelect.value=selected;this.showPack();const listEl=document.querySelector("#pack-list");if(listEl){listEl.innerHTML="";const rows=[...BUILTIN_PACKS.map(p=>({p,hash:"built-in",author:p.author})),...this.customPacks.map(p=>({p,hash:this.packHashes.get(p.id)??"unsigned",author:p.author}))];for(const{p,hash,author}of rows){const row=document.createElement("div");row.className="pack-row";row.innerHTML=`<span>${escapeHtml(p.name)} <small style="opacity:.55">v${escapeHtml(p.version)} · ${escapeHtml(author)}</small></span><code title="SHA-256 fingerprint (first 12 hex)">${escapeHtml(hash)}</code>`;listEl.append(row);}}}
}
function escapeHtml(s:string):string{return s.replace(/[&<>'"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]!));}

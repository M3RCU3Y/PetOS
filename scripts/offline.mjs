import {readFileSync,readdirSync,writeFileSync} from "node:fs";
import {extname} from "node:path";

const dist=new URL("../dist/",import.meta.url);
const read=file=>readFileSync(new URL(file,dist),"utf8");
const types={".png":"image/png",".svg":"image/svg+xml",".woff2":"font/woff2"};
function data(file){
  const mime=types[extname(file)];
  if(!mime)throw Error("Unknown asset "+file);
  return "data:"+mime+";base64,"+readFileSync(new URL(file,dist)).toString("base64");
}
const files={};
for(const folder of ["icons","sheets"]){
  for(const name of readdirSync(new URL(folder+"/",dist))){
    if(!types[extname(name)]||/^(cozy-|cat-sample|reference-orange-cat)/.test(name))continue;
    const path=folder+"/"+name;
    files[path]=data(path);
  }
}
const notices=["icons/LICENSE.txt",...readdirSync(new URL("fonts/",dist)).filter(n=>n.endsWith(".txt")).map(n=>"fonts/"+n)];
function standalone(page,style,entry,output,assets){
  const css=read(style)
    .replace(/@import [^;]+;/,()=>read("creator.css"))
    .replace(/url\(((?:fonts|sheets)\/[^)]+)\)/g,(_,path)=>"url("+data(path)+")");
  const js=read(entry).replace(/^\/\/# sourceMappingURL=.*$/gm,"").replaceAll("</script","<\\/script");
  const payload=assets?'<script type="application/json" id="embedded-assets">'+JSON.stringify(assets)+'</script>':"";
  const html=read(page)
    .replace(/<link rel="preload"[^>]*>/,"")
    .replace(/<link rel="stylesheet"[^>]*>/,()=>"<style>"+css+"</style>")
    .replace('href="./sheets/petos-tab.png"',()=>'href="'+data("sheets/petos-tab.png")+'"')
    .replace('href="./"','href="./PetOS.html"')
    .replace(/src="\.\/((?:sheets|icons)\/[^"]+)"/g,(_,path)=>'src="'+data(path)+'"')
    .replace(/<script type="module" src="[^"]+"><\/script>/,()=>
      payload+'<script type="module">'+js+'</script>'+
      '<!-- Third-party notices\n'+notices.map(read).join("\n").replaceAll("--","–")+' -->');
  if(!html.includes('<script type="module">')||/<(?:link|script|img)\b[^>]*(?:href|src)="\.\//.test(html)){
    throw Error("Incomplete offline bundle for "+page);
  }
  writeFileSync(new URL("../"+output,import.meta.url),html);
  console.log("Created "+output);
}
standalone("index.html","desktop.css","src/app/main.js","PetOS.html",files);
standalone("cat-lab.html","cat-lab.css","src/app/catStudio.js","PetOS-Workshop.html");

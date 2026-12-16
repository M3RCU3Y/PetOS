import { cp, mkdir } from "node:fs/promises";
const root = new URL("../", import.meta.url);
const out = new URL("dist/", root);
await mkdir(out, { recursive: true });
await cp(new URL("web/index.html", root), new URL("index.html", out));
await cp(new URL("web/cat-lab.html", root), new URL("cat-lab.html", out));
await cp(new URL("web/cat-lab.css", root), new URL("cat-lab.css", out));

await cp(new URL("web/creator.css", root), new URL("creator.css", out));
await cp(new URL("web/packs", root), new URL("packs", out), { recursive: true, filter:path=>!path.endsWith("cat-pixel.json") });
await cp(new URL("web/sheets", root), new URL("sheets", out), { recursive: true, filter: path=>!/(?:cozy-[^/\\]+|reference-orange-cat|night-city|desktop-icons|cat-sample)\.png$/i.test(path) });

await mkdir(new URL("fonts/", out), { recursive: true });
await cp(new URL("node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2", root), new URL("fonts/manrope.woff2", out));
await cp(new URL("node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2", root), new URL("fonts/dm-sans.woff2", out));

await cp(new URL("web/desktop.css",root),new URL("desktop.css",out));
for (const font of ["dm-sans","manrope"]) {
  await cp(new URL("node_modules/@fontsource-variable/"+font+"/LICENSE",root),new URL("fonts/"+font+".txt",out));
}
for (const font of ["silkscreen","dotgothic16","ibm-plex-mono","press-start-2p"]) {
  const source=new URL("node_modules/@fontsource/"+font+"/",root);
  await cp(new URL("files/"+font+"-latin-400-normal.woff2",source),new URL("fonts/"+font+".woff2",out));
  await cp(new URL("LICENSE",source),new URL("fonts/"+font+".txt",out));
}
const icons=new URL("node_modules/pixelarticons/",root);
await cp(new URL("LICENSE",icons),new URL("icons/LICENSE.txt",out));
for(const icon of ["close","minus","square-sharp","chevron-left","chevron-right","volume-3","volume-x","plus","pause-solid","play","settings-cog","grid-3x3-sharp","heart","moon","check","menu","arrow-left","trash","users"]){
  await cp(new URL("svg/"+icon+".svg",icons),new URL("icons/"+icon+".svg",out));
}

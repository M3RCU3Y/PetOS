// The standalone build embeds these files. Tauri and the dev server use relative URLs.
let embedded: Record<string,string> | undefined;
export function asset(file:string):string{
  if(!embedded){
    const json=typeof document!=="undefined" && document.getElementById("embedded-assets")?.textContent;
    embedded=json ? JSON.parse(json) as Record<string,string> : {};
  }
  return embedded[file] ?? "./"+file;
}

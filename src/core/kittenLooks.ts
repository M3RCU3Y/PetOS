import type { PetAppearance } from "./types.js";

export const KITTEN_LOOKS: {name:string;note:string;appearance:PetAppearance}[] = [
  {name:'Biscuit',note:'A warm little daydream',appearance:{art:"custom",coat:'#e6b68c',accent:'#f7dfbd',eye:'#aa7953',scale:1,markings:'tabby'}},
  {name:'Mochi',note:'Cloud-soft, quietly curious',appearance:{art:"custom",coat:'#eee1cb',accent:'#fff6e4',eye:'#8ea997',scale:1,markings:'uniform'}},
  {name:'Pebble',note:'A tiny, velvety shadow',appearance:{art:"custom",coat:'#89949f',accent:'#dce1e3',eye:'#b09146',scale:1,markings:'uniform'}},
  {name:'Fig',note:'Dressed for absolutely nothing',appearance:{art:"custom",coat:'#3b414a',accent:'#f4ecdf',eye:'#a6b968',scale:1,markings:'tuxedo'}},
  {name:'Maple',note:'Cream with a little mischief',appearance:{art:"custom",coat:'#f0dcc0',accent:'#937866',eye:'#8caab7',scale:1,markings:'patched'}},
];

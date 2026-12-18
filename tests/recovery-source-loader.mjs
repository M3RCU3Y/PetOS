import {existsSync} from "node:fs";
import {registerHooks} from "node:module";
registerHooks({resolve(specifier,context,next){
  if(context.parentURL&&specifier.endsWith(".js")&&specifier.startsWith(".")){
    const target=new URL(specifier.replace(/\/dist\/src\//,"/src/").replace(/\.js$/,".ts"),context.parentURL);
    if(existsSync(target))return next(target.href,context);
  }
  return next(specifier,context);
}});

import {build} from 'esbuild';
await build({entryPoints:['src/app/main.ts','src/app/catStudio.ts'],outdir:'dist/src/app',bundle:true,format:'esm',target:'es2022',sourcemap:true});

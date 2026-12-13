import {build} from 'esbuild'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
export async function modules(){
 globalThis.window=globalThis
 for(const name of ['pfs','graph','library','synth'])await import(pathToFileURL(resolve('public/runtime/'+name+'.js')))
 const {outputFiles}=await build({stdin:{contents:'export * from "./src/archive"; export * from "./src/project"; export * from "./src/visual";',resolveDir:process.cwd()},platform:'node',format:'esm',external:['*.css'],plugins:[{name:'styles',setup(b){b.onResolve({filter:/css$/},a=>({path:a.path,namespace:'empty'}));b.onLoad({filter:/.*/,namespace:'empty'},()=>({contents:'',loader:'js'}))}}],bundle:true,write:false,logLevel:'silent'})
 return import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'))
}



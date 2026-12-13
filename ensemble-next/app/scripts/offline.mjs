import fs from 'node:fs/promises'
import {build} from 'esbuild'
import {createHash} from 'node:crypto'
import {deflateSync} from 'node:zlib'
const out='dist/'
const save=(name,value)=>fs.writeFile(out+name,value)
const read=name=>fs.readFile(out+name)
// A hard refresh can fetch the new shell while a previous offline worker
// still serves the nested console. Pin every console resource to this build.
const rigHash=createHash('sha256')
const rigDir=out+'rig/'
for(const file of (await fs.readdir(rigDir,{recursive:true})).sort()){
 if((await fs.stat(rigDir+file)).isFile())rigHash.update(file.replaceAll('\\','/')).update(await fs.readFile(rigDir+file))
}
const consoleId=rigHash.digest('hex').slice(0,14)
const consolePath='./rig/'+consoleId+'/index.html'
const children=await fs.readdir(rigDir)
await fs.mkdir(rigDir+consoleId)
for(const name of children)await fs.rename(rigDir+name,rigDir+consoleId+'/'+name)
// The performance, mixer and offline check must read the same revision
// even during a hard reload with an older cache-first worker in control.
const version=async dir=>{
 const names=(await fs.readdir(out+dir)).sort(),digest=createHash('sha256')
 for(const name of names)digest.update(name).update(await read(dir+'/'+name))
 const id=digest.digest('hex').slice(0,14)
 await fs.mkdir(out+dir+'/'+id)
 for(const name of names)await fs.rename(out+dir+'/'+name,out+dir+'/'+id+'/'+name)
 return './'+dir+'/'+id+'/'
}
// Package the archive reader as a self-contained worker. A blob works on
// both HTTPS and file://, where separate worker URLs can be inaccessible.
const reader=await build({entryPoints:['src/set-reader.ts'],bundle:true,format:'iife',minify:true,write:false,target:'es2022'})
await save('runtime/set-reader.js','window.__SET_READER='+JSON.stringify(reader.outputFiles[0].text)+';')
const runtime=await version('runtime')
const html=String(await read('index.html')).replace('id="rig"','id="rig" data-console="'+consolePath+'"')
 .replace('<head>','<head><script src="./runtime/set-reader.js"></script>').replaceAll('./runtime/',runtime)
if(!html.includes(consolePath))throw Error('Missing versioned device console')
const scripts=[...html.matchAll(/<script type="module" crossorigin src="\.\/(assets\/[^"]+)"><\/script>/g)]
if(scripts.length!==1)throw Error('Unexpected Vite entry')
const portable=html.replace(scripts[0][0],'').replace(/<link rel="manifest"[^>]*>/g,'').replaceAll(' crossorigin','').replace('</body>','<script src="./kits.js"></script><script src="./portable.js"></script></body>')
const kits={}
for(const f of await fs.readdir(out+'examples'))if(f.endsWith('.pfensemble'))kits[f.split('.')[0]]=(await read('examples/'+f)).toString('base64')
const exampleDir=await version('examples')
await save('Soundcheck.html',String(await read('Soundcheck.html')).replaceAll('./runtime/',runtime).replaceAll('./examples/',exampleDir))
// Chromium treats separate file: documents as distinct origins. The device
// console must share the launcher's origin for the normal Web Serial picker.
// Only this build's trusted markup goes here, never a project or a URL.
const consoleHtml=String(await read(consolePath.slice(2))).replace('<head>','<head><base href="./rig/'+consoleId+'/">')
if(!consoleHtml.includes('<base href="./rig/'+consoleId+'/">'))throw Error('Missing portable console base')
await save('kits.js','window.__RIG_HTML='+JSON.stringify(consoleHtml)+';window.__KITS='+JSON.stringify(kits)+';')
await build({entryPoints:['src/main.ts'],bundle:true,format:'iife',minify:true,define:{'import.meta.env.PROD':'false'},target:'es2022',outfile:out+'portable.js'})
await fs.unlink(out+'portable.css')
await save('Open Ensemble.html',portable)
await save('index.html',html.replace('<body>','<body data-examples="'+exampleDir+'">').replace('<head>', `<head><script>if(location.protocol==='file:')location.replace('./Open%20Ensemble.html'+location.hash)</script>`))
await build({stdin:{contents:"import {unpack,decode} from './src/archive.ts';window.pfRead=b=>decode(unpack(b))",resolveDir:process.cwd()},bundle:true,format:'iife',minify:true,outfile:out+'read.js'})
// Render the app's simple waveform mark as install icons, including PNG checksums.
function icon(n){
 const uint=v=>{const b=Buffer.alloc(4);b.writeUInt32BE(v>>>0);return b}
 function chunk(name,b){
  const d=Buffer.concat([Buffer.from(name),b])
  let c=-1;for(const x of d){c^=x;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0)}
  return Buffer.concat([uint(b.length),d,uint(~c)])
 }
 const pixels=Buffer.alloc(n*(1+4*n)),strokes=[3,12,19,11,15,3]
 for(let i=0;i<n;i++)for(let j=0;j<n;j++){
  const x=(j+.5)*64/n,y=Math.abs((i+.5)*64/n-32),z=i*(4*n+1)+j*4+1
  const on=strokes.some((h,k)=>Math.hypot(x-12-8*k,Math.max(0,y-h))<2.5)
  pixels.set(on?[16,21,23,255]:[141,255,208,255],z)
 }
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([uint(n),uint(n),Buffer.from([8,6,0,0,0])])),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))])
}
for(const n of [192,512])await save('icon-'+n+'.png',icon(n))
const paths=(await fs.readdir(out,{recursive:true})).map(p=>p.replaceAll('\\','/')).filter(p=>p.includes('.')&&!['portable.js','kits.js','Open Ensemble.html','sw.js'].includes(p)).sort()
const hash=createHash('sha256')
for(const path of paths)hash.update(path).update(await read(path))
const stamp=hash.digest('hex').slice(0,14)
await save('sw.js',[
 'const name="ensemble-'+stamp+'",list='+JSON.stringify(paths.map(p=>'./'+p)),
 'self.addEventListener("install",e=>e.waitUntil(caches.open(name).then(c=>c.addAll(list.map(url=>new Request(url,{cache:"reload"}))))))',
 'self.addEventListener("activate",e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith("ensemble-")&&k!==name)await caches.delete(k);await clients.claim()})()))',
 'self.addEventListener("fetch",e=>{const r=e.request;if(r.method!=="GET"||new URL(r.url).origin!==location.origin)return;e.respondWith((async()=>{const c=await caches.open(name);const cached=await c.match(r,{ignoreSearch:true});if(cached)return cached;if(r.mode==="navigate"&&new URL(r.url).pathname===new URL(self.registration.scope).pathname)return c.match("./index.html");return fetch(r)})())})'
].join(';\n'))
console.log('Ensemble',stamp,'·',paths.length,'offline files ·',Object.keys(kits).length,'projects')


// Seoul Night, packed as a project. A test picture: it is not one of the
// bundled sets, and nothing in ../app refers to it.
//   cd ensemble-next/app && npm ci && node ../seoul-night/build.mjs
import {readFile,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const here=name=>fileURLToPath(new URL(name,import.meta.url))
process.chdir(here('../app'))
const {modules}=await import('../app/scripts/modules.mjs')
const {cleanProject,encode,pack,decode,unpack,defaultBindings}=await modules()
const name='Seoul Night'
const sound={name,bpm:90,follow:'hold',knobs:[.42,.08,.6,.55],
 tracks:[{id:'empty',name:'Add sound',role:'neutral',color:'#f0b46a',gain:0}],
 scenes:[{name:'Banpo',bars:8,clips:[null]}]}
const visual={name,kind:'shader',labels:['Hour','Air','Traffic','Show'],glsl:await readFile(here('Seoul-Night.glsl'),'utf8')}
// V: from dusk to the fireworks and back, one step a bar.
const voyage=[[.06,.05,.45,.10],[.20,.05,.75,.35],[.38,.05,.95,.62],[.46,.05,.95,.90],[.50,.05,.80,1],[.50,.05,.70,1],[.46,.06,.65,.72]]
const project=cleanProject({name,author:'Seunghun LEE',license:'CC BY-SA 4.0',
 description:'A test picture for the screen: the Han River at night from Banpo. Hour runs from dusk to three in the morning, Air colours N Seoul Tower by fine dust, Traffic fills the bridge, Show raises the rainbow fountain and then the fireworks.',
 files:[],sound,visual,voyage,cover:new Uint8Array(await readFile(here('seoul-night.webp'))),bindings:defaultBindings()})
const bytes=pack(await encode(project))
assert.deepEqual(cleanProject(await decode(unpack(bytes))),project)
await writeFile(here('Seoul-Night.pfensemble'),bytes)
console.log(name,bytes.length,'bytes')

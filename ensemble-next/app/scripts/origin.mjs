// The firmware's built-in Origin needs no panel installation or audio asset.
import {readFile,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {modules} from './modules.mjs'
const {cleanProject,encode,pack,decode,unpack,defaultBindings}=await modules()
const name='Origin'
const sound={name,bpm:100,follow:'hold',knobs:[0,.4,0,219.9/999.9],
 tracks:[{id:'empty',name:'Add sound',role:'neutral',color:'#86d6cb',gain:0}],
 scenes:[{name:'Origin',bars:8,clips:[null]}]}
const visual={name,kind:'panel',labels:['hue','speed','mode','freq'],glsl:await readFile('public/art/Origin.glsl','utf8')}
const project=cleanProject({name,author:'Seunghun LEE',license:'CC BY-SA 4.0',
 description:'A visual-only adaptation of the built-in Origin panel pattern. Shape its hue, speed, layout and frequency with the four knobs.',
 files:[],sound,visual,cover:new Uint8Array(await readFile('public/art/origin.webp')),
 bindings:defaultBindings().map(b=>({...b,smooth:0}))})
const bytes=pack(await encode(project))
assert.deepEqual(cleanProject(await decode(unpack(bytes))),project)
await writeFile('public/examples/Origin.pfensemble',bytes)
console.log(name,bytes.length,'bytes, zero audio assets')

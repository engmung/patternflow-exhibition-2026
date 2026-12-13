// Run from the app root after rendering with scripts/neon_score.py.
// node scripts/neon.mjs <render folder> [folder containing the panel pair]
import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {modules} from './modules.mjs'
import assert from 'node:assert/strict'
const {cleanProject,encode,pack,decode,unpack,defaultBindings}=await modules()
const dir=process.argv[2],panel=process.argv[3],name='Neon Shift'
const dest='public/examples/'+name+'.pfensemble'
const read=async path=>new Uint8Array(await readFile(path))
const files=panel?await Promise.all(['json','pfm'].map(async ext=>{
 const name='neon_shift.'+ext
 return {name,bytes:await read(join(panel,name))}
})):(await decode(unpack(await read(dest)))).files
const metadata=JSON.parse(new TextDecoder().decode(files.find(f=>f.name.endsWith('.json')).bytes))
const labels=['Speed','Spectrum','Traffic','Boost']
assert.deepEqual(metadata.knobs,labels)
assert.equal(metadata.name,name)
assert.equal(metadata.abi,2)
assert.equal(metadata.size,files.find(f=>f.name.endsWith('.pfm')).bytes.byteLength)
const parts=[
 // name, section macro, colour, room and delay send
 ['Kick',0,'#76caff',0],
 ['Gate snare',3,'#f97aac',.19],
 ['Chrome hats',3,'#ffc878',.21],
 ['Sub',0,'#7283ea',0],
 ['Motor bass',1,'#35e3f4',.11],
 ['Night chords',2,'#a980ff',.36],
 ['Pulse lead',2,'#fe69cd',.58],
 ['Rail arp',4,'#52f5ca',.48],
 ['Flyby',4,'#ffa785',.41]
]
const tracks=parts.map(([name,macro,color],i)=>({id:'neon-'+i,name,macro,role:'neutral',color,gain:0}))
const scenes=JSON.parse(await readFile(join(dir,'scenes.json'),'utf8'))
assert.equal(scenes.length,8)
for(const [i,scene] of scenes.entries()){
 scene.clips=await Promise.all(tracks.map(async(_,j)=>{
   const bytes=await readFile(join(dir,i+'-'+j+'.ogg'))
   const chance=j===8?[1,.78,.42,1,.69,.92,1,.62][i]:j===6&&[2,4,7].includes(i)?.76:1
   return {src:'data:audio/ogg;base64,'+bytes.toString('base64'),bars:scene.bars,chance}
 }))
}
const mix={profile:'neon',master:-3,mono:true,room:.36,echo:.42,tone:.5,drive:.29,
 tracks:parts.map(([,,,send])=>({gain:0,send}))}
const sound={name,bpm:108,tracks,scenes,follow:'wander',mix,knobs:[.5,.5,.5,.5],
 looks:[[.5,.5,.5,.5],[.59,.82,.63,.41],[.24,.18,.19,.35],[.86,.49,.84,.86],
        [.38,.27,.43,.56],[.73,.80,.94,.66],[.96,.88,.87,.91],[.39,.35,.23,.27]]}
const visual={name,kind:'panel',labels,glsl:await readFile('public/art/Neon-Shift.glsl','utf8')}
const project=cleanProject({name,author:'Patternflow',license:'CC BY-SA 4.0 · panel module MIT',
 description:'Ride the last train under a neon moon. Shape the bass, synths, traffic and arpeggios, or cue the eight-bar Express run.',
 files,sound,visual,cover:await read('public/art/neon.webp'),
 bindings:defaultBindings().map(b=>({...b,smooth:[94,70,56,85][Number(b.source[1])-1]})),
 voyage:[[0.38,0.27,0.32,0.27],[0.26,0.14,0.14,0.15],[0.55,0.44,0.34,0.43],[0.93,0.87,0.92,0.9],[1,0.98,1,1],[0.82,0.61,0.84,0.71],[0.65,0.36,0.61,0.57]]})
const zip=pack(await encode(project))
assert.deepEqual(cleanProject(await decode(unpack(zip))),project)
await writeFile(dest,zip)
console.log(name,zip.length,'bytes',scenes.length,'scenes',tracks.length,'stems')

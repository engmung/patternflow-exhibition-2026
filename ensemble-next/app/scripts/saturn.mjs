// Run from the app root after rendering with scripts/saturn_score.py.
// node scripts/saturn.mjs <render folder> [folder with the original panel pair]
import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {modules} from './modules.mjs'
import assert from 'node:assert/strict'
const {cleanProject,encode,pack,decode,unpack,defaultBindings}=await modules()
const dir=process.argv[2],panel=process.argv[3],name='Saturn Eclipse'
const dest='public/examples/'+name+'.pfensemble'
const source='https://community.patternflow.work/community/p/cfa1b10a603e4284'
const read=async path=>new Uint8Array(await readFile(path))
// Preserve the physical artwork. It is reviewed separately in Assets.
const files=panel?await Promise.all(['json','pfm'].map(async ext=>{
 const name='saturn_eclipse.'+ext
 return {name,bytes:await read(join(panel,name))}
})):(await decode(unpack(await read(dest)))).files
const metadata=JSON.parse(new TextDecoder().decode(files.find(f=>f.name.endsWith('.json')).bytes))
const labels=['Tilt','Phase','Density','Roll']
assert.deepEqual(metadata.knobs,labels)
assert.equal(metadata.name,name)
assert.equal(metadata.size,files.find(f=>f.name.endsWith('.pfm')).bytes.byteLength)
const parts=[
 // name, section macro, colour, room send, channel gain
 ['Pedal 16′',0,'#8e9fb2',.04,-.8],
 ['Pipe organ',2,'#e2b676',.48,0],
 ['Strings',1,'#f3ddaa',.62,0],
 ['Felt piano',2,'#dab4a1',.54,0],
 ['Glass',2,'#a0d7eb',.79,-1.25],
 ['Cello pulse',3,'#eb946a',.36,.4],
 ['Low drums',3,'#d06b4b',.19,-.4],
 ['Clockwork',3,'#84abcf',.31,-1.5],
 ['Distant horns',4,'#a9a1d5',.62,0]
]
const tracks=parts.map(([name,macro,color],i)=>({id:'orbit-'+i,name,macro,role:'neutral',color,gain:0}))
const scenes=JSON.parse(await readFile(join(dir,'scenes.json'),'utf8'))
for(const [i,scene] of scenes.entries()){
 scene.clips=await Promise.all(tracks.map(async(_,j)=>{
   const bytes=await readFile(join(dir,i+'-'+j+'.ogg'))
   const chance=j===7?[.86,1,.25,1,.18,1,1,.39][i]:j===4&&i!==0?.86:1
   return {src:'data:audio/ogg;base64,'+bytes.toString('base64'),bars:scene.bars,chance}
 }))
}
const mix={profile:'orbit',master:-3,mono:true,room:.55,echo:.39,tone:.49,drive:.25,
 tracks:parts.map(([,,,send,gain])=>({gain,send}))}
const sound={name,bpm:80,tracks,scenes,follow:'wander',mix,knobs:[.5,.5,.5,.5],
 looks:[[.5,.5,.5,.5],[.66,.68,.62,.38],[.33,.26,.23,.65],[.77,.78,.76,.22],
        [.16,.12,.13,.35],[.61,.55,.67,.77],[.96,.95,.92,.69],[.4,.35,.28,.43]]}
const visual={name,kind:'panel',labels,glsl:await readFile('public/art/Saturn-Eclipse.glsl','utf8')}
const project=cleanProject({name,author:'@engmung · Patternflow',license:'CC BY-SA 4.0',source,
 description:'A black disc passes through a field of gold. Shape the light and the orchestra with four controls, or cue a 24-second transit.',
 files,sound,visual,cover:await read('public/art/saturn.webp'),
 bindings:defaultBindings().map(b=>({...b,smooth:[125,95,65,135][Number(b.source[1])-1]})),
 voyage:[[.42,.31,.31,.34],[.20,.16,.15,.23],[.12,.07,.39,.31],[.54,.28,.66,.52],
         [.88,.86,.90,.69],[.96,1,.74,.83],[.68,.64,.43,.64]]})
const zip=pack(await encode(project))
assert.deepEqual(cleanProject(await decode(unpack(zip))),project)
await writeFile(dest,zip)
console.log(name,zip.length,'bytes',scenes.length,'scenes',tracks.length,'stems')

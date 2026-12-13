import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {modules} from '../scripts/modules.mjs'
import {build} from 'esbuild'
import {unzipSync} from 'fflate'
const {cleanProject,decode,unpack,pack,encode,blank,cleanBindings,copy,graphData}=await modules()
const output=await build({stdin:{contents:"export * from './src/control.ts';export * from './src/performances.ts'",resolveDir:process.cwd()},format:'esm',bundle:true,write:false})
const {Control,performances,performanceControls}=await import('data:text/javascript;base64,'+Buffer.from(output.outputFiles[0].contents).toString('base64'))
test('the portable panel pack has exactly the three scored sets in key order and matches every project',async()=>{
 const pack=unzipSync(await readFile('public/Ensemble-Panel-Trio.zip'))
 const modules=performances.filter(set=>set.module)
 const ids=modules.map(set=>set.module)
 assert.deepEqual(ids,['noel_portrait','saturn_eclipse','neon_shift'])
 assert.deepEqual(new TextDecoder().decode(pack['catalog.txt']).trim().split(/\r?\n/),ids)
 assert.deepEqual(Object.keys(pack).sort(),['catalog.txt',...ids.flatMap(id=>[id+'.pfm',id+'.json'])].sort())
 for(const {name,module} of modules){
  const source=unzipSync(await readFile('public/examples/'+name+'.pfensemble'))
  for(const file of [module+'.json',module+'.pfm'])assert.deepEqual(pack[file],source['panels/patterns/'+file])
  const meta=JSON.parse(new TextDecoder().decode(pack[module+'.json']))
  assert.equal(meta.slug,module)
  assert.equal(meta.abi,2)
  assert.equal(pack[meta.module].length,meta.size)
 }
})
test('Home and Share use the same unique performance links and sound controls',()=>{
 const links=new Map(performances.map(({hash,name})=>[hash,name]))
 assert.equal(links.size,performances.length)
 assert.deepEqual([...links],[['#christmas','Christmas Eve'],['#saturn','Saturn Eclipse'],['#neon','Neon Shift'],['#origin','Origin']])
 assert.deepEqual(performances.map(set=>set.key),['1','2','3','0'])
 assert.equal(links.has('#rain'),false)
 assert.deepEqual(performanceControls('neon').names,['Bass','Tone','Drums','Lift'])
 assert.match(performanceControls('neon').cue,/Express/)
 assert.deepEqual(performanceControls('orbit').names,['Strings','Light','Pulse','Space'])
 assert.deepEqual(performanceControls('carol').names,['Groove','Room','Keys','Bells'])
 assert.equal(performanceControls('classic'),undefined)
})
for(const {name,art,bpm,scenes,tracks} of performances)test(name+' restores audio, visuals, files and remixed bindings',async()=>{
 const source=await readFile('public/examples/'+name+'.pfensemble')
 const project=cleanProject(await decode(unpack(source)))
 assert.equal(project.name,name)
 assert.equal(project.sound.bpm,bpm)
 assert.equal(project.sound.scenes.length,scenes)
 assert.equal(project.sound.tracks.length,tracks)
 const cover=await readFile('public/art/'+art+'.webp')
 assert.equal(cover.toString('ascii',8,12),'WEBP')
 assert.ok(cover.equals(project.cover),'Home artwork matches the exported cover')
 if(name==='Christmas Eve'){
  assert.equal(project.files.length,4);assert.equal(project.sound.scenes.flatMap(s=>s.clips).filter(Boolean).length,88)
  assert.equal(project.voyage.length,7)
 }
 if(name==='Saturn Eclipse'||name==='Neon Shift'){
  const neon=name==='Neon Shift'
  const slug=neon?'neon_shift':'saturn_eclipse'
  assert.equal(project.sound.mix.profile,neon?'neon':'orbit')
  assert.equal(project.voyage.length,7)
  assert.deepEqual(project.visual.labels,neon?['Speed','Spectrum','Traffic','Boost']:['Tilt','Phase','Density','Roll'])
  const assets=new Map(project.files.map(f=>[f.name,f.bytes]))
  const panel=JSON.parse(new TextDecoder().decode(assets.get(slug+'.json')))
  assert.deepEqual(panel.knobs,project.visual.labels)
  assert.equal(assets.get(slug+'.pfm').length,panel.size)
  for(let i=1;i<=4;i++){
   const routes=project.bindings.filter(b=>b.source==='k'+i).map(b=>b.target)
   assert.ok(routes.includes('v'+i)&&routes.includes('a'+i))
  }
 }
 // An input-only knob turn interrupts a running cue without writing to the hub.
 const sound=[],writes=[]
 const remote=new Control({playing:true,setKnobs:k=>sound.push(k)},m=>writes.push(m),()=>{})
 remote.reset(project)
 const hardware=(hands,k)=>({connected:true,mode:'usb',k4:false,panels:[
  {uid:'input',id:1,on:true,hands,k},{uid:'display',id:2,on:true,screen:true,hands:10,k:[0,0,0,0]}]})
 remote.report(hardware(1,[110,220,330,440]));remote.tick(100)
 remote.cue();remote.beat(0,0,0)
 assert.ok(remote.journey)
 remote.report(hardware(2,[660,720,830,990]));remote.tick(200)
 assert.equal(remote.journey,null)
 for(let i=0;i<4;i++){
  assert.ok(sound.at(-1)[i]>sound[0][i],name+' sound K'+(i+1))
  assert.ok(remote.visual[i]>[.11,.22,.33,.44][i],name+' visual K'+(i+1))
 }
 assert.deepEqual(writes,[])
 const clip=project.sound.scenes[0].clips.find(Boolean)
 if(art==='origin'){
  assert.equal(clip,undefined);assert.equal(project.files.length,0)
  assert.equal(project.sound.scenes.flatMap(s=>s.clips).filter(Boolean).length,0)
  assert.deepEqual(project.visual.labels,['hue','speed','mode','freq'])
 }else project.sound.scenes[0].clips[1]=clip
 project.bindings[0].source='k2';project.name='Remix';project.sound.mix.master=-19
 const encoded=await encode(project)
 const restored=cleanProject(await decode(unpack(pack(encoded))))
 assert.deepEqual(restored,project)
 assert.equal(restored.bindings[0].source,'k2')
 assert.equal(restored.sound.mix.master,-19)
 const key=encoded.head.assets['visuals/main.glsl'], glsl=encoded.assets.get(key)
 glsl[0]^=1
 await assert.rejects(()=>decode(encoded),/damaged/)
})
test('Unsupported file versions, invalid routes, local IDs and broken files',async()=>{
 const p=blank()
 p.layout={panels:[{uid:'local-only',id:1}],ssid:'omit',port:'private'}
 const b=cleanProject(p)
 assert.deepEqual(b.layout,{panels:[{id:1}]})
 assert.throws(()=>cleanBindings([...b.bindings,b.bindings[0]],b.sound))
 assert.throws(()=>cleanBindings([{...b.bindings[0],source:'cc:17:45'}],b.sound))
 assert.throws(()=>cleanProject({...b,files:[{name:'../x.pfm',bytes:new Uint8Array(12)}]}))
 const e=await encode(b);e.head.version=99
 assert.throws(()=>unpack(pack(e)))
 assert.throws(()=>unpack(new Uint8Array([12,90,245])))
 assert.throws(()=>graphData({nodes:[{id:'n1',type:'cc'}],links:[{a:'n1',b:'n2',i:1,o:1}]}))
})
function rig(){
 const sent=[],m={setKnobs:()=>{}}
 const c=new Control(m,msg=>sent.push(msg),()=>{})
 const report=(connected=true)=>({mode:'usb',connected,k4:true,panels:[{uid:'a',id:1,on:true,hands:1,k:[350,450,550,650]},{uid:'b',id:2,on:true,k:[0,0,0,0]}]})
 const p=blank()
 c.reset(p);c.report(report())
 return {c,p,report,sent}
}
test('Project and knob changes stay local until bound, disconnect drops the target',()=>{
 const {c,sent,report}=rig()
 c.move(1,.6);assert.equal(sent.length,0)
 c.bind('a');c.move(0,.7);assert.deepEqual(sent.pop(),{type:'knobs',uid:'a',k:[700,null,null,null]})
 c.move(3,.9);assert.equal(sent.length,0)
 c.report(report(false));c.report(report());c.move(0,.8)
 assert.equal(sent.length,0);assert.equal(c.selected,'')
})
test('A live deck change preserves the hardware input, CCs and existing write permission without sending resets',()=>{
 for(const returnPath of [false,true]){
  const {c,sent}=rig()
  c.bind('a',returnPath)
  c.midi(5,44,127);c.tick(10)
  const next=blank()
  next.bindings[0].source='cc:5:44'
  const player={setKnobs:k=>assert.equal(k[0],.35)}
  const incoming=new Control(player,()=>assert.fail('standby must never send'),()=>{})
  incoming.reset(next);incoming.k=c.k.slice();incoming.cc=c.cc;incoming.tick(50)
  incoming.beat(0,0,0)
  c.adopt(incoming);c.tick(65)
  assert.equal(c.project,next);assert.equal(c.player,player)
  assert.equal(c.panel.uid,'a');assert.equal(c.selected,returnPath?'a':'')
  assert.equal(c.visual[0],1);assert.equal(c.audio[0],.35)
  assert.equal(sent.length,0)
  c.move(1,.88)
  assert.equal(sent.length,returnPath?1:0)
 }
})
test('Learn changes a routing once, reverses, and handles live pedals independently',()=>{
 const {c,p}=rig()
 c.learn=source=>{p.bindings[0]={...p.bindings[0],source,smooth:0,min:1,max:0};c.learn=null}
 c.midi(9,21,127);c.tick(10)
 assert.equal(c.visual[0],0);c.midi(9,21,0);c.tick(100)
 assert.equal(c.visual[0],1)
 const clone=copy(p);clone.bindings[0].min=.8
 assert.equal(p.bindings[0].min,1)
})
test('8-bar journey returns all 4 controls exactly and a human turn cancels motion',()=>{
 const {c,p,report}=rig()
 c.bind('a');c.external=true;p.voyage=Array.from({length:7},()=>[.2,.3,.4,.5])
 const before=c.k.slice();c.cue()
 for(let n=0;n<=32;n++)c.beat(1,n%4,0)
 assert.equal(c.journey,null);assert.deepEqual(c.k,before)
 c.cue();c.beat(0,0,0)
 const s=report();s.panels[0].hands++;c.report(s)
 assert.equal(c.journey,null)
})


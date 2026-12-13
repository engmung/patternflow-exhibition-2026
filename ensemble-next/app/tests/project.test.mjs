import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {modules} from '../scripts/modules.mjs'
import {build} from 'esbuild'
const {cleanProject,decode,unpack,pack,encode,blank,cleanBindings,copy,graphData}=await modules()
const output=await build({entryPoints:['src/control.ts'],format:'esm',bundle:true,write:false})
const {Control}=await import('data:text/javascript;base64,'+Buffer.from(output.outputFiles[0].contents).toString('base64'))
for(const name of ['Christmas Eve','After Rain'])test(name+' restores audio, visuals, files and remixed bindings',async()=>{
 const source=await readFile('public/examples/'+name+'.pfensemble')
 const project=cleanProject(await decode(unpack(source)))
 assert.equal(project.name,name)
 assert.ok(project.cover.length>10000)
 if(name==='Christmas Eve'){
  assert.equal(project.files.length,4);assert.equal(project.sound.scenes.flatMap(s=>s.clips).filter(Boolean).length,88)
  assert.equal(project.voyage.length,7)
 }
 const clip=project.sound.scenes[0].clips.find(Boolean)
 project.sound.scenes[0].clips[1]=clip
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


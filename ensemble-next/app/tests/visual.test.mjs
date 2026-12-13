import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'
import { webcrypto } from 'node:crypto'
import { unzipSync } from 'fflate'

// Only first-party modules run in this test harness. Candidate payloads are
// always parsed as data and never handed to a script loader.
const base = fileURLToPath(new URL('..',import.meta.url))
const bundle=buildSync({
  stdin:{contents:'export * from "./src/visual"; export * from "./src/ai";export {cleanProject} from "./src/project"',resolveDir:base},
  bundle:true,format:'iife',globalName:'entry',write:false,loader:{'.css':'empty'}
}).outputFiles[0].text
const sandbox=vm.createContext({console,atob,btoa,performance,setTimeout,clearTimeout,TextEncoder,TextDecoder,crypto:webcrypto})
sandbox.window=sandbox
for(const item of ['runtime/library','runtime/synth']) {
  const source=readFileSync(new URL('../public/'+item+'.js',import.meta.url),'utf8')
  vm.runInContext(source,sandbox)
}
const winter=unzipSync(readFileSync(new URL('../public/examples/Christmas Eve.pfensemble',import.meta.url)),{filter:file=>file.name==='visuals/main.glsl'})
sandbox.ATELIER={glsl:new TextDecoder().decode(winter['visuals/main.glsl'])}
vm.runInContext(bundle,sandbox)
const {getVisuals,validateVisual,examples,readResponse,buildCandidate,cleanProject,createVisual}=sandbox.entry
const original=sandbox.PFLibrary.clean(sandbox.PFVoices.after())
const project={sound:original,visual:getVisuals()[0],bindings:[]}

test('published Glass Harbor example builds a playable project with the documented mappings',async()=>{
  const authoring=file=>readFileSync(new URL('../public/authoring/'+file,import.meta.url),'utf8')
  const schema=JSON.parse(authoring('ai.schema.json'))
  assert.equal(schema.$schema,'https://json-schema.org/draft/2020-12/schema')
  const raw=readResponse(authoring('example.json'))
  const draft=await buildCandidate(raw,project)
  const assembled=cleanProject({...project,...draft})
  assert.equal(assembled.name,'Glass Harbor')
  assert.equal(assembled.visual.glsl,raw.visual.glsl)
  assert.equal(assembled.sound.tracks.length,4)
  assert.deepEqual(Array.from(assembled.sound.scenes,s=>s.bars),[8,10,8])
  assert.equal(assembled.sound.scenes[0].clips[3],null)
  for(const [i,scene] of assembled.sound.scenes.entries()) {
    for(const [j,clip] of scene.clips.entries()) if(clip) {
      const pcm=Buffer.from(clip.src.split(',')[1],'base64')
      assert.equal(pcm.toString('ascii',0,4),'RIFF')
      assert.equal(pcm.toString('ascii',8,12),'WAVE')
      assert.ok(pcm.subarray(44).some(byte=>byte!==0))
      assert.deepEqual(Array.from(clip.seq.steps),Array.from(raw.sound.scenes[i].clips[j].steps))
    }
  }
  const destinations=new Map(assembled.bindings.map(b=>[b.target,b]))
  assert.equal(destinations.size,11)
  assert.equal(destinations.get('room').source,'k2')
  assert.ok(destinations.get('tone').min>destinations.get('tone').max)
  assert.equal(destinations.get('track:chime').source,'k4')
  assert.equal(project.sound,original)
})

test('gallery preserves Aurora, single-pass works and existing art is deduplicated',()=>{
  const all=getVisuals()
  assert.equal(all.length,3)
  assert.equal(all[0].kind,'panel')
  for(const v of all)assert.equal(validateVisual(v).glsl,v.glsl)
  assert.equal(getVisuals(all[2],[all[2],all[0]]).length,3)
})

test('only GLSL can enter a visual and JavaScript attributes cannot reach PFStage',()=>{
  const valid=getVisuals()[1]
  for(const v of [{code:'void x(){}'},{script:' '},{src:'other'},{kind:'js'},{glsl:'void mainImage(){} function start(){}'},
    {glsl:valid.glsl+'\nwhile(true){}'},{glsl:'#include "file"\\n'+valid.glsl},{labels:['one']},{glsl:'// void mainImage(){}'}])
    assert.throws(()=>validateVisual({...valid,...v}))
})

test('fenced JSON, synthesized loops, revision, and project validation preserve the original tracks',async()=>{
  const raw=readResponse('```json\n'+JSON.stringify(examples[0])+'\n```')
  const proposal=await buildCandidate(raw,project)
  const assembled=cleanProject({...project,...proposal})
  assert.equal(assembled.visual.name,'After Rain')
  assert.deepEqual(Array.from(assembled.sound.scenes,s=>s.bars),[8,10,8])
  assert.equal(assembled.bindings.length,8)
  for(const scene of assembled.sound.scenes) for(const clip of scene.clips) {
    assert.match(clip.src,/^data:audio\/wav;base64,UklGR/)
    assert.equal(clip.seq.steps.length,16)
    assert.equal(clip.bars,1)
    assert.equal(clip.seq.swing,.16)
  }
  const visualOnly=await buildCandidate(examples[1],assembled)
  assert.equal(visualOnly.visual.name,'Lumen Weave')
  assert.equal(Object.keys(visualOnly).join(','),'visual')
  assert.equal(project.sound.tracks.length,7)
  assert.equal(project.visual.kind,'panel')
})

test('bad clips, device addresses, duplicate targets and extra fields are rejected before application',async()=>{
  const sample=()=>JSON.parse(JSON.stringify(examples[0]))
  for(const mutate of [
    v=>v.sound.scenes[0].clips[0].steps.pop(),
    v=>v.sound.scenes[0].clips[0].voice='unknown',
    v=>v.sound.scenes[0].clips[0].src='file:///sample',
    v=>v.sound.tracks[1].id=v.sound.tracks[0].id,
    v=>v.sound.bpm=900,v=>v.sound.scenes[1].clips.pop(),
    v=>v.bindings[0].source='cc:20:200',
    v=>v.bindings[1].target=v.bindings[0].target,
    v=>v.bindings[1].target='track:noSuchTrack',
    v=>v.bindings[2].smooth=-1,v=>v.bindings[0].source='x',
    v=>v.network={address:'local'},v=>v.visual.script='unknown'
  ]) {
    const proposal=sample();mutate(proposal)
    await assert.rejects(buildCandidate(proposal,project))
  }
  await assert.rejects(buildCandidate(sample(),project,()=>true),/Cancelled/)
})

test('popup hosts render at 1080p with normalized controls and beat pulses, then release the stage',()=>{
  const calls=[]
  const doc={defaultView:{closed:false},createElement(){return {style:{},append(){},remove(){calls.push('removed')}}}}
  sandbox.document={...doc}
  sandbox.PFStage=()=>({
    layout:(_,upright,opts)=>calls.push(opts),
    open:pic=>{calls.push(pic);return ''},
    frame:(dt,t,k,known,pulses)=>{calls.push({dt,t,k,known,pulses});return ''},
    close:()=>calls.push('closed')
  })
  const host={ownerDocument:doc,append(){},dataset:{}}
  const preview=createVisual(host,project.visual)
  assert.equal(calls[0].resW,1920);assert.equal(calls[0].resH,1080)
  assert.equal(calls[0].previewCap,false)
  assert.equal(calls[1].use,'glsl')
  preview.frame(1010,[0,.5,1,1.3],[.7,.5,.365,1])
  assert.deepEqual(Array.from(calls[2].k),[0,.5,1,1])
  assert.deepEqual(Array.from(calls[2].pulses),[.7,.5,.365,1])
  preview.destroy();preview.destroy()
  assert.deepEqual(calls.slice(3),['closed','removed'])
})

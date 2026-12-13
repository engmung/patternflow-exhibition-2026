// Exercise the DOM module without opening a browser, requesting a device or
// sending any audio. The DOM double models only properties this editor uses.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { webcrypto as crypto } from 'node:crypto'
import vm from 'node:vm'
import ts from 'typescript'
const compile=file=>ts.transpileModule(readFileSync(new URL('../src/'+file+'.ts',import.meta.url),'utf8'),
  { compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS} }).outputText
const code=compile('sound'),performanceModule=compile('performances')
class El {
  dataset={};style={setProperty(){}};attrs={};children=[];className='';value='';disabled=false
  clientWidth=1000;clientHeight=380;scrollLeft=0;scrollTop=0;offsetLeft=0;offsetTop=0
  classList={add:n=>this.toggle(n,true),remove:n=>this.toggle(n,false),toggle:(n,v)=>this.toggle(n,v)}
  toggle(n,v){const items=new Set(this.className.split(' '));if(v)items.add(n);else items.delete(n);this.className=[...items].join(' ')}
  constructor(tag){this.tag=tag}
  setAttribute(n,v){this.attrs[n]=v}
  append(...kids){this.children.push(...kids)}
  add(kid){this.append(kid)}
  replaceChildren(...kids){this.children=kids}
  remove(){this.removed=true}
  get textContent(){return this.children.map(c=>c instanceof El?c.textContent:c).join('')}
  set textContent(v){this.children=[String(v)]}
  get valueAsNumber(){return Number(this.value)}
  checkValidity(){return true}
  getContext(){return {fillRect(){},clearRect(){}}}
  click(){assert(!this.disabled);this.onclick?.()}
  flat(){return [this,...this.children.filter(c=>c instanceof El).flatMap(c=>c.flat())]}
}
function mount(){
  const jobs=new Set(),calls={changes:[],learn:[],play:[],errors:[],apply:0}
  const labels={exports:{}}
  vm.runInNewContext(performanceModule,labels)
  const w=vm.createContext({crypto,Blob,btoa,atob,console,exports:{},require(id){if(id==='./performances')return labels.exports},
    setInterval(fn){jobs.add(fn);return fn},clearInterval(fn){jobs.delete(fn)},
    FileReader:class {async readAsDataURL(blob){
      this.result='data:'+blob.type+';base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64')
      this.onload()
    }},
    Option:class extends El{constructor(t,v){super('option');this.textContent=t;this.value=v}},
    OfflineAudioContext:class{async decodeAudioData(){return {duration:2,getChannelData:()=>new Float32Array(2000)}}},
    document:{createElement:t=>new El(t)}})
  w.window=w
  for(const script of ['library','engine','synth']){
    vm.runInContext(readFileSync(new URL('../public/runtime/'+script+'.js',import.meta.url),'utf8'),w)
  }
  vm.runInContext(code,w)
  const pack=w.PFLibrary.clean({name:'Session',bpm:120,tracks:[{name:'B',gain:0,color:'#abcdef'}],scenes:[{name:'A',bars:8,clips:[null]}]})
  const host=new El('host'), player={apply(){calls.apply++},idx:0}
  const cleanup=w.exports.mountSound(host,{
    pack,player,play:i=>calls.play.push(i),changed:b=>calls.changes.push(b),learn:v=>calls.learn.push(v),notify:m=>calls.errors.push(m)})
  const all=()=>host.flat()
  const get=(pred,label)=>{const x=all().find(pred);assert(x,'missing '+label);return x}
  const click=label=>get(e=>e.tag==='button'&&(e.textContent===label||e.title===label),label).click()
  const group=cls=>all().filter(e=>e.className.split(' ').includes(cls))
  return {pack,calls,cleanup,click,group,jobs,all,get,L:w.PFLibrary}
}
test('matrix creates playable steps, keeps track IDs across moves, switches effects, and releases its timer',()=>{
  const {pack,calls,cleanup,click,group,jobs,get,L}=mount()
  assert.equal(group('snd-step').length,16)
  group('snd-step')[3].click();click('Apply steps')
  assert(pack.scenes[0].clips[0].seq.steps[3]>0)
  click('Launch A');assert.deepEqual(calls.play,[0])
  click('Mute');assert.equal(pack.mix.tracks[0].mute,true)
  click('Solo');assert.equal(pack.mix.tracks[0].solo,true)
  const gain=get(e=>e.attrs['aria-label']==='Gain','gain')
  gain.value='-10';gain.oninput();gain.onchange()
  assert.equal(pack.mix.tracks[0].gain,-10);assert(calls.apply>=3)
  click('Learn');assert.equal(calls.learn[0],'track:'+pack.tracks[0].id)
  click('Effects');click('Mono');click('Learn')
  assert.equal(pack.mix.mono,false);assert.equal(calls.learn[1],'room')
  click('+ Track');const added=pack.tracks[1].id
  click('← Left');assert.equal(pack.tracks[0].id,added)
  assert.equal(pack.mix.tracks[1].gain,-10);assert.equal(pack.scenes[0].clips[0],null)
  click('+ Scene');assert.equal(pack.scenes.length,2);assert.equal(pack.looks.length,2)
  click('Duplicate');assert.equal(pack.scenes.length,3)
  click('Delete scene');click('Confirm deletion');assert.equal(pack.scenes.length,2)
  assert.equal(group('snd-slot').length,4);assert.equal(calls.errors.length,0)
  assert.doesNotThrow(()=>L.clean(pack));assert(calls.changes.includes(true))
  for(const cb of jobs)cb();cleanup();assert.equal(jobs.size,0)
})
test('drop replaces only the addressed slot, trims persist and a late read cannot change an unmounted editor',async()=>{
  const {pack,cleanup,click,group,calls,get,L}=mount()
  // Library is immutable. Simulate FileReader instead of patching its audio implementation.
  const file=new Blob([Buffer.from('RIFF0000WAVE1234')]);file.name='clip.wav'
  const ev={preventDefault(){},dataTransfer:{files:[file]}}
  click('+ Track')
  group('snd-slot')[1].ondrop(ev)
  await new Promise(r=>setImmediate(r))
  assert.match(calls.errors.shift(),/clip.wav .*1 bar estimated/)
  assert.deepEqual(calls.errors,[])
  assert.equal(pack.scenes[0].clips[0],null)
  assert.equal(pack.scenes[0].clips[1]?.bars,1)
  const trim=get(e=>e.attrs['aria-label']==='Start','trim start')
  trim.value='.25';trim.oninput();trim.onchange()
  assert.equal(L.clean(pack).scenes[0].clips[1].trimStart,.25)
  group('snd-slot')[0].ondrop(ev)
  cleanup()
  await new Promise(r=>setImmediate(r))
  assert.equal(pack.scenes[0].clips[0],null)
  assert.deepEqual(calls.errors,[])
})


// Exercise the real device console, bridge and bundled WASM hub without a
// browser, network access or connected equipment. Only DOM and time are virtual.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { File } from 'node:buffer'
import { webcrypto } from 'node:crypto'
import { MessageChannel } from 'node:worker_threads'
import { setImmediate as turn } from 'node:timers/promises'
import vm from 'node:vm'

const read = file => readFileSync(new URL('../public/rig/' + file, import.meta.url), 'utf8')
const index = read('index.html')
const scripts = [...index.matchAll(/<script src="([^"]+)"/g)].map(([,path]) =>
  [path, new vm.Script(read(path), {filename:path})])

// Canvas drawing, CSS and focus are intentionally outside these transport tests.
const noop = () => {}
const inert = new Proxy(noop, {
  get(_, key) {
    if (key === Symbol.iterator) return [][Symbol.iterator].bind([])
    if (key === Symbol.toPrimitive) return () => ''
    if (key === 'length') return 0
    if (key !== 'then') return inert
  },
  apply: () => inert
})

function dom() {
  const elements = new Map()
  function make(id = '') {
    const node = {
      id, hidden:false, open:false, checked:false, disabled:false, dataset:{}, style:inert, tagName:'DIV', classList:inert,
      attributes:[], children:[], childNodes:[], options:[], listeners:{},
      scrollTop:0, scrollHeight:0, width:1200, height:600, clientWidth:1200, clientHeight:600,
      parentElement:inert, parentNode:inert, value:'', innerHTML:'', textContent:'',
      showModal() { this.open = true },
      close() { this.open = false },
      add(o) {
        this.options.push(o)
        this.length = this.options.length
        if (o.selected) this.value = String(o.value)
      },
      querySelectorAll:() => [], querySelector:k => byId(k), getContext:() => inert,
      getBoundingClientRect:() => ({width:1200,height:600,left:0,top:0}),
      getAttribute:() => null, contains:() => false,
      addEventListener(name, f) { this.listeners[name] = f },
      appendChild(c) { this.children.push(c); return c },
      append(...kids) { this.children.push(...kids) },
      replaceChildren(...kids) { this.children.splice(0,this.children.length,...kids) }
    }
    return new Proxy(node, {get:(target,k) => k in target ? target[k] : inert})
  }
  function byId(id) {
    if (!elements.has(id)) elements.set(id,make(id))
    return elements.get(id)
  }
  return {
    body:make('body'),documentElement:make('html'),activeElement:make('focused'),
    createElement:() => make(), createTextNode:t => t, getElementById:byId,
    querySelector:byId, querySelectorAll:() => [], addEventListener:noop
  }
}

async function until(check, label) {
  const deadline = performance.now() + 4000
  while (!check()) {
    assert.ok(performance.now() < deadline, 'Timed out waiting for ' + label)
    await turn()
  }
}

async function openRig(t, count, protocol = 'file:') {
  const document = dom()
  const el = document.getElementById
  el('demo-count').value = String(count)
  el('demo-lat').value = '5'
  el('demo-loss').value = '0'
  const channels = []
  function channel() {
    const pair = new MessageChannel()
    channels.push(pair)
    return pair
  }
  t.after(() => channels.forEach(c => { c.port1.close(); c.port2.close() }))
  let now = 1000, io, bridge, handshake
  const origin = protocol === 'file:' ? 'null' : 'https://ensemble.test'
  const world = {
    document, console, navigator:{}, parent:{}, location:{protocol, origin, hash:''},
    localStorage:{getItem:() => null, setItem:noop, removeItem:noop}, sessionStorage:inert,
    performance:{now:() => now}, requestAnimationFrame:noop, cancelAnimationFrame:noop,
    setTimeout:noop, clearTimeout:noop, setInterval:noop, clearInterval:noop,
    addEventListener(name,fn) { if (name === 'message') handshake = fn },
    removeEventListener:noop, getComputedStyle:() => inert,
    ResizeObserver:class { observe() {} }, MutationObserver:class { observe() {} },
    matchMedia:() => ({matches:false,addEventListener:noop}),
    Option:class { constructor(text, value, _, selected) { Object.assign(this,{text,value,selected}) } },
    MessageChannel:channel, atob, btoa, WebAssembly, Uint8Array, TextEncoder, TextDecoder,
    crypto:webcrypto, structuredClone, File, Blob, URL, URLSearchParams,
    innerWidth:1200, innerHeight:600, devicePixelRatio:1
  }
  world.window = world
  if(protocol==='about:'){
    world.location.href='about:srcdoc'
    world.location.origin='null'
    world.origin='file://'
    world.parent={location:{protocol:'file:'},navigator:{}}
  }
  const ctx = vm.createContext(world)
  vm.runInContext('Math.random = () => 0.35',ctx)
  for (const [file, script] of scripts) {
    script.runInContext(ctx)
    if (file === 'Core/bridge.js') {
      // Observe the public adapter without rewriting the console under test.
      const create = world.PFRigBridge
      world.PFRigBridge = adapter => {
        io = adapter
        bridge = create(adapter)
        return bridge
      }
    }
  }
  assert.ok(io && handshake, 'the normal HTML startup loads the bridge')
  const s = io.state()
  await until(() => s.connected, 'WASM startup')
  assert.equal(s.mode,'demo')
  const commands = [], received = []
  const transport = s.transport
  const originalSend = transport.send.bind(transport)
  transport.send = text => {
    commands.push(JSON.parse(text))
    originalSend(text)
  }
  const {port1:host, port2:rig} = channel()
  host.onmessage = ({data}) => received.push(data)
  const event = {source:world.parent, origin:world.origin??origin, data:{type:'pf-connect'}, ports:[rig]}
  handshake({...event, source:{}})
  if (protocol !== 'file:') handshake({...event, origin:'https://other.test'})
  await turn()
  assert.equal(received.length,0)
  handshake(event)
  await until(() => received.some(m => m.type === 'page'), 'parent handshake')
  assert.deepEqual(received.slice(0,3).map(m => m.type), ['status','graph','page'])
  const first = received[0]
  assert.equal(first.connected,true)
  assert.equal(first.mode,'demo')
  const latest = type => received.findLast(m => m.type === type)
  function advance(ms = 1500) {
    for (let elapsed = 0; elapsed < ms; elapsed += 50) {
      now += 50
      transport.tick()
      bridge.tick(now)
    }
  }
  // A capture after each command acts as a barrier on the same ordered port.
  async function send(...messages) {
    const start = received.length
    for (const msg of messages) host.postMessage(msg)
    host.postMessage({type:'capture'})
    await until(() => received.slice(start).some(m => m.type === 'capture' || m.type === 'error'),'capture')
    const err = received.slice(start).find(m => m.type === 'error')
    assert.equal(err,undefined,err?.message)
    return latest('capture')
  }
  advance(4000)
  await until(() => latest('status').panels.length === count, 'device discovery')
  assert.equal(s.panels.size,count)
  async function expectError(message,pattern) {
    const start = received.length
    host.postMessage(message)
    await until(() => received.slice(start).some(m => m.type === 'error'),'refusal')
    assert.match(latest('error').message,pattern)
  }
  return {s, el, world, send, advance, commands, latest, received, transport, bridge, expectError, io,
    linkWatch:io.linkWatch}
}

test('Rig starts in Demo, follows seven workspaces and targets only named online devices', async t => {
  const {s, send, advance, commands, latest, received} = await openRig(t,10,'https:')
  for (const page of ['stage','patterns','nodes','midi','shows','setup','panels']) {
    await send({type:'page',page})
    assert.equal(latest('page').page,page)
    assert.equal(s.page,page)
  }
  await send({type:'watch',on:true})
  assert.equal(commands.findLast(m => m.c === 'mon').on,true)
  await send({type:'watch',on:false})
  assert.equal(commands.findLast(m => m.c === 'mon').on,false)
  const panel = latest('status').panels[0]
  assert.equal(latest('status').k4,true)
  const k = [99,300,null,800]
  commands.length = 0
  await send({type:'knobs',uid:'all',k}, {type:'knobs',uid:'missing',k}, {type:'knobs',k})
  assert.equal(commands.length,0)
  const target = Array.from(s.panels.values()).find(p => p.uid === panel.uid)
  target.on = false
  await send({type:'knobs',uid:panel.uid,k})
  assert.equal(commands.length,0)
  target.on = true
  const start = received.length
  await send({type:'knobs',uid:panel.uid,k})
  assert.deepEqual(commands.shift(), {c:'set',to:panel.uid,k:[99,300,null,null]})
  advance(1000)
  await send()
  const statuses = received.slice(start).filter(m => m.type === 'status')
  assert.ok(statuses.length > 0 && statuses.length <= 10)
  const updated = latest('status').panels.find(p => p.uid === panel.uid)
  assert.deepEqual(updated.k,[99,300,panel.k[2],panel.k[3]])
})

test('Rig stages a graph and local pattern and show files without writing to the hub', async t => {
  const {world, commands, send, advance, latest} = await openRig(t,10)
  const graph = {
    nodes:[world.PFG.create('cc','n1',10,10),world.PFG.create('out','n2',240,30)],
    links:[{a:'n1',o:0,b:'n2',i:0}],view:{x:0,y:0,z:1}
  }
  const bytes = world.PFS.write({
    title:'Test',id:'test',length:200,loop:true,
    tracks:[0,1,2,3].map(() => [{t:0,v:512}]),events:[{t:0,pattern:'frost'}]
  })
  const files = [
    {name:'frost.pfm',bytes:Uint8Array.of(1,2,3)},
    {name:'frost.json',bytes:new TextEncoder().encode('{"name":"Frost"}')},
    {name:'test.pfs',bytes}
  ]
  commands.length = 0
  const result = await send({type:'graph',graph},{type:'assets',files},{type:'page',page:'nodes'})
  advance()
  assert.deepEqual(result.graph,structuredClone(graph))
  assert.deepEqual(latest('graph').graph,result.graph)
  assert.deepEqual(result.files.slice(0,2),files.slice(0,2))
  assert.equal(result.files.length,3)
  assert.equal(world.PFS.read(result.files[2].bytes).title,'Test')
  assert.equal(commands.filter(m => m.c === 'graph' && m.op !== 'get').length,0)
  assert.equal(commands.filter(m => m.c === 'set' || m.c === 'scene' || m.op === 'put').length,0)
})

test('24-device project capture, logical remapping and explicit scene restore use three 8-entry batches', async t => {
  const {s, el, send, commands, transport, advance, latest} = await openRig(t,24)
  const panels = latest('status').panels
  await send({type:'knobs',uid:panels[0].uid,k:[99,300,null,null]})
  advance()
  transport.send(JSON.stringify({c:'scene',op:'save',slot:1,nodes:false}))
  advance()
  const capture = await send()
  assert.equal(capture.layout.panels.length,24)
  assert.equal(capture.scenes[0].complete,true)
  assert.equal(capture.scenes[0].entries.length,24)
  const serialized = JSON.stringify(capture)
  for (const p of panels) assert.ok(!serialized.includes(p.uid))
  commands.length = 0
  await send({type:'stage',layout:capture.layout,scenes:capture.scenes})
  assert.equal(commands.length,0)
  el('project-open').listeners.click()
  const dialog = el('project-dialog')
  const apply = el('project-apply')
  assert.equal(dialog.open,true)
  assert.equal(apply.disabled,true)
  const dst = el('project-parts').children.at(-1).children.at(-1)
  assert.ok(!dst.options.some(option => String(option.value) === '1'), 'occupied slot is excluded')
  dst.value = '4'
  const [a,b] = el('project-match').children.map(row => row.children.at(-1))
  const old = a.value
  a.value = b.value
  dialog.onchange()
  assert.equal(apply.disabled,true,'duplicate target is rejected')
  b.value = old
  dialog.onchange()
  assert.equal(apply.disabled,false)
  assert.equal(commands.length,0,'review has no side effects')
  apply.onclick()
  advance()
  const writes = commands.filter(m => m.c === 'scene' && m.op === 'put')
  assert.deepEqual(writes.map(m => [m.slot,m.at,m.e.length]),[[4,0,8],[4,8,8],[4,16,8]])
  assert.equal(s.scn.u[4],24)
  const row = s.scn.data[4].e.find(r => r[0] === panels[1].uid)
  assert.deepEqual(Array.from(row.slice(2,4)),[99,300])
  assert.equal(s.scn.u[1],24)
})

async function catalog(rig, uid, request, session = rig.latest('status').session, refresh = false) {
  await rig.send({type:'set-catalog',uid,session,request,refresh})
  await until(() => rig.latest('set-catalog')?.request === request,'pattern list')
  return rig.latest('set-catalog')
}

test('Installed pattern recall reads a physical inventory once and changes only the selected WASM panel', async t => {
  const rig = await openRig(t,4,'https:')
  const {send, advance, commands, latest} = rig
  const {session,panels} = latest('status')
  const {uid,pc} = panels[0]
  assert.equal(pc,8)
  commands.length = 0
  const {items,error} = await catalog(rig,uid,1)
  assert.equal(error,undefined)
  assert.equal(items.length,8)
  assert.deepEqual(items[0],{index:0,name:'Origin',module:''})
  assert.deepEqual(items.slice(4),[
    {index:4,name:'NOEL SPIRE R',module:'noel_portrait'},
    {index:5,name:'NOEL SPIRE L',module:'noel_flip'},
    {index:6,name:'Saturn Eclipse',module:'saturn_eclipse'},
    {index:7,name:'Neon Shift',module:'neon_shift'}
  ])
  assert.deepEqual((await catalog(rig,uid,2)).items,items)
  assert.deepEqual(commands.map(({c,to,m,path})=>({c,to,m,path})),[{c:'http',to:uid,m:'GET',path:'/api/patterns'}])
  commands.length = 0
  for (const index of [6,7,4,0]) {
    const request = 10+index
    await send({type:'set-recall',uid,session,request,...items[index],turn:true,k:[30,40,50,60]})
    assert.deepEqual(latest('set-recall'),{type:'set-recall',session,request,uid,index,ok:true})
    assert.deepEqual(commands.splice(0),[{c:'set',to:uid,pat:index}])
    advance(1000)
    await send()
    const result = latest('status').panels
    const current = result.find(p => p.uid === uid)
    assert.equal(current.pat,index)
    assert.equal(current.tp,index)
    assert.equal(current.pn,items[index].name)
    for (const p of result) {
      const prev = panels.find(a=>a.uid===p.uid)
      if (p.uid !== uid) assert.equal(p.pat,prev.pat)
      assert.deepEqual(p.k,prev.k)
    }
  }
})

test('Fresh pattern reads identify only a reported active slot, never a cached or simulated selection', async t => {
  const rig = await openRig(t,1)
  const {s, io, latest, bridge, commands} = rig
  const [{uid}] = latest('status').panels
  commands.length = 0
  assert.equal('active' in await catalog(rig,uid,1),false,'Demo cannot verify a physical registry')

  // Retain the real relayed GET, adding the field only the panel firmware supplies.
  s.mode = 'usb'
  bridge.reset()
  bridge.seen(s.panels.values().next().value)
  bridge.tick(5500)
  await rig.send()
  const {session} = latest('status')
  const read = io.panelList
  let active = 0
  io.panelList = async (...args) => ({...await read(...args),active})
  assert.equal((await catalog(rig,uid,2,session)).active,0)
  active = 6
  assert.equal('active' in await catalog(rig,uid,3,session),false,'cached items do not prove what is running')
  assert.equal(commands.length,2)
  assert.equal((await catalog(rig,uid,4,session,true)).active,6)
  let request = 4
  for (active of [-1,8,'6',null,255,undefined]) {
    const result = await catalog(rig,uid,++request,session,true)
    assert.equal('active' in result,false)
    assert.equal(result.items.length,8)
  }
  assert.ok(commands.every(m=>m.c==='http' && m.m==='GET' && m.to===uid && m.path==='/api/patterns'))
})

test('Current Screen uses only a live physical reference and never sends a duplicate panel command', async t => {
  const rig = await openRig(t,3)
  const {send, advance, latest, commands} = rig
  const {session,panels} = latest('status')
  const [ref,other] = panels.map(p=>p.uid)
  const item = (await catalog(rig,ref,1)).items[7]
  await send({type:'screen',on:true,uid:'',fps:48})
  advance(800)
  await send()
  const {uid} = latest('status').display
  commands.length = 0
  assert.ok((await catalog(rig,uid,2)).error)
  const cue = {type:'set-recall',uid,session,request:3,ref,...item}
  for (const override of [{ref:undefined},{ref:uid},{ref:other},{uid:ref},{module:'ignored'},{index:6}]) {
    await send({...cue,...override})
    assert.equal(latest('set-recall').ok,false)
  }
  assert.equal(commands.length,0)
  await send(cue)
  assert.equal(latest('set-recall').ok,true)
  assert.deepEqual(commands,[{c:'set',to:uid,pat:7}])
  advance(1000)
  await send()
  assert.equal(latest('status').display.pat,7)
  await send({type:'screen',on:false},cue)
  assert.equal(latest('set-recall').ok,false)
  assert.equal(commands.filter(m=>m.c === 'set').length,1)
})

test('WASM panel turns propagate through the hub and linked screen to a single final PC destination',async t=>{
  const {build}=await import('esbuild')
  const {outputFiles}=await build({entryPoints:['src/panel-cues.ts'],bundle:true,format:'esm',write:false})
  const {PanelCues}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'))
  const rig=await openRig(t,1,'about:')
  const {transport,send,advance,latest,received}=rig
  const physical=latest('status').panels[0].uid
  transport.send(JSON.stringify({c:'cfg',plink:'sync',k4:false}))
  await send({type:'screen',on:true,uid:'',fps:55})
  advance(900);await send()
  const out=[],cues=new PanelCues(m=>out.push(m),assert.fail)
  cues.report(latest('status'),0)
  assert.ok(cues.scan(physical))
  const query=out.pop()
  cues.receive(await catalog(rig,physical,query.request,query.session,true),5)
  assert.ok(cues.enable(physical,true))
  cues.linkScreen=true
  assert.ok(cues.linkScreen)
  let now=10
  async function step(pat){
    const at=received.length
    transport.send(JSON.stringify({c:'set',to:physical,pat,turn:true}))
    advance(200);await send({type:'screen-frame',fps:55})
    now+=200
    for(const m of received.slice(at))if(m.type==='status')cues.report(m,now)
    assert.equal(latest('status').display.pat,pat)
  }
  await step(4)
  assert.equal(cues.nextFollow(now,'origin','',false,false),null)
  await step(6)
  assert.equal(cues.nextFollow(now+230,'origin','',false,false),'saturn')
  now+=230
  await step(7)
  assert.equal(cues.nextFollow(now,'origin','saturn',false,false),'wait')
  await step(0)
  assert.equal(cues.nextFollow(now+260,'saturn','',false,false),'origin')
  assert.deepEqual(out,[])
})

test('Pattern recall rejects forged selections, busy transfers, stale sessions, lost panels and changed counts', async t => {
  const rig = await openRig(t,3)
  const {s, io, bridge, send, advance, latest, commands} = rig
  const {session,panels} = latest('status')
  const uid = panels[0].uid
  const target = Array.from(s.panels.values()).find(p => p.uid === uid)
  const cue = {type:'set-recall',uid,session,request:1,index:0,module:'',name:'Origin'}
  const reject = async overrides => {
    await send({...cue,request:++cue.request,...overrides})
    const result = latest('set-recall')
    assert.equal(result.request,cue.request)
    assert.equal(result.ok,false)
    assert.ok(result.error)
  }
  commands.length = 0
  await reject()
  assert.ok((await catalog(rig,'all',1)).error)
  assert.ok((await catalog(rig,uid,2,session+1)).error)
  assert.equal(commands.length,0)
  assert.ok((await catalog(rig,uid,3)).items.length)
  for (const override of [{uid:'all'},{uid:panels[1].uid},{uid:''},{session:undefined},{session:session+1},
    {index:'0'},{index:255},{index:-1},{index:1},{name:'origin'},{module:'origin'},{module:undefined}]) await reject(override)
  io.P.running = true
  await reject()
  assert.ok((await catalog(rig,uid,4)).error)
  io.P.running = false
  target.on = false
  bridge.seen(target)
  await reject()
  target.on = true
  bridge.seen(target)
  await reject()
  assert.equal(latest('catalog-invalidated').uid,uid)
  await catalog(rig,uid,5)
  target.pc--
  bridge.seen(target)
  target.pc++
  bridge.seen(target)
  await reject()
  await catalog(rig,uid,6)
  bridge.drop(uid)
  await reject()
  await catalog(rig,uid,7)
  bridge.invalidateCatalog()
  await reject()
  assert.deepEqual(latest('catalog-invalidated'),{type:'catalog-invalidated'})
  await catalog(rig,uid,8)
  bridge.reset()
  advance(1000)
  await reject()
  await reject({session:latest('status').session})
  assert.ok(commands.every(m=>m.c === 'http' && m.m === 'GET' && m.path === '/api/patterns'))
})

test('Only the local Install confirmation replaces the Demo catalog and disarms old selections', async t => {
  const rig = await openRig(t,1)
  const {io, send, el, world, latest, commands, advance} = rig
  const {session,panels} = latest('status')
  const uid = panels[0].uid
  commands.length = 0
  const before = (await catalog(rig,uid,1)).items[4]
  const files = [
    {name:'frost.pfm',bytes:Uint8Array.of(1,2,3)},
    {name:'frost.json',bytes:new TextEncoder().encode('{"name":"Frost"}')}
  ]
  await send({type:'assets',files})
  assert.equal(latest('catalog-invalidated'),undefined)
  assert.ok(commands.every(m=>m.m === 'GET'))
  // The fake panel reads its catalog immediately. Skip only the post-write polling delay.
  world.setTimeout = (fn,ms) => { if (ms === 1200) queueMicrotask(fn) }
  el('pat-yes').listeners.click()
  assert.equal(io.P.running,true)
  await until(()=>!io.P.running,'Demo installation')
  assert.deepEqual(latest('catalog-invalidated'),{type:'catalog-invalidated'})
  const cue = {type:'set-recall',uid,session,request:2,...before}
  await send(cue)
  assert.equal(latest('set-recall').ok,false)
  const replacement = (await catalog(rig,uid,3)).items[4]
  assert.deepEqual(replacement,{index:4,name:'Frost',module:'frost'})
  await send(cue)
  assert.equal(latest('set-recall').ok,false)
  await send({...cue,...replacement,request:4})
  assert.equal(latest('set-recall').ok,true)
  advance(1000)
  await send()
  assert.equal(latest('status').panels[0].pat,4)
  assert.equal(latest('status').panels[0].pn,'Frost')
})

test('Inventory requests coalesce, reject stale replies and preserve actual non-contiguous indices on rescan', async t => {
  const rig = await openRig(t,3)
  const {io, bridge, send, received, latest, commands} = rig
  const {session,panels} = latest('status')
  const uid = panels[0].uid
  const list = {type:'set-catalog',uid,session,refresh:true}
  const item = {index:5,module:'sample_5',name:'Five'}
  const cue = {type:'set-recall',uid,session,request:0,...item}
  let resolve, reads = 0
  io.panelList = () => new Promise(done => { reads++; resolve = done })
  commands.length = 0
  await send({...list,request:1},{...list,request:2})
  assert.equal(reads,1)
  bridge.drop(uid)
  resolve({items:[item]})
  await until(()=>received.filter(m=>m.type==='set-catalog').length===2,'both stale reads')
  for (const reply of received.filter(m=>m.type==='set-catalog')) assert.ok(reply.error)
  await send(cue)
  assert.equal(latest('set-recall').ok,false)
  await send({...list,request:3})
  resolve({items:[item]})
  await until(()=>latest('set-catalog').request===3,'a new list')
  assert.deepEqual(latest('set-catalog').items,[item])
  await send(cue)
  assert.deepEqual(commands.splice(0),[{c:'set',to:uid,pat:5}])
  await send({...list,request:4},cue)
  assert.equal(latest('set-recall').ok,false)
  resolve({items:[{...item,module:'replacement'}]})
  await until(()=>latest('set-catalog').request===4,'a changed same-size inventory')
  await send(cue)
  assert.equal(latest('set-recall').ok,false)
  let request = 4
  for (const items of [[item,item],[{...item,index:8}],[{...item,index:-1}],[{...item,name:''}],[{...item,module:'bad/name'}]]) {
    await send({...list,request:++request})
    resolve({items})
    await until(()=>latest('set-catalog').request===request,'invalid inventory')
    assert.ok(latest('set-catalog').error)
    assert.deepEqual(latest('set-catalog').items,[])
  }
  assert.equal(commands.length,0)
})

test('PC display joins Demo only on request and reuses an offline screen without changing its number', async t => {
  const {send, advance, commands, latest, transport, bridge} = await openRig(t,5)
  assert.equal(latest('status').display,null)
  assert.ok(!commands.some(m => m.c === 'dg'))
  bridge.requestScreen('')
  await send()
  assert.deepEqual(latest('request-screen'),{type:'request-screen',uid:''})
  assert.equal(bridge.display(),null)
  commands.length = 0
  await send({type:'screen',on:true,uid:'',fps:48})
  advance(800)
  await send()
  const active = latest('status').display
  assert.match(active.uid,/^02504653[0-9a-f]{4}$/)
  assert.equal(active.heard,true)
  assert.ok(active.id > 0)
  const {uid,id} = active
  const panel = () => latest('status').panels.find(p => p.uid === uid)
  assert.equal(panel().id,id)
  assert.ok(panel().screen && panel().on)
  assert.equal(panel().fps,48)
  assert.ok(!commands.some(m => ['panel','forget','set'].includes(m.c)))

  // The hub changes its own simulated device. The display only receives the datagrams.
  transport.send(JSON.stringify({c:'set',to:uid,k:[44,400,888,null],pat:2,br:127}))
  await send({type:'screen-frame',fps:51})
  advance(1200)
  await send()
  const updated = latest('status').display
  assert.deepEqual(updated.knobs.slice(0,3),[44,400,888])
  assert.equal(updated.pat,2)
  assert.equal(updated.bright,127)
  assert.equal(panel().fps,51)
  assert.equal(updated.k4,latest('status').k4)
  transport.send(JSON.stringify({c:'identify',uid,on:true}))
  transport.send(JSON.stringify({c:'set',to:uid,sleep:true}))
  advance(500)
  await send()
  assert.equal(latest('status').display.mark,true)
  assert.equal(latest('status').display.asleep,true)
  transport.send(JSON.stringify({c:'set',to:uid,sleep:false}))
  advance(500)
  await send()
  assert.equal(latest('status').display.asleep,false)
  await send({type:'screen',on:false})
  commands.length = 0
  advance(5500)
  await send()
  assert.equal(latest('status').display,null)
  assert.equal(panel().on,false)
  assert.equal(panel().id,id)
  assert.ok(!commands.some(m => ['dg','panel','forget','set'].includes(m.c)))

  await send({type:'screen',on:true,uid,fps:50})
  const boot = Buffer.from(commands.find(m => m.c === 'dg').d,'base64')
  assert.equal(boot[5] & 1,1)
  assert.equal(boot.subarray(6,12).toString('hex'),uid)
  assert.equal(boot[16],updated.pat)
  assert.deepEqual([0,1,2,3].map(k => boot.readUInt16LE(18+2*k)),updated.knobs)
  advance(1100)
  await send()
  assert.equal(latest('status').display.id,id)
  assert.equal(latest('status').display.heard,true)
  assert.deepEqual(latest('status').display.knobs,updated.knobs)
  assert.equal(latest('status').panels.length,6)
  assert.ok(!commands.some(m => ['panel','forget','set'].includes(m.c)))
})

test('PC display rejects physical, unknown and online targets, and expires without a window heartbeat', async t => {
  const {s, send, advance, commands, latest, expectError, bridge} = await openRig(t,4)
  const join = uid => ({type:'screen',on:true,uid,fps:30})
  const physical = s.panels.values().next().value
  await expectError(join(physical.uid),/offline screen/)
  physical.on = false
  await expectError(join(physical.uid),/offline screen/)
  physical.on = true
  await expectError(join('02504653ffff'),/offline screen/)
  assert.ok(!commands.some(m => m.c === 'dg'))

  await send(join(''))
  for (let i = 0; i < 12; i++) {
    advance(500)
    await send({type:'screen-frame',fps:54})
  }
  const {uid} = latest('status').display
  assert.equal(latest('status').display.heard,true)
  assert.equal(latest('status').panels.find(p => p.uid === uid).fps,54)
  await send({type:'screen',on:false})
  await expectError(join(uid),/offline screen/)
  advance(5000)
  await send(join(uid))
  advance(3950)
  assert.equal(bridge.display().uid,uid)
  commands.length = 0
  advance(50)
  assert.equal(bridge.display(),null)
  await send({type:'screen-frame',fps:55})
  advance(500)
  await send()
  assert.equal(latest('status').display,null)
  assert.ok(!commands.some(m => ['dg','panel','forget','set'].includes(m.c)))
})

test('PC display never migrates across transports or resumes after rejection and link loss', async t => {
  const {s, send, advance, commands, latest, bridge, transport} = await openRig(t,3)
  const join = {type:'screen',on:true,uid:'',fps:60}
  await send(join)
  advance(500)
  s.transport = {send:() => assert.fail('screen crossed onto a different link')}
  commands.length = 0
  advance(500)
  assert.equal(bridge.display(),null)
  s.transport = transport
  await send({type:'screen-frame',fps:30})
  advance(500)
  assert.ok(!commands.some(m => m.c === 'dg'))

  await send(join)
  s.quiet = true
  commands.length = 0
  assert.equal(bridge.display(),null)
  s.quiet = false
  advance(500)
  assert.ok(!commands.some(m => m.c === 'dg'))

  await send(join)
  commands.length = 0
  bridge.screenLine({t:'err',c:'dg'})
  await until(() => latest('error'),'unsupported hub error')
  assert.match(latest('error').message,/firmware/)
  advance(1200)
  assert.equal(bridge.display(),null)
  assert.ok(!commands.some(m => ['dg','panel','forget','set'].includes(m.c)))
})

test('Hardware policy masks cached snapshots and rejects expired or previous-session knob commands', async t => {
  const {s, send, commands, latest, bridge, world, linkWatch} = await openRig(t,3)
  const target = s.panels.values().next().value
  const uid = target.uid
  const k = [125,750,null,null]
  const write = session => ({type:'knobs',uid,k,session})
  // Keep the WASM transport. Switch only the policy flag, then control time
  // without ticking the simulator so no background panel packet can refresh it.
  let now = world.performance.now()
  world.performance.now = () => now
  const publish = async (ms=150) => {
    now += ms
    bridge.tick(now)
    await send()
    return latest('status')
  }
  s.mode='usb'
  bridge.reset()
  let state = await publish()
  assert.equal(state.total,3)
  assert.ok(state.panels.every(p => !p.on))
  const original = state.session
  commands.length = 0
  await send(write(original))
  assert.equal(commands.length,0)
  bridge.seen(target)
  state = await publish()
  assert.deepEqual(state.panels.filter(p => p.on).map(p => p.uid),[uid])
  await send(write(undefined),write(original-1))
  assert.equal(commands.length,0)
  await send(write(original))
  assert.deepEqual(commands.splice(0),[{c:'set',to:uid,k}])

  s.lastHubLineAt = now
  now += 4100
  linkWatch(now)
  assert.equal(s.quiet,true)
  state = await publish()
  assert.equal(state.connected,false)
  assert.ok(state.panels.every(p => !p.on))
  await send(write(original))
  assert.equal(commands.length,0)
  // The hub comes back before the six-second cache timeout. Its own health
  // report is not a fresh packet from the panel and cannot re-enable writes.
  s.quiet=false
  state = await publish()
  assert.ok(state.panels.every(p => !p.on))
  assert.notEqual(state.session,original)
  await send(write(original),write(state.session))
  assert.equal(commands.length,0)
  bridge.seen(target)
  state = await publish()
  assert.ok(state.panels.find(p => p.uid === uid).on)
  await send(write(original))
  assert.equal(commands.length,0)
  state = await publish(6000)
  assert.ok(state.panels.every(p => !p.on))
  await send(write(state.session))
  assert.equal(commands.length,0)

  const retired = state.session
  bridge.reset()
  bridge.seen(target)
  state = await publish()
  assert.notEqual(state.session,retired)
  assert.ok(state.panels.find(p => p.uid === uid).on)
  await send(write(retired))
  assert.equal(commands.length,0)
  await send(write(state.session))
  assert.deepEqual(commands.splice(0),[{c:'set',to:uid,k}])
})

async function startUsb(rig, request, choose = false) {
  await rig.send({type:'show-usb',request,choose})
  await until(() => rig.latest('show-usb')?.request === request,'Start show USB response')
  return rig.latest('show-usb').result
}

test('portable console uses the launcher’s authorized ports and prompts only on explicit choice',async t=>{
  const rig=await openRig(t,2,'about:')
  let prompts=0,reads=0
  rig.world.parent.navigator.serial={
    async getPorts(){reads++;return []},
    async requestPort(){prompts++;throw Object.assign(new Error('cancelled'),{name:'NotFoundError'})}
  }
  assert.equal(await startUsb(rig,1),'choose')
  assert.deepEqual([reads,prompts],[1,0])
  assert.equal(await startUsb(rig,2,true),'cancelled')
  assert.deepEqual([reads,prompts],[1,1])
  assert.equal(rig.s.mode,'demo')
})

test('Start show reports permission, cancellation and port-open failures to the parent without leaving Demo', async t => {
  const rig = await openRig(t,2)
  const fail = name => { throw Object.assign(new Error('Browser detail'),{name}) }
  const serial = rig.world.navigator.serial = {getPorts:async()=>fail('SecurityError')}
  assert.equal(await startUsb(rig,1),'permission')
  let request = 1
  for (const [error,expected] of [['NotAllowedError','permission'],['SecurityError','permission'],
    ['NotFoundError','cancelled'],['AbortError','cancelled']]) {
    serial.requestPort = async () => fail(error)
    assert.equal(await startUsb(rig,++request,true),expected)
  }
  for (const [error,expected] of [['NetworkError','port-busy'],['InvalidStateError','port-busy'],['UnknownError','failed']]) {
    serial.getPorts = async () => [{
      getInfo:()=>({usbVendorId:0x303a,usbProductId:0x8e50}),
      open:async()=>fail(error)
    }]
    assert.equal(await startUsb(rig,++request),expected)
  }
  assert.equal(rig.s.mode,'demo')
  assert.equal(rig.s.connected,true)
})

test('Start show preserves the authorized port through a slow hello, a quiet period and recovery', async t => {
  const rig = await openRig(t,2)
  const {world, io, advance, linkWatch, latest, send} = rig
  let opens = 0, closes = 0, prompts = 0, incoming
  const port = {
    getInfo:()=>({usbVendorId:0x303a,usbProductId:0x8e50}),
    open:async()=>{opens++}, close:async()=>{closes++}, setSignals:async()=>{},
    readable:new ReadableStream({start(c){incoming=c}}), writable:new WritableStream()
  }
  world.navigator.serial = {getPorts:async()=>[port],requestPort:async()=>{prompts++;return port}}
  const publish = async ms => {
    advance(ms)
    linkWatch(world.performance.now())
    advance(200)
    await send()
    return latest('status').connected
  }
  const hello = async () => {
    incoming.enqueue(new TextEncoder().encode('{"t":"hello","proto":1}\n'))
    await until(io.connected,'serial handshake')
    assert.equal(await publish(200),true)
  }
  assert.equal(await startUsb(rig,1),'busy')
  assert.equal(await publish(200),false)
  assert.equal(await startUsb(rig,2,true),'busy')
  assert.equal(await publish(4200),false)
  assert.equal(await startUsb(rig,3,true),'silent')
  await hello()
  assert.equal(await startUsb(rig,4),'connected')
  assert.equal(await publish(4200),false)
  assert.equal(await startUsb(rig,5),'silent')
  await hello()
  assert.equal(await startUsb(rig,6,true),'connected')
  assert.deepEqual([opens,closes,prompts],[1,0,0])
  await rig.s.transport.stop()
})

test('Start show never prompts or opens an unrecognized or ambiguous serial device', async t => {
  const {s, send, latest, world} = await openRig(t,3)
  let prompts=0, opens=0, request=0
  function port(usbVendorId,usbProductId) {
    return {
      getInfo:() => ({usbVendorId,usbProductId}),
      async open() { opens++; throw Error('Unexpected serial open') }
    }
  }
  async function check(ports,expected) {
    if (ports) world.navigator.serial = {
      async getPorts() { return ports },
      async requestPort() { prompts++; throw Error('Unexpected port picker') }
    }
    assert.equal(await startUsb({send,latest},++request),expected)
    assert.equal(s.mode,'demo')
    assert.equal(prompts,0)
    assert.equal(opens,0)
  }
  await check(null,'unavailable')
  await check([],'choose')
  await check([port(0x303a,1),port(0x1111,2)],'choose')
  await check([port(0x303a,0x8e50),port(0x303a,0x8e50)],'choose')
})


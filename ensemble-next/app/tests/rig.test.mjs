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
  const event = {source:world.parent, origin, data:{type:'pf-connect'}, ports:[rig]}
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
  return {s, el, world, send, advance, commands, latest, received, transport, bridge, expectError,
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
    const seq = ++request
    await send({type:'show-usb',request:seq,choose:false})
    await until(() => latest('show-usb')?.request === seq,'Start show USB response')
    assert.equal(latest('show-usb').result,expected)
    assert.equal(s.mode,'demo')
    assert.equal(prompts,0)
    assert.equal(opens,0)
  }
  await check(null,'unavailable')
  await check([],'choose')
  await check([port(0x303a,1),port(0x1111,2)],'choose')
  await check([port(0x303a,0x8e50),port(0x303a,0x8e50)],'choose')
})


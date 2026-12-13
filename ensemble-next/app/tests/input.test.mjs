// Input selection is a local preference. Project data and input-only sessions
// must never reactivate a previous permission to return writes to hardware.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {build} from 'esbuild'
import {modules} from '../scripts/modules.mjs'

const {blank,cleanProject,decode,unpack} = await modules()
const {outputFiles} = await build({entryPoints:['src/control.ts'],format:'esm',bundle:true,write:false})
const {Control} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))

const panel = {id:1,uid:'panel-a',screen:false,on:true,hands:10,k:[100,200,300,400]}
const second = {...panel,id:3,uid:'panel-b',k:[500,600,700,800]}
const screen = {...panel,id:2,uid:'02504653feca',screen:true,k:[900,900,900,900]}
function status(panels=[panel,screen],options={}) {
  return structuredClone({mode:'usb',session:7,connected:true,k4:false,total:panels.length,panels,...options})
}

// Each test gets a fresh tab. Multiple controllers in a test share its preferences.
function tab(t) {
  const old = Object.getOwnPropertyDescriptor(globalThis,'sessionStorage')
  const data = new Map()
  const storage = {
    getItem:k => data.get(k) ?? null,
    setItem:(k,v) => data.set(k,String(v)),
    removeItem:k => data.delete(k)
  }
  Object.defineProperty(globalThis,'sessionStorage',{value:storage,configurable:true})
  t.after(() => {
    if (old) Object.defineProperty(globalThis,'sessionStorage',old)
    else delete globalThis.sessionStorage
  })
  return () => {
    const sent=[], notices=[], audio=[]
    const player = {setKnobs:v=>audio.push([...v])}
    const c = new Control(player,m=>sent.push(m),m=>notices.push(m))
    c.reset(blank())
    return {c,sent,notices,audio}
  }
}

test('Auto waits for the full hub roster and excludes screens and multi-panel rigs',t => {
  const {c,sent} = tab(t)()
  c.report(status([panel],{total:-1}))
  assert.equal(c.panel,undefined)
  c.report(status([panel,screen],{total:3}))
  assert.equal(c.panel,undefined)
  c.report(status([panel,screen,second]))
  assert.equal(c.panel,undefined)
  c.report(status([panel,screen,{...second,on:false}]))
  assert.equal(c.panel,undefined)
  c.report(status([screen]))
  assert.equal(c.panel,undefined)
  assert.equal(c.bind(screen.uid,true),false)
  c.report(status())
  assert.equal(c.panel.uid,panel.uid)
  assert.equal(c.policy,'auto')
  assert.equal(c.selected,'')
  assert.deepEqual(c.k,[.1,.2,.3,.4])
  c.move(0,.81)
  c.write()
  assert.deepEqual(sent,[])
})

for (const interruption of ['offline','missing','quiet','new session']) {
  test('Restore the same UID as input only after renumbering and interruption (' + interruption + ')',t => {
    const {c,sent} = tab(t)()
    c.report(status())
    assert.equal(c.bind(panel.uid,true),true)
    c.move(1,.91)
    assert.deepEqual(sent.splice(0),[{type:'knobs',uid:panel.uid,session:7,k:[null,910,null,null]}])
    const oldSlot = {...second,id:1}
    const moved = {...panel,id:9,hands:11,k:[880,440,220,660]}
    if (interruption !== 'new session') {
      if (interruption === 'offline') c.report(status([{...panel,on:false},screen]))
      if (interruption === 'missing') c.report(status([screen]))
      if (interruption === 'quiet') c.report(status([panel,screen],{connected:false}))
      assert.equal(c.waiting,1)
      assert.equal(c.panel,undefined)
      assert.equal(c.selected,'')
      c.move(0,.01)
      c.write()
      c.report(status([oldSlot,screen]))
      assert.equal(c.panel,undefined,'do not adopt another device in the same numbered slot')
      assert.equal(c.k[0],.01)
    }
    c.report(status([oldSlot,screen,moved],{session:interruption === 'new session' ? 8 : 7}))
    assert.equal(c.panel.uid,panel.uid)
    assert.equal(c.panel.id,9)
    assert.deepEqual(c.k,[.88,.44,.22,.66])
    assert.equal(c.selected,'')
    c.move(0,.05)
    c.write()
    assert.deepEqual(sent,[])
  })
}

test('Input-only status preserves local turns until the corresponding hardware value changes',t => {
  const {c,sent} = tab(t)()
  c.report(status())
  c.bind(panel.uid,false)
  c.move(0,.89)
  c.report(status())
  assert.equal(c.k[0],.89)
  c.report(status([{...panel,hands:11,k:[100,640,300,400]}, {...screen,hands:42,k:[0,0,0,0]}]))
  assert.deepEqual(c.k,[.89,.64,.3,.4])
  c.report(status([{...panel,hands:12,k:[240,640,300,400]},screen]))
  assert.equal(c.k[0],.24)
  assert.deepEqual(sent,[])
})

test('A deliberate Local only selection survives project changes, Demo, and a tab reload',t => {
  const open = tab(t)
  const {c,sent} = open()
  c.report(status())
  assert.equal(c.bind(''),true)
  assert.equal(c.policy,'local')
  c.move(0,.87)
  c.report(status())
  assert.equal(c.k[0],.87)
  c.report(status([panel],{mode:'demo',session:8}))
  assert.equal(c.panel,undefined)
  c.bind(panel.uid,false)
  assert.equal(c.panel.uid,panel.uid)
  c.report(status(undefined,{mode:'wifi',session:9}))
  assert.equal(c.panel,undefined)
  assert.equal(c.policy,'local')
  c.reset(blank())
  c.report(status())
  assert.equal(c.panel,undefined)
  assert.deepEqual(sent,[])
  const reload = open()
  reload.c.report(status())
  assert.equal(reload.c.policy,'local')
  assert.equal(reload.c.panel,undefined)
  reload.c.auto()
  assert.equal(reload.c.panel.uid,panel.uid)
  assert.equal(reload.c.selected,'')
})

test('A chosen hardware UID is remembered across edits and reloads, without a stored return path',t => {
  const open = tab(t)
  const {c,sent} = open()
  c.report(status([panel,second,screen]))
  c.bind(second.uid,true)
  c.reset(blank(),true)
  assert.equal(c.selected,second.uid)
  c.reset(blank())
  assert.equal(c.panel.uid,second.uid)
  assert.equal(c.selected,'')
  c.report(status([second],{mode:'demo',session:8}))
  assert.equal(c.panel,undefined,'even a matching UID in Demo must not acquire the real route')
  c.move(0,.88)
  assert.deepEqual(sent,[])
  const reload = open()
  reload.c.report(status([panel,screen]))
  assert.equal(reload.c.waiting,second.id)
  reload.c.report(status([panel,screen,{...second,id:6}]))
  assert.equal(reload.c.panel.uid,second.uid)
  assert.equal(reload.c.selected,'')
  reload.c.move(0,.08)
  assert.deepEqual(reload.sent,[])
  reload.c.report(status([panel,screen]))
  assert.equal(reload.c.waiting,6,'the waiting label follows the most recent device number')
  assert.match(reload.notices.at(-1),/#6\b/)
})

test('Learn detects a physical turn but cancellation leaves the previously chosen input intact',t => {
  const open = tab(t)
  const {c,sent} = open()
  c.report(status([panel,second,screen]))
  c.bind(panel.uid,false)
  const detected=[]
  c.learn=(source,uid)=>detected.push({source,uid})
  c.report(status([panel,second,{...screen,hands:51,k:[11,22,33,44]}]))
  assert.deepEqual(detected,[])
  c.report(status([panel,{...second,hands:11,k:[500,600,902,800]},screen]))
  assert.deepEqual(detected,[{source:'k3',uid:second.uid}])
  c.learn=null
  assert.equal(c.panel.uid,panel.uid)
  assert.deepEqual(c.k,[.1,.2,.3,.4])
  assert.deepEqual(sent,[])
  const reload = open()
  reload.c.report(status([panel,second,screen]))
  assert.equal(reload.c.panel.uid,panel.uid)
})

test('Christmas Eve follows the same four hardware values in sound and visuals after recovery',async t => {
  const {c,sent,audio} = tab(t)()
  const raw = await readFile(new URL('../public/examples/Christmas Eve.pfensemble',import.meta.url))
  const project = cleanProject(await decode(unpack(raw)))
  c.reset(project)
  c.report(status())
  c.tick(100)
  assert.deepEqual(c.visual,[.1,.2,.3,.4])
  assert.deepEqual(audio.at(-1),c.visual)
  c.report(status([screen]))
  c.report(status([{...screen,hands:100}, {...panel,id:8,hands:12,k:[950,710,340,820]}]))
  for (let now=150;now<=1600;now+=50) c.tick(now)
  const target=[.95,.71,.34,.82]
  assert.deepEqual(audio.at(-1),c.visual)
  for (let i=0;i<4;i++) assert.ok(Math.abs(c.visual[i]-target[i])<1e-7, 'K'+(i+1))
  assert.deepEqual(sent,[])
})

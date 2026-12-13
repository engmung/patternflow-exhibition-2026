import test from 'node:test'
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {fileURLToPath} from 'node:url'
import {buildSync} from 'esbuild'

// Keep the real createVisual and replace only the browser and WebGL runtime.
const bundle = buildSync({
  entryPoints:[fileURLToPath(new URL('../src/dissolve.ts', import.meta.url))],
  bundle:true, format:'iife', globalName:'entry', write:false, loader:{'.css':'empty'}
}).outputFiles[0].text

function makeDocument() {
  const doc = {
    defaultView:{closed:false},
    createElement() {
      return {
        ownerDocument:doc, style:{}, dataset:{}, children:[], parentNode:null,
        append(node) { node.remove(); this.children.push(node); node.parentNode = this },
        remove() {
          if (!this.parentNode) return
          const children = this.parentNode.children
          children.splice(children.indexOf(this), 1)
          this.parentNode = null
        }
      }
    }
  }
  return doc
}

const raw = name => ({
  name, kind:'panel', labels:['A','B','C','D'],
  glsl:'void mainImage(out vec4 c,in vec2 p){c=vec4(1.);}'
})
const a = [.1,.2,.3,.4], b = [.6,.7,.8,.9]

function harness() {
  const stages = [], document = makeDocument()
  const scope = {document,window:{PFStage(surface) {
    const stage = {
      surface, frames:[], closed:0, lost:0,
      canvases:[{getContext:()=>({getExtension:()=>({loseContext:()=>stage.lost++})})}],
      layout(_, __, options) { this.options = options },
      open(pic) { this.name = pic.name; return this.name === 'bad' ? 'compile failed' : '' },
      frame(dt, time, knobs, _, pulses) {
        this.frames.push({dt,time,knobs:[...knobs],pulses:[...pulses]})
        return this.fail || this.name === 'broken' ? 'draw failed' : ''
      },
      close() { this.closed++ }
    }
    stages.push(stage)
    return stage
  }}}
  runInNewContext(bundle,scope)
  return {host:document.createElement(), stages, Dissolve:scope.entry.Dissolve}
}

test('only the warmed top canvas fades, following audio progress and its own controls', () => {
  const {host,stages,Dissolve} = harness()
  const view = new Dissolve(host,raw('one'))
  view.prepare(raw('two'), 40, b, a)
  const [root] = host.children, [base,top] = root.children
  const opacity = () => root.children.map(node=>node.style.opacity)
  assert.deepEqual(opacity(),['1','0'])
  assert.equal(stages[0].options.previewCap,true)
  assert.deepEqual(stages[1].frames,[{dt:0,time:.04,knobs:b,pulses:a}])
  view.frame(90, a, b, -1)
  assert.equal(stages[1].frames.length,1)
  view.frame(2010, a, b, .375, b, a)
  assert.deepEqual(opacity(), ['1','0.375'])
  assert.deepEqual(stages[0].frames.at(-1).knobs,a)
  assert.deepEqual(stages[1].frames.at(-1),{dt:.1,time:2.01,knobs:b,pulses:a})
  view.frame(2020, a, b, 3)
  assert.deepEqual(opacity(),['1','1'])
  assert.deepEqual(stages[1].frames.at(-1).pulses,b)
  view.commit()
  assert.deepEqual(root.children,[top])
  assert.equal(base.parentNode,null)
  view.frame(2030, b, a)
  assert.equal(stages.length,2)
  assert.equal(stages[1].frames.at(-1).dt,.01)
  assert.equal(stages[0].lost,1)
  assert.equal(stages[1].lost,0)
  view.destroy()
  assert.equal(stages[1].lost,1)
})

test('popup can commit without an animation frame and remount the very same canvases', () => {
  const {stages,Dissolve} = harness()
  const popup = makeDocument(), host = popup.createElement(), mark = popup.createElement()
  host.append(mark)
  const view = new Dissolve(host,raw('one'))
  view.prepare(raw('two'),70,b,a)
  const root = host.children[1], top = root.children[1]
  for(const stage of stages) {
    assert.equal(stage.surface.ownerDocument,popup)
    assert.equal(stage.options.resW,1920)
    assert.equal(stage.options.resH,1080)
    assert.equal(stage.options.previewCap,false)
  }
  const fresh = popup.createElement()
  view.attach(fresh)
  assert.deepEqual(host.children,[mark])
  assert.equal(fresh.children[0],root)
  view.commit()
  view.commit()
  assert.equal(root.children[0],top)
  assert.equal(top.style.opacity,'1')
  assert.equal(stages[1].frames.length,1)
  view.destroy()
  view.destroy()
  view.attach(host)
  view.prepare(raw('late'),200,a,b)
  view.frame(300,a,b)
  assert.deepEqual(host.children,[mark])
  assert.equal(fresh.children.length,0)
  assert.deepEqual(stages.map(s=>s.closed),[1,1])
})

test('failed initialization, prewarm, drawing and cancellation never strand a new layer', () => {
  const {host,stages,Dissolve} = harness()
  host.dataset.fullResolution='true'
  assert.throws(()=>new Dissolve(host,raw('bad')),/compile failed/)
  assert.equal(host.children.length,0)
  const view = new Dissolve(host,raw('live'))
  const [root] = host.children, [base] = root.children
  for(const name of ['bad','broken']) {
    assert.throws(()=>view.prepare(raw(name),100,b,a),/failed/)
    assert.deepEqual(root.children,[base])
  }
  view.prepare(raw('abort'),200,b,a)
  stages.at(-1).fail = true
  assert.throws(()=>view.frame(210,a,b,.5),/draw failed/)
  view.commit()
  assert.deepEqual(root.children,[base])
  view.prepare(raw('replace'),300,b,a)
  view.prepare(raw('cancel'),400,b,a)
  view.frame(450,a,b,.65)
  view.cancel()
  view.cancel()
  assert.deepEqual(root.children,[base])
  assert.equal(base.style.opacity,'1')
  view.prepare(raw('prefetch'),500,b,a)
  view.destroy()
  assert.equal(host.children.length,0)
  for (const stage of stages) {
    assert.equal(stage.closed,1)
    assert.equal(stage.lost,1)
    assert.equal(stage.options.previewCap,false)
  }
})

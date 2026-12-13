import {createVisual} from './visual'

type Layer = {
  node: HTMLDivElement
  visual: ReturnType<typeof createVisual>
}

function release(layer: Layer | null) {
  if (!layer) return
  try { layer.visual.destroy() }
  finally { layer.node.remove() }
}

// One pair per output. Both canvases belong to the target document, including
// the audience popup. Only the audio transport decides how far the fade is.
export class Dissolve {
  private readonly root: HTMLDivElement
  private active: Layer | null = null
  private incoming: Layer | null = null

  constructor(host: HTMLElement, initialVisual: any) {
    this.root = host.ownerDocument.createElement('div')
    this.root.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden;isolation:isolate'
    if (host.dataset.fullResolution === 'true') this.root.dataset.fullResolution = 'true'
    host.append(this.root)
    try { this.active = this.mount(initialVisual, '1') }
    catch (error) { this.root.remove(); throw error }
  }

  private mount(raw: any, opacity: string): Layer {
    const node = this.root.ownerDocument.createElement('div')
    node.style.cssText = 'position:absolute;inset:0'
    node.style.opacity = opacity
    if (this.root.dataset.fullResolution === 'true') node.dataset.fullResolution = 'true'
    this.root.append(node)
    try { return {node, visual:createVisual(node, raw)} }
    catch (error) { node.remove(); throw error }
  }

  attach(host: HTMLElement) {
    // Move the intact tree. Rebuilding either shader would reset its state
    // textures, including the travel distance in Neon Shift.
    if (this.active && this.root.parentNode !== host) host.append(this.root)
  }

  prepare(visual: any, now: number, knobs: number[], pulses: number[]) {
    if (!this.active) return
    this.cancel()
    const next = this.mount(visual, '0')
    try {
      // Force compilation, texture allocation and a complete first image
      // before the audio transition starts. This can be the only draw in a
      // throttled popup before commit().
      next.visual.frame(now, knobs, pulses)
      this.incoming = next
    } catch (error) {
      release(next)
      throw error
    }
  }

  frame(now: number, knobs: number[], pulses: number[], progress = 0,
        nextKnobs = knobs, nextPulses = pulses) {
    this.active?.visual.frame(now, knobs, pulses)
    const next = this.incoming
    if (!next) return
    const alpha = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0
    if (alpha > 0) {
      try { next.visual.frame(now, nextKnobs, nextPulses) }
      catch (error) { this.cancel(); throw error }
    }
    // The opaque lower canvas already contributes (1 - alpha) under the
    // upper canvas. Fading both would expose the black stage at the midpoint.
    next.node.style.opacity = String(alpha)
  }

  commit() {
    if (!this.incoming) return
    const previous = this.active
    this.active = this.incoming
    this.incoming = null
    this.active.node.style.opacity = '1'
    release(previous)
  }

  cancel() {
    const next = this.incoming
    this.incoming = null
    release(next)
  }

  destroy() {
    const previous = this.active
    this.active = null
    this.root.remove()
    try { this.cancel() }
    finally { release(previous) }
  }
}

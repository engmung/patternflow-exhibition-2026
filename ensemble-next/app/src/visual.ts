import './visual.css'

export type Visual = {
  name: string
  kind: 'panel' | 'shader'
  labels: string[]
  glsl: string
}

// Coordinates in the two paintings are fractions of screen height. This
// keeps the lunar disc, the loom and the highlights circular at any size.
const rain = `// After Rain · dusk on the inlet
// @knobs Wind=0..1, Moon=0..1, Dusk=0..1, Rain=0..1
float rHash(vec2 p) {
  vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
float rNoise(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(rHash(i),rHash(i+vec2(1,0)),f.x),
             mix(rHash(i+vec2(0,1)),rHash(i+1.),f.x),f.y);
}
float rMist(vec2 p) {
  return .54*rNoise(p)+.27*rNoise(p*2.07+3.)+
         .13*rNoise(p*4.53-19.)+.06*rNoise(p*9.13+2.);
}
float rGlow(float u) { return exp2(-u*u); }
float rRidge(float x,float layer) {
  float u=x*(1.+layer*.54)+layer*117.;
  float shape=.56*rNoise(vec2(u*4.,2.))+.26*rNoise(vec2(u*9.,2.))
             +.11*rNoise(vec2(u*21.,2.))+.045*rNoise(vec2(u*79.,7.))
             +.025*rNoise(vec2(u*211.,9.));
  float shore=.052+.24*smoothstep(.08,1.,abs(x+.06));
  return (shore+.16*shape)*(1.-layer*.25)+.077*(shape-.7);
}
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 p=(fragCoord-.5*uResolution)/uResolution.y+vec2(0.,.114);
  vec4 k=uKnobNorm;
  float t=uTime, px=1./uResolution.y;
  float gust=2.*k.x-1.;
  float pulse=uBtnHeld.x*uBtnHeld.w, bar=uBtnHeld.y*uBtnHeld.w;
  float trip=sin(3.14159265*uBtnHeld.z)*uBtnHeld.w;
  vec2 moon=vec2(-.126+.084*gust,.244+.159*k.y+.035*trip);
  float radius=.068+.082*k.y;
  vec3 night=mix(vec3(.055,.093,.194),vec3(.124,.085,.205),k.z);
  vec3 air=mix(vec3(.214,.365,.573),vec3(.55,.298,.409),k.z);
  vec3 horizon=mix(vec3(.61,.81,.925),vec3(1.,.675,.425),k.z);
  vec3 light=mix(vec3(.94,.976,1.),vec3(1.,.876,.626),k.z);
  vec3 lantern=mix(vec3(1.,.703,.424),vec3(1.,.849,.591),k.z);
  vec3 c;
  if(p.y>=0.) {
    float h=p.y;
    c=mix(horizon,air,smoothstep(.006,.355,h));
    c=mix(c,night,smoothstep(.157,.675,h));
    float d=length(p-moon)-radius;
    c+=light*(.21+.042*bar)*exp(-max(0.,d)*8.);
    c+=light*.12*exp(-abs(d)*48.);
    vec2 sky=vec2(3.*p.x+.024*t-.17*gust,14.*h);
    float mist=rMist(sky+vec2(.55*rNoise(sky*.6),.45*sin(2.6*p.x+t*.06)));
    vec2 grid=p*63., ip=floor(grid), f=fract(grid)-.18-.64*vec2(rHash(ip),rHash(ip+2.));
    float n=rHash(ip+18.);
    float stars=smoothstep(.895,.995,n)*rGlow(length(f)*23.)*smoothstep(.22,.52,h);
    c+=light*stars*(.38+.18*sin(t*1.4+98.*n)+.11*pulse);
    float edge=1.-smoothstep(-px,px,d);
    float mare=rMist((p-moon)*29.);
    c=mix(c,light*(.903+.11*mare+.018*bar),edge);
    float cloud=smoothstep(.45,.81,mist)*(.64-.48*smoothstep(.1,.56,h));
    c=mix(c,mix(horizon,air,smoothstep(.06,.44,h)),cloud);
    // Four progressively darker ridgelines, with haze in the valleys.
    for(int j=0;j<4;j++) {
      float i=float(j), peak=rRidge(p.x,i);
      vec3 stone=mix(night*.63,air,.70-.2*i);
      stone=mix(stone,horizon,.23*exp(-16.*h)*(1.-i*.23));
      float fog=.14*(1.-.28*i)*rGlow((h-.65*peak)/.076);
      stone+=horizon*fog;
      c=mix(c,stone,1.-smoothstep(peak-px,peak+px,h));
    }
    if(h<.04) {
      // Lights along the far shore, grouped in small settlements.
      float town=rNoise(vec2(p.x*6.,1.));
      float x=p.x*172., b=floor(x);
      float y=.004+.008*rHash(vec2(b,9.));
      float lamps=smoothstep(.48,.78,town)*smoothstep(.25,.79,rHash(vec2(b,3.)));
      c+=lantern*lamps*rGlow((fract(x)-.5)*4.)*rGlow((h-y)/.0016)*(.83+.24*pulse);
    }
  } else {
    float depth=-p.y;
    float z=sqrt(depth+.002);
    float x=p.x-moon.x;
    vec2 u=vec2(p.x/(.075+z*.12),38.*z);
    float wave=rNoise(u*vec2(1.,3.)+vec2(-t*.5,t*.6));
    float grain=rNoise(u*vec2(5.,13.)+vec2(t*.69,t));
    float noise=wave+.38*grain-.69;
    float smear=x+.19*z*noise+.032*gust*depth+.018*sin(49.*z+t*.88);
    float gloss=rGlow(smear/(.044+z*.4));
    float silver=rGlow(smear/(.025+radius*.78+z*.13));
    float gleam=smoothstep(.14,.43,noise);
    c=mix(air*.78,night*.39,smoothstep(.0,.37,depth));
    c+=air*noise*.17;
    c+=horizon*gloss*(.27+.15*noise);
    c+=light*silver*(.091+gleam*(.61+.14*pulse))*(1.-.61*depth);
    float town=smoothstep(.48,.78,rNoise(vec2((p.x+.083*z*noise)*6.,1.)));
    c+=lantern*town*gleam*exp(-depth*25.)*.61;
    // Thin concentric arcs move away from the point of impact.
    vec2 lake=vec2(x+.33*depth,depth*3.)*5.4;
    vec2 cell=floor(lake);
    vec2 loc=fract(lake)-.28-.44*vec2(rHash(cell+7.),rHash(cell-2.));
    float a=fract(rHash(cell)+t*.38);
    float ring=rGlow((length(loc)-a*.26)/(.008+px*3.));
    c+=light*k.w*ring*a*(1.-a)*.43*smoothstep(.03,.11,depth)*smoothstep(.23,.78,rHash(cell+2.));
  }
  float coast=.17+.13*sin(22.*p.x)+.035*bar;
  c+=horizon*coast*rGlow(p.y/.002);
  // Fine slanting rain in three focal planes.
  for(int j=0;j<3;j++){
    float i=float(j);
    vec2 q=vec2(p.x+gust*p.y*.31,p.y);
    q.y+=t*(.22+.13*i);
    q*=vec2(81.-18.*i,7.-1.44*i);
    vec2 cell=floor(q);
    float id=rHash(cell+21.*i);
    vec2 v=fract(q)-.5;
    v.x-=.57*(id-.5);
    float rain=rGlow(v.x/(.022+.017*i))*rGlow(v.y/.172)*smoothstep(.95-.32*k.w,1.,id);
    c+=light*k.w*rain*(.076+.038*i+.033*pulse);
  }
  c*=1.-.21*dot(p*vec2(.88,1.26),p*vec2(.88,1.26));
  c+=(rHash(fragCoord)-.5)*.012;
  fragColor=vec4(c,1.);
}`

const weave = `// Lumen Weave · rotating filaments
// @knobs Turn=0..1, Aperture=0..1, Spectrum=0..1, Silk=0..1
float wHash(vec2 p) {
  vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
float wLight(float d) { return exp2(-d*d); }
vec3 wTint(float x) {
  return .52+.47*cos(6.283185*(x+vec3(.01,.75,.62)));
}
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec4 k=uKnobNorm;
  vec2 p=(fragCoord-.5*uResolution)/uResolution.y;
  float t=uTime, pi=3.14159265;
  float accent=uBtnHeld.x*uBtnHeld.w, attack=uBtnHeld.y*uBtnHeld.w;
  float trip=sin(pi*uBtnHeld.z)*uBtnHeld.w;
  float turn=2.*pi*(k.x-.5)+.137*t;
  float s=sin(.19*t+.5*turn)*.21;
  p=mat2(cos(s),sin(s),-sin(s),cos(s))*p;
  vec2 q=p*vec2(.677,1.);
  float angle=atan(q.y,q.x+.000001);
  float r=length(q);
  float breath=.008*sin(.47*t)+.014*trip;
  float iris=.235+.09*k.y+breath;
  float px=max(1./uResolution.y,.0007);
  vec3 cold=wTint(.2+.67*k.z), warm=wTint(.65+.56*k.z);
  vec3 c=vec3(.001,.002,.005);
  c+=mix(cold,warm,.5+.5*sin(angle))*wLight((r-iris)/.21)*.014;
  c+=cold*.016*wLight((r-.12)/.16);
  if(r<.63){
    float a=angle+turn;
    float flute=3.*a+sin(2.*a-.34*t)*.53;
    float bend=2.*a+.3*t;
    float curl=5.*a-.43*t;
    float d0=sin(flute), d1=cos(flute), d2=sin(bend), d3=cos(bend);
    float edge=.00057+px*.71;
    for(int j=0;j<28;j++){
      float i=float(j)/27.;
      float phase=6.283185*i;
      float u=sin(phase), v=cos(phase);
      float path=iris+.093*(d0*v+d1*u)+.071*(d2*u+d3*v)+.025*sin(curl+2.*phase);
      float depth=.5+.5*(d0*u-d1*v);
      float fade=smoothstep(.0,.18,i)*smoothstep(.0,.18,1.-i);
      float shine=pow(max(0.,cos(angle-turn+phase)),14.);
      vec3 silk=mix(cold,warm,.5+.5*(d3*u-d2*v));
      silk=mix(silk,vec3(.94,1.,.99),.08+.33*shine);
      float dist=abs(r-path);
      float wire=wLight(dist/edge);
      float fog=wLight(dist/.011);
      float reflection=shine*(1.+.56*accent+.66*trip);
      float energy=(.35+.76*depth)*(.24+.69*k.w+.22*reflection);
      c+=silk*fade*energy*((.37+.74*reflection)*wire+(.031+.056*reflection)*fog);
    }
    float outline=r-(.052+.048*k.y+.022*trip);
    float eclipse=.5+.5*cos(2.*angle-.73*t+turn);
    c+=mix(warm,cold,eclipse)*(.28+.19*attack)*wLight(outline/px)*eclipse;
    c+=warm*.027*wLight(outline/.013);
    float arc=r-(iris-.048+.058*sin(3.*a));
    c+=cold*(.043+.074*attack)*wLight(arc/.015)*(.5+.5*sin(6.*a));
  }
  // Two layers of travelling sparks pass through the woven surface.
  for(int j=0;j<2;j++) {
    float layer=float(j);
    float rot=.047*t+.22*turn+layer;
    vec2 u=mat2(cos(rot),sin(rot),-sin(rot),cos(rot))*q*(28.+26.*layer);
    vec2 n=floor(u);
    vec2 v=fract(u)-.12-.76*vec2(wHash(n),wHash(n+14.));
    float alpha=wHash(n+4.);
    float lamp=wLight(length(v)/(.036+.013*layer))*smoothstep(.69,.97,alpha);
    c+=mix(cold,warm,alpha)*lamp*wLight((r-iris)/.22)*(.18+.91*k.w)*(.73+.27*sin(alpha*71.+t));
  }
  c=pow(1.-exp(-1.31*max(c,vec3(0.))),vec3(.55));
  fragColor=vec4(c+(wHash(fragCoord)-.5)*.005,1.);
}`

export const presets: Visual[] = [
  { name: 'After Rain', kind: 'shader', labels: ['Wind', 'Moon', 'Dusk', 'Rain'], glsl: rain },
  { name: 'Lumen Weave', kind: 'shader', labels: ['Turn', 'Aperture', 'Spectrum', 'Silk'], glsl: weave }
]

export function aurora(): Visual | undefined {
  const glsl = (globalThis as any).ATELIER?.glsl
  return glsl && { name: 'Christmas Eve · Aurora', kind: 'panel', labels: ['Spin', 'Bloom', 'Palette', 'Spark'], glsl }
}

export function getVisuals(current?: Visual, gallery:Visual[]=[]): Visual[] {
  const all = [current, ...gallery, aurora(), ...presets].filter(Boolean) as Visual[]
  return all.filter((visual, i) => all.findIndex(v => v.glsl === visual.glsl) === i)
}

function check(value: any, message: string) {
  if (!value) throw new Error(message)
}

const isImage = (glsl: string) => /\bvoid\s+mainImage\s*\(/.test(stripComments(glsl))
const stripComments = (glsl: string) => glsl.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, m => m.replace(/[^\n]/g, ' '))
const token = (value: any, key: string, length: number) => {
  check(typeof value === 'string' && value.trim() && value.length <= length && !/[<>\x00-\x1f\x7f]/.test(value),
        key + ' must be plain text, 1–' + length + ' characters.')
  return value.trim()
}

// WebGL compiles only the fragment source. No function from an imported
// object, script body, URL, include or JS panel is passed to the stage.
export function validateVisual(raw: any): Visual {
  check(raw && typeof raw === 'object' && !Array.isArray(raw), 'A visual object is required.')
  check(raw.kind === 'shader' || raw.kind === 'panel', 'Choose shader or panel as the visual kind.')
  check(typeof raw.glsl === 'string' && raw.glsl.trim().length && raw.glsl.length <= 131072, 'GLSL must contain 1–131,072 characters.')
  check(!['code', 'script', 'js', 'url', 'frag', 'html', 'src', 'use'].some(key => key in raw), 'Only GLSL source is accepted.')
  const name = token(raw.name, 'Visual name', 80)
  check(Array.isArray(raw.labels) && raw.labels.length === 4, 'Provide four macro labels.')
  const labels = Array.from(raw.labels, (value, i) => token(value, 'Label ' + (i + 1), 32))
  const glsl = raw.glsl.replace(/\r\n?/g, '\n')
  const src = stripComments(glsl)
  check(!/[\x00\x60$"'\\]|=>|\b(?:import|export|function|eval|window|document|javascript)\b|<\/?[a-z]+>/i.test(src),
    'Use GLSL functions only. Scripts, markup and external resources are unsupported.')
  check(!/^\s*#/m.test(src), 'Remove preprocessor directives. The stage supplies the GLSL version and uniforms.')
  check(!/\b(?:while|do)\b/.test(src), 'Use bounded integer for loops for real-time rendering.')
  const loops = src.match(/\bfor\b/g) || []
  const parts = Array.from(src.matchAll(/\bfor\s*\(\s*int\s+(\w+)\s*=\s*([^;]+);\s*(\w+)\s*<=?\s*([^;]+);\s*([^)]+)\)/g))
  check(parts.length === loops.length && parts.length <= 32, 'Use at most 32 simple integer for loops.')
  for (const [, index, from, testIndex, to, step] of parts) {
    const a = from.replace(/\s/g, ''), b = to.replace(/\s/g, ''), inc = step.replace(/\s/g, '')
    const range = /^-?\d+$/.test(a) && /^-?\d+$/.test(b) && Number(b) - Number(a) <= 128
    const branchTable = (a === 'first' && b === 'last') || (a === 'base+3' && b === 'base+30')
    check(testIndex === index && (range || branchTable) && (inc === index + '++' || inc === '++' + index ||
      (inc.startsWith(index + '+=') && /^[1-9]\d*$/.test(inc.slice(index.length + 2)))),
      'Use a bounded loop such as for (int i=0; i<12; i++).')
  }
  const twin = isImage(glsl)
  if (twin) {
    check(/\bvoid\s+mainImage\s*\(\s*out\s+(?:(?:lowp|mediump|highp)\s+)?vec4\s+\w+\s*,\s*(?:in\s+)?(?:(?:lowp|mediump|highp)\s+)?vec2\s+\w+\s*\)\s*\{/.test(src),
          'Use void mainImage(out vec4 color, in vec2 pixel) with a function body.')
    check(!/\bvoid\s+main\s*\(|\buniform\b/.test(src), 'Remove main() and uniform declarations. The stage supplies them.')
    check(raw.kind === 'panel' || !/\bvoid\s+mainState\s*\(/.test(src), 'Choose Pattern Lab to use mainState.')
  } else {
    check(raw.kind === 'shader' && /\bvoid\s+main\s*\(/.test(src) && /\bgl_FragColor\b/.test(src),
          'Define void mainImage(out vec4 color, in vec2 pixel).')
  }
  return { name, kind: raw.kind, glsl, labels }
}

const unit = (n: number) => Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0
const four = (values: number[]) => [unit(values[0]), unit(values[1]), unit(values[2]), unit(values[3])]
const known = [true, true, true, true]

export function createVisual(host: HTMLElement, raw: any) {
  const visual = validateVisual(raw)
  const PFStage = (window as any).PFStage
  check(PFStage, 'Stage runtime is unavailable.')
  const doc = host.ownerDocument
  const frame = doc.createElement('div')
  const surface = doc.createElement('div')
  frame.style.cssText = 'position:relative;width:100%;height:100%;display:grid;place-items:center;overflow:hidden;container-type:size;background:#030508'
  surface.style.cssText = 'position:relative;overflow:hidden;min-width:0;min-height:0;width:min(100cqw,177.777778cqh);aspect-ratio:16/9'
  frame.append(surface)
  host.append(frame)
  const stage = PFStage(surface)
  let closed = false, previous = -1
  function destroy() {
    if (closed) return
    closed = true
    stage.close()
    const canvas = stage.canvases?.[0]
    // A reopened editor must not consume one of the browser's live WebGL
    // contexts for every past draft.
    if (canvas) {
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
      gl?.getExtension('WEBGL_lose_context')?.loseContext()
    }
    frame.remove()
  }
  try {
    const previewCap = doc === document && host.dataset.fullResolution !== 'true'
    stage.layout('contain', true, { resW:1920, resH:1080, glslFit:'full', previewCap })
    // A single-pass mainImage uses the same host uniforms as the stateful
    // Pattern Lab path. Older wall fragments retain u_time/u_res/u_phase/u_k.
    const picture = isImage(visual.glsl)
      ? { ...visual, kind:'panel', use:'glsl' }
      : { kind:'shader', name:visual.name, labels:visual.labels, frag:visual.glsl }
    const error = stage.open(picture)
    if (error) throw new Error(error)
  } catch (error) {
    destroy()
    throw error
  }
  return {
    frame(nowMs: number, knobs: number[], pulses: number[]) {
      if (closed || doc.defaultView?.closed) return
      const dt = previous < 0 ? 0 : Math.min(.1,Math.max(0,(nowMs - previous) / 1000))
      previous = nowMs
      const error = stage.frame(dt, nowMs / 1000, four(knobs), known, four(pulses))
      if (error) throw new Error(error)
    },
    destroy
  }
}

// A caller can compile a replacement before removing the last working draft.
export function previewLoop(host: HTMLElement, controls: (now: number) => [number[], number[]], error: (msg: string) => void) {
  let instance: ReturnType<typeof createVisual>, id = 0, last = -Infinity
  function draw(now: number) {
    if (!document.hidden && now - last >= 30 && instance) {
      last = now
      try { instance.frame(now, ...controls(now)) }
      catch (e: any) { instance.destroy(); instance = undefined; error(e.message) }
    }
    id = requestAnimationFrame(draw)
  }
  id = requestAnimationFrame(draw)
  return {
    show(visual: Visual) {
      const next = createVisual(host, visual)
      instance?.destroy()
      instance = next
      last = -Infinity
    },
    destroy() { cancelAnimationFrame(id); instance?.destroy() }
  }
}

export function downloadText(file: string, text: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], {type:'text/plain;charset=utf-8'}))
  link.download = file.replace(/[\\/:*?"<>|]/g, '_')
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

// Drafts survive switching workspaces. A change to the saved visual makes
// an old draft ineligible, so undo/restore can never be silently overwritten.
const drafts = new WeakMap<object, { base: string; draft: Visual }>()
export function mountVisual(host: HTMLElement, api: any) {
  const root = document.createElement('div')
  root.className = 'vx vx-editor'
  root.innerHTML = `
    <header class="vx-head">
      <div><h2>Visual studio</h2><p>Test a shader and its four controls before sending it to the screen.</p></div>
      <div class="vx-tools">
        <input type="file" accept=".glsl,.frag,.txt" data-id="file" hidden>
        <button data-id="open">Open GLSL</button><button data-id="export">Export GLSL</button>
        <button class="vx-go" data-id="apply">Apply visual</button>
      </div>
    </header>
    <div class="vx-columns">
      <section class="vx-card vx-live">
        <div class="vx-tools"><h3>Preview</h3><button data-id="beat">Test beat</button><button data-id="journey" aria-pressed="false">8 bars</button></div>
        <div class="vx-stage" data-id="stage"></div>
        <div class="vx-tools"><h3>Controls</h3><button data-id="follow" aria-pressed="true">Follow inputs</button></div>
        <div data-id="controls" class="vx-controls"></div>
        <p>Drag to test locally. Follow inputs restores your live mappings. Learn assigns a controller to one visual parameter.</p>
      </section>
      <section class="vx-card vx-source">
        <div class="vx-tools"><h3>Shader</h3><button data-id="restore">Reset draft</button></div>
        <div class="vx-pair">
          <label>Starting point<select data-id="gallery"></select></label>
          <label>Format<select data-id="kind"><option value="shader">Single pass</option><option value="panel">Pattern Lab</option></select></label>
        </div>
        <label>Visual name<input data-id="name" maxlength="80"></label>
        <div class="vx-code"><pre aria-hidden="true" data-id="lines"></pre><textarea data-id="code" aria-label="GLSL source" autocapitalize="off" autocomplete="off" spellcheck="false" wrap="off"></textarea></div>
        <div class="vx-tools"><div class="vx-status" role="status" data-id="status"></div><button data-id="compile" title="Ctrl or Command + Enter">Run preview</button></div>
        <details><summary>Shader inputs</summary><p>Use GLSL ES 3.00 functions. Define <code>void mainImage(out vec4 color, in vec2 pixel)</code>. The stage provides <code>uResolution</code> in pixels, <code>uTime</code> in seconds, <code>uFrame</code> and <code>uKnobNorm</code> (four values from 0 to 1). Use <code>uBtnHeld.xy</code> for beat and downbeat envelopes, <code>.z</code> for 8-bar progress and <code>.w</code> for sync. Pattern Lab adds optional <code>mainState</code> and <code>uState</code> feedback. Ctrl + Enter runs a preview.</p></details>
      </section>
    </div>`
  host.replaceChildren(root)
  const $ = (id:string): any => root.querySelector('[data-id="'+id+'"]')
  const base: Visual = validateVisual(api.project.visual)
  const key = api.project
  const baseKey = JSON.stringify(base)
  const stored = drafts.get(key)
  const choices = getVisuals(base,api.project.gallery)
  const readControls = () => api.visualKnobs?.() ?? api.knobs()
  const values = four(readControls())
  const labels: HTMLInputElement[] = [], sliders: HTMLInputElement[] = [], outputs: HTMLOutputElement[] = []
  let following = true, test = -Infinity, voyage = -Infinity, destroyed = false, lastGood = ''
  const status = (s: string, bad = false) => {
    $('status').textContent = s
    $('status').classList.toggle('vx-error', bad)
  }
  const draft = (): Visual => ({
    name:$('name').value, kind:$('kind').value, labels:labels.map(o => o.value), glsl:$('code').value
  })
  const follow = (on:boolean) => {
    following = on
    $('follow').setAttribute('aria-pressed',String(on))
  }
  const preview = previewLoop($('stage'), (now) => {
    if (following) {
      const live = readControls()
      for (let i=0;i<4;i++) if (values[i] !== live[i]) {
        values[i] = unit(live[i])
        sliders[i].value = String(values[i])
        outputs[i].value = Math.round(values[i]*100) + '%'
      }
    }
    const pulses = four(api.pulses())
    const elapsed = Math.max(0,now-test)
    if (elapsed<1100) {
      pulses[0] = Math.exp(-elapsed/140)
      pulses[1] = Math.exp(-elapsed/490)
      pulses[3] = 1
    }
    if (Number.isFinite(voyage)) {
      const t = Math.max(0,now-voyage)*(api.project.sound.bpm||120)/60000
      if (t>=32) { voyage=-Infinity; $('journey').setAttribute('aria-pressed','false') }
      else {
        pulses[0] = Math.exp(-(t%1)*4)
        pulses[1] = Math.exp(-(t%4)*1.66)
        pulses[2] = unit(t/32)
        pulses[3] = 1
        const path = api.project.voyage
        if (path?.length) {
          const phase = pulses[2]*(path.length+1)
          const step = Math.floor(phase), f = phase-step
          const a = path[step-1] ?? values, b = path[step] ?? values
          return [a.map((n:number,i:number)=>n+(b[i]-n)*f*f*(3-2*f)),pulses]
        }
      }
    }
    return [values,pulses]
  }, msg => { lastGood='';status(msg,true) })

  function keep() {
    drafts.set(key, {base:baseKey,draft:draft()})
    status('Draft changed. Run preview to check it.')
  }
  for (let i=0;i<4;i++) {
    const row = document.createElement('div')
    row.innerHTML = '<b></b><input maxlength="32"><input type="range" min="0" max="1" step=".001"><output></output><button>Learn</button>'
    row.querySelector('b').textContent = 'V'+(i+1)
    const [name,slider] = Array.from(row.querySelectorAll('input'))
    const output = row.querySelector('output')
    labels.push(name);sliders.push(slider);outputs.push(output)
    name.setAttribute('aria-label','Macro '+(i+1)+' label')
    name.oninput = keep
    slider.setAttribute('aria-label','Macro '+(i+1)+' test value')
    slider.value = String(values[i])
    output.value = Math.round(values[i]*100)+'%'
    slider.oninput = () => {
      follow(false)
      values[i] = +slider.value
      output.value = Math.round(values[i]*100)+'%'
    }
    row.querySelector('button').onclick = () => api.learn('v'+(i+1))
    $('controls').append(row)
  }
  function compile() {
    try {
      const visual = validateVisual(draft())
      const sig = visual.kind+':'+visual.glsl
      if (lastGood !== sig) {
        preview.show(visual)
        lastGood = sig
      }
      status('Preview ready · '+visual.glsl.split('\n').length+' lines')
      return visual
    } catch (err:any) {
      status(err.message,true)
      return null
    }
  }
  function lines() {
    const count = $('code').value.split('\n').length
    $('lines').textContent = Array.from({length:count},(_,i)=>i+1).join('\n')
    $('lines').scrollTop = $('code').scrollTop
  }
  function fill(v:Visual,save=false) {
    $('kind').value = v.kind
    $('name').value = v.name
    $('code').value = v.glsl
    $('code').scrollTop = 0
    labels.forEach((el,i) => el.value = v.labels[i])
    if (save) keep()
    lines()
    compile()
  }
  choices.forEach((v,i) => $('gallery').add(new Option((i===0?'Project · ':'')+v.name,String(i))))
  $('gallery').onchange = () => fill(choices[+$('gallery').value],true)
  $('restore').onclick = () => { drafts.delete(key);$('gallery').value='0';fill(base) }
  $('name').oninput = $('kind').onchange = keep
  $('code').oninput = () => { lines();keep() }
  $('code').onscroll = () => $('lines').scrollTop = $('code').scrollTop
  $('code').onkeydown = (e:KeyboardEvent) => {
    if ((e.metaKey||e.ctrlKey) && e.key === 'Enter') { e.preventDefault();compile() }
  }
  $('beat').onclick = () => test=performance.now()
  $('journey').onclick = () => {
    voyage = Number.isFinite(voyage) ? -Infinity : performance.now()
    $('journey').setAttribute('aria-pressed',String(Number.isFinite(voyage)))
  }
  $('follow').onclick = () => follow(!following)
  $('compile').onclick = compile
  $('open').onclick = () => $('file').click()
  $('file').onchange = async () => {
    const file = $('file').files[0]
    $('file').value = ''
    if (!file) return
    try {
      check(file.size<=262144, 'Choose a smaller GLSL file.')
      const glsl = await file.text()
      if (destroyed) return
      const v = validateVisual({name:file.name.replace(/\.[^.]+$/,''),kind:/\bvoid\s+mainState\b/.test(glsl)?'panel':'shader',glsl,labels:(window as any).PFStage.rangesOf({glsl}).map((r:any)=>r.name)})
      fill(v,true)
    } catch (e:any) { status(e.message,true) }
  }
  $('export').onclick = () => {
    const visual = compile()
    if (visual) downloadText(visual.name+'.glsl',visual.glsl)
  }
  $('apply').onclick = () => {
    const visual = compile()
    if (!visual) return
    try {
      if (api.apply({visual}) !== false) {
        drafts.delete(key)
        api.notify('Visual applied to the project.')
      }
    } catch (e:any) { status(e.message,true) }
  }
  if (stored?.base === baseKey) {
    fill(base);fill(stored.draft)
  } else fill(base)
  return () => { destroyed=true;preview.destroy();root.remove() }
}

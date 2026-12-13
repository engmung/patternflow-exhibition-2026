import { presets, validateVisual, previewLoop, downloadText } from './visual'
import { cleanBindings } from './project'
import { Control } from './control'

const maxText = 1_048_576
const voices = ['kick','snare','hat','bass','felt','pluck','bell']
const validId = (s:any) => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(s) && !(s in Object.prototype)
const check = (ok:any, message:string) => { if (!ok) throw new Error(message) }
function fields(raw:any, keys:string, part:string) {
  check(raw && typeof raw === 'object' && !Array.isArray(raw), 'Expected an object for '+part+'.')
  const allowed = new Set(keys.split(' '))
  for (const key of Object.keys(raw)) check(allowed.has(key),'Unexpected field in '+part+' · '+key.slice(0,48))
}
function name(value:any) {
  check(typeof value === 'string' && value.trim() && value.length<=80 && !/[<>\x00-\x1f]/.test(value), 'Use names of 1–80 plain text characters.')
  return value.trim()
}
function number(value:any, lo:number, hi:number, key:string, integer=false) {
  check(Number.isFinite(value) && value>=lo && value<=hi && (!integer||Number.isInteger(value)), key+' must be '+lo+'–'+hi+(integer?' (whole numbers).':'.'))
  return value
}
function list(array:any, min:number, max:number, part:string) {
  check(Array.isArray(array) && array.length>=min && array.length<=max, part+' needs '+(min===max?min:min+'–'+max)+' entries.')
  return array as any[]
}
export function readResponse(text:string) {
  check(typeof text === 'string' && text.trim() && text.length<=maxText,'Paste one JSON response up to 1 MiB.')
  const input = text.trim().replace(/^```(?:json)?\s*\n([\s\S]+?)\n```$/i,'$1')
  try { return JSON.parse(input) }
  catch (e:any) { throw new Error('Check the JSON. '+e.message) }
}
function visualOf(raw:any) {
  if (raw?.preset !== undefined) {
    fields(raw,'preset','visual')
    const index = ['after-rain','lumen-weave'].indexOf(raw.preset)
    check(index>=0,'Choose the after-rain or lumen-weave preset.')
    return validateVisual(presets[index])
  }
  fields(raw,'kind name labels glsl','visual')
  return validateVisual(raw)
}

function checkSound(sound:any) {
  fields(sound,'name bpm tracks scenes knobs follow looks mix','sound')
  name(sound.name)
  number(sound.bpm,45,220,'Tempo',true)
  const ids = new Set()
  const tracks = list(sound.tracks,1,16,'Tracks')
  for (const track of tracks) {
    fields(track,'id name color gain macro role','track')
    check(validId(track.id) && !ids.has(track.id),'Use unique track IDs with letters, numbers, underscores or dashes.')
    ids.add(track.id)
    name(track.name)
    number(track.gain,-60,12,'Track gain')
    check(typeof track.color === 'string' && /^#[a-f\d]{6}$/i.test(track.color),'Each track needs a #RRGGBB color.')
  }
  const scenes = list(sound.scenes,1,32,'Scenes')
  scenes.forEach((scene,i) => {
    fields(scene,'name bars clips repeats probability follow','scene '+(i+1))
    name(scene.name)
    number(scene.bars,1,128,'Scene bars',true)
    let active = false
    list(scene.clips,tracks.length,tracks.length,'Scene '+(i+1)+' clip slots').forEach((clip,j) => {
      if (clip===null) return
      const at='scene '+(i+1)+', clip '+(j+1)
      fields(clip,'voice steps swing chance',at)
      check(voices.includes(clip.voice),'Choose an instrument for '+at+'.')
      number(clip.swing??0,0,1,'Swing')
      number(clip.chance??1,0,1,'Chance')
      const notes = list(clip.steps,16,16,'Steps in '+at)
      for (const n of notes) number(n,0,108,'Note in '+at,true)
      if (notes.some(Boolean) && (clip.chance??1)>0) active=true
    })
    check(active,'Scene '+(i+1)+' needs at least one audible step.')
  })
  if (sound.mix !== undefined) {
    fields(sound.mix,'tracks master mono room echo drive tone','mix')
    if (sound.mix.tracks !== undefined)
      list(sound.mix.tracks,tracks.length,tracks.length,'Mix channels').forEach(t=>fields(t,'gain mute solo send low mid high cutoff','mix channel'))
  }
}

// Validation and rendering are separate from application. Changes are returned
// as a patch. The active show and its undo history are untouched until Apply.
export async function buildCandidate(raw:any, project:any, cancelled=()=>false) {
  const runtime = window as any
  fields(raw,'name visual sound bindings','response')
  check(raw.visual!==undefined || raw.sound!==undefined || raw.bindings!==undefined,'Include visual, sound or bindings.')
  const patch:any={}
  if (raw.name!==undefined) patch.name=name(raw.name)
  if (raw.visual!==undefined) patch.visual=visualOf(raw.visual)
  if (raw.sound!==undefined) checkSound(raw.sound)
  if (raw.bindings!==undefined) {
    const seen = new Set()
    const rows = list(raw.bindings,0,64,'Bindings').map((b,i) => {
      fields(b,'id source target min max smooth','binding '+(i+1))
      const id=b.id??('route-'+(i+1))
      check(validId(id) && !seen.has(id),'Use unique binding IDs.')
      seen.add(id)
      check(typeof b.source==='string' && typeof b.target==='string','Binding source and target must be strings.')
      return {id,source:b.source,target:b.target,min:number(b.min??0,0,1,'Minimum'),
        max:number(b.max??1,0,1,'Maximum'),smooth:number(b.smooth??60,0,1000,'Smoothing',true)}
    })
    patch.bindings=cleanBindings(rows,raw.sound??project.sound)
  } else if (raw.sound) {
    try { cleanBindings(project.bindings??[],raw.sound) }
    catch (_) { throw new Error('Existing connections reference missing tracks. Keep their IDs or include replacement bindings.') }
  }
  if (raw.sound) {
    const scenes=[], rendered=new Map<string,any>()
    let stamp=performance.now()
    for (const scene of raw.sound.scenes) {
      const clips=[]
      for (const clip of scene.clips) {
        if (cancelled()) throw new Error('Cancelled.')
        if (clip===null) { clips.push(null);continue }
        const seq={voice:clip.voice,steps:clip.steps.slice(),swing:clip.swing??0}
        const key=JSON.stringify(seq)
        if (!rendered.has(key)) rendered.set(key,runtime.PFVoices.synth(seq,raw.sound.bpm))
        const wav=rendered.get(key)
        clips.push({src:wav.src,bars:1,seq,chance:clip.chance??1})
        if (performance.now()-stamp>22) {
          await new Promise(resolve=>setTimeout(resolve,0))
          stamp=performance.now()
        }
      }
      scenes.push({...scene,clips})
    }
    patch.sound=runtime.PFLibrary.clean({...raw.sound,scenes})
  }
  return patch
}

function clip(voice:string, notes:number[], hits:number[]) {
  const steps=Array(16).fill(0)
  hits.forEach((at,i)=>steps[at]=notes[i%notes.length])
  return {voice,steps,swing:.16}
}
function movement(name:string, bars:number, note:number, change=false) {
  return {name,bars,clips:[
    clip('kick',[40],change?[0,4,7,10,12]:[0,6,8,12]),
    clip('bass',[note,note+7,note+10,note+12],change?[0,5,9,14]:[0,6,10,13]),
    clip('felt',[note+24,note+27,note+31,note+38,note+36],change?[0,3,6,8,11,14]:[0,3,6,10,13]),
    clip('bell',[note+43,note+38,note+39],change?[2,10,15]:[5,13])
  ]}
}
export const examples = [{
  visual:{preset:'after-rain'},
  sound:{
    name:'Lantern Ferry',bpm:104,follow:'cycle',
    tracks:[
      {id:'pulse',name:'Pulse',gain:-5,color:'#94debe',macro:1},
      {id:'hull',name:'Low tide',gain:-4,color:'#a5c4ee',macro:2},
      {id:'keys',name:'Soft keys',gain:-2,color:'#e6b78c',macro:3},
      {id:'glints',name:'Glints',gain:-7,color:'#e7b1d9',macro:4}
    ],
    scenes:[movement('Harbor',8,38),movement('Night ferry',10,33,true),movement('Daybreak',8,36,true)],
    knobs:[.45,.5,.38,.53],looks:[[.34,.38,.41,.49],[.58,.73,.2,.62],[.46,.56,.76,.41]],
    mix:{room:.41,echo:.29,tone:.54,drive:.17,mono:true,master:-5}
  },
  bindings:['v','a'].flatMap(t=>[1,2,3,4].map(i=>({id:t+i,source:'k'+i,target:t+i,min:0,max:1,smooth:90})))
},{
  visual:{preset:'lumen-weave'}
}]

const contract = `Return one valid JSON object, without commentary. Include only the requested sections. Each supplied section replaces that entire section. Never include executable JS, markup, URLs, audio, paths or extra keys.
visual: {name,kind:"shader",labels:[four short strings],glsl:string}. Write GLSL ES 3.00 functions only. Define void mainImage(out vec4 color, in vec2 pixel). The stage defines vec2 uResolution, float uTime in seconds, int uFrame, vec4 uKnobNorm and vec4 uBtnHeld (beat intensity, downbeat intensity, 8-bar progress, sync active). Use all four controls. No uniform declarations, preprocessor, while loops or main(). Only bounded for(int i=0;i<12;i++) style loops with numeric limits. For stateful shaders use kind "panel" and also define mainState with the same signature, sampling sampler2D uState. Use safe contrast and avoid flashes. Escape line breaks in the JSON string.
sound: {name,bpm,follow,tracks,scenes,knobs,looks,mix}. Integer BPM 45..220. follow is cycle, shuffle, hold or wander. 1..16 tracks {id,name,gain,color,macro} with unique simple IDs, gain -60..12 dB, color #RRGGBB and macro 1..4. 1..32 scenes {name,bars,clips}, bars integer 1..128. Each scene needs exactly one clip slot per track, in order. Each clip is null or {voice,steps,swing,chance}. Voices: bell, felt, pluck, bass, kick, snare, hat. Exactly 16 MIDI note numbers 0..108 per one-bar loop. 0 is a rest. Optional swing and chance 0..1. Vary accents and leave space. Optional knobs is four numbers 0..1. Optional looks has one entry per scene, each null or four numbers 0..1. Optional mix {master:-5,mono:true,room:0.35,echo:0.25,tone:0.5,drive:0.2}.
bindings: array of {id,source,target,min,max,smooth}. Unique destinations. Sources are k1..k4 or cc:channel:number (channel 1..16, CC 0..127). Targets are v1..v4, a1..a4, room, echo, tone, drive or track:ID. Endpoints 0..1. Smoothing integer 0..1000 ms. One knob can drive several targets. IDs use letters, digits, underscore or hyphen.`

export function mountAI(host:HTMLElement, api:any) {
  const root=document.createElement('div')
  root.className='vx vx-ai'
  root.innerHTML=`
    <header class="vx-head">
      <div><h2>AI workshop</h2><p>Copy a brief into your preferred AI tool. Bring its JSON response here for a private rehearsal.</p></div>
      <div class="vx-tools"><button data-id="rain">Try Lantern Ferry</button><button data-id="weave">Try Lumen Weave</button></div>
    </header>
    <div class="vx-columns">
      <div class="vx-stack">
        <section class="vx-card">
          <div class="vx-tools"><h3>01　Describe the piece</h3>
            <select data-id="scope" aria-label="What to generate">
              <option value="visual, sound and bindings">Full project</option>
              <option value="visual">Visual only</option>
              <option value="sound">Sound only</option>
              <option value="bindings">Connections only</option>
            </select>
          </div>
          <textarea data-id="brief" aria-label="Creative brief" rows="3" maxlength="6000">Write a warm, lively winter gathering with interlocking 8- and 10-bar scenes. Let the four knobs move both the music and an elegant field of stars.</textarea>
          <div class="vx-tools">
            <label class="vx-check"><input data-id="include" type="checkbox">Include current GLSL</label>
            <button data-id="copy" class="vx-go">Copy request</button>
          </div>
          <details data-id="request"><summary>Review request and schema</summary>
            <textarea data-id="prompt" aria-label="Request and JSON contract" readonly rows="10"></textarea>
          </details>
          <p data-id="privacy">No automatic upload. Review the request before sharing it. Audio files stay on this device.</p>
        </section>
        <section class="vx-card">
          <div class="vx-tools"><h3>02　Check the response</h3>
            <input type="file" accept=".json,application/json" data-id="file" hidden>
            <button data-id="open">Open JSON</button>
          </div>
          <textarea data-id="response" class="vx-json" spellcheck="false" autocapitalize="off" rows="8" placeholder="Paste the JSON response here" aria-label="AI response"></textarea>
          <div class="vx-tools">
            <button data-id="export">Save JSON</button>
            <button data-id="validate" class="vx-go">Validate &amp; preview</button>
          </div>
        </section>
      </div>
      <section class="vx-card vx-live">
        <div class="vx-tools"><h3>03　Rehearse</h3><span class="vx-tag" data-id="tag">Current visual</span></div>
        <div class="vx-stage" data-id="stage"></div>
        <div data-id="controls" class="vx-controls vx-small-controls"></div>
        <div class="vx-tools" data-id="player" hidden>
          <select aria-label="Preview scene" data-id="scene"></select>
          <button data-id="play">▶ Audition</button>
        </div>
        <div class="vx-status" role="status" data-id="status">Check a response to preview its visual and audition loops. The project stays unchanged until you apply it.</div>
        <div data-id="details" class="vx-review"></div>
        <div class="vx-tools">
          <button data-id="revise" disabled>Request changes</button>
          <button data-id="apply" class="vx-go" disabled>Apply to project</button>
        </div>
        <p>Applying replaces the listed sections and stops playback. Undo restores the previous version.</p>
      </section>
    </div>`
  host.replaceChildren(root)
  const $=(key:string):any=>root.querySelector('[data-id="'+key+'"]')
  const status=(msg:string,bad=false)=>{
    $('status').textContent=msg
    $('status').classList.toggle('vx-error',bad)
  }
  let patch:any, revision='', requestId=0, dead=false, validText='', candidate:any, prevScene=0
  const summary={
    name:api.project.name,visual:api.project.visual.name,labels:api.project.visual.labels,
    bpm:api.project.sound.bpm,tracks:api.project.sound.tracks.map((t:any)=>({id:t.id,name:t.name})),
    scenes:api.project.sound.scenes.map((s:any)=>({name:s.name,bars:s.bars})),
    bindings:api.project.bindings
  }
  function updatePrompt() {
    const hint = revision
      ? '\nRevise the following validated draft. Include all its sections in the result, with the requested changes.\n'+revision
      : '\nWrite only the following sections: '+$('scope').value+'. Omitted sections stay unchanged.'
    $('prompt').value=[
      $('brief').value.trim(),hint,contract,
      'Existing project context (reference only): '+JSON.stringify(summary),
      $('include').checked?'Current visual source for reference:\n'+api.project.visual.glsl:''
    ].filter(Boolean).join('\n\n')
  }
  function review(what:string,value:string) {
    const row=document.createElement('div'), title=document.createElement('b'), detail=document.createElement('span')
    title.textContent=what;detail.textContent=value;row.append(title,detail)
    $('details').append(row)
  }

  const player=new (window as any).PFTransport({
    onBeat:(i:number,b:number,offset:number)=>control.beat(i,b,offset),
    onState:()=>{
      if (dead) return
      $('play').textContent=player.busy?'Cancel':player.playing?'■ Stop':'▶ Audition'
      if (player.playing && player.idx!==prevScene) {
        prevScene=player.idx
        $('scene').value=String(prevScene)
      }
    },
    onError:(e:any)=>status(e.message,true)
  })
  const control=new Control(player,()=>{},(msg:string)=>status(msg))
  const sliders:HTMLInputElement[]=[], outputs:HTMLOutputElement[]=[]
  for (let i=0;i<4;i++) {
    const row=document.createElement('div')
    row.innerHTML='<b></b><input type="range" min="0" max="1" step=".001"><output></output>'
    row.querySelector('b').textContent='K'+(i+1)
    const slider=row.querySelector('input')
    slider.setAttribute('aria-label','Test K'+(i+1))
    slider.oninput=()=>control.move(i,+slider.value)
    sliders.push(slider);outputs.push(row.querySelector('output'))
    $('controls').append(row)
  }
  control.reset(api.project)
  const preview=previewLoop($('stage'),now=>{
    if ((player.playing || player.busy) && api.playing()) {
      player.stop()
      status('Audition stopped because project playback started.')
    }
    control.tick(now)
    control.k.forEach((v,i)=>{
      if (+sliders[i].value!==v) sliders[i].value=String(v)
      const value=Math.round(v*100)+'%'
      if (outputs[i].value!==value) outputs[i].value=value
    })
    return [control.visual,player.playing?control.pulses(now):api.pulses()]
  },msg=>status(msg,true))

  function invalidate() {
    requestId++
    patch=null
    validText=''
    $('validate').disabled=false
    $('apply').disabled=$('revise').disabled=$('export').disabled=true
    $('player').hidden=true
    $('details').replaceChildren()
    if (player.playing||player.busy) player.stop()
    $('tag').textContent='Last preview'
    status('Check the edited response before applying it.')
  }
  async function validate() {
    invalidate()
    const id=requestId, cancelled=()=>dead||requestId!==id
    $('validate').disabled=true
    status('Checking fields and rendering loops…')
    try {
      const text=$('response').value, raw=readResponse(text)
      const result=await buildCandidate(raw,api.project,cancelled)
      if (cancelled()) return
      candidate={...api.project,...result}
      preview.show(candidate.visual)
      control.reset(candidate)
      patch=result
      validText=text
      $('tag').textContent=candidate.visual.name
      if (patch.name) review('Name',patch.name)
      if (patch.visual) review('Visual',patch.visual.name+' · '+patch.visual.labels.join(' / '))
      if (patch.sound) review('Sound',patch.sound.name+' · '+patch.sound.bpm+' BPM · '+patch.sound.tracks.length+' tracks · '+patch.sound.scenes.length+' scenes')
      if (patch.bindings) review('Connections',patch.bindings.length?patch.bindings.map((b:any)=>b.source+' → '+b.target).join(' · '):'Clear all connections')
      $('scene').replaceChildren()
      candidate.sound.scenes.forEach((scene:any,i:number)=>{
        if (scene.clips.some((c:any)=>c&&(c.chance??1)>0)) $('scene').add(new Option(scene.name+' · '+scene.bars+' bars',String(i)))
      })
      $('player').hidden=!$('scene').options.length
      $('apply').disabled=$('revise').disabled=$('export').disabled=false
      status('Ready to rehearse. The four sliders test local knob mappings. Audition uses a quieter monitor level.')
    } catch(e:any) {
      if (!cancelled()) status(e.message,true)
    } finally {
      if (!cancelled()) $('validate').disabled=false
    }
  }
  $('play').onclick=async()=>{
    if (player.playing||player.busy) { player.stop();control.resetTime();return }
    if (!patch) return
    if (api.playing()) { status('Stop the main transport before auditioning.',true);return }
    const sound=candidate.sound
    prevScene=+$('scene').value
    const mix={...sound.mix,master:Math.max(-60,Math.min(-10,sound.mix.master-7))}
    const listen={...sound,mix}
    // Apply the monitor trim to macro-controlled updates too.
    control.project={...candidate,sound:listen}
    try { await player.play(listen,prevScene) }
    catch (e:any) { status(e.message,true) }
  }
  $('scene').onchange=()=>{
    if (!patch) return
    const index=+$('scene').value
    if (player.playing) player.select(index)
    const look=candidate.sound.looks?.[index]
    if (look) control.glide(look,500)
  }
  $('response').oninput=invalidate
  $('validate').onclick=validate
  $('apply').onclick=()=>{
    if (!patch || validText!==$('response').value) return
    player.stop()
    try {
      if (api.apply(patch)!==false) {
        api.notify('Rehearsal applied to the project.')
        $('apply').disabled=true
      }
    } catch (e:any) { status(e.message,true) }
  }
  $('open').onclick=()=>$('file').click()
  $('file').onchange=async()=>{
    const f=$('file').files[0]
    $('file').value=''
    if (!f) return
    invalidate()
    const id=requestId
    try {
      check(f.size<=maxText,'Choose a JSON file up to 1 MiB.')
      const text=await f.text()
      if (dead||id!==requestId) return
      $('response').value=text
      await validate()
    } catch(e:any) { if (!dead && id===requestId) status(e.message,true) }
  }
  $('export').onclick=()=>{
    if (patch && validText===$('response').value) downloadText('ensemble-response.json',JSON.stringify(readResponse(validText),null,2))
  }
  $('revise').onclick=()=>{
    revision=JSON.stringify(readResponse(validText))
    $('brief').value=''
    $('brief').placeholder='Describe what you want to change in this rehearsal…'
    $('brief').focus()
    $('privacy').textContent='The request includes your validated JSON draft. Choose a section to start a fresh request.'
    updatePrompt()
  }
  $('scope').onchange=()=>{
    revision=''
    $('privacy').textContent='Review the request before sharing it. Audio files stay on this device.'
    updatePrompt()
  }
  $('copy').onclick=async()=>{
    updatePrompt()
    if (!$('brief').value.trim()) { $('brief').focus();api.notify('Write your creative brief first.');return }
    try { await navigator.clipboard.writeText($('prompt').value);api.notify('Request copied. Paste it into your AI tool.') }
    catch (_) {
      $('request').open=true
      $('prompt').select()
      api.notify('Press Ctrl+C or Command+C to copy the selected request.')
    }
  }
  $('brief').oninput=$('include').onchange=updatePrompt
  ;['rain','weave'].forEach((id,i)=>$(id).onclick=()=>{
    $('response').value=JSON.stringify(examples[i],null,2)
    validate()
  })
  updatePrompt()
  $('export').disabled=true
  try { preview.show(api.project.visual) } catch(e:any) { status(e.message,true) }
  return ()=>{
    dead=true
    requestId++
    preview.destroy()
    player.stop()
    if (player.ctx && player.ctx.state!=='closed') player.ctx.close().catch(()=>{})
    root.remove()
  }
}

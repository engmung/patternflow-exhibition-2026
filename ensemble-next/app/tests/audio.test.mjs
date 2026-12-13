// No device, DOM or real-time clock. Use native project scripts against a
// deterministic implementation of the AudioNode methods touched by the engine.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {unzipSync} from 'fflate'

const scripts=['library','mixer','synth','engine'].map(name=>
  new vm.Script(readFileSync(new URL('../public/runtime/'+name+'.js',import.meta.url),'utf8'),{filename:name+'.js'}))
const flush=()=>new Promise(resolve=>setImmediate(resolve))
const near=(a,b)=>assert(Math.abs(a-b)<1e-6,a+' versus '+b)
function param(value=0){
  return {value,events:[],setValueAtTime(n,t){this.value=n;this.events.push([n,t])},
    setTargetAtTime(n,t){this.setValueAtTime(n,t)},cancelScheduledValues(t){this.events=this.events.filter(ev=>ev[1]<t)},
    linearRampToValueAtTime(n,t){this.setValueAtTime(n,t)}}
}
class AudioNode {
  constructor(ctx){
    this.context=ctx
    for(const name of ['frequency','Q','gain','delayTime','threshold','ratio','knee','attack','release','playbackRate'])
      this[name]=param()
  }
  connect(node){assert(node);this.context.trace?.(this,node);return node}
  disconnect(){this.gone=true}
  start(when,offset){this.startTime=when;this.offset=offset}
  stop(when){this.stopTime=when}
}
class Context {
  sampleRate=24000;currentTime=0;state='running';destination=new AudioNode(this)
  createBuffer(chans,len,hz){
    const pcm=Array.from({length:chans},()=>new Float32Array(len))
    return {sampleRate:hz,length:len,duration:len/hz,numberOfChannels:chans,getChannelData:i=>pcm[i]}
  }
  async decodeAudioData(bytes){
    const data=new DataView(bytes)
    assert.equal(data.getUint32(0),0x52494646)
    const buf=this.createBuffer(1,data.getUint32(40,true)/2,data.getUint32(24,true))
    buf.getChannelData(0).fill(1)
    return buf
  }
}
for(const name of ['Gain','BiquadFilter','Delay','WaveShaper','Analyser','Oscillator','Convolver','DynamicsCompressor','ChannelSplitter','BufferSource'])
  Context.prototype['create'+name]=function(){return new AudioNode(this)}
function setup(){
  const jobs=new Set(),errors=[],beats=[]
  const math=Object.create(Math)
  math.random=()=>.75
  const w=vm.createContext({Blob,URL,atob,btoa,structuredClone,Math:math,AudioContext:Context,
    setInterval(fn){jobs.add(fn);return fn},clearInterval(fn){jobs.delete(fn)},setTimeout(fn){fn()}})
  w.window=w;scripts.forEach(script=>script.runInContext(w))
  const p=new w.PFTransport({onError:e=>errors.push(e.message),onBeat:(...a)=>beats.push(a)})
  const tick=async t=>{await flush();p.ctx.currentTime=t;for(const fn of jobs)fn();await flush()}
  return {w,L:w.PFLibrary,V:w.PFVoices,p,tick,errors,beats,jobs}
}
function fixture(V){
  const seq={voice:'felt',steps:[60,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]}
  const clip=V.synth(seq,120)
  return {name:'Fixture',bpm:120,tracks:[{name:'Bass',color:'#112233',gain:0},{name:'Pad',color:'#446677',gain:0}],
    scenes:['A','B','C'].map(name=>({name,bars:1,clips:[{...clip},{...clip}]}))}
}

test('Saturn mix keeps the pedal fixed and binds each neutral section by macro',()=>{
  const {w}=setup(),ctx=new Context()
  const tracks=[4,2,0,1,3].map(macro=>({role:'neutral',macro,gain:0}))
  const m=new w.PFMixer(ctx,tracks,80,ctx.destination,'orbit')
  const home=[.5,.5,.5,.5]
  m.setKnobs(home)
  const {nearRoom,farRoom}=m
  for(const s of m.strips)near(s.fader.gain.value,1)
  for(let macro=1;macro<=4;macro++){
    const lo=home.slice(),hi=home.slice();lo[macro-1]=0;hi[macro-1]=1
    const strip=m.strips.find(s=>s.macro===macro-1)
    m.setKnobs(lo)
    const quiet=strip.fader.gain.value,dark=strip.stopFilter?.frequency.value,close=m.echoWet.gain.value
    m.setKnobs(hi)
    assert(quiet<.55 && strip.fader.gain.value>1.1)
    if(macro<=2)assert(strip.stopFilter.frequency.value>8*dark)
    if(macro===4)assert(farRoom.gain.value>nearRoom.gain.value && m.echoWet.gain.value>5*close)
    for(const s of m.strips)if(s!==strip)near(s.fader.gain.value,1)
  }
  m.setKnobs(home);near(m.master.gain.value,1)
  assert.equal(m.osc.length,0)
  m.dispose()
})
test('Neon Shift anchors the beat, sweeps four independent groups and never feeds an effect back',async()=>{
  const {w,L,V}=setup(),ctx=new Context()
  const patch=fixture(V)
  patch.mix={profile:'neon'}
  assert.equal((await L.importPack(new Blob([JSON.stringify(L.clean(patch))]))).mix.profile,'neon')
  const edges=new Map()
  ctx.trace=(src,dst)=>{
    if(!edges.has(src))edges.set(src,[])
    edges.get(src).push(dst)
  }
  // Duplicate groups and move both anchors away from slot one.
  const tracks=[4,0,3,1,2,3,0,4,2].map(macro=>({role:'neutral',macro,gain:0}))
  const m=new w.PFMixer(ctx,tracks,108,ctx.destination,'neon')
  near(m.fold.gain.value,1);near(m.wide.gain.value,0)
  const home=[.5,.5,.5,.5]
  for(let i=0;i<4;i++){
    const values=home.slice()
    values[i]=0;m.setKnobs(values)
    const gains=m.strips.map(s=>s.fader.gain.value)
    const cutoffs=m.strips.map(s=>s.stopFilter?.frequency.value)
    const echo=m.echoWet.gain.value
    values[i]=1;m.setKnobs(values)
    m.strips.forEach((s,j)=>{
      if(tracks[j].macro===i+1){
        assert(s.fader.gain.value>gains[j], 'level K'+(i+1))
        assert(s.stopFilter.frequency.value>cutoffs[j], 'filter K'+(i+1))
      }else{
        near(s.fader.gain.value,gains[j])
        if(s.stopFilter)near(s.stopFilter.frequency.value,cutoffs[j])
        if(tracks[j].macro===0)near(s.fader.gain.value,1)
      }
    })
    if(i===3)assert(m.echoWet.gain.value>echo)
  }
  m.setMix({echo:1,room:1});m.setKnobs([1,1,1,1])
  const active=new Set(),done=new Set()
  function visit(node){
    if(done.has(node))return
    assert(!active.has(node),'feedback cycle in the Neon Shift audio graph')
    active.add(node)
    for(const next of edges.get(node)??[])visit(next)
    active.delete(node);done.add(node)
  }
  for(const input of m.inputs)visit(input)
  assert(done.has(ctx.destination)&&done.has(m.echoWet)&&done.has(m.roomWet))
  m.setMix({echo:0,room:0});near(m.echoWet.gain.value,0);near(m.roomWet.gain.value,0)
  m.dispose();assert.equal(m.nodes.length,0)
})
test('clean is idempotent and preserves portable IDs, overrides, edits and all audio',async()=>{
  const {L,V}=setup(),data=fixture(V)
  data.id='not-portable';data.tracks[1].id='track-1';data.tracks[1].role='silk'
  const prepared=L.clean(data)
  assert.equal(prepared.tracks[0].id,'track-2')
  assert.equal(prepared.tracks[0].role,'neutral')
  assert(!('id' in prepared))
  Object.assign(prepared.scenes[1],{repeats:3,follow:'wander',probability:.75})
  Object.assign(prepared.scenes[1].clips[0],{trimStart:.125,trimEnd:.875,chance:.35})
  Object.assign(prepared.mix.tracks[1],{low:2,mid:-3,high:5,cutoff:2500,send:.4,solo:true})
  prepared.tracks[0].macro=2
  const loaded=await L.importPack(new Blob([JSON.stringify(prepared)]))
  assert.equal(JSON.stringify(loaded),JSON.stringify(prepared))
  assert.equal(JSON.stringify(L.clean(loaded)),JSON.stringify(loaded))
})
test('reject malformed timing, unsafe IDs, duplicate tracks, invalid roles and invalid edits',()=>{
  const {L,V}=setup(),p=L.clean(fixture(V))
  for(const corrupt of [
    d=>d.scenes[0].repeats=0,d=>d.scenes[0].probability=1.1,d=>d.scenes[0].follow='random',
    d=>d.scenes[0].bars=129,d=>d.scenes[0].clips[0].bars=.5,d=>d.scenes[0].clips[1].chance=-.01,
    d=>d.scenes[1].clips[0].trimEnd=0,d=>d.scenes[1].clips[0].trimStart=1,
    d=>d.tracks[0].role='mystery',d=>d.tracks[1].id='bad:reference',
    d=>d.tracks[1].id=d.tracks[0].id,d=>d.tracks[0].macro=5,
    d=>d.scenes[0].clips[0].seq.swing=1.2,d=>d.mix.tracks[1].low=13,d=>d.mix.tracks[1].cutoff=50]){
    const a=structuredClone(p);corrupt(a);assert.throws(()=>L.clean(a))
  }
})
test('After Rain uses explicit roles, fresh objects and bar-accurate swung PCM',()=>{
  const {L,V}=setup(),p=L.clean(V.after())
  assert.equal(p.tracks.length,7);assert.equal(p.scenes.length,4)
  assert.equal(new Set(p.tracks.map(t=>t.id)).size,7)
  assert(p.tracks.every(t=>t.role!=='neutral'))
  const seq={voice:'hat',steps:Array(16).fill(0)}
  seq.steps[1]=60
  const render=swing=>Buffer.from(V.synth({...seq,swing},120).src.split(',')[1],'base64')
  const early=render(0),late=render(1)
  assert.equal(early.length,44+2*48000)
  assert.equal(late.length,early.length)
  assert(late.findIndex((v,i)=>i>44&&v!==0)>early.findIndex((v,i)=>i>44&&v!==0))
  assert(early.equals(render(0)))
})
test('explicit DSP roles survive rename/reorder, neutral stays neutral even in slot one of eleven',()=>{
  const {w,L}=setup(),ctx=new Context()
  const tracks=L.roles.map((role,i)=>({role,name:i?'Unknown':'Vibes',gain:0}))
  const m=new w.PFMixer(ctx,tracks,120,ctx.destination)
  assert.equal(m.strips[0].role,-1);assert.equal(m.strips[0].lfo,undefined)
  assert.equal(m.strips[1].role,0);assert(m.strips[1].lfo)
  const f=m.strips[1].fader.gain.value
  m.setKnobs([1,1,1,1]);assert(m.strips[1].fader.gain.value>f)
  assert.equal(m.strips[0].fader.gain.value,1)
  m.setMix({mono:false,tracks:[{low:3,mid:-3,high:1,cutoff:3500,solo:true,send:.8}]})
  assert.equal(m.strips[1].fader.gain.value,0)
  const s=m.strips[0];assert.equal(s.low.gain.value,3);assert.equal(s.mid.gain.value,-3)
  assert.equal(s.high.gain.value,1);assert.equal(s.cutoff.frequency.value,3500)
  assert.equal(m.wide.gain.value,1);assert.equal(m.fold.gain.value,0)
  m.setMix({tracks:[{mute:true,cutoff:20000}]})
  assert.equal(s.fader.gain.value,0);assert.equal(s.cutoff.frequency.value,12000)
  m.dispose();assert.equal(m.nodes.length,0)
})
test('Winter live uses beat-locked modulation, safe output and independent knob targets',()=>{
  const {w,L}=setup(),ctx=new Context()
  const tracks=L.roles.slice(1).map(role=>({role,gain:0}))
  const d=new w.PFMixer(ctx,tracks,120,ctx.destination,'carol')
  assert.equal(d.pulses.length,2)
  d.sync(.25);d.sync(8)
  for(const [index,osc] of d.pulses.entries()){
    near(osc.startTime,.25)
    near(osc.frequency.value,2*(index+1))
  }
  const dry=d.strips[6].fader.gain.value
  d.setKnobs([0,0,0,0])
  const groove=d.strips[8].fader.gain.value,room=d.roomWet.gain.value
  const tone=d.strips[2].color.frequency.value,spark=d.strips[7].fader.gain.value
  near(d.bellsWet.gain.value,0);near(d.danceWet.gain.value,0)
  d.setKnobs([1,0,0,0]);assert(d.strips[8].fader.gain.value>groove*4)
  assert(d.danceWet.gain.value>0);near(d.roomWet.gain.value,room)
  d.setKnobs([1,1,0,0]);assert(d.roomWet.gain.value>room*8)
  d.setKnobs([1,1,1,0]);assert(d.strips[2].color.frequency.value>tone*10)
  d.setKnobs([1,1,1,1]);assert(d.strips[7].fader.gain.value>spark*4)
  near(d.strips[6].fader.gain.value,dry)
  assert(d.bellsWet.gain.value>0)
  assert(d.strips.every(s=>s.fader.gain.value>0))
  d.setMix({echo:0,room:0})
  for(const fx of [d.echoWet,d.roomWet,d.bellsWet,d.danceWet])near(fx.gain.value,0)
  d.dispose();assert.equal(d.nodes.length,0)
  for(const o of d.pulses)assert(Number.isFinite(o.stopTime))
  const single=new w.PFMixer(ctx,[{role:'vibes'}],120,ctx.destination,'carol')
  single.sync(1);single.dispose()
})
test('Mixer choice survives sound export and untagged sessions keep their original sound',async()=>{
  const {L,V}=setup(),p=fixture(V)
  assert.equal(L.clean(p).mix.profile,'classic')
  p.mix={profile:'carol'}
  const q=L.clean(p)
  assert.equal((await L.importPack(new Blob([JSON.stringify(q)]))).mix.profile,'carol')
  p.mix.profile='unknown';assert.throws(()=>L.clean(p))
})
test('imported channel gains remain absolute, with no jump from silence to full volume',()=>{
  const {w}=setup(),ctx=new Context()
  const m=new w.PFMixer(ctx,[{role:'neutral',gain:-60},{role:'neutral',gain:-6}],120,ctx.destination)
  near(m.strips[0].fader.gain.value,0);near(m.strips[1].fader.gain.value,10**(-6/20))
  m.setMix({tracks:[{gain:-59.5}]})
  near(m.strips[0].fader.gain.value,10**(-59.5/20))
  m.dispose()
})
test('trim schedules source offsets and loop boundaries exactly, click fades, applies gain live',async()=>{
  const {p,L,V,errors,jobs}=setup(),pack=L.clean(fixture(V))
  Object.assign(pack.scenes[0].clips[0],{trimStart:.2,trimEnd:.7,bars:2})
  await p.play(pack,0)
  assert.deepEqual(errors,[]);assert(p.playing)
  const {s}=p.group.nodes[0]
  near(s.loopStart,.4);near(s.offset,.4);near(s.loopEnd,1.4);near(s.playbackRate.value,.25)
  const samples=s.buffer.getChannelData(0)
  assert.equal(samples[9600],0);assert.equal(samples[33599],0);assert.equal(samples[11000],1)
  pack.mix.tracks[0].gain=-6;p.apply();near(p.mixer.strips[0].fader.gain.value,10**(-6/20))
  p.stop();assert.equal(jobs.size,0)
})
test('repeat length keeps source phase continuous, auto eligibility, manual override and Hold',async()=>{
  const {p,L,V,tick,errors}=setup(),pack=L.clean(fixture(V))
  pack.scenes[0].repeats=3
  pack.scenes[1].probability=.5;pack.scenes[1].follow='hold'
  await p.play(pack,0);near(p.next.at,6.09);assert.equal(p.next.i,2)
  const old=p.group
  await tick(3.4);assert.equal(p.position.pass,2);assert.equal(p.group,old)
  await tick(5.4);assert.equal(p.queued.i,2);await tick(6.13);assert.equal(p.idx,2)
  p.select(1);await tick(7.7);await tick(8.12)
  assert.equal(p.idx,1);assert.equal(p.next,null);assert.deepEqual(errors,[])
  p.stop()
})
test('clip and scene rolls cannot randomly silence a running arrangement',async()=>{
  const {p,L,V,tick,errors}=setup(),pack=L.clean(fixture(V))
  pack.scenes[0].clips[0].chance=.2;pack.scenes[0].clips[1].chance=.4
  pack.scenes[1].probability=.1;pack.scenes[2].probability=0
  await p.play(pack,0);assert.equal(p.group.nodes.length,1);assert.equal(p.group.nodes[0].track,1)
  assert.equal(p.next.i,0)
  await tick(1.3);await tick(2.14);assert.equal(p.idx,0);assert.deepEqual(errors,[])
  p.stop()
})
test('empty, invalid rate and damaged clips are skipped without loss of the active scene',async()=>{
  const {p,L,V,tick,errors}=setup(),pack=L.clean(fixture(V))
  pack.scenes[1].clips[0].bars=128
  await p.play(pack,0);await tick(1.5);await tick(2.2)
  assert.equal(p.idx,2);assert.match(errors[0],/bar count/)
  p.stop();pack.scenes[1].clips[0].src='data:audio/wav;base64,AA=='
  await p.play(pack,0);await tick(3.7);await tick(4.4)
  assert.match(errors.at(-1),/decode audio/);p.stop()
  pack.scenes[0].clips.forEach(c=>c.chance=0)
  await p.play(pack,0);assert(!p.playing);assert.match(errors.at(-1),/nonzero chance/)
})

test('8 simulated hours · Christmas Eve scene clock, cache limits and complete node cleanup',async t=>{
  // Use the shipped arrangement, roles and exact loop lengths. Audio buffers
  // below are duration-only doubles. Soundcheck.html performs real decodes.
  const name='sound/session.json'
  const zip=readFileSync(new URL('../public/examples/Christmas%20Eve.pfensemble',import.meta.url))
  const data=unzipSync(zip,{filter:file=>file.name===name})[name]
  const pack=JSON.parse(new TextDecoder().decode(data))
  const {p,w,jobs,errors}=setup()
  let seed=20261213
  w.Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
  const count=pack.tracks.length,beat=60/pack.bpm
  for(const s of pack.scenes)for(const clip of s.clips){
    if(clip)clip.src=clip.bars*4*beat
  }
  p.decode=async duration=>({duration,sampleRate:48000,length:duration*48000})
  const ctx=p.ctx=new Context(),live=new Set(),visited=new Set()
  let created=0,freed=0,beats=0,switches=0,maxLive=0,maxCached=0,worstMs=0
  ctx.createBufferSource=()=>{
    const s=new AudioNode(ctx);live.add(s);created++
    s.start=(at,offset)=>{
      assert(at>ctx.currentTime,'late source launch')
      s.startTime=at;s.offset=offset
    }
    return s
  }
  const collect=()=>{
    for(const s of live)if(s.stopTime<=ctx.currentTime){
      s.onended();assert(s.gone&&s.buffer===null,'retained buffer')
      live.delete(s);freed++
    }
  }
  p.onBeat=(idx,b,offset)=>{
    assert.equal(b,beats%4,'dropped or duplicated pulse')
    near(ctx.currentTime-offset/1000,.09+beats*beat)
    worstMs=Math.max(worstMs,offset)
    assert(offset>=0&&offset<36.01)
    visited.add(idx);beats++
  }
  await p.play(pack);await flush()
  assert.equal(jobs.size,1)
  const run=[...jobs][0],mixer=p.mixer
  for(let n=1;n<=800000;n++){
    ctx.currentTime=n*36/1000;collect()
    const before=p.group,oldNext=p.next
    run()
    if(oldNext!==p.next)await flush()
    if(before!==p.group){
      near(p.group.at,before.at+pack.scenes[before.i].bars*4*beat*pack.scenes[before.i].repeats)
      for(const node of before.nodes)assert(node.s.stopTime>=p.group.at)
      for(const node of p.group.nodes)near(node.s.startTime,p.group.at)
      switches++
    }
    if(n%900===0)p.setKnobs(Array.from({length:4},()=>w.Math.random()))
    if(ctx.currentTime>=.09){
      assert(p.playing&&p.group.at<=ctx.currentTime)
      assert(p.group.nodes.length>0)
      for(const x of p.group.nodes)assert(live.has(x.s)&&!x.s.gone,'silent gap')
    }
    maxLive=Math.max(maxLive,live.size);maxCached=Math.max(maxCached,p.buffers.size)
    assert(live.size<=2*count,'source group leak')
    assert(p.buffers.size<=2,'retained past scene')
  }
  assert.equal(beats,Math.ceil((28800-.09)/beat))
  assert.equal(visited.size,pack.scenes.length)
  assert(switches>=899,'unexpectedly few scene changes')
  assert.deepEqual(errors,[])
  p.stop();ctx.currentTime+=.25;collect()
  assert.equal(jobs.size,0);assert.equal(live.size,0);assert.equal(p.buffers.size,0)
  assert.equal(freed,created);assert.equal(mixer.nodes.length,0)
  assert(!p.queued&&!p.manual&&!p.next&&!p.group&&!p.mixer)
  t.diagnostic(beats+' beats, '+switches+' transitions, '+maxCached+' scenes / '+maxLive+
    ' sources max, '+freed+'/'+created+' released, max visual tick lag '+worstMs.toFixed(2)+' ms')
})

// Two independent players share the audio device clock and the mock timer
// queue. Each pack has one rhythmic channel and one sustained channel.
function decks(){
  const rig=setup(),{p,w,V,L,errors}=rig
  const q=new w.PFTransport({onError:e=>errors.push(e.message)})
  p.ctx=q.ctx=new Context()
  const base=fixture(V)
  const packs=[
    ['carol',120,{role:'kit'}],['orbit',80,{macro:3}],['neon',108,{id:'neon-0'}]
  ].map(([profile,bpm,beat])=>L.clean({...base,bpm,follow:'hold',mix:{profile},
    tracks:[{...base.tracks[0],...beat},base.tracks[1]]}))
  return {...rig,q,packs}
}

test('a clipless pattern runs on the same clock, creates no voices and can fade back to a score',async()=>{
  const {p,q,packs,tick,jobs,errors}=decks()
  const art=structuredClone(packs[0])
  for(const s of art.scenes)s.clips.fill(null)
  q.decode=()=>assert.fail('Visual only should not decode audio')
  await p.play(packs[1])
  await q.prime(art)
  const a=p.crossfade(q)
  await tick(a.end)
  assert.equal(q.mixer,null);assert.equal(q.group.nodes.length,0)
  near(p.master.gain.value,0);near(q.master.gain.value,1)
  assert(q.playing&&q.visualOnly)
  p.stop()
  p.setAudible(false);await p.prime(packs[2])
  near(p.monitor.gain.value,0)
  const b=q.crossfade(p)
  await tick(b.end)
  assert(p.playing&&!p.visualOnly&&p.group.nodes.length>0)
  near(p.monitor.gain.value,0)
  p.setAudible(true);near(p.monitor.gain.value,1)
  p.stop();q.stop();assert.equal(jobs.size,0)
  await q.play(art);assert(q.playing&&q.visualOnly);q.stop()
  assert.deepEqual(errors,[])
})

test('crossfade pre-schedules both envelopes on the outgoing clock without stretching the incoming set',async()=>{
  const {p,q,packs,tick,jobs,errors}=decks()
  await p.play(packs[0])
  const knobs=[.1,.2,.3,.4]
  assert(await q.prime(packs[1],2,knobs))
  knobs.fill(0)
  near(q.knobs[2],.3)
  assert(q.busy&&!q.playing&&!q.group)
  assert.equal(jobs.size,1)
  // A click too close to the first bar line must wait one more bar.
  await tick(p.start+p.bar-.05)
  const {start,end}=p.crossfade(q)
  near(start,p.start+4);near(end,start+4)
  assert.equal(jobs.size,2);assert.equal(q.idx,2)
  near(q.start,start);near(q.bar,3)
  for(const {s} of q.group.nodes){
    near(s.startTime,start);near(s.playbackRate.value,2/3)
  }
  assert(!q.stems[1]&&!p.stems[1])
  const outgoing=p.master.gain.events,incoming=q.master.gain.events
  const oldBeat=p.stems[0].gain.events,newBeat=q.stems[0].gain.events
  for(const events of [outgoing,incoming,oldBeat,newBeat]){
    assert.equal(events.length,outgoing.length)
    near(events[0][1],start);near(events.at(-1)[1],end)
  }
  near(outgoing[0][0],1);near(incoming[0][0],0)
  near(outgoing.at(-1)[0],0);near(incoming.at(-1)[0],1)
  near(oldBeat[0][0],1);near(newBeat.at(-1)[0],1)
  let crossover=false
  for(const [i,[gain,t]] of outgoing.entries()){
    const other=incoming[i][0]
    for(const events of [incoming,oldBeat,newBeat])near(events[i][1],t)
    assert(gain+other>=.999 && gain+other<=1.28,'unexpected gain dip or overshoot')
    if(i){
      assert(t>outgoing[i-1][1])
      assert(gain<=outgoing[i-1][0]&&other>=incoming[i-1][0])
    }
    if(Math.abs(gain-other)<.02){
      crossover=true
      assert(gain>.6&&oldBeat[i][0]<.25&&newBeat[i][0]<.25,'competing beats')
    }
  }
  assert(crossover)
  // No JS timer ran during the fade. The arriving scene retains its own phase.
  await tick(end+.01)
  near(q.position.progress,1.01/3)
  p.stop();assert.equal(jobs.size,1)
  q.stop();assert.equal(jobs.size,0);assert.deepEqual(errors,[])
})

test('cancelling a pending prime cannot clobber a newer prime or interrupt playback',async()=>{
  const {p,q,packs,tick,jobs,errors}=decks()
  await p.play(packs[0])
  const group=p.group
  let release
  const gate=new Promise(resolve=>{release=resolve})
  q.decode=async()=>{await gate;return {duration:2}}
  const pending=q.prime(packs[1])
  const oldMixer=q.mixer,oldMaster=q.master
  await assert.rejects(q.prime(packs[2]),/free player/)
  q.stop()
  assert(oldMaster.gone&&oldMixer.dead&&!q.busy&&!q.buffers.size)
  delete q.decode
  assert(await q.prime(packs[2]))
  const first=q.first
  release();assert.equal(await pending,false)
  assert.equal(q.first,first);assert.equal(q.pack,packs[2])
  await tick(3)
  assert.equal(p.group,group);assert(!p.departing&&p.playing)
  assert.equal(jobs.size,1);assert.deepEqual(errors,[])
  q.stop();p.stop();assert.equal(jobs.size,0)
})

test('bad audio, wrong device, unsupported duration and failed start leave the live set intact',async()=>{
  const {p,q,packs,tick,jobs,errors}=decks()
  await p.play(packs[0]);await tick(.5)
  const group=p.group
  packs[1].scenes[0].clips[0].src='data:audio/wav;base64,AA=='
  await assert.rejects(q.prime(packs[1]),/decode audio/)
  assert(!q.busy&&!q.playing&&!q.mixer&&!q.buffers.size)
  assert.throws(()=>p.crossfade(q),/not ready/)
  q.ctx=new Context()
  assert(await q.prime(packs[2]))
  assert.throws(()=>p.crossfade(q),/ready set/)
  q.stop();q.ctx=p.ctx
  assert(await q.prime(packs[2]))
  assert.throws(()=>p.crossfade(q,3),/1, 2 or 4/)
  const started=[]
  q.ctx.createBufferSource=()=>{
    const source=new AudioNode(q.ctx)
    if(started.length)source.start=()=>{throw Error('device rejected source')}
    started.push(source)
    return source
  }
  assert.throws(()=>p.crossfade(q),/device rejected/)
  assert(Number.isFinite(started[0].stopTime))
  q.stop();delete p.ctx.createBufferSource
  await tick(5)
  assert.equal(jobs.size,1);assert.equal(p.group,group)
  assert(p.playing&&!p.departing)
  for(const node of [p.master,p.stems[0]])near(node.gain.value,1)
  assert(group.nodes.every(({s})=>s.stopTime===undefined))
  assert.deepEqual(errors,[]);p.stop();assert.equal(jobs.size,0)
})

test('a committed scene lands during a set change, drops pending manual requests and resumes on restore',async()=>{
  const {p,q,packs,tick,jobs,errors}=decks()
  packs[0].follow='cycle'
  await p.play(packs[0]);await q.prime(packs[1])
  await tick(p.start+p.bar-.1)
  const committed=p.queued
  p.select(2);assert.equal(p.manual,2)
  const {start,end}=p.crossfade(q,1)
  assert.equal(p.manual,null);assert.equal(p.queued,committed)
  assert.throws(()=>p.crossfade(q),/ready set/)
  await tick(committed.at+.01)
  assert.equal(p.idx,1);assert.equal(p.group,committed.group)
  p.select(0);await tick(start-.4)
  assert(!p.queued&&!p.next&&!p.manual)
  await tick((start+end)/2)
  q.stop();p.restore()
  assert(!p.departing&&p.playing)
  for(const node of [p.master,p.stems[0]]){
    const [gain,at]=node.gain.events.at(-1)
    near(gain,1);assert(at>p.ctx.currentTime&&at<end)
  }
  assert.equal(jobs.size,1);assert.equal(p.next.i,2)
  await tick(end-.5);await tick(end+.01)
  assert.equal(p.idx,2);assert.deepEqual(errors,[])
  p.stop();assert.equal(jobs.size,0)
})

test('repeated set changes reuse both decks with no retained clocks or output nodes',async()=>{
  const {p,q,packs,tick,jobs,errors}=decks()
  let current=p,next=q
  await current.play(packs[0])
  for(let i=0;i<12;i++){
    const bars=[1,2,4][i%3]
    await tick(current.ctx.currentTime+.37)
    assert(await next.prime(packs[(i+1)%3]))
    const {master,stems,mixer,group}=current
    const {start,end}=current.crossfade(next,bars)
    assert(start>p.ctx.currentTime)
    const elapsedBars=(start-current.start)/current.bar
    near(elapsedBars,Math.round(elapsedBars))
    near(end-start,bars*current.bar)
    assert.equal(jobs.size,2)
    await tick(start+.01);await tick(end+.02)
    current.stop()
    assert.equal(jobs.size,1);assert.equal(current.buffers.size,0)
    assert(master.gone&&stems[0].gone&&!mixer.nodes.length)
    assert(group.nodes.every(({s})=>Number.isFinite(s.stopTime)))
    assert(next.playing&&!next.departing)
    near(next.master.gain.value,1);near(next.stems[0].gain.value,1)
    ;[current,next]=[next,current]
  }
  current.stop();assert.equal(jobs.size,0);assert.deepEqual(errors,[])
})


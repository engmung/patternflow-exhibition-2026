// Numerical tests for the same functions run by the offline browser diagnostic.
// These use synthetic inputs and do not report a pass for the Web Audio graphs.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
const html=readFileSync(new URL('../public/Soundcheck.html',import.meta.url),'utf8')
const functions=html.split('<script id="sound-metrics">')[1].split('</script>')[0]
const {scanTones,reconstructedPeak,compareRenders,dbNumber}=new Function(functions+
  '\nreturn {scanTones,reconstructedPeak,compareRenders,dbNumber}')()
const sr=48000
function tone(hz,amplitude=1,s=4,phase=0){
  return Float32Array.from({length:s*sr},(_,i)=>amplitude*Math.sin(i*2*Math.PI*hz/sr+phase))
}
const near=(actual,expected,tolerance)=>assert(Math.abs(actual-expected)<tolerance,actual+' versus '+expected)

test('null distinguishes an identical render, a gain change and a new tone',()=>{
  const x=tone(880,.4,1),input=x.slice(),a={samples:x,input}
  const same=compareRenders(a,a)
  assert.equal(same.raw,0);assert.equal(same.matched,0)
  const gain=compareRenders(a,{samples:x.map(n=>n*.5),input})
  near(gain.level,-6.0206,.0001);near(gain.matched,0,.00001)
  const other=compareRenders(a,{samples:tone(440,.4,1),input})
  near(other.matched,Math.SQRT2,.0001);near(other.raw,Math.SQRT2,.0001);near(other.level,0,.00001)
  assert.throws(()=>compareRenders(a,{samples:x,input:tone(1,1,1)}),/inputs differ/)
})
test('continuous whistle detected, musical transients and low-level residue excluded',()=>{
  const steady=tone(6482,.01),m=scanTones(steady,sr,steady.length)
  near(m.hz,6482,4)
  assert(m.run>3.75)
  for(const signal of [
    tone(6482,.001),new Float32Array(steady.length),
    steady.map((n,i)=>n*Math.exp(-9*(i%sr)/sr)),
    steady.map((n,i)=>n*(i<sr||i>sr*3?1:0))]){
    assert(scanTones(signal,sr,signal.length).run<2)
  }
})
test('stationary A5 uses a separate gate and calibrated sine RMS',()=>{
  const x=tone(880,.05),m=scanTones(x,sr,x.length)
  assert(m.lower>3.75);assert.equal(m.run,0)
  near(dbNumber(m.a5),dbNumber(.05/Math.SQRT2),1.45)
  const quiet=tone(880,.004)
  assert.equal(scanTones(quiet,sr,quiet.length).lower,0)
})
test('4× windowed-sinc peak catches intersample overload',()=>{
  const x=tone(sr/4,1.1,1,Math.PI/4)
  assert(x.every(sample=>Math.abs(sample)<.8))
  near(reconstructedPeak(x),1.1,.01)
  near(reconstructedPeak(tone(1000,.3,1)),.3,.001)
})
test('main diagnostic is syntactically valid and creates no live destination',()=>{
  const program=html.split('<script>')[1].split('</script>')[0]
  assert.doesNotThrow(()=>new Function(program))
  assert.match(program,/new OfflineAudioContext\(/)
  assert.doesNotMatch(program,/new AudioContext\(|\.(unlock|play)\s*\(|localStorage|sessionStorage|indexedDB/)
})

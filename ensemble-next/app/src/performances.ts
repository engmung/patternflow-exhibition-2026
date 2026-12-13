// These names are also the file stems in examples/ and keys in the portable kit.
export const performances = [
  {key:'1',name:'Christmas Eve',hash:'#christmas',art:'winter',genre:'Winter swing',bpm:120,scenes:8,tracks:11,module:'noel_portrait'},
  {key:'2',name:'Saturn Eclipse',hash:'#saturn',art:'saturn',genre:'Cinematic',bpm:80,scenes:8,tracks:9,module:'saturn_eclipse'},
  {key:'3',name:'Neon Shift',hash:'#neon',art:'neon',genre:'Synthwave',bpm:108,scenes:8,tracks:9,module:'neon_shift'},
  {key:'0',name:'Origin',hash:'#origin',art:'origin',genre:'Visual only',bpm:100,scenes:1,tracks:1,module:''}
]

export function hasScore(sound:any){return sound.scenes.some(scene=>scene.clips.some(Boolean))}

// A remixed project can have a different name and reordered connections.
// Label the sound destination, independent of the physical knob that drives it.
export function performanceControls(profile:string){
  if(profile==='neon')return {
    cue:'» Express',
    names:['Bass','Tone','Drums','Lift'],
    hints:['Move from deep sub bass to syncopated octave jumps','Brighten the synth chords and lead',
      'Layer breakbeats, hi-hats and percussion','Open the arpeggiator, rhythmic delays and rising synths'],
    help:'Neon Shift · K1 sets the bass movement, K2 brightens the synths, K3 adds drums and K4 lifts the arpeggios and echoes.'
  }
  if(profile==='orbit')return {
    cue:'◐ Transit',
    names:['Strings','Light','Pulse','Space'],
    hints:['Open the bowed strings','Bring out organ stops and piano harmonics',
      'Build the cello ostinato and percussion','Bring in distant brass and echoes on the beat'],
    help:'Orbit · K1 opens the strings, K2 brightens the organ and piano, K3 builds the pulse and K4 brings in brass and echoes.'
  }
  if(profile==='carol')return {
    cue:'✦ Star Voyage',
    names:['Groove','Room','Keys','Bells'],
    hints:['Soft brush to syncopated steps','Close piano to a long hall',
      'Warm felt to bright keys and reeds','Soft chimes to cascading sleigh bells'],
    help:'Winter live · K1 adds groove, K2 opens the room, K3 brightens the keys and K4 brings up bells.'
  }
}

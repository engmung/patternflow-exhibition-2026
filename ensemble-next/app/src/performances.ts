// These names are also the file stems in examples/ and keys in the portable kit.
export const performances = [
  {name:'Christmas Eve',hash:'#christmas',art:'winter',genre:'Winter swing',bpm:120,scenes:8,tracks:11},
  {name:'After Rain',hash:'#rain',art:'rain',genre:'Electronic',bpm:96,scenes:4,tracks:7},
  {name:'Saturn Eclipse',hash:'#saturn',art:'saturn',genre:'Cinematic',bpm:80,scenes:8,tracks:9}
]

// A remixed project can have a different name and reordered connections.
// Label the sound destination, independent of the physical knob that drives it.
export function performanceControls(profile:string){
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

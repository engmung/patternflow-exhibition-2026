import {modules} from './modules.mjs'
import {readFile,writeFile} from 'node:fs/promises'
import {unzipSync,strFromU8} from 'fflate'
const {cleanProject,presets,encode,pack,decode,unpack}=await modules()
const kit=unzipSync(await readFile(process.argv[2]||'../Christmas-Live.zip'))
function read(name){const s=strFromU8(kit['Ensemble Studio/'+name]);return JSON.parse(s.slice(s.indexOf('=')+1).trim().replace(/;$/,''))}
const winter=read('Audio/bank.js'),bank=read('Core/aurora-assets.js')
const roles=['vibes','silk','rhodes','stars','felt','kit','bass','sleigh','steps','harp','reed']
winter.tracks.forEach((t,i)=>{t.id='winter-'+(i+1);t.role=roles[i]})
const normalized=rows=>rows.map(row=>row.map(k=>k/1000))
winter.looks=normalized([[490,115,565,600],[610,395,270,475],[455,135,785,540],[365,300,530,355],[685,610,680,725],[265,925,225,445],[520,255,350,790],[535,505,505,555]])
winter.knobs=[.495,.15,.50,.60]
winter.follow='wander'
const files=Object.entries(bank.files).map(([name,b64])=>({name,bytes:new Uint8Array(Buffer.from(b64,'base64'))}))
const credits={author:'Patternflow',license:'CC BY-SA 4.0 · panel modules MIT'}
const projects=[
 {...credits,name:'Christmas Eve',description:'Swing, bells and a sky full of stars. Turn the four controls or cue a journey through the winter sky.',sound:winter,
  visual:{kind:'panel',name:'Noël IV · Aurora',glsl:bank.glsl,labels:['Spin','Bloom','Palette','Spark']},files,
  voyage:normalized([[365,130,600,590],[565,400,740,720],[755,760,505,945],[850,1000,310,875],[635,855,245,720],[585,500,665,815],[465,150,500,625]])},
 {...credits,license:'CC BY-SA 4.0',name:'After Rain',description:'An inlet at dusk. Seven editable instruments, ripples and rain.',visual:presets[0],sound:PFVoices.after()}
]
for(const object of projects){
 try{object.cover=new Uint8Array(await readFile('public/art/'+(object===projects[0]?'winter':'rain')+'.webp'))}catch{}
 const p=cleanProject(object)
 const bytes=pack(await encode(p))
 const roundtrip=cleanProject(await decode(unpack(bytes)))
 if(roundtrip.name!==p.name||roundtrip.visual.glsl!==p.visual.glsl||JSON.stringify(roundtrip.sound)!==JSON.stringify(p.sound))throw Error('Round trip failed')
 await writeFile('public/examples/'+p.name+'.pfensemble',bytes)
 console.log(p.name,bytes.length,p.sound.tracks.length,'tracks',p.files.length,'panel files')
}


import {assert,safeAsset} from './archive'
import {presets,validateVisual} from './visual'
const W=window as any
export type Binding={source:string,target:string,id:string,min:number,max:number,smooth:number}
export const id=()=>crypto.randomUUID()
const safeID=(v:any)=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,96}$/.test(v)&&!(v in Object.prototype)
const label=(v:any,max=100)=>String(v||'').replace(/[\u0000-\u001f<>]/g,' ').trim().slice(0,max)
export function graphData(g:any){
 const graph={nodes:[],links:[],view:{x:0,y:0,z:1}}
 if(!g)return graph
 assert(Array.isArray(g.nodes)&&g.nodes.length<=512&&Array.isArray(g.links)&&g.links.length<=2048,'Invalid hub graph.')
 const seen=new Map()
 for(const n of g.nodes){
  assert(safeID(n?.id)&&!seen.has(n.id)&&Object.hasOwn(W.PFG.TYPES,n.type),'Invalid hub node.')
  const node=W.PFG.create(n.type,n.id,Number.isFinite(n.x)?n.x:0,Number.isFinite(n.y)?n.y:0)
  for(const [key,val] of Object.entries(n.p||{})){
   if(!Object.hasOwn(node.p,key)&&!/^in\d+$/.test(key))continue
   if(typeof val==='string')node.p[key]=val.slice(0,2048)
   else if(typeof val==='boolean'||Number.isFinite(val))node.p[key]=val
   else if(Array.isArray(val)&&val.every(Number.isInteger))node.p[key]=val.slice(0,250)
  }
  graph.nodes.push(node);seen.set(n.id,W.PFG.TYPES[n.type])
 }
 const dest=new Set()
 for(const {a,b,i,o} of g.links){
  assert(seen.has(a)&&seen.has(b)&&Number.isInteger(o)&&o>=0&&o<seen.get(a).outs.length&&Number.isInteger(i)&&i>=0&&i<seen.get(b).ins.length&&!dest.has(b+':'+i),'Invalid or duplicate hub link.')
  graph.links.push({a,b,i,o});dest.add(b+':'+i)
 }
 if(g.view&&[g.view.x,g.view.y,g.view.z].every(Number.isFinite)&&g.view.z>0)graph.view={x:g.view.x,y:g.view.y,z:g.view.z}
 const compiled=W.PFG.compile(graph)
 if(compiled.errors.length)throw Error(compiled.errors[0].text)
 return graph
}
export const defaultBindings=():Binding[]=>['v','a'].flatMap(prefix=>[1,2,3,4].map(i=>({id:prefix+i,source:'k'+i,target:prefix+i,min:0,max:1,smooth:60})))
const clampUnit=(v:any)=>typeof v==='number'&&v>=0&&v<=1
export function cleanBindings(arr:any,sound:any){
 const dest=new Set()
 assert(Array.isArray(arr)&&arr.length<=64,'Invalid number of connections.')
 return arr.map(b=>{
  assert(b&&/^k[1-4]$|^cc:(?:[1-9]|1[0-6]):(?:[0-9]|[1-9]\d|1[01]\d|12[0-7])$/.test(b.source),'Choose a knob or a MIDI CC source.')
  assert(typeof b.target==='string'&&(/^[va][1-4]$|^(room|echo|tone|drive)$/.test(b.target)||sound.tracks.some(t=>b.target==='track:'+t.id)),'A destination is missing. Check the track ID.')
  assert(!dest.has(b.target),'Each destination can have only one source.');dest.add(b.target)
  assert([b.min,b.max].every(clampUnit)&&Number.isFinite(b.smooth)&&b.smooth>=0&&b.smooth<=1000,'Use 0–1 endpoints and 0–1000 ms smoothing.')
  return {id:safeID(b.id)?b.id:id(),source:b.source,target:b.target,min:b.min,max:b.max,smooth:b.smooth}
 })
}
function rigData(obj:any){
 const s=JSON.stringify(obj,(key,val)=>['uid','ssid','host','address','port','password','serial','ip','token','path'].includes(key.toLowerCase())?undefined:val)
 assert(s.length<=256000,'Panel layout is too large.')
 return JSON.parse(s)
}
export const emptyGraph=()=>({nodes:[],links:[],view:{x:0,y:0,z:1}})
export function cleanProject(p:any){
 const sound=W.PFLibrary.clean(p.sound),visual=validateVisual(p.visual)
 const names=new Set()
 assert(Array.isArray(p.files||[])&&(p.files||[]).length<=256,'Too many files in this project.')
 const files=(p.files||[]).map(({name,bytes})=>{
  assert(safeAsset(name)&&!names.has(name)&&bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=16*1024*1024,'Invalid device file '+name)
  names.add(name)
  if(name.endsWith('.json'))JSON.parse(new TextDecoder().decode(bytes))
  if(name.endsWith('.pfs'))assert(W.PFS.read(bytes),'Invalid panel show.')
  if(name.endsWith('.pfm'))assert(bytes[0]===127&&bytes[1]===69&&bytes[2]===76&&bytes[3]===70,'Invalid panel module.')
  return {name,bytes}
 })
 const voyage=p.voyage||[]
 assert(Array.isArray(voyage)&&voyage.length<=32&&voyage.every(r=>Array.isArray(r)&&r.length===4&&r.every(clampUnit)),'Invalid motion curve.')
 return {name:label(p.name)||'Untitled',author:label(p.author),description:label(p.description,1024),license:label(p.license,160),source:label(p.source,512),
  sound,visual,bindings:cleanBindings(p.bindings??defaultBindings(),sound),graph:graphData(p.graph),voyage,
  layout:rigData(p.layout||null),scenes:rigData(p.scenes||[]),files,cover:p.cover instanceof Uint8Array&&p.cover.length<=2097152?p.cover:undefined,
  gallery:(Array.isArray(p.gallery)?p.gallery:[]).slice(0,40).map(validateVisual),sceneLink:!!p.sceneLink}
}
export function blank(){
 const tracks=['Kick','Bass','Keys','Bell'].map((name,i)=>({id:'part-'+i,name,color:W.PFVoices.hues[i],gain:0,role:'neutral',macro:i+1}))
 return cleanProject({name:'Untitled',visual:presets[1],sound:{name:'New session',bpm:108,tracks,follow:'hold',scenes:[{name:'First light',bars:8,clips:tracks.map(()=>null)}]}})
}
// Audio strings are immutable. Share them and read-only file bytes across undo records.
export function copy(p:any){
 if(!p||typeof p!=='object'||p instanceof Uint8Array)return p
 if(Array.isArray(p))return p.map(copy)
 return Object.fromEntries(Object.entries(p).map(([key,v])=>[key,copy(v)]))
}
export function sceneKnobs(s:any,i:number){return s.looks[i]||s.knobs}


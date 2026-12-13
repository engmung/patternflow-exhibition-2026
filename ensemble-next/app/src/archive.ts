import {Unzip,UnzipInflate,zipSync,strFromU8,strToU8} from 'fflate'

export const MiB=1048576, MAX=320*MiB
export const format='Patternflow Ensemble', version=1
type Bytes=Uint8Array
export type FileAsset={name:string,bytes:Bytes}
export function assert(ok:any,msg:string):asserts ok {if(!ok) throw new Error(msg)}
const safe=/^([a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_ -]+\.[a-zA-Z0-9]+$/
export const safeAsset=(name:string)=>/^[a-zA-Z0-9_-]{1,96}\.(pfm|json|pfs)$/.test(name)
const audio=/^data:audio\/(ogg|mpeg|wav|flac|webm|mp4|aac|m4a|x-wav|wave|x-flac|x-m4a|mp3);base64,$/
export function unbase(s:string){
 if((Uint8Array as any).fromBase64)return (Uint8Array as any).fromBase64(s)
 const text=atob(s),out=new Uint8Array(text.length)
 for(let i=0;i<text.length;i++)out[i]=text.charCodeAt(i)
 return out
}
export function base64(arr:Bytes){
 if((arr as any).toBase64)return (arr as any).toBase64()
 let out=''
 for(let i=0;i<arr.length;i+=24576)out+=btoa(String.fromCharCode(...arr.subarray(i,i+24576)))
 return out
}
export async function digest(data:Bytes){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data as BufferSource)),x=>x.toString(16).padStart(2,'0')).join('')
}
export const info=(obj:any)=>strToU8(JSON.stringify(obj,null,2))
const text=(d:Bytes)=>strFromU8(d)
export type Snapshot={head:any;assets:Map<string,Bytes>}
const memo=new Map<string,{hash:string,bytes:Bytes}>()
export function resetAssetCache(){memo.clear()}
export async function encode(p:any):Promise<Snapshot>{
 const {sound,visual,files=[],graph,layout,scenes,bindings,cover,...meta}=p
 const assets=new Map<string,Bytes>(),index:Record<string,string>=Object.create(null)
 function put(path:string,hash:string,bytes:Bytes){
  assert(safe.test(path)&&!index[path],'Duplicate or invalid asset '+path)
  assets.set(hash,bytes);index[path]=hash
 }
 async function add(path:string,bytes:Bytes){put(path,await digest(bytes),bytes)}
 const audioScenes=[]
 for(const scene of sound.scenes){
  const clips=[]
  for(const c of scene.clips){
   if(!c){clips.push(null);continue}
   const {src,...clip}=c,comma=src.indexOf(',')+1,mime=src.slice(0,comma)
   assert(audio.test(mime),'Unsupported clip format')
   let entry=memo.get(src)
   if(!entry){
    const bytes=unbase(src.slice(comma));entry={hash:await digest(bytes),bytes}
    if(memo.size>=520)memo.delete(memo.keys().next().value)
    memo.set(src,entry)
   }
   const path='sound/clips/'+entry.hash+'.bin'
   if(!index[path])put(path,entry.hash,entry.bytes)
   clips.push({...clip,path,mime})
  }
  audioScenes.push({...scene,clips})
 }
 const {glsl,...art}=visual
 await add('visuals/main.glsl',strToU8(glsl))
 await add('visuals/settings.json',info(art))
 await add('sound/session.json',info({...sound,scenes:audioScenes}))
 await add('routing/nodes.json',info({bindings,graph}))
 await add('panels/layout.json',info({layout,scenes}))
 for(const f of files){
  assert(safeAsset(f.name),'Invalid panel file name')
  await add('panels/'+(f.name.endsWith('.pfs')?'shows/':'patterns/')+f.name,f.bytes)
 }
 if(cover?.length)await add('artwork/cover.webp',cover)
 await add('project.json',info(meta))
 return {head:{format,version,name:p.name,assets:index},assets}
}
export function pack({head,assets}:Snapshot){
 const entries:any={'manifest.json':info(head)}
 let total=0
 for(const [path,h] of Object.entries(head.assets)){
  const bytes=assets.get(h as string)
  assert(bytes,'Missing asset '+path)
  total+=bytes.length
  assert(total<MAX-2*MiB,'Project exceeds the 320 MiB portable limit.')
  entries[path]=bytes
 }
 // Audio and device modules are already compressed. Keep the table seekable.
 return zipSync(entries,{level:0,mtime:new Date(2026,0,1)})
}
export function unpack(data:Bytes){
 assert(data.length<=MAX,'Choose a project smaller than 320 MiB.')
 const entries=new Map<string,Bytes>()
 let count=0,total=0
 const stream=new Unzip(file=>{
  const n=file.name
  assert(++count<=900&&n.length<180&&safe.test(n)&&!entries.has(n),'Invalid or repeated path in project.')
  assert((file.originalSize||0)<=128*MiB,'Asset is too large.')
  const chunks:Bytes[]=[]
  let size=0
  file.ondata=(err,b,final)=>{
   if(err)throw err
   size+=b.length;total+=b.length
   assert(size<=128*MiB&&total<=MAX,'Project expands beyond the size limit.')
   if(b.length)chunks.push(b)
   if(final){
    if(chunks.length===1)entries.set(n,chunks[0])
    else {const out=new Uint8Array(size);let i=0;for(const x of chunks){out.set(x,i);i+=x.length}entries.set(n,out)}
   }
  }
  file.start()
 })
 stream.register(UnzipInflate)
 for(let i=0;i<data.length;i+=65536)stream.push(data.subarray(i,i+65536),i+65536>=data.length)
 const manifest=entries.get('manifest.json')
 assert(manifest&&manifest.length<=MiB,'Missing project manifest.')
 const head=JSON.parse(text(manifest))
 assert(head.format===format&&head.version===version,'This project needs a different version of Ensemble.')
 const index=Object.entries(head.assets||{})
 assert(entries.size===index.length+1,'Extra or missing entries in the archive.')
 const assets=new Map<string,Bytes>()
 for(const [path,hash] of index){
  assert(typeof hash==='string'&&/^[a-f0-9]{64}$/.test(hash)&&entries.has(path),'Missing or invalid asset '+path)
  assets.set(hash,entries.get(path))
 }
 return {head,assets}
}
export async function decode({head,assets}:Snapshot){
 assert(head.format===format&&head.version===version,'Unknown file version.')
 const index=head.assets
 const get=(path:string)=>{const b=assets.get(index[path]);assert(b,'Missing '+path);return b}
 for(const [h,bytes] of assets)assert(await digest(bytes)===h,'A project file is damaged. Open another copy.')
 function json(path:string){const bytes=get(path);assert(bytes.length<4*MiB,'Oversized project data');return JSON.parse(text(bytes))}
 const p=json('project.json'),sound=json('sound/session.json')
 const {graph,bindings}=json('routing/nodes.json'),{layout,scenes}=json('panels/layout.json')
 const visual={...json('visuals/settings.json'),glsl:text(get('visuals/main.glsl'))}
 assert(Array.isArray(sound.scenes)&&sound.scenes.length<=32,'Invalid scene list.')
 let length=0
 const sources=new Map<string,string>()
 for(const scene of sound.scenes){
  assert(Array.isArray(scene.clips)&&scene.clips.length<=16,'Invalid track list.')
  for(const clip of scene.clips){
   if(!clip)continue
   const {path,mime}=clip
   assert(audio.test(mime)&&path==='sound/clips/'+index[path]+'.bin','Invalid audio reference.')
   const bytes=get(path);length+=bytes.length
   assert(length<=192*MiB,'Too much decoded audio data.')
   const key=mime+path
   if(!sources.has(key))sources.set(key,mime+base64(bytes))
   clip.src=sources.get(key);delete clip.path;delete clip.mime
  }
 }
 // Own small assets independently so a single sidecar cannot retain the whole ZIP buffer.
 const files=Object.keys(index).filter(k=>/^panels\/(patterns|shows)\//.test(k)).map(k=>({name:k.split('/')[2],bytes:new Uint8Array(get(k))}))
 const cover=index['artwork/cover.webp']?new Uint8Array(get('artwork/cover.webp')):undefined
 return {...p,visual,sound,graph,bindings,layout,scenes,files,cover}
}


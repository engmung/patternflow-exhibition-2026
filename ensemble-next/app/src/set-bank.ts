import {unbase,decode,unpack} from './archive'
import {cleanProject,copy} from './project'
import {performances} from './performances'

const bank=new Map<string,Promise<any>>()

// Bound the cache to the bundled performances. Each visit gets an editable
// copy. Unpacking the portable base64 and hashing the clips stays off stage.
async function readSet(data:string|Uint8Array){
 const source=(window as any).__SET_READER
 if(!source||typeof Worker==='undefined'){
  return decode(unpack(typeof data==='string'?unbase(data):data))
 }
 const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}))
 let reader:Worker,timeout:number
 try{
  return await new Promise<any>((resolve,reject)=>{
   reader=new Worker(url)
   reader.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data.project)
   reader.onerror=()=>reject(Error('The set reader could not start.'))
   timeout=window.setTimeout(()=>reject(Error('Timed out preparing the set.')),45000)
   reader.postMessage(data,typeof data==='string'?[]:[data.buffer as ArrayBuffer])
  })
 }finally{clearTimeout(timeout);reader?.terminate();URL.revokeObjectURL(url)}
}

export async function bundledSet(name:string,load:(url:URL)=>Promise<Uint8Array>){
 if(!performances.some(set=>set.name===name))throw Error('Unknown set.')
 if(!bank.has(name)){
  const root=document.body.dataset.examples||'./examples/'
  const data=(window as any).__KITS?.[name]||load(new URL(root+name+'.pfensemble',location.href))
  const pending=Promise.resolve(data).then(readSet).then(cleanProject)
  bank.set(name,pending)
  pending.catch(()=>bank.delete(name))
 }
 return copy(await bank.get(name))
}

import {decode,unbase,unpack} from './archive'

self.onmessage=async({data})=>{
 try{
  const bytes=typeof data==='string'?unbase(data):data
  self.postMessage({project:await decode(unpack(bytes))})
 }catch(e){self.postMessage({error:e.message||'Could not read this set.'})}
}

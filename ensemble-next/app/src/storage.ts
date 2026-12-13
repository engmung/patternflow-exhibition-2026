import {encode,decode,assert,type Snapshot} from './archive'
export type RecordInfo={id:string,name:string,time:number,dirty:boolean,current:any,history:{time:number,head:any}[],origin?:string}
let database:Promise<IDBDatabase>
const db=()=>database??=new Promise((ok,no)=>{
 const req=indexedDB.open('patternflow-ensemble-projects',1)
 req.onupgradeneeded=()=>{req.result.createObjectStore('assets');req.result.createObjectStore('projects',{keyPath:'id'})}
 req.onerror=()=>no(req.error)
 req.onblocked=()=>no(Error('Close other Ensemble tabs first.'))
 req.onsuccess=()=>ok(req.result)
})
const request=<T>(r:IDBRequest<T>)=>new Promise<T>((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})
const completed=(tx:IDBTransaction)=>new Promise<void>((ok,no)=>{tx.oncomplete=()=>ok();tx.onabort=()=>no(tx.error||Error('Storage unavailable'))})
export async function list():Promise<RecordInfo[]>{
 const s=(await db()).transaction('projects').objectStore('projects')
 return (await request(s.getAll())).sort((a,b)=>b.time-a.time)
}
async function gc(){
 const tx=(await db()).transaction(['projects','assets'],'readwrite'),done=completed(tx)
 const s=tx.objectStore('assets'),all=await request(tx.objectStore('projects').getAll())
 const used=new Set()
 for(const p of all)for(const h of [p.current,...p.history.map(v=>v.head)])for(const key of Object.values(h.assets))used.add(key)
 for(const key of await request(s.getAllKeys()))if(!used.has(key))s.delete(key)
 await done
}
export async function remove(id:string){
 const tx=(await db()).transaction('projects','readwrite'),done=completed(tx)
 tx.objectStore('projects').delete(id);await done;await gc()
}
export async function store(id:string,snap:Snapshot,explicit:boolean){
 const tx=(await db()).transaction(['projects','assets'],'readwrite'),done=completed(tx)
 const a=tx.objectStore('assets'),p=tx.objectStore('projects')
 const has=new Set(await request(a.getAllKeys()))
 const prev=await request(p.get(id)),history=prev?.history||[],time=Date.now()
 for(const [h,b] of snap.assets)if(!has.has(h))a.put(b,h)
 if(explicit)history.unshift({head:snap.head,time})
 p.put({id,name:snap.head.name,time,history:history.slice(0,10),current:snap.head,dirty:!explicit})
 await done
 if(prev)await gc()
}
export async function restore(id:string,which=-1){
 const tx=(await db()).transaction(['projects','assets'],'readonly')
 const record=await request(tx.objectStore('projects').get(id))
 const head=which===-1?record?.current:record?.history[which]?.head
 assert(head,'This revision is no longer available.')
 const assets=new Map<string,Uint8Array>(),s=tx.objectStore('assets')
 await Promise.all(Array.from(new Set<string>(Object.values(head.assets))).map(async h=>{
   const b=await request(s.get(h));assert(b,'Missing local asset. Reopen the project file.');assets.set(h,b)
 }))
 return {record,project:await decode({head,assets})}
}
export async function space(){
 const e=await navigator.storage?.estimate?.()
 if(!e)return ''
 return Math.round(e.usage/1048576)+' MB used in this browser'
}


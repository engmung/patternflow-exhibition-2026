import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {runInNewContext} from 'node:vm'

const script=await readFile(new URL('../scripts/offline-worker.js',import.meta.url),'utf8')
const scope='https://example.org/show/'
const oldAsset='examples/abcde012345678/Origin.pfensemble'
const oldKey='ensemble-abcdef01234567',name='ensemble-00000012345678'

function setup({open=true,incomplete=false}={}){
 const entries=new Map([
  ['ensemble-ffff0000000000',new Map([['https://example.org/unrelated/index.html','other app']])],
  ['ensemble-11111111111111',new Map([[scope+'index.html','obsolete']])],
  [oldKey,new Map([[scope+'index.html','old'],[scope+oldAsset,'old asset'],[scope+'guide.html','old guide']])]
 ])
 const handlers={},actions=[]
 const read=(values,r)=>values.get((r.url||r).split('?')[0])
 const caches={
  keys:async()=>[...entries.keys()],
  delete:async key=>entries.delete(key),
  async open(key){
   if(!entries.has(key))entries.set(key,new Map())
   const data=entries.get(key)
   return {
    match:async r=>read(data,r),
    async addAll(requests){
     if(incomplete)throw Error('download interrupted')
     for(const req of requests)data.set(req.url,'new')
     actions.push('cache ready')
    }
   }
  },
  match:async r=>[...entries.values()].map(data=>read(data,r)).find(Boolean)
 }
 const self={registration:{scope},addEventListener:(type,fn)=>{handlers[type]=fn},
  skipWaiting:async()=>actions.push('activate'),
  clients:{matchAll:async()=>open?[{url:scope+'#christmas'}]:[],claim:async()=>actions.push('claim')}}
 class Request {constructor(path){this.url=new URL(path,scope).href}}
 runInNewContext(script,{self,caches,URL,Request,name,list:['./index.html','./app.js'],fetch:async()=>'network'})
 const send=(type,path='',method='GET')=>{
  let result
  const capture=p=>{result=p}
  handlers[type]({request:{url:new URL(path,scope).href,mode:'navigate',method},waitUntil:capture,respondWith:capture})
  return result
 }
 return {actions,entries,send}
}

test('Updates wait for the complete cache and never navigate a running show',async()=>{
 const {actions,send,entries}=setup()
 await send('install')
 await send('activate')
 assert.deepEqual(actions,['cache ready','activate','claim'])
 assert.equal(await send('fetch','?new'),'new')
 assert.equal(await send('fetch',oldAsset),'old asset')
 assert.equal(await send('fetch','guide.html'),'network')
 assert.equal(send('fetch','../unrelated/'),undefined)
 assert.equal(send('fetch','app.js','POST'),undefined)
 assert.ok(entries.has(oldKey))
 assert.ok(entries.has('ensemble-ffff0000000000'))
 assert.ok(!entries.has('ensemble-11111111111111'))
})
test('Interrupted downloads leave the previous build in control',async()=>{
 const {send,entries,actions}=setup({incomplete:true})
 await assert.rejects(send('install'),/interrupted/)
 assert.deepEqual(actions,[])
 assert.ok(entries.has(oldKey))
})
test('An unused previous cache can be retired without touching another site',async()=>{
 const {entries,send}=setup({open:false})
 await send('install')
 await send('activate')
 assert.deepEqual([...entries.keys()],['ensemble-ffff0000000000',name])
})

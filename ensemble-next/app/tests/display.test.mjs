import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
const js=await build({entryPoints:['src/display.ts'],format:'esm',bundle:true,write:false})
const {ScreenLink}=await import('data:text/javascript;base64,'+Buffer.from(js.outputFiles[0].contents).toString('base64'))
function setup(){
 const sent=[]
 const link=new ScreenLink(m=>sent.push(m))
 const hub={connected:true,mode:'usb',panels:[
   {id:1,uid:'physical',on:true,screen:false},
   {id:2,uid:'saved',on:false,screen:true}
 ]}
 return {link,sent,hub}
}
test('a real screen needs a rendered window and a matching live hub record for Online',()=>{
 const {link,sent,hub}=setup()
 link.report(hub,0)
 assert.equal(link.view(hub).label,'Connect screen #2 ↗')
 assert.equal(link.join('physical',hub,0),false)
 assert.equal(sent.length,0)
 assert.ok(link.join('saved',hub,0))
 assert.equal(link.join('saved',hub,0),false)
 link.report(hub,50)
 assert.equal(link.view(hub).online,false)
 for(let t=20;t<=500;t+=20)link.rendered(t)
 assert.deepEqual(sent,[{type:'screen',on:true,uid:'saved',fps:0},{type:'screen-frame',fps:50}])
 hub.display={id:2,uid:'saved',heard:true,k4:true,knobs:[1000,500,200,10]}
 link.report(hub,550)
 assert.equal(link.view(hub).online,false)
 hub.panels[1].on=true
 link.report(hub,650)
 assert.equal(link.view(hub).label,'Screen #2 · Online')
 const show=[.1,.2,.3,.4]
 assert.deepEqual(link.knobs(show),show)
 link.separate=true
 assert.deepEqual(link.knobs(show),[1,.5,.2,.4])
 hub.display.asleep=true
 assert.equal(link.view(hub).label,'Screen #2 · Sleeping')
 link.heartbeat(1100)
 assert.deepEqual(sent.at(-1),{type:'screen-frame',fps:0})
 link.stop()
 link.rendered(1200)
 link.heartbeat(2000)
 assert.deepEqual(sent.at(-1),{type:'screen',on:false})
 assert.equal(link.view(hub).online,false)
 assert.equal(link.join('saved',hub,1250),false)
})
test('ambiguous, stale and disconnected screens require an explicit choice',()=>{
 const {link,hub}=setup()
 hub.panels.push({id:3,uid:'other',on:false,screen:true})
 assert.equal(link.view(hub).available,null)
 assert.ok(link.join('other',hub,0))
 link.report(hub,4500)
 assert.ok(!link.requested)
 assert.ok(link.join('saved',hub,4600))
 hub.mode='wifi'
 link.report(hub,4700)
 assert.ok(!link.requested)
 hub.connected=false
 assert.equal(link.view(hub).saved.length,0)
 assert.equal(link.join('',hub,4900),false)
})

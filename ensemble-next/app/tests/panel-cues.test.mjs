// No DOM, hardware or timers. Status reports drive both timeouts and confirmation.
import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'

const {outputFiles}=await build({entryPoints:['src/panel-cues.ts'],format:'esm',bundle:true,write:false})
const {PanelCues}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'))

const a={uid:'panel-a',id:1,on:true,screen:false,pat:0,pc:6}
const b={...a,uid:'panel-b',id:3,pc:4}
const screen={...a,uid:'02504653aca1',id:2,screen:true}
const display={uid:screen.uid,heard:true,pat:0}
const state=(panels=[b,screen,a],changes={})=>({mode:'usb',session:7,connected:true,panels,display,...changes})
const item=(index,module,name=module)=>({index,module,name})
const first=[item(0,'','Origin'),item(1,'noel_flip'),item(5,'noel_portrait','Winter R'),
 item(3,'saturn_eclipse','Eclipse'),item(4,'neon_shift','Express'),item(2,'custom','Origin')]
const second=[item(2,'','Origin'),item(0,'neon_shift'),item(1,'noel_flip'),item(3,'other','Saturn Eclipse')]

function rig(initial=state()){
 const out=[],notices=[]
 const cues=new PanelCues(m=>out.push(m),text=>notices.push(text))
 cues.report(initial,0)
 const row=(p=a)=>cues.rows().find(r=>r.uid===p.uid)
 function read(p=a,items=first){
  assert(cues.scan(p.uid))
  const query=out.pop()
  assert.deepEqual(query,{type:'set-catalog',uid:p.uid,session:initial.session,request:query.request,refresh:true})
  assert(Number.isSafeInteger(query.request))
  cues.receive({...query,items},1)
  assert.equal(row(p).error,'')
 }
 function arm(p=a,items=first){read(p,items);assert(cues.enable(p.uid,true))}
 return {cues,out,notices,row,read,arm}
}

test('a fresh physical read displays the running slot, not a requested or unknown slot',()=>{
 const {cues,out,row}=rig()
 for(const [active,label] of [[3,'Running · Eclipse'],[0,'Running · Origin'],[-1,''],[undefined,''],[8,'']]){
  assert.ok(cues.scan(a.uid))
  cues.receive({...out.pop(),items:first,active},1)
  assert.equal(row().status,label)
  assert.equal(row().enabled,false)
 }
 assert.deepEqual(out,[])
})

test('discovery, a manual read, mapping and enabling never send a pattern by themselves',()=>{
 const {cues,out,row,read}=rig(state([screen,{...b,on:false},a]))
 assert.deepEqual(cues.rows().map(r=>[r.id,r.on]),[[1,true],[3,false]])
 assert.equal(cues.linkScreen,false)
 for(const uid of ['all','missing',screen.uid,b.uid]){
  assert.equal(cues.scan(uid),false)
  assert.equal(cues.enable(uid,true),false)
 }
 assert(!cues.enable(a.uid,true))
 read()
 assert.deepEqual(row().items.map(x=>x.index),[0,1,2,3,4,5])
 assert.equal(row().matches.winter.module,'noel_portrait')
 assert.equal(row().matches.origin.index,0)
 assert(!row().enabled)
 assert.equal(cues.recall('winter',10),0)
 assert(cues.assign(a.uid,'origin',2))
 assert(cues.enable(a.uid,true))
 assert.deepEqual(out,[])
 assert.equal(cues.recall('origin',20),1)
 const [cue]=out
 assert.deepEqual(cue,{type:'set-recall',uid:a.uid,session:7,request:cue.request,...item(2,'custom','Origin')})
})

test('per-panel indexes follow modules, not labels or catalog order, with independent overrides and skips',()=>{
 const {cues,out,row,arm}=rig()
 arm(b,second);arm()
 assert.equal(row(b).matches.winter.index,1)
 assert.equal(row(b).matches.saturn,undefined)
 assert.equal(cues.recall('winter',10),2)
 assert.deepEqual(out.splice(0).map(m=>[m.uid,m.index]),[[a.uid,5],[b.uid,1]])
 assert.equal(cues.recall('saturn',20),1)
 assert.equal(out.pop().uid,a.uid)
 assert.equal(row(b).status,'Skipped')
 assert(cues.assign(a.uid,'winter',null))
 assert(cues.assign(b.uid,'winter',0))
 assert(!cues.assign(b.uid,'winter',9))
 assert(!cues.assign(b.uid,'__proto__',2))
 assert.equal(cues.recall('constructor',30),0)
 assert.equal(cues.recall('winter',40),1)
 assert.equal(out[0].module,'neon_shift')
 assert.equal(out[0].uid,b.uid)
 cues.enable(b.uid,false)
 assert.equal(cues.recall('winter',50),0)
})

test('screen follows one explicit reference both ways, never falls through to a different panel or an ambiguous key',()=>{
 const {cues,out,arm}=rig()
 arm(b,second);arm()
 assert.equal(cues.screenKey(5),null)
 cues.linkScreen=true
 assert.equal(cues.screenKey(0),'origin')
 assert.equal(cues.screenKey(5),'winter')
 assert.equal(cues.screenKey(1),null)
 assert.equal(cues.screenKey(255),null)
 assert.deepEqual(out,[])
 assert.equal(cues.recall('winter',10),3)
 const commands=out.splice(0),last=commands.at(-1)
 assert.equal(new Set(commands.map(m=>m.request)).size,3)
 assert.deepEqual(last,{...commands[0],uid:screen.uid,request:last.request,ref:a.uid})
 cues.receive({...last,ok:true},11)
 assert.match(cues.screenStatus,/Sent/)
 cues.report(state(),12);assert.match(cues.screenStatus,/Sent/)
 cues.report(state(undefined,{display:{...display,pat:5}}),13)
 assert.match(cues.screenStatus,/Confirmed.*Winter R/)
 cues.report(state(undefined,{display:{...display,pat:3}}),14)
 assert.match(cues.screenStatus,/Received.*Eclipse/)
 cues.assign(a.uid,'saturn',5)
 assert.equal(cues.screenKey(5),null)
 cues.assign(a.uid,'winter',null)
 assert.equal(cues.screenKey(5),'saturn')
 assert.equal(cues.recall('winter',20),1)
 assert.equal(out.pop().uid,b.uid)
 cues.enable(a.uid,false)
 assert(!cues.linkScreen)
 cues.linkScreen=true
 assert.equal(cues.screenKey(0),'neon')
 assert.equal(cues.recall('neon',30),2)
 assert.equal(out.at(-1).ref,b.uid)
})

function linked(){
 const {cues,out,arm}=rig()
 arm();cues.linkScreen=true
 const turn=(slot,now)=>cues.report(state(undefined,{display:{...display,pat:slot}}),now)
 const poll=(now,active='origin',incoming='',canReplace=false,busy=false)=>
  cues.nextFollow(now,active,incoming,canReplace,busy)
 return {cues,out,turn,poll}
}

test('rapid knob steps settle on the last absolute slot, once, without echoing commands',()=>{
 const {cues,out,turn,poll}=linked()
 turn(0,2);assert.equal(poll(3),null) // no previous-slot recall when linking
 turn(5,50);turn(3,160);turn(4,280)
 assert.equal(cues.following,'neon')
 assert.equal(poll(499),null)
 turn(4,500) // status heartbeats do not restart the debounce
 assert.equal(poll(500),'neon')
 assert.equal(poll(510),null)
 assert.deepEqual(out,[])
})

test('a later slot can replace a loading or scheduled cue before the downbeat',()=>{
 const {turn,poll,cues}=linked()
 turn(5,5);assert.equal(poll(250),'winter')
 turn(3,300);assert.equal(poll(300,'origin','winter',true),'replace')
 turn(4,450);assert.equal(poll(700),'neon')
 turn(0,750);assert.equal(poll(750,'origin','neon',true),'replace')
 assert.equal(poll(1100),null)
 assert.equal(cues.following,undefined)
})

test('a fade in progress keeps only the newest destination, including a return to the outgoing set',()=>{
 const {turn,poll,cues,out}=linked()
 turn(5,50);assert.equal(poll(300),'winter')
 turn(3,500);assert.equal(poll(500,'origin','winter'),'wait')
 turn(4,850);assert.equal(poll(1100,'origin','winter'),'wait')
 turn(0,1200);assert.equal(poll(2600,'origin','winter'),'wait')
 assert.equal(poll(5400,'winter'),'origin')
 assert.equal(poll(5520,'winter','origin'),null)
 assert.equal(cues.following,undefined)
 assert.deepEqual(out,[])
})

test('stopped async open, return to incoming, stop, unmapped slot and reconnect leave no stale queued follow',()=>{
 const {turn,poll,cues}=linked()
 turn(5,100);turn(0,480)
 assert.equal(poll(800,'origin','',false,true),null)
 assert.equal(poll(820,'winter'),'origin')
 turn(4,850);turn(5,1000)
 assert.equal(poll(1100,'origin','winter'),null)
 assert.equal(cues.following,undefined)
 turn(4,1250);cues.dropFollow()
 assert.equal(poll(1600),null)
 turn(3,1700);turn(2,1800)
 assert.equal(poll(2300),null)
 turn(5,2400);cues.report(state(undefined,{display:null}),2450)
 assert.equal(poll(3100),null)
 assert.equal(cues.linkScreen,false)
})

test('a lost, unheard or replaced screen cannot inherit permission, while the physical stays enabled',()=>{
 for(const change of [
  state([a,b]),state([a,b,{...screen,on:false}]),state(undefined,{display:null}),
  state(undefined,{display:{...display,heard:false}}),
  state([a,{...screen,uid:'different'}],{display:{...display,uid:'different'}})
 ]){
  const {cues,out,arm}=rig()
  arm();cues.linkScreen=true
  cues.report(change,10)
  cues.report(state(),20)
  assert(!cues.linkScreen)
  assert.equal(cues.screenKey(0),null)
  assert.equal(cues.recall('origin',30),1)
  assert.equal(out[0].uid,a.uid)
 }
})

test('a changed catalog, roster or connection forgets the relevant permission and ignores old responses',()=>{
 for(const change of [
  state([screen,b]),state([screen,b,{...a,on:false}]),state([screen,b,{...a,id:9}]),
  state([screen,b,{...a,pc:7}]),state(undefined,{connected:false}),state(undefined,{session:8}),
  state(undefined,{mode:'wifi'}),state(undefined,{mode:'demo'}),state(undefined,{session:undefined})
 ]){
  const {cues,out,row,arm}=rig()
  arm();cues.linkScreen=true
  cues.recall('neon',10)
  const [previous]=out.splice(0)
  cues.report(change,20);cues.report(state(),30)
  cues.receive({...previous,ok:true},31)
  assert(!cues.linkScreen&&!row().enabled)
  assert.equal(row().items.length,0)
  assert.equal(row().status,'')
  assert.equal(cues.recall('winter',40),0)
  assert.deepEqual(out,[])
 }
 const {cues,out,row,arm}=rig()
 arm();arm(b,second)
 cues.report(state([{...a,pc:5},b]),10)
 assert(!row().enabled&&row(b).enabled)
 assert.equal(cues.recall('winter',20),1)
 assert.equal(out.pop().uid,b.uid)
})

test('reading rejects stale, malformed or timed-out inventories and file staging revokes every mapping',()=>{
 const {cues,out,row,arm}=rig()
 arm();cues.linkScreen=true
 assert(cues.scan(a.uid));assert(!cues.scan(a.uid))
 const previous=out.pop()
 assert.equal(previous.refresh,true)
 assert(row().loading&&!row().enabled&&!cues.linkScreen)
 cues.invalidate()
 cues.receive({...previous,items:first},10)
 assert(!row().items.length&&!row().loading)
 cues.scan(a.uid)
 const request=out.pop()
 for(const message of [previous,{...request,session:6},{...request,uid:b.uid}])cues.receive({...message,items:first},20)
 assert(row().loading&&!row(b).items.length)
 cues.report(state(),16000)
 assert.match(row().error,/timed out/)
 cues.receive({...request,items:first},17000)
 assert(!cues.enable(a.uid,true))
 for(const items of [[],null,[first[0],first[0]],[item(-1,'x')],[item(6,'x')],[item(255,'x')],
  [item(0,'folder/file')],[item(1,'','')],[item(1,'x','bad\nname')],[item(1.5,'x')]]){
  cues.scan(a.uid);cues.receive({...out.pop(),items},18000)
  assert(row().error&&!row().loading&&!cues.enable(a.uid,true))
 }
 cues.scan(a.uid);cues.receive({...out.pop(),error:'Panel busy'},19000)
 assert.match(row().error,/Panel busy/)
 assert.deepEqual(out,[])
})

test('targeted invalidation does not disturb another linked panel or its screen',()=>{
 const {cues,out,row,arm}=rig()
 arm();arm(b,second);cues.linkScreen=true
 cues.invalidate(b.uid)
 assert.equal(row(b).items.length,0)
 assert(cues.linkScreen&&row().enabled)
 assert.equal(cues.recall('winter',10),2)
 assert.deepEqual(out.map(m=>m.uid),[a.uid,screen.uid])
 cues.invalidate(a.uid)
 assert(!cues.linkScreen&&!row().enabled)
 assert.equal(cues.recall('winter',20),0)
})

test('a bridge send is not confirmation, and a stale acknowledgement cannot confirm the next request',()=>{
 const {cues,out,row,notices,arm}=rig()
 arm();cues.recall('neon',10)
 const old=out.pop()
 cues.recall('saturn',20)
 const command=out.pop()
 for(const m of [old,{...command,index:4},{...command,session:8},{...command,uid:b.uid}])cues.receive({...m,ok:true},30)
 assert.match(row().status,/Sending.*Eclipse/)
 cues.receive({...command,ok:true},40)
 assert.match(row().status,/Sent.*Eclipse/)
 cues.report(state([{...a,pat:4}]),50)
 assert.match(row().status,/Sent/)
 cues.report(state([{...a,pat:3}]),60)
 assert.match(row().status,/Confirmed.*Eclipse/)
 assert.deepEqual(notices,[])
 cues.recall('winter',100)
 cues.receive({...out.pop(),ok:true},110)
 cues.report(state(),6200)
 assert.match(row().status,/Unconfirmed/)
 assert.match(notices.at(-1),/#1.*Unconfirmed/)
 cues.recall('neon',7000)
 cues.receive({...out.pop(),ok:false,error:'Scan again'},7010)
 assert.match(notices.at(-1),/#1.*Scan again/)
 assert.equal(row().status,'Scan again')
 assert.deepEqual(out,[])
})

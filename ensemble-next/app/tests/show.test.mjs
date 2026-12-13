import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
const js=await build({stdin:{contents:"export * from './src/show.ts';export * from './src/display.ts';export * from './src/control.ts'",resolveDir:process.cwd()},format:'esm',bundle:true,write:false})
const {nextStep,liveStatus,usbHelp,Control,ScreenLink}=await import('data:text/javascript;base64,'+Buffer.from(js.outputFiles[0].contents).toString('base64'))
const unit={uid:'input',id:1,on:true,k:[110,220,330,440],hands:10}
const screen={uid:'audience',id:2,on:false,screen:true}
test('USB guidance directs blocked browser requests to the visible console without repeating the picker',()=>{
 assert.equal(usbHelp('permission').pick,false)
 assert.match(usbHelp('permission').text,/Panels → USB/)
 assert.match(usbHelp('permission').text,/Connect show/)
 assert.equal(usbHelp('silent').pick,false)
 assert.equal(usbHelp('unavailable').pick,false)
 assert.equal(usbHelp('choose').pick,true)
 assert.equal(usbHelp('cancelled').pick,true)
 assert.doesNotMatch(usbHelp('cancelled').text,/close|block/i)
 assert.match(usbHelp('port-busy').text,/close/i)
})
function rig(){
 const sends=[],out=new ScreenLink(m=>sends.push(m))
 const ctrl=new Control({setKnobs(){}},m=>sends.push(m),()=>{})
 ctrl.reset({sound:{knobs:[0,0,0,0]},bindings:[]})
 const decide=(panels,overrides={})=>{
  const state={mode:'usb',connected:true,total:panels.length,panels,...overrides}
  ctrl.report(state);out.report(state,0)
  return nextStep(state,!!ctrl.panel,out)
 }
 return {decide,sends,out,ctrl}
}
test('Launch waits for the hub and roster, reuses the saved screen and reports live only on acknowledgement',()=>{
 const {decide,sends,out,ctrl}=rig()
 assert.equal(decide([unit],{mode:'demo'}),'usb')
 assert.equal(decide([unit],{connected:false}),'usb')
 assert.equal(decide([unit],{total:2}),'scan')
 assert.equal(decide([unit,screen]),'reuse')
 const state=ctrl.state
 assert.equal(out.join(out.view(state).available.uid,state,0),true)
 assert.equal(decide([unit,screen]),'joining')
 assert.equal(liveStatus(ctrl.state,ctrl.panel,out,true),'')
 const display={uid:screen.uid,id:2,heard:true}
 assert.equal(decide([unit,{...screen,on:true}],{display}),'ready')
 assert.equal(liveStatus(ctrl.state,ctrl.panel,out,false),'')
 assert.equal(liveStatus(ctrl.state,ctrl.panel,out,true),'Panel #1  →  Screen #2')
 assert.deepEqual(sends,[{type:'screen',on:true,uid:'audience',fps:0}])
})
test('Launch distinguishes a new rig, a busy screen and a choice between saved screens',()=>{
 const {decide,sends}=rig()
 assert.equal(decide([unit],{total:-1}),'scan')
 assert.equal(decide([unit]),'add')
 assert.equal(decide([unit,{...screen,on:true}]),'occupied')
 assert.equal(decide([unit,screen,{...screen,id:3,uid:'other'}]),'choose')
 assert.deepEqual(sends,[])
})
test('Launch never substitutes a screen for input or selects a random panel',()=>{
 const {decide,sends,ctrl}=rig()
 assert.equal(decide([screen]),'wait')
 const other={...unit,id:3,uid:'other'}
 assert.equal(decide([screen,unit,other]),'input')
 ctrl.bind(other.uid,false)
 assert.equal(decide([screen,unit,other]),'reuse')
 ctrl.bind('')
 assert.equal(decide([screen,unit]),'input')
 assert.deepEqual(sends,[])
})

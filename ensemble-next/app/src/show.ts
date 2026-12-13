// Keep launch decisions separate from DOM permissions and transport I/O.
// Only the operator's click starts a run. A scan must account for every
// saved participant before we can create a new virtual screen.
export function nextStep(state:any,hasInput:boolean,output:any){
 if(!state.connected||state.mode==='demo')return 'usb'
 if(!Number.isInteger(state.total)||state.total<0||state.total!==state.panels.length)return 'scan'
 if(!hasInput)return state.panels.some(p=>p.on&&!p.screen)?'input':'wait'
 if(output.requested)return output.view(state).online?'ready':'joining'
 const {saved}=output.view(state)
 if(saved.length>1)return 'choose'
 if(saved.length===1)return 'reuse'
 return state.panels.some(p=>p.screen)?'occupied':'add'
}

export function liveStatus(state:any,panel:any,output:any,playing:boolean){
 if(!panel||state.mode==='demo'||!output.view(state).online||!playing)return ''
 return 'Panel #'+panel.id+'  →  Screen #'+output.display.id
}

// The picker belongs to the embedded console. Some browsers require a
// click directly inside it before they will grant serial access.
export function usbHelp(result:string){
 switch(result){
  case 'permission':return {pick:false,text:'The browser blocked USB access. Open Panels → USB and select Patternflow Ensemble there. If prompted, allow serial access, then return to Perform → Connect show.'}
  case 'unavailable':return {pick:false,text:'Open Ensemble in desktop Chrome or Edge for USB, or connect using Panels → Wi-Fi.'}
  case 'silent':return {pick:false,text:'The hub has stopped answering. Check the cable or network. If it stays offline, reconnect in Panels → USB or Wi-Fi.'}
  case 'cancelled':return {pick:true,text:'No port was selected. Choose Patternflow Ensemble when you’re ready.'}
  case 'port-busy':return {pick:true,text:'The port could not open. Check the cable and close any other tab or app using the hub, then try again.'}
  case 'choose':return {pick:true,text:'Plug in the Ensemble hub and choose its USB port in the browser.'}
  default:return {pick:false,text:'USB connection failed. Check the cable, then open Panels → USB and select Patternflow Ensemble.'}
 }
}

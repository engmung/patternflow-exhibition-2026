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

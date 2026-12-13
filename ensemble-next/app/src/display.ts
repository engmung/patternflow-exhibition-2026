// One audience window, one explicit attachment on the current transport.
// A popup alone cannot prove membership. The hub must acknowledge it and
// publish that device as online before the badge turns green.
export class ScreenLink {
 private active = false
 private pendingUntil = 0
 private since = 0
 private frames = 0
 private mode = ''
 display:any = null
 separate = false
 constructor(private send:(m:any)=>void) {}
 get requested(){return this.active}
 join(uid:string,state:any,now:number){
  if(this.active || !state.connected) return false
  if(uid && !state.panels.some(p=>p.uid===uid && p.screen && !p.on)) return false
  this.active=true
  this.mode=state.mode
  this.pendingUntil=now+4200
  this.since=now
  this.frames=0
  this.send({type:'screen',on:true,uid,fps:0})
  return true
 }
 stop(){
  if(this.active)this.send({type:'screen',on:false})
  this.active=false
  this.display=null
  this.separate=false
 }
 report(state:any,now:number){
  if(!this.active)return
  if(!state.connected || this.mode!==state.mode){this.stop();return}
  if(state.display)this.display=state.display
  else if(this.display || now>=this.pendingUntil)this.stop()
 }
 rendered(now:number){
  if(!this.active)return
  this.frames++
  this.heartbeat(now)
 }
 // A covered Chrome window can suspend requestAnimationFrame. Keep the
 // existing slot while the live window is hidden and report its real 0 FPS.
 heartbeat(now:number){
  if(!this.active)return
  const elapsed=now-this.since
  if(elapsed<500)return
  this.send({type:'screen-frame',fps:Math.round(1000*this.frames/elapsed)})
  this.since=now
  this.frames=0
 }
 view(state:any){
  const d=this.display
  const saved=state.connected?state.panels.filter(p=>p.screen&&!p.on):[]
  const available=saved.length===1?saved[0]:null
  const online=!!(d?.heard && state.connected && state.panels.some(p=>p.uid===d.uid && p.screen && p.on))
  const title=d?.id?'Screen #'+d.id:'Screen'
  const label=this.active?title+' · '+(online?(d.asleep?'Sleeping':'Online'):'Joining…')
   :available?'Connect screen #'+available.id+' ↗':saved.length?'Choose screen…':'Screen options'
  return {saved,available,online,label}
 }
 knobs(visual:number[]){
  const d=this.display
  if(!this.separate||!d?.heard)return visual
  return visual.map((v,i)=>i===3&&d.k4?v:d.knobs[i]/1000)
 }
}

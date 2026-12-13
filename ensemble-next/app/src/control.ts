// The transport owns hardware. Remember the input, never permission to send.
const clamp=(n:number)=>Math.min(1,Math.max(0,n))
type Choice='auto'|'local'|{uid:string,id:number}
const preference='ensemble.perform.input.v1'
function savedChoice():Choice{
 try{
  const v=JSON.parse(sessionStorage.getItem(preference))
  if(v==='local'||(typeof v?.uid==='string'&&v.uid.length>0&&v.uid.length<=64&&Number.isInteger(v.id)))return v
 }catch{}
 return 'auto'
}
export class Control {
 project:any; player:any; send:(m:any)=>void; notify:(s:string)=>void
 state:any={panels:[],mode:'demo',connected:false}
 // selected is the explicitly enabled return path. Receiving needs no write access.
 selected=''; private source=''; private choice:Choice=savedChoice()
 private pinned:{uid:string,id:number}|null=null
 k=[.5,.2,.45,.55]; visual=[...this.k]; audio=[...this.k]
 cc=new Map<string,number>(); smooth=new Map<string,number>()
 private guard=[0,0,0,0]; private lastFrame=0; private lastWrite=0
 private lastBeat=-Infinity; private lastBar=-Infinity; private scene=-1
 private tween:any=null;private beatSerial=0
 journey:any=null; learn:((source:string,uid?:string)=>void)|null=null
 external=false;extSeen='';extIdx=0;extAt=-Infinity;monitor=''
 constructor(player:any,send:any,notify:any){this.player=player;this.send=send;this.notify=notify}
 reset(p:any,edit=false){
  this.project=p;this.external=false;this.extSeen='';this.extAt=-Infinity
  if(!edit)this.selected=''
  this.guard.fill(0)
  this.cc.clear();this.smooth.clear();this.k=p.sound.knobs.slice()
  if(this.panel)this.accept(this.panel.k)
  this.audio=this.k.slice();this.visual=this.k.slice();this.resetTime()
 }
 resetTime(){
  this.take();this.lastBeat=this.lastBar=-Infinity;this.scene=-1;this.beatSerial=0
 }
 // Adopt a cued deck without reattaching the hub or sending a knob reset.
 // The real control retains the selected input, output permission and CCs.
 adopt(next:Control){
  this.resetTime();this.learn=null
  this.project=next.project;this.player=next.player
  this.visual=next.visual.slice();this.audio=next.audio.slice()
  this.smooth=next.smooth;this.lastBeat=next.lastBeat;this.lastBar=next.lastBar
  this.scene=next.scene;this.beatSerial=next.beatSerial
 }
 take(){this.journey=null;this.tween=null}
 get hardware(){return this.state.mode==='usb'||this.state.mode==='wifi'}
 get policy(){return this.hardware?typeof this.choice==='string'?this.choice:'panel':this.source?'panel':'local'}
 get waiting(){return this.hardware&&!this.panel?this.pinned?.id:null}
 get panel(){return this.state.connected&&this.source?this.state.panels.find(p=>p.on&&p.uid===this.source&&!p.screen):undefined}
 private choose(choice:Choice){
  this.choice=choice
  this.pinned=typeof choice==='string'?null:choice
  try{sessionStorage.setItem(preference,JSON.stringify(choice))}catch{}
 }
 private resolve(){
  const s=this.state
  if(!s.connected)return
  const physical=s.panels.filter(p=>!p.screen)
  if(!this.hardware)return physical.find(p=>p.on&&p.uid===this.source)
  if(this.choice==='local')return
  if(typeof this.choice==='object')this.pinned=this.choice
  // Wait for the full roster so the first report from a multi-panel rig
  // cannot select an arbitrary input. Screens are never macro sources.
  if(!this.pinned&&physical.length===1&&physical[0].on&&(s.total==null||s.total>0&&s.total<=s.panels.length)){
   this.pinned={uid:physical[0].uid,id:physical[0].id}
  }
  const p=physical.find(p=>p.on&&p.uid===this.pinned?.uid)
  if(p){
   this.pinned={uid:p.uid,id:p.id}
   if(typeof this.choice==='object'&&this.choice.id!==p.id)this.choose(this.pinned)
  }
  return p
 }
 private attach(p:any){
  this.source=p?.uid||'';this.selected=''
  this.guard.fill(0);this.take()
  if(p)this.accept(p.k)
 }
 auto(){
  if(!this.hardware)return
  this.choose('auto');this.attach(this.resolve())
 }
 bind(uid:string,sendBack=true){
  const p=this.state.connected&&this.state.panels.find(p=>p.on&&!p.screen&&p.uid===uid)
  if(uid&&!p)return false
  if(this.hardware)this.choose(uid?{uid,id:p.id}:'local')
  this.attach(p)
  if(sendBack)this.selected=this.source
  return true
 }
 private accept(k:any,previous?:number[]){
  if(!Array.isArray(k))return
  for(let i=0;i<4;i++)if(k[i]!==previous?.[i]&&(!this.guard[i]||performance.now()>this.guard[i])&&Number.isFinite(k[i])&&!(i===3&&this.state.k4))this.k[i]=clamp(k[i]/1000)
 }
 report(s:any){
  const prev=this.state,was=this.source
  this.state=s
  const changed=prev.mode!==s.mode||prev.session!==s.session
  if(changed)this.source=''
  const next=this.resolve()
  if((changed&&was)||this.source!==(next?.uid||'')){
   this.attach(next)
   if(was&&!next&&this.waiting!=null)this.notify('Waiting for panel #'+this.waiting+'. Input resumes when it returns.')
  }
  if(!s.connected)return
  for(const p of s.panels){
   if(!p.on||p.screen)continue
   const old=!changed&&prev.connected&&prev.panels.find(x=>x.on&&x.uid===p.uid&&!x.screen)
   const hand=old&&old.hands!==p.hands
   if(hand&&this.learn&&p.k&&old.k){
    const deltas=p.k.map((v,i)=>i===3&&s.k4?0:Math.abs(v-old.k[i]))
    if(Math.max(...deltas)>0)this.learn('k'+(deltas.indexOf(Math.max(...deltas))+1),p.uid)
   }
   if(this.source!==p.uid)continue
   if(hand){this.take();this.guard.fill(0)}
   // For input-only routes, an unchanged report must not undo a local turn.
   if(!this.tween&&!this.journey)this.accept(p.k,this.selected||s.k4!==prev.k4?undefined:old?.k)
  }
 }
 midi(ch:number,cc:number,v:number){
  const src='cc:'+ch+':'+cc
  this.monitor='CH '+ch+'  ·  CC '+cc+'  ·  '+v
  this.cc.set(src,clamp(v/127));if(this.learn)this.learn(src)
  if(this.external&&ch===16&&cc===85&&v>=32&&v<64){
    const stamp=performance.now()
    if(this.extSeen===String(v)&&stamp-this.extAt<250)return
    this.extSeen=String(v);this.extAt=stamp;this.extIdx=(v-32)>>2
    this.beat(this.extIdx,v%4,0)
  }
 }
 move(i:number,v:number){
  if(this.learn){this.learn('k'+(i+1));return}
  this.take();this.k[i]=clamp(v);this.write(i)
 }
 write(index=-1){
  if(!this.selected||this.panel?.uid!==this.selected)return
  const k=this.k.map((v,i)=>{
   if((index!==-1&&i!==index)||(i===3&&this.state.k4))return null
   this.guard[i]=performance.now()+300
   return Math.round(v*1000)
  })
  if(k.some(v=>v!=null))this.send({type:'knobs',uid:this.selected,k,...(this.state.session!=null?{session:this.state.session}:{})})
 }
 glide(to:number[],ms=450){
  this.take();this.tween={from:this.k.slice(),to:to.slice(),ms,at:performance.now()}
 }
 cue(){
  if(this.journey){this.take();return}
  if(!(this.player.playing||this.external&&performance.now()-this.extAt<1500)){this.notify('Start playback to cue a journey.');return}
  this.tween=null;this.journey={from:this.k.slice(),start:-1}
 }
 beat(i:number,b:number,offset:number){
  const now=performance.now()-offset
  this.lastBeat=now;this.beatSerial++
  if(!b)this.lastBar=now
  if(this.journey){
   if(this.journey.start<0&&!b)this.journey.start=this.beatSerial
   else if(this.journey.start>=0&&this.beatSerial-this.journey.start>=4*(this.project.voyage.length+1)){
    this.k=this.journey.from.slice();this.write();this.take()
   }
  }else if(this.project.sceneLink&&this.scene!==i&&this.project.sound.looks[i]){
    this.glide(this.project.sound.looks[i],8*60000/this.project.sound.bpm)
  }
  this.scene=i
 }
 progress(now:number){
  if(!this.journey||this.journey.start<0)return 0
  return clamp((this.beatSerial-this.journey.start+clamp((now-this.lastBeat)*this.project.sound.bpm/60000))/(4*(this.project.voyage.length+1)))
 }
 pulses(now=performance.now()){return [Math.exp(-Math.max(0,now-this.lastBeat)/158),Math.exp(-Math.max(0,now-this.lastBar)/545),this.progress(now),1]}
 tick(now:number){
  const dt=Math.max(0,Math.min(250,now-this.lastFrame));this.lastFrame=now
  if(this.external&&now-this.extAt>2200)this.take()
  if(this.tween||this.journey?.start>=0){
   let from,to,t
   if(this.tween){
    from=this.tween.from;to=this.tween.to;t=clamp((now-this.tween.at)/this.tween.ms)
    if(t===1)this.tween=null
   }else{
    const curve=this.project.voyage,step=this.progress(now)*(curve.length+1)
    const i=Math.min(curve.length,Math.floor(step))
    from=i?curve[i-1]:this.journey.from;to=curve[i]||this.journey.from;t=step-i
   }
   t=t*t*(3-2*t)
   this.k=from.map((v,i)=>v+(to[i]-v)*t)
   if(now-this.lastWrite>40||t===1){this.write();this.lastWrite=now}
  }
  const sound=this.project.sound
  this.visual=sound.knobs.slice();this.audio=sound.knobs.slice()
  let mix=null
  for(const b of this.project.bindings){
   const x=b.source[0]==='k'?this.k[+b.source[1]-1]:this.cc.get(b.source)
   if(x==null)continue
   const y=b.min+(b.max-b.min)*x,prev=this.smooth.get(b.target)??y
   const v=b.smooth?y+(prev-y)*Math.exp(-dt/b.smooth):y
   this.smooth.set(b.target,v)
   if(/^v[1-4]$/.test(b.target))this.visual[+b.target[1]-1]=v
   else if(/^a[1-4]$/.test(b.target))this.audio[+b.target[1]-1]=v
   else if(this.player.mixer){
    mix??={...sound.mix,tracks:sound.mix.tracks.slice()}
    if(b.target.startsWith('track:')){
     const i=sound.tracks.findIndex(t=>t.id===b.target.slice(6))
     if(i!==-1)mix.tracks[i]={...mix.tracks[i],gain:v*66-60}
    }else mix[b.target]=v
   }
  }
  this.player.setKnobs(this.audio)
  if(mix&&now-(this as any).lastMix<36)return
  if(mix){this.player.mixer.setMix(mix);(this as any).lastMix=now}
 }
}


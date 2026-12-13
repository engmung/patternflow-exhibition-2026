// Hardware permissions and slot numbers belong to this connection only.
// Reading a catalog, mapping it and enabling recall are separate actions.
type Item = Readonly<{index:number,name:string,module:string}>
type Row = {
 uid:string,id:number,on:boolean,enabled:boolean,loading:boolean,error:string,
 items:Item[],matches:Record<string,Item|undefined>,status:string
}
type Panel = Row & {pc:number,pat:number,scan?:{request:number,until:number}}
type Recall = {request:number,item:Item,until:number,sent:boolean}
const keys=['winter','saturn','neon','origin']
const slot=(index:number)=>Number.isInteger(index)&&index>=0&&index<255
const validUid=(uid:string)=>typeof uid==='string'&&uid!=='all'&&/^[\w:-]{1,64}$/.test(uid)
function catalog(items:any,pc:number):Item[]|null{
 if(!Array.isArray(items)||!items.length||items.length>255)return null
 const found=new Set<number>(),list:Item[]=[]
 for(const entry of items){
  const {name,module,index}=entry||{}
  if(!slot(index)||pc&&index>=pc||found.has(index)||typeof name!=='string'||
     !name.trim()||name.length>128||/[\x00-\x1f\x7f]/.test(name)||
     typeof module!=='string'||!/^[\w-]{0,64}$/.test(module))return null
  found.add(index)
  list.push(Object.freeze({index,name,module}))
 }
 return list.sort((a,b)=>a.index-b.index)
}
function defaults(items:Item[]){
 const byModule=(id:string)=>items.find(item=>item.module===id)
 return {
  winter:byModule('noel_portrait')??byModule('noel_flip'),
  saturn:byModule('saturn_eclipse'),neon:byModule('neon_shift'),
  origin:items.find(item=>!item.module&&item.name.trim().toLowerCase()==='origin')
 }
}
function clear(panel:Panel){
 panel.enabled=panel.loading=false
 panel.error=panel.status=''
 panel.items=[];panel.matches={};delete panel.scan
}

export class PanelCues {
 private panels=new Map<string,Panel>()
 private pending=new Map<string,Recall>()
 private session:number
 private mode=''
 private now=0
 private serial=0
 private screen=''
 private screenIndex:number
 private linked=false
 private follow?:{key:string,due:number}
 screenStatus=''
 constructor(private send:(m:any)=>void,private notify:(s:string)=>void){}
 private reference(){return Array.from(this.panels.values()).find(p=>p.enabled)}
 get linkScreen(){return this.linked}
 set linkScreen(on:boolean){
  this.linked=!!(on&&this.screen&&this.reference())
  if(!this.linked){this.pending.delete(this.screen);this.screenStatus='';this.dropFollow()}
 }
 screenKey(index:number):string|null{
  if(!this.linkScreen||!slot(index))return null
  const table=this.reference()?.matches
  const matches=keys.filter(key=>table?.[key]?.index===index)
  return matches.length===1?matches[0]:null
 }
 // The hub sends an absolute slot. Keep one destination while the operator
 // turns through multiple slots, even if a previous fade has already begun.
 get following(){return this.follow?.key}
 dropFollow(){this.follow=undefined}
 nextFollow(now:number,active:string,incoming:string,canReplace:boolean,busy:boolean){
  const target=this.follow
  if(!target)return null
  if(incoming){
   if(target.key!==incoming)return canReplace?'replace':'wait'
   this.dropFollow()
   return null
  }
  // A stopped project can still be opening asynchronously. Its current
  // title may be the destination of a return gesture, e.g. A → B → A.
  if(busy||now<target.due)return null
  this.dropFollow()
  return active===target.key?null:target.key
 }
 rows():Row[]{
  return Array.from(this.panels.values(),({uid,id,on,enabled,loading,error,items,matches,status})=>
   ({uid,id,on,enabled,loading,error,items:items.slice(),matches:{...matches},status}))
 }
 invalidate(uid?:string){
  if(uid!==undefined){
   const panel=this.panels.get(uid)
   if(panel){this.enable(uid,false);clear(panel)}
   return
  }
  for(const panel of this.panels.values())clear(panel)
  this.pending.clear();this.linkScreen=false
 }
 report(state:any,now:number){
  this.now=now
  if(!state?.connected||!Number.isSafeInteger(state.session)||!Array.isArray(state.panels)||
     !['demo','usb','wifi'].includes(state.mode)){
   this.invalidate();this.panels.clear();this.screen=''
   return
  }
  if(state.session!==this.session||state.mode!==this.mode)this.invalidate()
  this.session=state.session;this.mode=state.mode
  const ref=this.reference()?.uid
  const roster=new Map<string,Panel>()
  let screen='',screenIndex:number
  const devices=state.panels.filter(p=>validUid(p?.uid)&&Number.isInteger(p.id)&&p.id>0)
  const counts=new Map<string,number>()
  for(const {uid} of devices)counts.set(uid,(counts.get(uid)||0)+1)
  for(const p of devices.sort((a,b)=>a.id-b.id)){
   if(counts.get(p.uid)!==1)continue
   const {uid,id}=p,on=p.on===true
   if(p.screen){
    if(on&&state.display?.heard&&state.display.uid===uid){
     screen=uid;screenIndex=state.display.pat??p.pat
    }
    continue
   }
   const pc=p.pc??0
   if(!Number.isInteger(pc)||pc<0||pc>255)continue
   let panel=this.panels.get(uid)
   if(!panel||panel.pc!==pc||panel.id!==id||!on){
    this.pending.delete(uid)
    panel={uid,id,on,pc,pat:p.pat,enabled:false,loading:false,error:'',status:'',items:[],matches:{}}
   }
   panel.on=on;roster.set(uid,panel)
   if(panel.scan&&now>=panel.scan.until){
    clear(panel);panel.error='Read timed out. Scan again.'
   }
   if(p.pat!==panel.pat&&!this.pending.has(uid))panel.status=''
   panel.pat=p.pat
   this.check(uid,p.pat)
  }
  this.panels=roster
  if(screen!==this.screen||ref!==this.reference()?.uid)this.linkScreen=false
  this.screen=screen
  if(this.linkScreen){
   if(screenIndex!==this.screenIndex){
    const key=this.screenKey(screenIndex)
    this.follow=key?{key,due:now+220}:undefined
   }
   if(!this.pending.has(screen)&&(screenIndex!==this.screenIndex||!this.screenStatus)){
    const item=this.reference().items.find(x=>x.index===screenIndex)
    this.screenStatus=item?'Received · '+item.name:''
   }
   this.check(screen,screenIndex)
  }
  this.screenIndex=screenIndex
  for(const uid of this.pending.keys())if(!roster.has(uid)&&uid!==screen)this.pending.delete(uid)
 }
 scan(uid:string){
  const panel=this.panels.get(uid)
  if(!panel?.on||panel.loading)return false
  this.enable(uid,false);clear(panel)
  const request=++this.serial
  panel.scan={request,until:this.now+15000};panel.loading=true
  // Every read comes from the operator, including a retry after a timeout.
  this.send({type:'set-catalog',uid,session:this.session,request,refresh:true})
  return true
 }
 enable(uid:string,on:boolean){
  const panel=this.panels.get(uid)
  if(!panel||on&&(!panel.on||!panel.items.length))return false
  const ref=this.reference()
  panel.enabled=on
  if(!on){this.pending.delete(uid);panel.status=''}
  if(ref!==this.reference())this.linkScreen=false
  return true
 }
 assign(uid:string,key:string,index:number|null){
  const panel=this.panels.get(uid)
  if(!keys.includes(key)||!panel?.items.length)return false
  const item=panel.items.find(entry=>entry.index===index)
  if(index!==null&&!item)return false
  if(panel===this.reference())this.dropFollow()
  panel.matches[key]=item
  return true
 }
 receive(m:any,now:number){
  if(m?.session!==this.session||!Number.isSafeInteger(m?.request))return
  const {uid,request}=m
  this.now=now
  if(m.type==='set-catalog'){
   const panel=this.panels.get(uid)
   if(panel?.scan?.request!==request)return
   const items=catalog(m.items,panel.pc)
   const expired=now>=panel.scan.until
   clear(panel)
   if(expired||m.error||!items){
    panel.error=expired?'Read timed out. Scan again.':m.error||'No valid patterns found. Scan again.'
    return
   }
   panel.items=items;panel.matches=defaults(items)
   const active=items.find(item=>item.index===m.active)
   if(active)panel.status='Running · '+active.name
  }else if(m.type==='set-recall'){
   const cue=this.pending.get(uid)
   if(!cue||cue.sent||cue.request!==request||m.index!==cue.item.index)return
   if(m.ok!==true){this.finish(uid,m.error||'Recall failed.',true);return}
   cue.sent=true
   this.status(uid,'Sent · '+cue.item.name)
  }
 }
 recall(key:string,now:number){
  if(!keys.includes(key))return 0
  this.now=now
  let count=0
  const fire=(uid:string,item:Item,ref?:string)=>{
   const request=++this.serial
   this.pending.set(uid,{request,item,sent:false,until:now+6000})
   this.status(uid,'Sending · '+item.name)
   this.send({type:'set-recall',uid,session:this.session,request,...item,...(ref?{ref}:{})})
   count++
  }
  for(const p of this.panels.values()){
   const item=p.matches[key]
   if(!p.enabled||!p.on)continue
   if(item)fire(p.uid,item)
   else{this.pending.delete(p.uid);p.status='Skipped'}
  }
  // One reference table works in both directions, even if a later panel
  // has a slot for a key the first enabled panel has deliberately skipped.
  const ref=this.reference(),item=ref?.matches[key]
  if(this.linkScreen){
   if(item)fire(this.screen,item,ref.uid)
   else{this.pending.delete(this.screen);this.screenStatus='Skipped'}
  }
  return count
 }
 private status(uid:string,text:string){
  if(uid===this.screen)this.screenStatus=text
  else this.panels.get(uid).status=text
 }
 private finish(uid:string,text:string,error=false){
  this.pending.delete(uid);this.status(uid,text)
  if(error)this.notify((uid===this.screen?'Screen':'Panel #'+this.panels.get(uid).id)+' · '+text)
 }
 private check(uid:string,index:number){
  const cue=this.pending.get(uid)
  if(!cue)return
  if(cue.sent&&index===cue.item.index)this.finish(uid,'Confirmed · '+cue.item.name)
  else if(this.now>=cue.until)this.finish(uid,(cue.sent?'Unconfirmed · ':'No response · ')+cue.item.name,true)
 }
}

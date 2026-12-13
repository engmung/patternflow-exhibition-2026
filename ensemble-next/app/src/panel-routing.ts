import {performances} from './performances'
import {PanelCues} from './panel-cues'
import './panel-routing.css'

// Panel IDs, installed slots and the permission to recall them live on this
// connection. No project file can turn on device writes.
export function panelRouting(cues:PanelCues,ops:{
 state:()=>any, current:()=>string, send:()=>void, stage:()=>void,
 connect:()=>void, close:()=>void, screen:()=>void
}){
 const root=document.createElement('div')
 root.className='cue-routing'
 root.innerHTML=`
  <div class="cue-callout">
   <div class="row"><b class="spacer">Prepare once</b><button class="cue-stage">Review 3 in Patterns →</button></div>
   <p>Origin is built in. Check the install list before sending. Installation can replace existing modules.</p>
  </div>
  <div class="cue-roster row"><h3>Pattern targets</h3><span class="spacer"></span><span class="tag"></span><button class="cue-connect">Connect</button></div>
  <div class="cue-panels"></div>
  <div class="cue-monitor"></div>
  <p class="cue-explain">Linked panels switch halfway through the PC fade. Re-link after reconnecting.</p>
  <div class="row cue-actions"><button class="cue-send">Sync current</button><span class="spacer"></span><button class="mint cue-done">Done</button></div>`
 const get=(s:string)=>root.querySelector<HTMLElement>(s)!
 const action=(text:string,click:()=>void)=>{
  const b=document.createElement('button')
  b.textContent=text;b.type='button';b.onclick=click
  return b
 }
 const part=(kind:string,text:string,cls='')=>{
  const n=document.createElement(kind);n.textContent=text;n.className=cls;return n
 }
 const target=get('.cue-panels'),monitor=get('.cue-monitor')
 get('.cue-stage').onclick=ops.stage
 get('.cue-connect').onclick=ops.connect
 get('.cue-done').onclick=ops.close
 get('.cue-send').onclick=()=>{ops.send();update()}
 let previous='',selected=''
 function update(){
  const state=ops.state(),rows=cues.rows()
  const live=rows.filter(x=>x.on),armed=rows.filter(x=>x.enabled)
  const d=state.display
  const online=d?.heard&&state.panels.some(p=>p.on&&p.screen&&p.uid===d.uid)
  if(!live.some(p=>p.uid===selected))selected=(armed[0]||live[0])?.uid||''
  const stamp=JSON.stringify([selected,state.mode,state.session,rows,online,d?.id,cues.linkScreen,cues.screenStatus,ops.current()])
  if(stamp===previous)return
  previous=stamp
  get('.cue-roster .tag').textContent=(state.mode==='demo'?'Demo · ':'')+armed.length+' / '+live.length+' linked'
  get('.cue-connect').hidden=!!live.length&&state.mode!=='demo'
  const send=get('.cue-send') as HTMLButtonElement
  send.disabled=!ops.current()||!armed.some(x=>x.matches[ops.current()])
  target.replaceChildren()
  if(!live.length)target.append(part('p','Connect a hub and turn on a panel to read its patterns.'))
  for(const panel of live.filter(p=>p.uid===selected)){
   const card=part('section','','cue-panel')
   const head=part('div','','row')
   const read=action(panel.loading?'Reading…':panel.items.length?'Rescan':'Read patterns',()=>{cues.scan(panel.uid);update()})
   read.disabled=panel.loading
   const picker=document.createElement('select')
   picker.setAttribute('aria-label','Pattern target')
   for(const p of live)picker.add(new Option('Panel #'+p.id+(p.enabled?'  ✓':''),p.uid))
   picker.value=selected;picker.onchange=()=>{selected=picker.value;update()}
   head.append(picker,part('span','','spacer'),read)
   card.append(head)
   if(panel.items.length){
    const enable=action(panel.enabled?'✓ Linked':'Link panel',()=>{cues.enable(panel.uid,!panel.enabled);update()})
    enable.setAttribute('aria-pressed',String(panel.enabled))
    enable.setAttribute('aria-label',(panel.enabled?'Unlink panel #':'Link panel #')+panel.id)
    enable.className=panel.enabled?'outline':'mint'
    head.append(enable)
    const fields=part('div','','cue-fields')
    for(const set of performances){
     const select=document.createElement('select')
     select.setAttribute('aria-label','Panel #'+panel.id+' · '+set.name)
     select.add(new Option('—  Keep pattern',''))
     for(const item of panel.items)select.add(new Option(item.index+' · '+item.name,String(item.index)))
     select.value=String(panel.matches[set.art]?.index??'')
     select.onchange=()=>{cues.assign(panel.uid,set.art,select.value===''?null:Number(select.value));update()}
     fields.append(part('span',set.key+'  '+set.name),select)
    }
    card.append(fields)
   }else if(!panel.loading&&!panel.error)card.append(part('p','Read the installed slots, then link this panel. Choose another panel above to link more.'))
   if(panel.status||panel.error)card.append(part('p',panel.error||panel.status,panel.error?'bad':''))
   target.append(card)
  }
  monitor.replaceChildren(part('b',online?'PC · Screen #'+d.id:'PC · Audience screen'))
  if(online&&armed.length){
   const link=action(cues.linkScreen?'✓ Screen linked':'Link screen',()=>{
    cues.linkScreen=!cues.linkScreen;update()
   })
   link.setAttribute('aria-pressed',String(cues.linkScreen))
   monitor.append(link,part('p','Use Panel #'+armed[0].id+'’s numbers for this screen. A matching hub cue to the screen can also change the PC set in Perform.'))
   if(cues.screenStatus)monitor.append(part('p',cues.screenStatus))
  }else{
   if(!online)monitor.append(action('Screen options',ops.screen))
   monitor.append(part('p',online?'Link a panel to use its pattern numbers here.':'The PC preview follows the set. Join the hub to address the audience screen as a panel.'))
  }
 }
 update()
 return {root,update}
}

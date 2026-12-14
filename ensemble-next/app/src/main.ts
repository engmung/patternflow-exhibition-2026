import './theme.css'
import {MAX,assert,decode,encode,pack,unpack,resetAssetCache,safeAsset} from './archive'
import {blank,cleanProject,cleanBindings,copy,defaultBindings,graphData,id} from './project'
import {Control} from './control'
import {ScreenLink} from './display'
import {nextStep,liveStatus,usbHelp} from './show'
import {performances,performanceControls,hasScore} from './performances'
import {PanelCues} from './panel-cues'
import {panelRouting} from './panel-routing'
import {mountVisual,validateVisual,presets} from './visual'
import {Dissolve} from './dissolve'
import {mountSwitcher} from './switcher'
import {bundledSet} from './set-bank'
import {mountAI} from './ai'
import {mountSound} from './sound'
import * as local from './storage'

const W=window as any,$=(id:string):any=>document.getElementById(id)
const el=(tag:string,cls='',text=''):any=>{const e=document.createElement(tag);e.className=cls;e.textContent=text;return e}
const row=(...items:any[])=>{const r=el('div','row');r.append(...items);return r}
const note=(s:string)=>el('p','muted',s)
const msg=(err:any)=>err?.message||String(err)
let timer=0
function notify(s:string){
 const inside=$('dialog').open,target=$(inside?'feedback':'notice')
 clearTimeout(timer);$('notice').hidden=true
 target.textContent=s;target.hidden=false
 if(!inside)timer=window.setTimeout(()=>target.hidden=true,4700)
}
function attempt(fn:any){
 try{const r=fn();if(r?.catch)r.catch(e=>notify(msg(e)));return r}catch(e){notify(msg(e))}
}
const button=(label:string,fn:any,cls='')=>{const b=el('button',cls,label);b.type='button';b.onclick=()=>attempt(fn);return b}
const field=(label:string,value:string)=>{const n=el('input');n.value=value;n.setAttribute('aria-label',label);n.placeholder=label;return n}
const label=(s:string,input:any)=>{const l=el('label','field',s);l.append(input);return l}
const pad=(n:number)=>String(n).padStart(2,'0')
function select(title:string,pairs:string[][],value:string,change?:(v:string)=>void){
 const s=el('select');s.setAttribute('aria-label',title)
 for(const [v,l] of pairs)s.add(new Option(l,v))
 s.value=value;s.onchange=()=>attempt(()=>change?.(s.value));return s
}
const range=(title:string,min:number,max:number,value:number,fn:(v:number)=>void,step=1)=>{
 const b=field(title,'');b.type='range';b.min=min;b.max=max;b.step=step;b.value=value;b.oninput=()=>fn(+b.value);return b
}
const page=$('page'),dialog=$('dialog'),body=$('body'),rig=$('rig')
function modal(title:string,...content:any[]){
 $('feedback').hidden=true;$('notice').hidden=true
 $('dtitle').textContent=title;body.replaceChildren(...content)
 if(!dialog.open)dialog.showModal()
}
function close(){dialog.close();ctrl.learn=null}
$('dismiss').onclick=close;dialog.onclose=()=>{ctrl.learn=null}
function download(name:string,data:any){
 const a=el('a'),url=URL.createObjectURL(new Blob([data],{type:'application/octet-stream'}))
 a.href=url;a.download=name.replace(/[\\/:*?"<>|]/g,'_');document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)
}
let job=false
async function busy(title:string,fn:any){
 if(job)return
 job=true;$('wait').hidden=false;$('task').textContent=title
 try{await new Promise(ok=>setTimeout(ok,25));await fn()}catch(e){notify(msg(e))}
 finally{job=false;$('wait').hidden=true}
}
let current='home',lastCreate='visual',lastPanel='panels',lastNode='nodes'
let p:any=blank(),localId='',rev=0,dirty=false,untitled=true,statusText='Save',saveTimer=0
let failedRevision=-1,sourceSet=''
let past:any[]=[],future:any[]=[],snapshot=copy(p),lastEdit=-Infinity
let cleanup:any,update:any,screen:any,win:Window
let playingScene=0,locked=false
let port:MessagePort,ready=false
const send=(data:any)=>port?.postMessage(data)
const panelCues=new PanelCues(send,notify)
let routing:ReturnType<typeof panelRouting>|null=null
let patternsOnly=false
function deck(){
 const d=new W.PFTransport({
  onBeat:(index,beat,offset)=>{
   if(player===d)ctrl.beat(index,beat,offset)
   else if(handoff?.player===d)handoff.controls?.beat(index,beat,offset)
  },
  onState:()=>{if(player===d){if(d.busy||d.playing)playingScene=d.idx;transport()}},
  onError:e=>notify(msg(e))
 })
 return d
}
let player=deck()
const ctrl=new Control(player,send,notify);ctrl.reset(p)
const output=new ScreenLink(send)
let preview:Dissolve|null=null,fadeBars=2
type Handoff={index:number,player:any,controls?:Control,window?:{start:number,end:number},timer?:number,sendPattern:boolean,sent?:boolean}
let handoff:Handoff|null=null
function resetEdits(){ctrl.reset(p,true)}
const isLive=()=>player.playing||player.busy||ctrl.external
function stop(){
 panelCues.dropFollow()
 stopTransport()
}
function stopTransport(){
 cancelSet(false)
 endSetup()
 if(ctrl.external)notify('External sync stopped. Stop the DAW separately.')
 ctrl.external=false;ctrl.resetTime();player.stop();transport()
}
function play(i=playingScene){
 if(handoff)return
 if(untitled){notify('Open a project or choose a performance on Home.');return}
 if(ctrl.external){notify('Live MIDI is active. Switch to Internal in Perform.');return}
 if(player.busy)return
 if(player.playing)player.select(i)
 else{playingScene=i;player.setAudible(!patternsOnly);player.play(p.sound,i)}
 transport()
}
let writeQueue=Promise.resolve()
function persist(explicit=false){
 if(untitled)return Promise.resolve()
 clearTimeout(saveTimer)
 localId||=id()
 const key=localId,v=rev,data=copy(p)
 data.sound.knobs=ctrl.k.slice()
 statusText='Saving…';transport()
 const task=async()=>{
  try{
   const snap=await encode(data)
   await local.store(key,snap,explicit)
   if(key===localId&&v===rev){
    dirty=false;failedRevision=-1;statusText=explicit?'Saved ✓':'Draft ✓';transport()
    if(current==='home')recent()
   }
   if(explicit&&key===localId&&v===rev)notify('Checkpoint saved in this browser.')
  }catch(e){
   if(key!==localId||v!==rev)return
   dirty=true;failedRevision=v;statusText='Export now';transport()
   notify('Browser storage failed. Choose Export now to keep a file. '+msg(e))
  }
 }
 return writeQueue=writeQueue.then(task,task)
}
function changed(restart=false,forceStep=false){
 untitled=false
 if(restart){stop();playingScene=Math.min(playingScene,p.sound.scenes.length-1)}
 p.bindings=p.bindings.filter(b=>!b.target.startsWith('track:')||p.sound.tracks.some(t=>'track:'+t.id===b.target))
 const t=performance.now()
 if(forceStep||t-lastEdit>340){past.push(snapshot);if(past.length>40)past.shift()}
 snapshot=copy(p);lastEdit=t;future=[];rev++;dirty=true;statusText='Save •'
 clearTimeout(saveTimer);saveTimer=window.setTimeout(()=>persist(),1550);transport()
}
function historyStep(back:boolean){
 const from=back?past:future,to=back?future:past
 if(!from.length){notify(back?'Nothing to undo.':'Nothing to redo.');return}
 to.push(copy(p));stop();p=from.pop();snapshot=copy(p);resetEdits();playingScene=0;graphStaged=false
 rev++;statusText='Save •';dirty=true;lastEdit=-Infinity;clearTimeout(saveTimer);saveTimer=window.setTimeout(()=>persist(),1000)
 go(current);refreshScreen()
}
function importBlocked(){
 if(locked)return 'Unlock Perform before opening a project.'
 if(handoff||job||settingUp)return 'Finish the current operation before opening a project.'
 return ''
}
async function replaceProject(raw:any,key='',text='Save',target='perform',fromSet=false,exampleName=''){
 if(!fromSet&&(locked||handoff))throw Error('Finish the set change and unlock Perform before opening a project.')
 const candidate=cleanProject(raw)
 if(dirty){await persist();if(dirty)throw Error('Choose Export now and confirm you have the file before opening another project.')}
 if(!fromSet&&(locked||handoff))throw Error('The performance is in use. Try again after unlocking it.')
 if(fromSet)stopTransport()
 else stop()
 resetAssetCache();clearTimeout(saveTimer);past=[];future=[];snapshot=copy(candidate)
 p=candidate;ctrl.reset(p);playingScene=0;dirty=false;untitled=false;localId=key;rev++;lastEdit=-Infinity;statusText=text
 setAddress(exampleName)
 refreshScreen()
 graphStaged=false
 go(target,false,fromSet)
}
function apply(partial:any){
 const next={...p,...partial}
 if(partial.sound&&!partial.bindings)next.bindings=p.bindings.filter(b=>!b.target.startsWith('track:')||partial.sound.tracks.some(t=>'track:'+t.id===b.target))
 if(partial.visual&&partial.visual.glsl!==p.visual.glsl){
  next.gallery=[p.visual,...(partial.gallery??p.gallery).filter(v=>v.glsl!==p.visual.glsl&&v.glsl!==partial.visual.glsl)].slice(0,40)
  next.cover=undefined
 }
 const result=cleanProject(next)
 stop();p=result;resetEdits();playingScene=0;changed(false,true)
 const before=current
 queueMicrotask(()=>{if(current===before)go(current==='ai'?'perform':current);refreshScreen()});return true
}
function transport(){
 $('project').textContent=(untitled?'Project':p.name)+' ▾';$('save').textContent=statusText;$('save').disabled=untitled
 $('save').title=dirty&&failedRevision===rev?'Download a backup file':'Save checkpoint · Ctrl+S'
 $('share').disabled=untitled
 const silent=!untitled&&(patternsOnly||!hasScore(p.sound))
 $('play').textContent=player.busy?'Loading…':player.playing?(silent?'Visuals running':'Playing'):ctrl.external?'Live MIDI':silent?'▶ Run visuals':'▶ Play'
 $('play').disabled=untitled||isLive();$('stop').disabled=!isLive()
 $('now').textContent=untitled?'No set loaded':p.sound.scenes[ctrl.external?ctrl.extIdx:playingScene]?.name||p.name
 $('now').disabled=untitled
 $('mono').textContent=p.sound.mix.mono?'Mono':'Stereo'
 $('level').value=p.sound.mix.master;$('db').textContent=p.sound.mix.master+' dB'
 $('level').disabled=$('mono').disabled=untitled
 inputInfo()
 showStatus()
 $('clock').textContent=untitled?'':silent?'Visuals only':p.sound.bpm+' BPM'
 document.title=(untitled?'':p.name+' · ')+'Patternflow Ensemble'
}
$('play').onclick=()=>play();$('stop').onclick=stop
$('save').onclick=()=>dirty&&failedRevision===rev?exportProject():persist(true)
function outputLevel(){
 player.apply()
 if(!handoff)return changed()
 const q=handoff.controls?.project
 if(q){matchOutput(q);handoff.player.apply()}
 transport()
}
$('level').oninput=()=>{p.sound.mix.master=+$('level').value;outputLevel()}
$('mono').onclick=()=>{p.sound.mix.mono=!p.sound.mix.mono;outputLevel()}
let graphStaged=false,capturePending=false
rig.onload=()=>{
 const pair=new MessageChannel();port=pair.port1;ready=true
 port.onmessage=({data:m})=>{
  if(m.type==='status'){
   ctrl.report(m);output.report(m,performance.now());panelCues.report(m,performance.now())
   followScreen();advanceSetup();deviceInfo()
  }
  if(m.type==='set-catalog'||m.type==='set-recall'){panelCues.receive(m,performance.now());panelStatus()}
  if(m.type==='catalog-invalidated'){panelCues.invalidate(m.uid);panelStatus()}
  if(m.type==='show-usb')usbResult(m)
  if(m.type==='request-screen'&&!rig.hidden&&typeof m.uid==='string')screenAction(m.uid)
  if(m.type==='stop')stop()
  if(m.type==='cc')ctrl.midi(m.ch,m.cc,m.v)
  if(m.type==='page'&&!rig.hidden&&rigPages.has(m.page)&&current!==m.page)go(m.page,true)
  if(m.type==='error')notify(m.message)
  if(m.type==='staged')notify('Ready for review · '+m.what)
  if(m.type==='graph'&&graphStaged&&!untitled){
    attempt(()=>{const g=graphData(m.graph);if(JSON.stringify(g)!==JSON.stringify(p.graph)){p.graph=g;changed()}})
  }
  if(m.type==='capture'&&capturePending){
    capturePending=false
    attempt(()=>{
     const files=new Map(p.files.map(f=>[f.name,f]));for(const f of m.files||[])files.set(f.name,f)
     const candidate=cleanProject({...p,graph:m.graph||p.graph,files:[...files.values()],layout:m.layout,scenes:m.scenes})
     modal('Capture panel setup',note('Copy the current hub graph, device layout, scenes and available pattern files into this project. Hardware settings stay on your computer.'),
       note((m.layout?.panels?.length||0)+' roles · '+(m.scenes?.length||0)+' scenes · '+candidate.files.length+' files'),
       button('Capture in project',()=>{close();p=candidate;ctrl.project=p;changed(false,true);go(current)},'mint'))
    })
  }
 }
 rig.contentWindow.postMessage({type:'pf-connect'},'*',[pair.port2])
 if(!rig.hidden)send({type:'page',page:current})
}
function deviceInfo(){
 panelStatus()
 const s=ctrl.state,live=s.panels.filter(x=>x.on&&!x.screen)
 const screens=s.panels.filter(x=>x.on&&x.screen).length
 const title=!s.connected?'Offline':(s.mode==='demo'?'Demo':s.mode==='usb'?'USB':'Wi-Fi')+' · '+live.length+(live.length===1?' panel':' panels')+(screens?' + '+screens+(screens===1?' screen':' screens'):'')
 const {label,available,online}=output.view(s),display=$('display')
 display.textContent=label;display.setAttribute('aria-label',label)
 display.dataset.live=String(online);display.dataset.reconnect=String(!!available&&!output.requested)
 if($('external'))$('external').textContent=output.requested?'Screen options':available?label:'Screen ↗'
 $('status').textContent=title;$('status').dataset.live=String(s.connected&&s.mode!=='demo')
 inputInfo()
 showStatus()
 if($('devtitle')){
  const demo=s.mode==='demo'
  $('devtitle').textContent=!s.connected?'Offline':demo?'Demo':s.mode==='usb'?'USB':'Wi-Fi'
  $('devtitle').dataset.live=String(s.connected&&!demo)
  $('devnote').textContent=!s.connected?'No hub connected':live.length+(demo?' simulated':'')+(live.length===1?' panel':' panels')+(screens?' · '+screens+(screens===1?' screen':' screens'):'')
  $('openPanels').textContent=demo||!s.connected?'Connect a hub':'Manage panels'
 }
}
function inputInfo(){
 const panel=ctrl.panel,waiting=ctrl.waiting
 const pick=ctrl.hardware&&ctrl.state.connected&&ctrl.state.panels.some(p=>!p.screen&&p.on)
 const text=panel?'Input · #'+panel.id:waiting!=null?'Waiting · #'+waiting:pick&&ctrl.policy==='auto'?'Choose input':'Local only'
 for(const b of [$('route'),$('performInput')]){
  if(!b)continue
  const caption=b.id==='performInput'&&panel?'Panel #'+panel.id+' · Live':text
  if(b.textContent!==caption)b.textContent=caption
  b.dataset.source=panel?'live':waiting!=null||pick?'waiting':'local'
  b.title=panel?(panel.n||panel.pn||'Panel')+' · '+(ctrl.selected?'Two-way':'Input only')+(ctrl.state.k4?' · K4 selects patterns':'')
   :waiting!=null?'The same panel will resume automatically. Click to choose another input.':'Choose a panel for sound and visuals'
 }
}
function inputDialog(){
 const s=ctrl.state,panels=s.panels.filter(x=>s.connected&&!x.screen&&x.on)
 const line=el('div','stack'),route=ctrl.panel
 const done=()=>{deviceInfo();close()}
 const back=el('input');back.type='checkbox';back.checked=!!ctrl.selected
 const toggle=el('label','row');toggle.append(back,'Also send Perform changes to the selected panel')
 const warning=note('A panel controls sound and visuals. '+(s.k4?'K4 selects patterns on the hub. The fourth macro stays local.':'All four knobs follow the input.'))
 if(ctrl.hardware)line.append(button('Auto · one physical panel',()=>{ctrl.auto();done()},ctrl.policy==='auto'?'mint':''))
 for(const q of panels)line.append(button('#'+pad(q.id)+'  '+(q.n||'Panel')+'   ·   '+(q.pn||'Ready'),()=>{
   if(ctrl.state.session!==s.session||ctrl.state.mode!==s.mode||!ctrl.bind(q.uid,back.checked)){inputDialog();notify('The panel changed. Choose an available input.');return}
   done()
 },ctrl.policy==='panel'&&route?.uid===q.uid?'mint':''))
 line.append(button('Local only',()=>{ctrl.bind('');done()},ctrl.policy==='local'?'mint':''))
 modal('Perform input',warning,line,...(panels.length?[toggle]:[]),
 note('Auto and reconnected inputs receive only. To send changes back, check the box and choose a numbered panel. The input choice stays in this tab.'),
 button('Open Panels',()=>{close();go('panels')}))
}
$('route').onclick=inputDialog

async function openBytes(bytes:Uint8Array){
 const raw=await decode(unpack(bytes));await replaceProject(raw)
}
function example(name:string,fromSet=false,sendPattern=false){
 if(player.playing&&!ctrl.external){
  if(current!=='perform')go('perform')
  return switchSet(performances.findIndex(item=>item.name===name),sendPattern)
 }
 return busy('Opening '+name+'…',async()=>{
  const next=await bundledSet(name,loadURL)
  if(fromSet)matchOutput(next)
  await replaceProject(next,'','Save','perform',fromSet,name)
  if(sendPattern)syncCurrent()
 })
}
async function loadURL(url:URL){
 const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(90000)})
 assert(r.ok&&+r.headers.get('Content-Length')<=MAX,'Could not read this project. Download the file and use Open.')
 const reader=r.body.getReader(),parts=[]
 let length=0
 while(true){const {done,value}=await reader.read();if(done)break
  length+=value.length;if(length>MAX){reader.cancel();throw Error('Project is too large.')}parts.push(value)}
 const out=new Uint8Array(length);let off=0;for(const v of parts){out.set(v,off);off+=v.length}return out
}
function urlFor(text:string){
 const u=new URL(text)
 assert(u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&!/^(?:localhost|[\d.]+|\[.*\])$|\.(?:local|localhost)$/i.test(u.hostname),'Use a public HTTPS download URL without query parameters.')
 return u
}
function share(){
 const url=field('Public .pfensemble file URL',''),out=field('Open link','')
 out.readOnly=true;out.hidden=true
 const link=button('Create open link',async()=>{
  let asset:URL
  try{asset=urlFor(url.value)}catch{out.hidden=false;out.value='Enter a direct public HTTPS file address.';return}
  const app=new URL('./',location.href)
  app.hash='open='+encodeURIComponent(asset.href);out.hidden=false;out.value=app.href;out.select()
  try{await navigator.clipboard.writeText(app.href)}catch{out.focus();out.select()}
 })
 const hosted=location.protocol==='https:'&&!['localhost','127.0.0.1'].includes(location.hostname)
 const original=performances.find(item=>item.name===sourceSet)
 const exampleLink=original?new URL(original.hash,hosted?new URL('./',location.href):'https://engmung.github.io/patternflow-exhibition-2026/'):null
 modal('Share '+p.name,note('The portable file includes sound, visuals, mappings and attached panel assets. Your device assignments stay here.'),
  button('Export .pfensemble ↓',exportProject,'mint'),...(exampleLink?[button('Copy original example link',async()=>{try{await navigator.clipboard.writeText(exampleLink.href);close();notify('Example link copied. Your edits are only in the exported file.')}catch{out.hidden=false;out.value=exampleLink.href;body.append(out);out.select()}})]:[]),el('hr'),...(hosted?[el('h3','','Link to your hosted file'),
  note('Upload the file to a public HTTPS host that allows cross-origin downloads, then paste the direct address here. No upload is made by Ensemble.'),url,link,out]:
  [el('h3','','Portable edition'),note('Send the exported file. In Ensemble, choose Open file or drop the file on Home. Open the web edition to install the app or create a link.')]))
}
$('share').onclick=share
function exportProject(){
 close();return busy('Collecting project files…',async()=>{
  const version=rev,data=copy(p);data.sound.knobs=ctrl.k.slice()
  const bytes=pack(await encode(cleanProject(data)))
  const filename=data.name+'.pfensemble'
  download(filename,bytes)
  if(version===rev&&dirty&&failedRevision===version){
   // A browser download request is not proof that the file reached disk.
   modal('Check your download',note('Browser storage failed. Check that '+filename+' is in your downloads before switching projects.'),
    row(button('Keep editing',close),button('I have the file',()=>{
     close()
     if(rev!==version)return notify('The project changed. Export the latest version.')
     if(failedRevision!==version)return
     dirty=false;failedRevision=-1;statusText='Save';transport()
     notify('You can now open another project. Your backup is in the downloaded file.')
    },'mint')))
  }else notify('Download requested · '+filename+' · '+(bytes.length/1048576).toFixed(1)+' MB')
 })
}
async function openFiles(files:File[]){
 if(!files.length)return
 const blocked=importBlocked()
 if(blocked)return notify(blocked)
 close()
 await busy('Reading files…',async()=>{
  assert(files.reduce((t,f)=>t+f.size,0)<=MAX,'Selected files exceed 320 MiB.')
  const f=files[0],ext=f.name.split('.').pop().toLowerCase()
  if(files.length===1&&ext==='pfensemble')return openBytes(new Uint8Array(await f.arrayBuffer()))
  if(files.length===1&&ext==='pfsound'){const sound=await W.PFLibrary.importPack(f);apply({name:sound.name,sound,bindings:defaultBindings()});go('sound');return}
  if(files.length===1&&ext==='glsl'){
   const glsl=await f.text();apply({visual:{name:f.name.slice(0,-5),glsl,kind:glsl.includes('mainState')?'panel':'shader',labels:W.PFStage.rangesOf({glsl}).map(r=>r.name)}});go('visual');return
  }
  if(files.length===1&&ext==='json'){
   const data=JSON.parse(await f.text())
   if(Array.isArray(data.nodes)&&Array.isArray(data.links)){apply({graph:graphData(data)});graphStaged=false;go('nodes');return}
   if(data.patternflowScreenDeck&&Array.isArray(data.slots)){
    const visuals=data.slots.flatMap(s=>{
     const x=s?.pic;if(!x?.glsl&&!x?.frag)return []
     try{return [validateVisual({kind:x.glsl?'panel':'shader',glsl:x.glsl||x.frag,name:x.name||s.label||'Picture',labels:x.labels||['K1','K2','K3','K4']})]}catch{return []}
    })
    assert(visuals.length,'No compatible GLSL pictures. Script-based pictures stay in the original console.')
    apply({visual:visuals[0],gallery:visuals});go('visual');notify(visuals.length+' GLSL pictures imported. Scripts were skipped.');return
   }
  }
  const map=new Map(p.files.map(f=>[f.name,f]))
  for(const file of files){
   assert(safeAsset(file.name),'Choose a project, compatible pattern, sound pack, show, Nodes JSON or GLSL file.')
   map.set(file.name,{name:file.name,bytes:new Uint8Array(await file.arrayBuffer())})
  }
  apply({files:[...map.values()]});go('assets')
 })
}
function chooseFiles(){close();$('pick').click()}
$('pick').onchange=()=>{openFiles(Array.from($('pick').files));$('pick').value=''}
window.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()})
window.addEventListener('drop',e=>{
 if(e.defaultPrevented||!e.dataTransfer.files.length||current==='sound'&&e.target instanceof HTMLElement&&e.target.closest('.snd'))return
 e.preventDefault();openFiles(Array.from(e.dataTransfer.files))
})
function details(duplicate=false){
 const name=field('Name',p.name+(duplicate?' · Remix':'')),author=field('Creator',duplicate?'':p.author),desc=field('Description',p.description),license=field('License',p.license)
 modal(duplicate?'Remix a copy':'Project details',label('Name',name),label('Creator',author),label('Description',desc),label('License',license),note(p.source||'The project file includes attribution.'),
 button(duplicate?'Save as new project':'Update',async()=>{
  const data=cleanProject({...p,name:name.value,author:author.value,license:license.value,description:desc.value,source:duplicate?[p.name,p.author,p.license,p.source].filter(Boolean).join(' · '):p.source})
  if(duplicate){await replaceProject(data,'','Save',current);await persist(true)}
  else{Object.assign(p,{name:data.name,description:data.description,license:data.license,author:data.author});changed(false,true);go(current)}
  close()
 },'mint'))
}
function newDoc(){
 const name=field('Project name','Untitled')
 modal('New project',label('Project name',name),note('Includes a visual and four empty tracks.'),
 button('Create project',async()=>{const doc=blank();doc.name=name.value||'Untitled';await replaceProject(doc,'','Save','visual');close();changed()},'mint'))
 name.select()
}
async function versions(){
 const r=(await local.list()).find(x=>x.id===localId)
 const list=el('div','stack')
 r?.history.forEach((h,i)=>list.append(button(h.head.name+'  ·  '+new Date(h.time).toLocaleString(),async()=>{
  const {project}=await local.restore(localId,i);await replaceProject(project,'','Save');close();notify('Opened a copy. The original is unchanged.')
 })))
 modal('Checkpoints',note('Save keeps the latest ten checkpoints. Restoring opens an independent copy.'),list.childElementCount?list:note('Save a checkpoint first.'))
}
function projectMenu(){
 const box=el('div','commands')
 const cmds:any[]=[['New project',newDoc],['Open…',chooseFiles],['Project details',()=>details()],['Save checkpoint',()=>{close();persist(true)}],['Remix / Save as…',()=>details(true)],['Checkpoints',versions],['Undo',()=>{close();historyStep(true)}],['Redo',()=>{close();historyStep(false)}],['Export project',exportProject],['Share',share]]
 cmds.forEach(([text,fn],i)=>{const b=button(text,fn);b.disabled=untitled&&i>1||i===6&&!past.length||i===7&&!future.length;box.append(b)})
 modal(untitled?'Project':p.name,box,note('Ctrl+S saves here. Ctrl+Shift+S exports a portable file. Ctrl+O opens a file. X stops playback.'))
}
$('project').onclick=projectMenu
async function recent(){
 const list=$('recents');if(!list)return
 try{
  const items=await local.list()
  if(!items.length){list.replaceChildren(note('No projects saved in this browser.'));return}
  list.replaceChildren(...items.map(r=>{
   const b=button(r.name,()=>{
    if(r.id===localId)return go('perform')
    return busy('Opening project…',async()=>{
     const x=await local.restore(r.id)
     await replaceProject(x.project,r.id,x.record.dirty?'Draft ✓':'Saved ✓')
    })
   },'recent')
   b.append(el('small','',new Date(r.time).toLocaleString()+(r.dirty?' · Recovery draft':'')))
   const remove=button('×',()=>modal('Remove local copy?',note(r.name+' and its local checkpoints will be removed. Exported files are unaffected.'),
    button('Remove from this browser',async()=>{await local.remove(r.id);if(r.id===localId){localId='';statusText='Save';transport()}close();recent()},'danger')),'quiet')
   remove.setAttribute('aria-label','Remove '+r.name+' from this browser')
   return row(b,remove)
  }))
 }catch{list.replaceChildren(note('Browser storage unavailable. Open and export files to keep your work.'))}
}
function home(){
 page.innerHTML=`<div class="home">
 <div class="homeline"><h1>Live sets</h1>
 <div class="row" id="starts"></div></div>
 <div class="homegrid">
 <div class="gallery" id="performances" role="group" aria-label="Open a live set"></div>
 <aside class="shelf">
 <section class="hub">
 <div class="sectionhead"><h2>Panels</h2><span id="devtitle">Starting…</span></div>
 <p id="devnote"></p>
 <button class="shelf-link" id="openPanels" data-page="panels">Connect a hub</button>
 <button class="shelf-link" data-page="midi">MIDI monitor</button>
 </section>
 <section><div class="sectionhead"><h2>Projects</h2></div>
 <div id="recents"></div>
 <button class="shelf-link" data-page="ai">Create with AI</button>
 </section>
 <a class="shelf-link guide" target="_blank" rel="noopener" href="./show-guide.html#en">Show setup guide</a>
 </aside></div></div>`
 $('starts').append(button('Open file',chooseFiles),button('New project',newDoc,'new-project'))
 if(!untitled)$('starts').prepend(button('Resume',()=>go('perform'),'resume'))
 performances.forEach(({name,art,genre,bpm,scenes,tracks,key})=>{
  const tile=button('',()=>example(name,false,true),'art '+art)
  const image=el('img'),cover=el('span','cover'),info=el('span','set-info')
  image.alt='';image.src='./art/'+art+'.webp'
  tile.setAttribute('aria-keyshortcuts',key)
  const shortcut=el('kbd','',key)
  shortcut.setAttribute('aria-hidden','true')
  cover.append(image,shortcut)
  info.append(el('strong','',name),el('small','',art==='origin'?'Visual only':genre+' · '+bpm+' BPM'))
  if(art!=='origin')tile.title=name+' · '+scenes+' scenes · '+tracks+' tracks'
  tile.append(cover,info)
  $('performances').append(tile)
 })
 deviceInfo();recent()
}

function targets():string[][]{
 const controls=performanceControls(p.sound.mix.profile)
 return [...p.visual.labels.map((name,i)=>['v'+(i+1),'Visual · '+name]),
 ...[1,2,3,4].map(i=>['a'+i,'Sound · '+(controls?.names[i-1]??'Macro '+i)]),...['room','echo','tone','drive'].map(n=>[n,'FX · '+n]),
 ...p.sound.tracks.map(t=>['track:'+t.id,'Gain · '+t.name])]
}
function learn(target:string,manual=false){
 const old=p.bindings.find(b=>b.target===target)
 const labelText=targets().find(x=>x[0]===target)?.[1]
 if(!labelText)return
 const k=el('div','row'),src=field('Knob or CC',old?.source||'k1')
 const min=field('Start',String(Math.round(100*(old?.min??0)))),max=field('End',String(Math.round(100*(old?.max??1)))),smooth=field('Smooth',String(old?.smooth??60))
 const message=note('Turn a panel knob, send a CC to the hub, or choose K1–K4. You can also enter cc:1:21.')
 let learned=''
 src.oninput=()=>{learned='';ctrl.learn=null}
 ctrl.learn=(source:string,uid='')=>{learned=uid;src.value=source;message.textContent='Detected '+source+'. Choose Connect to use it.';ctrl.learn=null}
 for(let i=1;i<=4;i++)k.append(button('K'+i,()=>{learned='';src.value='k'+i;ctrl.learn=null}))
 function connect(){
  const b={source:src.value.trim().toLowerCase(),target,min:+min.value/100,max:+max.value/100,smooth:+smooth.value,id:old?.id||id()}
  try{
   const bindings=cleanBindings([...p.bindings.filter(x=>x.target!==target),b],p.sound)
   if(learned&&learned!==ctrl.panel?.uid&&!ctrl.bind(learned,false))throw Error('The learned panel is offline. Try Learn again.')
   p.bindings=bindings
   changed(false,true);close();if(current==='links')go(current);notify('Connected '+b.source+' to '+labelText)
  }catch(e){message.textContent=msg(e)}
 }
 modal(labelText,message,k,label('Source',src),row(label('Start %',min),label('End %',max),label('Smooth ms',smooth)),
 row(button('Connect',connect,'mint'),button('Reverse',()=>{const x=min.value;min.value=max.value;max.value=x}),...(old?[button('Disconnect',()=>{p.bindings=p.bindings.filter(b=>b.target!==target);player.apply();changed(false,true);close();if(current==='links')go(current)})]:[])))
 if(manual)ctrl.learn=null
}
function mappings(){
 const wrap=el('div','mapping')
 const opts=targets(),dest=select('Destination',opts,opts[0][0])
 wrap.append(el('h1','','Connections'),note('Map knobs and MIDI to this project. For routes between devices, open Hub graph.'),
 row(dest,button('Learn',()=>learn(dest.value),'mint'),button('Restore four macros',()=>{p.bindings=defaultBindings();player.apply();changed(false,true);go('links')})))
 const group=el('div','maprows'),live=[]
 for(const b of p.bindings){
  const input=el('strong','',b.source.toUpperCase().replaceAll(':',' · ')),value=el('meter')
  const r=el('div','wire')
  r.append(input,value,el('span','mono',Math.round(b.min*100)+' → '+Math.round(b.max*100)+'%  ·  '+b.smooth+' ms'),
  el('strong','',opts.find(x=>x[0]===b.target)?.[1]),button('Edit',()=>learn(b.target,true)),button('Learn',()=>learn(b.target)))
  live.push([value,b]);group.append(r)
 }
 wrap.append(group);page.append(wrap)
 update=()=>{for(const [meter,b] of live)meter.value=ctrl.smooth.get(b.target)??0}
}
function assets(){
 const wrap=el('div','mapping')
 wrap.append(el('h1','','Project assets'),note('Attach .pfm and .json pairs, .pfs shows, a GLSL deck or a sound pack. Review files before sending them to any panel.'),
  row(button('Add files',chooseFiles,'mint'),button('Export sound pack',()=>W.PFLibrary.exportPack(p.sound)),button('Capture hub setup',capture)))
 const items=el('div','stack card')
 items.append(el('h2','','Panel files'))
 const stage=(files:any[])=>{panelCues.invalidate();send({type:'assets',files});go('patterns')}
 if(!p.files.length)items.append(note('No panel files attached.'))
 for(const f of p.files){
  const a=el('span','spacer',f.name)
  items.append(row(a,note((f.bytes.length/1024).toFixed(1)+' KB'),button('Download',()=>download(f.name,f.bytes)),
   button('Detach',()=>{p.files=p.files.filter(x=>x!==f);changed(false,true);go(current)})))
 }
 if(p.files.length){
  const actions=row()
  for(const [slug,title] of [['noel_portrait','tree · Right'],['noel_flip','tree · Left'],['saturn_eclipse','Saturn in Patterns →'],['neon_shift','Neon Shift in Patterns →']]){
   const pair=p.files.filter(f=>f.name===slug+'.pfm'||f.name===slug+'.json')
   if(pair.length===2)actions.append(button('Review '+title,()=>stage(pair),actions.childElementCount?'':'mint'))
  }
  if(!actions.childElementCount||p.files.length>2)actions.append(button('Review all in Patterns →',()=>stage(p.files)))
  items.append(actions)
 }
 wrap.append(items)
 const layout=el('div','card stack')
 layout.append(el('h2','','Hardware snapshot'),note((p.layout?.panels?.length||0)+' roles · '+p.scenes.length+' scenes · '+p.graph.nodes.length+' hub nodes'))
 if(p.layout)layout.append(button('Review role assignments',stageRig))
 layout.append(button('Review hub graph',()=>{graphStaged=false;go('nodes')}));wrap.append(layout)
 if(p.gallery?.length){
  const g=el('div','card stack');g.append(el('h2','','Visuals'))
  for(const v of p.gallery)g.append(button(v.name,()=>{apply({visual:v});go('visual')}))
  wrap.append(g)
 }
 page.append(wrap)
}
function capture(){
 if(!ready)return notify('Waiting for the console.')
 capturePending=true;send({type:'capture'})
}
function stageRig(){if(!p.layout)return;go('panels');send({type:'stage',layout:p.layout,scenes:p.scenes})}
function stopScreen(){
 panelCues.dropFollow()
 endSetup()
 output.stop();screen?.destroy();screen=null
 const old=win;win=null
 if(old&&!old.closed)old.close()
 deviceInfo()
}
function refreshScreen(){
 if(!win||win.closed)return
 screen?.destroy();screen=null
 try{
  screen=new Dissolve(win.document.body,p.visual)
  if(handoff?.window)preparePicture(screen,handoff.controls,true)
 }catch(e){stopScreen();notify(msg(e))}
}
function openScreen(){
 if(win&&!win.closed){win.focus();return !!screen}
 if(win)stopScreen()
 win=window.open('','_blank','popup,width=1280,height=720')
 if(!win)return null
 const d=win.document;d.title='Ensemble · Screen';d.documentElement.style.background='black'
 d.body.style.cssText='margin:0;background:black;color:white;width:100vw;height:100vh;overflow:hidden;cursor:none'
 const badge=d.createElement('div')
 badge.style.cssText='position:fixed;inset:0;z-index:5;place-items:center;background:#000b;font:bold 32vh system-ui;display:none'
 d.body.append(badge)
 win.addEventListener('keydown',e=>{
  if(e.repeat)return
  if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&setKey(e.key))return
  if(handoff&&['v','t'].includes(e.key.toLowerCase()))return
  switch(e.key.toLowerCase()){
   case 'f':if(d.fullscreenElement)d.exitFullscreen();else d.documentElement.requestFullscreen();break
   case 'v':if(p.voyage.length)ctrl.cue();break
   case 't':toggleLink();break
   case 'x':stop()
  }
 })
 const thisWindow=win
 win.addEventListener('pagehide',()=>{if(win===thisWindow)stopScreen()},{once:true})
 refreshScreen()
 const render=()=>{
  if(!win||win.closed||thisWindow!==win)return
  const now=performance.now()
  if(document.hidden){
   followScreen()
   ctrl.tick(now)
   if(handoff?.controls)followKnobs(handoff.controls,now)
   finishSet()
  }
  try{
   const state=output.display
   const opacity=String(state?.asleep?0:(state?.bright??255)/255)
   if(d.body.style.opacity!==opacity)d.body.style.opacity=opacity
   const mark=state?.mark?'#'+state.id:''
   if(badge.textContent!==mark){badge.textContent=mark;badge.style.display=mark?'grid':'none'}
   drawSet(screen,now,true)
   output.rendered(now)
  }catch(e){stopScreen();notify(msg(e));return}
  win.requestAnimationFrame(render)
 }
 render()
 return !!screen
}
setInterval(()=>{
 if(win?.closed)stopScreen()
 else if(win&&screen&&output.requested){
  try{if(win.document.hidden)output.heartbeat(performance.now())}catch{output.stop()}
 }
},500)
function launchScreen(uid?:string){
 const state=ctrl.state
 if(uid!==undefined && (!state.connected || output.requested ||
    uid && !output.view(state).saved.some(p=>p.uid===uid))){
  close();notify('The hub changed. Check Panels and select an available screen.');return
 }
 close()
 const opened=openScreen()
 if(!opened){
  if(opened===null)modal('Open audience screen',note('Allow pop-ups for Ensemble, then open the screen from here.'),button('Open screen ↗',()=>launchScreen(uid),'mint'))
  return
 }
 if(uid!==undefined)output.join(uid,state,performance.now())
 deviceInfo()
 notify('Screen open · F full screen · 1 / 2 / 3 sets · 0 Origin · X stop')
}
function screenAction(uid?:string,fromPerform=false){
 const state=ctrl.state,{available,saved}=output.view(state)
 const open=win&&!win.closed
 if(!output.requested){
  if(uid || available)return launchScreen(uid||available.uid)
  if(fromPerform&&!open&&!saved.length&&(state.mode==='demo'||!state.connected))return launchScreen()
 }
 const items=[note('Move the audience window to the display and press F for full screen. Closing it keeps its place and connections on the hub.')]
 if(output.requested){
  items.push(note('The screen follows the performance by default. Select hub controls to drive just this display from Nodes or the Map.'))
  items.push(label('Visual controls',select('Visual controls',[['show','Follow performance'],['hub','Use screen knobs from hub']],output.separate?'hub':'show',v=>output.separate=v==='hub')))
  items.push(button('Disconnect and keep window open',()=>{output.stop();deviceInfo();close()}))
 }else if(state.connected){
  items.push(note(state.mode==='demo'?'Demo hub only. Connect USB or Wi-Fi in Panels to join a real rig.':'Reuse a saved screen to keep its number, position and connections.'))
  for(const target of saved)items.push(button('Connect screen #'+target.id+' ↗',()=>launchScreen(target.uid),'mint'))
  if(!saved.length){
   if(state.panels.some(x=>x.screen&&x.on))items.push(note('Online screens are in use. If you just closed one, wait a few seconds for it to become available.'))
   items.push(button(state.mode==='demo'?'Add demo screen ↗':'Add new screen to hub ↗',()=>launchScreen(''),'mint'))
  }
 }else items.push(note('Connect a hub in Panels to register this window as a screen.'))
 if(open)items.push(row(button('Focus window ↗',()=>{close();win?.focus()}),button('Close screen',()=>{close();stopScreen()})))
 else items.push(button('Open standalone window ↗',()=>launchScreen()))
 modal('Audience screen',...items)
}
$('display').onclick=()=>screenAction()
let run=0,settingUp=false,setupNote='',attemptedScreen=false,setupTimer=0,setupSession:number
function showStatus(){
 const b=$('startShow'),hint=$('showHint')
 if(!b)return
 const live=liveStatus(ctrl.state,ctrl.panel,output,player.playing||ctrl.external)
 const running=player.playing||ctrl.external
 const previewButton=$('previewPlay')
 const label=patternsOnly||!hasScore(p.sound)?'Run visuals':'Play'
 previewButton.hidden=running||settingUp
 previewButton.disabled=player.busy||locked||!!handoff
 if(previewButton.textContent!==label)previewButton.textContent=label
 const title=settingUp?'Connecting…':live?'●  '+live+'  ↗':running?'Connect show ↗':'Start show'
 if(b.textContent!==title)b.textContent=title
 b.disabled=settingUp||!ready||locked
 b.className=live?'outline':'mint'
 const tip=settingUp?setupNote:live?output.display.asleep?'Screen asleep. Wake it in Panels → Map.':
   'Press F in the audience window for full screen.':
   setupNote||(ctrl.waiting!=null?'Waiting for panel #'+ctrl.waiting+'. It will resume automatically.':
   running?win&&!win.closed?'Press F in the audience window for full screen.':'Use Screen to open a separate audience window.':
   (label==='Play'?'Play on this computer. ':'Run visuals without sound. ')+'Start show connects the USB hub and screen.')
 if(hint.textContent!==tip)hint.textContent=tip
}
function endSetup(note=''){
 run++;settingUp=false;clearTimeout(setupTimer);setupNote=note;showStatus()
}
function setupHelp(text:string){
 endSetup(text);window.focus();notify(text)
}
function startShow(choose=false){
 if(settingUp||locked)return
 if(liveStatus(ctrl.state,ctrl.panel,output,player.playing||ctrl.external)){
  win?.focus();return
 }
 // Open the popup and unlock Web Audio during the click, before serial I/O.
 if(!win||win.closed||!screen){
  const opened=openScreen()
  if(!opened){
   if(opened===null)modal('Allow the screen window',note('Allow pop-ups for Ensemble in the address bar, then try again.'),button('Start show',()=>{close();startShow()},'mint'))
   return
  }
 }
 if(!isLive())play()
 const request=++run
 settingUp=true;attemptedScreen=false;setupSession=undefined
 setupNote='Looking for your hub…';showStatus()
 setupTimer=window.setTimeout(()=>{
  if(run!==request)return
  const step=nextStep(ctrl.state,!!ctrl.panel,output)
  setupHelp(step==='occupied'?'The screen is in use. Close its previous window, then try again.':
   step==='wait'?'Turn on your panel, then choose Connect show.':
   step==='joining'?'The screen did not answer. Try Connect show again.':
   'No hub response. Check the cable or network, then reconnect in Panels → USB or Wi-Fi.')
 },choose?60000:12000)
 if(!ctrl.hardware||!ctrl.state.connected)send({type:'show-usb',request,choose})
 else advanceSetup()
}
function usbResult(m:any){
 if(!settingUp||m.request!==run)return
 if(m.result==='connected'||m.result==='busy'){advanceSetup();return}
 endSetup('Running locally. Connect a hub when ready.')
 window.focus()
 const {pick,text}=usbHelp(m.result)
 modal('Connect your hub',note(text),
  ...(pick?[button('Choose USB hub',()=>{close();startShow(true)},'mint')]:[]),
  row(button('Open Panels',()=>{close();go('panels')},pick?'':'mint'),button('Keep playing locally',close)))
}
function advanceSetup(){
 if(!settingUp)return
 const s=ctrl.state
 if(setupSession!==undefined&&(!s.connected||s.session!==setupSession))return setupHelp('The hub changed. Choose Connect show to try again.')
 const step=nextStep(s,!!ctrl.panel,output)
 if(step==='usb')return
 setupSession=s.session
 if(step==='input'||step==='choose'){
  endSetup();window.focus()
  const screens=step==='choose',choices=el('div','stack')
  const list=screens?output.view(s).saved:s.panels.filter(q=>q.on&&!q.screen)
  for(const q of list)choices.append(button((screens?'Screen #':'Panel #')+q.id+'   '+(q.n||q.pn||''),()=>{
   close()
   if(s.session!==ctrl.state.session||s.mode!==ctrl.state.mode||!ctrl.state.connected||!win||win.closed)return setupHelp('The connection changed. Choose Connect show to try again.')
   const ok=screens?output.join(q.uid,ctrl.state,performance.now()):ctrl.bind(q.uid,false)
   if(!ok)return setupHelp('The device changed. Try again.')
   deviceInfo();startShow()
  }))
  modal(screens?'Choose the audience screen':'Which panel should control the show?',
   note(screens?'Reuse a saved screen to keep its position and links.':'Turn its knobs to control sound and visuals.'),choices)
  return
 }
 if(step==='ready'){
  endSetup();notify('Connected · Panel #'+ctrl.panel.id+' and Screen #'+output.display.id+' · Press F in the screen window for full screen')
  return
 }
 if(step==='add'||step==='reuse'){
  if(attemptedScreen)return setupHelp('The screen could not join. Check the hub and try again.')
  attemptedScreen=true
  const uid=step==='add'?'':output.view(s).available.uid
  if(!output.join(uid,s,performance.now()))return setupHelp('The screen is unavailable. Try again.')
 }
 setupNote=step==='wait'?'Waiting for your physical panel…':step==='scan'?'Finding panels and saved screens…':
  step==='occupied'?'Waiting for the previous screen to disconnect…':'Connecting the audience screen…'
 showStatus()
}
function toggleLink(){p.sceneLink=!p.sceneLink;ctrl.take();changed(false,true)}
function setAddress(name:string){
 const entry=performances.find(item=>item.name===name)
 sourceSet=entry?.name||''
 try{
  const url=new URL(location.href)
  url.hash=entry?.hash||''
  if(url.href!==location.href)history.replaceState(history.state,'',url.href)
 }catch{
  // Some file browsers disallow History writes even for fragment-only edits.
  // An empty fragment triggers no load in openLink.
  if(!entry&&location.protocol==='file:'&&location.hash)location.replace('#')
 }
}
function activeSet(){
 // An imported show file can still drive its installed pattern. Only the
 // built-in examples get a public URL or a "Copy original" shortcut.
 return performances.findIndex(item=>item.name===p.name&&item.bpm===p.sound.bpm)
}
function setID(){return performances[activeSet()]?.art||''}
function syncCurrent(){
 panelCues.dropFollow()
 if(setID())panelCues.recall(setID(),performance.now())
 panelStatus()
}
function panelStatus(){
 if(routing&&dialog.open&&routing.root.isConnected)routing.update()
 const b=$('panelSync')
 if(!b)return
 const armed=panelCues.rows().filter(r=>r.enabled)
 const label='Panel sync'+(armed.length?' · '+armed.length+(panelCues.linkScreen?' + PC':''):'')
 if(b.textContent!==label)b.textContent=label
 b.dataset.active=String(!!armed.length)
 b.title=armed.map(r=>'#'+r.id+' '+(r.status||'Linked')).join(' · ')||'Link preinstalled patterns to the set keys'
}
function followScreen(){
 if(!panelCues.following)return
 if(current!=='perform'||dialog.open||ctrl.external||settingUp||!panelCues.linkScreen){
  panelCues.dropFollow();return
 }
 const cue=handoff
 // Once the audio device is close to the scheduled downbeat, let that
 // dissolve complete. Until then the old deck can safely keep playing.
 const canReplace=cue&&(!cue.window||player.ctx.currentTime<cue.window.start-.15)
 const action=panelCues.nextFollow(performance.now(),setID(),cue?performances[cue.index].art:'',
  !!canReplace,job||player.busy)
 if(!action)return
 if(cue){
  // A newer turn takes priority over the outgoing PC midpoint command.
  // Never echo a panel-originated selection back through the hub.
  cue.sendPattern=false
  if(action==='replace')cancelSet()
  return
 }
 const i=performances.findIndex(item=>item.art===action)
 if(i>=0)attempt(()=>switchSet(i,false))
}
function stagePerformancePatterns(){
 if(locked)return notify('Unlock Perform to open Patterns.')
 close()
 return busy('Collecting the three panel patterns…',async()=>{
  const files=[]
  for(const set of performances){
   if(!set.module)continue
   const project=await bundledSet(set.name,loadURL)
   for(const ext of ['json','pfm']){
    const asset=project.files.find(file=>file.name===set.module+'.'+ext)
    assert(asset,'Missing '+set.name+' panel file.')
    files.push(asset)
   }
  }
  panelCues.invalidate();send({type:'assets',files});go('patterns')
 })
}
function panelDialog(){
 if(handoff)return
 routing=panelRouting(panelCues,{
  current:setID,state:()=>ctrl.state,send:syncCurrent,close:()=>{close();panelStatus()},
  stage:stagePerformancePatterns,connect:()=>{close();go('panels')},
  screen:()=>{close();screenAction()}
 })
 modal('Panel sync',routing.root)
}
function matchOutput(next:any){
 const {mono,master}=p.sound.mix
 Object.assign(next.sound.mix,{mono,master})
}
function setKey(key:string){
 const index=performances.findIndex(set=>set.key===key)
 if(current!=='perform'||index<0||dialog.open)return false
 attempt(()=>switchSet(index))
 return true
}
function fadePosition(){
 const w=handoff?.window
 return w?Math.max(0,Math.min(1,(player.ctx.currentTime-w.start)/(w.end-w.start))):0
}
function lockChanges(value:boolean){
 // Keep the fader, emergency stop and four live controls available on both decks.
 for(const sel of ['#top','#mode','#songs','#remix','#cues','#performBottom','#startShow','#panelSync']){
  const section=document.querySelector<HTMLElement>(sel)
  if(section)section.inert=value
 }
}
function cancelSet(restore=true){
 const cue=handoff
 if(!cue)return
 handoff=null;clearInterval(cue.timer)
 if(restore)player.restore()
 cue.player.stop();preview?.cancel();screen?.cancel();lockChanges(false)
 if(cue.sent)syncCurrent()
}
function preparePicture(view:Dissolve,c:Control,isScreen=false){
 view.prepare(c.project.visual,performance.now(),isScreen?output.knobs(c.visual):c.visual,c.pulses())
}
function drawSet(view:Dissolve,now:number,isScreen=false){
 const c=handoff?.controls
 const k=isScreen?output.knobs(ctrl.visual):ctrl.visual
 try{
  view.frame(now,k,ctrl.pulses(now),fadePosition(),c&&(isScreen?output.knobs(c.visual):c.visual),c?.pulses(now))
 }catch(e){
  if(!handoff)throw e
  cancelSet();notify('Switch cancelled. '+msg(e))
  view.frame(now,k,ctrl.pulses(now))
 }
}
function followKnobs(c:Control,now:number){
 c.k=ctrl.k.slice();c.cc=ctrl.cc;c.tick(now)
}
function finishSet(){
 const cue=handoff
 if(!cue?.window)return
 if(cue.sendPattern&&!cue.sent&&fadePosition()>=.5){
  cue.sent=panelCues.recall(performances[cue.index].art,performance.now())>0
  cue.sendPattern=false
 }
 if(player.ctx.currentTime<cue.window.end)return
 const previous=player
 clearInterval(cue.timer);handoff=null
 player=cue.player;followKnobs(cue.controls,performance.now())
 p=cue.controls.project;ctrl.adopt(cue.controls)
 playingScene=player.idx
 previous.stop()
 preview?.commit();screen?.commit()
 resetAssetCache();clearTimeout(saveTimer);past=[];future=[];snapshot=copy(p)
 dirty=false;untitled=false;localId='';rev++;lastEdit=-Infinity;statusText='Save';graphStaged=false
 lockChanges(false);setAddress(p.name)
 // Reuse the warmed operator canvas and the audience window's WebGL context.
 const surface=preview;preview=null
 go('perform',false,true,surface)
 followScreen()
}
async function switchSet(index:number,sendPattern=true){
 const target=performances[index]
 if(!target||handoff||job||settingUp)return
 if(ctrl.external)return notify('Choose Internal to switch sets. External audio stays in your DAW.')
 if(sendPattern)panelCues.dropFollow()
 if(index===activeSet()){if(sendPattern)syncCurrent();return}
 if(player.busy)return notify('Wait for playback to start.')
 if(!player.playing)return example(target.name,true,sendPattern)
 if(current!=='perform')return
 const cue:Handoff={index,player:deck(),sendPattern}
 handoff=cue;lockChanges(true)
 try{
  if(dirty){await persist();if(dirty)throw Error('Choose Export now and confirm you have the file before switching.')}
  if(cue!==handoff)return
  const next=await bundledSet(target.name,loadURL)
  if(cue!==handoff)return
  matchOutput(next)
  const c=cue.controls=new Control(cue.player,()=>{},notify)
  c.reset(next);followKnobs(c,performance.now())
  cue.player.ctx=player.ctx
  cue.player.setAudible(!patternsOnly)
  await cue.player.prime(next.sound,0,c.audio)
  if(cue!==handoff)return
  if(dirty)throw Error('The project changed. Try the switch again.')
  if(!preview&&!screen)throw Error('Open a working preview or screen first.')
  if(preview)preparePicture(preview,c)
  if(screen)preparePicture(screen,c,true)
  const windowTimes=player.crossfade(cue.player,fadeBars)
  cue.window=windowTimes;ctrl.take()
  // A hidden operator window can lose animation frames. The audio device
  // owns the schedule, so the next visible frame can immediately catch up.
  cue.timer=window.setInterval(finishSet,45)
 }catch(e){
  if(cue!==handoff)return
  cancelSet();notify('Current set kept playing. '+msg(e))
 }
}
function perform(retained?:Dissolve){
 page.innerHTML=`<div class="concert">
 <section class="stagecol">
 <div class="row stagehead"><h2 id="concertTitle"></h2><div class="spacer"></div><button id="panelSync">Panel sync</button><button id="lock">Lock</button><button id="external">Screen ↗</button></div>
 <div id="preview"></div><div class="row" id="cues"></div>
 <div id="dials"></div>
 </section>
 <aside class="card setlist">
 <div class="row"><h2 id="songTitle"></h2><div class="spacer"></div><button id="remix">Remix</button></div>
 <div id="sets"></div>
 <div class="launch"><div class="showActions"><button id="previewPlay" aria-describedby="showHint">Play</button><button class="mint" id="startShow" aria-describedby="showHint">Start show</button></div><p id="showHint" aria-live="polite"></p></div>
 <div class="row" id="mode"></div><div class="row"><h3 id="scenesHeading">Scenes</h3><span id="transportBeat" class="mono"></span></div>
 <div id="songs"></div><div id="performBottom"></div>
 </aside></div>`
 $('concertTitle').textContent=p.visual.name;$('songTitle').textContent=p.name
 $('lock').textContent=locked?'Unlock':'Lock'
 const renderSets=mountSwitcher($('sets'),i=>attempt(()=>switchSet(i)),bars=>fadeBars=bars,()=>cancelSet())
 const drawSwitcher=()=>renderSets({active:activeSet(),next:handoff?.index??-1,bars:fadeBars,
  following:performances.findIndex(item=>item.art===panelCues.following),
  phase:!handoff?'idle':!handoff.window?'loading':player.ctx.currentTime<handoff.window.start?'queued':'fading',
  progress:fadePosition(),external:ctrl.external,playing:player.playing})
 drawSwitcher()
 $('songTitle').title=p.description||p.sound.tracks.length+' tracks · '+p.sound.bpm+' BPM'
 $('startShow').onclick=()=>attempt(()=>startShow())
 $('previewPlay').onclick=()=>play()
 $('panelSync').onclick=panelDialog
 $('remix').onclick=()=>details(true)
 $('external').onclick=()=>screenAction(undefined,true)
 deviceInfo()
 $('lock').onclick=()=>{locked=!locked;document.body.classList.toggle('locked',locked);$('lock').textContent=locked?'Unlock':'Lock';showStatus()}
 const follow=select('Scene follow',[['wander','Wander'],['cycle','In order'],['shuffle','Shuffle'],['hold','Hold']],p.sound.follow,v=>{p.sound.follow=v;changed();if(player.playing)player.plan()})
 const source=()=>ctrl.external?'live':patternsOnly?'silent':'internal'
 const ext=select('Audio source',[['internal','Internal'],['silent','Visuals only'],['live','Live MIDI']],source(),v=>{
  if(v==='live'||ctrl.external)stop()
  ctrl.external=v==='live';patternsOnly=v==='silent';player.setAudible(!patternsOnly)
  if(ctrl.external)notify('Listening for hub CH 16 · CC 85, values 32–63.')
  ext.blur();transport()
 })
 const scored=hasScore(p.sound)
 $('mode').append(ext)
 if(scored)$('mode').append(follow)
 else{
  $('scenesHeading').textContent='Visual only'
  $('songs').append(el('div','origin-note','This pattern has no audio clips. Run visuals for timed transitions. Select Visuals only to stay silent when you switch to other sets.'))
 }
 const rows=(scored?p.sound.scenes:[]).map((s,i)=>{
  const b=button('',()=>play(i),'cue')
  b.append(el('small','',pad(i+1)),el('strong','',s.name),el('small','',s.bars+' bars'))
  $('songs').append(b);return b
 })
 const controls=performanceControls(p.sound.mix.profile)
 const voyage=button(controls?.cue??'Cue journey',()=>ctrl.cue(),'gold')
 voyage.title='Start on the next bar for '+(p.voyage.length+1)+' bars. Press V again to interrupt.'
 if(p.voyage.length)$('cues').append(voyage)
 const link=button('Scene link',toggleLink)
 $('cues').append(link,button('Recall',()=>ctrl.glide(p.sound.knobs)),button('Capture',()=>{p.sound.looks[playingScene]=ctrl.k.slice();changed(false,true);notify('Macros captured for '+p.sound.scenes[playingScene].name)}),el('div','spacer'),button('Connections',()=>go('links')))
 const input=button('Choose input',inputDialog);input.id='performInput'
 $('performBottom').append(input,button('Assets  ↗',()=>go('assets')))
 inputInfo()
 const dials=p.visual.labels.map((title,i)=>{
  const card=el('div','dial'),v=el('output'),wheel=el('div','ring'),knob=range(title,0,1000,ctrl.k[i]*1000,x=>ctrl.move(i,x/1000))
  wheel.append(v);card.style.setProperty('--paint',['#8dffd0','#90bcff','#ffbba1','#ffdf8c'][i])
  wheel.onpointerdown=e=>{wheel.setPointerCapture(e.pointerId);const k=ctrl.k[i],y=e.clientY;wheel.onpointermove=ev=>ctrl.move(i,k+(y-ev.clientY)/(ev.shiftKey?1000:170))}
  wheel.onlostpointercapture=()=>wheel.onpointermove=null
  wheel.ondblclick=()=>ctrl.move(i,p.sound.knobs[i])
  const heading=row(el('small','mono','K'+(i+1)),el('b','',title))
  const sound=p.bindings.find(b=>b.source==='k'+(i+1)&&/^a[1-4]$/.test(b.target))
  if(controls&&sound){
   const j=Number(sound.target[1])-1
   const tag=el('span','dial-tone',controls.names[j])
   heading.append(tag)
   card.title=controls.hints[j]
   knob.setAttribute('aria-label',title+' · '+controls.names[j])
  }
  card.append(heading,wheel,knob)
  $('dials').append(card);return {knob,wheel,v}
 })
 try{
  preview=retained||new Dissolve($('preview'),p.visual)
  if(retained)retained.attach($('preview'))
 }catch(e){$('preview').append(note('Preview unavailable · '+msg(e)))}
 let last=0
 update=(now:number)=>{
  if(preview)try{drawSet(preview,now)}catch(e){notify(msg(e));preview.destroy();preview=null}
  if(now-last<38)return;last=now
  drawSwitcher()
  const active=ctrl.external?ctrl.extIdx:playingScene
  $('transportBeat').textContent=ctrl.external?(now-ctrl.extAt<1500?'Sync':'Waiting'):player.playing?'Bar '+player.position.bar+' · '+(player.position.beat+1):'Ready'
  ext.value=source()
  link.setAttribute('aria-pressed',String(p.sceneLink));voyage.setAttribute('aria-pressed',String(!!ctrl.journey))
  rows.forEach((b,i)=>{b.classList.toggle('active',i===active);b.classList.toggle('queued',player.next?.i===i);b.style.setProperty('--progress',((player.playing&&i===active?player.position.progress:0)*100)+'%')})
  dials.forEach(({knob,wheel,v},i)=>{knob.value=ctrl.k[i]*1000;v.textContent=Math.round(ctrl.k[i]*100)+'%';wheel.style.setProperty('--angle',(ctrl.k[i]*270)+'deg')})
 }
 return ()=>{preview?.destroy();preview=null}
}

const tabs:any={
 panels:[['panels','Overview'],['stage','Map']],
 nodes:[['nodes','Hub graph'],['links','Connections'],['midi','MIDI monitor']],
 visual:[['visual','Visual'],['sound','Sound'],['patterns','Patterns'],['shows','Shows'],['assets','Assets'],['ai','Create with AI']],
 setup:[['setup','Device setup'],['preferences','App & diagnostics']]
}
const rigPages=new Set(['panels','stage','nodes','midi','patterns','shows','setup'])
function group(name:string){return Object.keys(tabs).find(k=>tabs[k].some(([v])=>v===name))||name}
function pageAPI(){return {project:p,pack:p.sound,player,changed,apply,stop,play,playing:isLive,notify,learn,knobs:()=>ctrl.k.slice(),visualKnobs:()=>ctrl.visual.slice(),pulses:()=>ctrl.pulses()}}
function go(name:string,fromRig=false,fromSet=false,retained?:Dissolve){
 if(handoff)return notify('Finish the set change first.')
 if(locked&&!fromSet)return notify('Unlock Perform to switch workspaces.')
 if(!name)return
 if(name!=='perform')panelCues.dropFollow()
 if(untitled&&['visual','sound','assets','perform','links','ai'].includes(name)){untitled=false;statusText='Save'}
 cleanup?.();cleanup=null;update=null;page.replaceChildren();page.scrollTop=0
 current=name
 const top=group(name)
 if(top==='visual')lastCreate=name;if(top==='panels')lastPanel=name;if(top==='nodes')lastNode=name
 document.querySelectorAll('#nav button').forEach(b=>b.setAttribute('aria-pressed',String(b.getAttribute('data-page')===top)))
 const nav=$('tabs')
 nav.hidden=!tabs[top];nav.replaceChildren()
 for(const [k,title] of tabs[top]||[]){
  const b=button(title,()=>go(k));b.setAttribute('aria-pressed',String(k===name));nav.append(b)
 }
 if(['panels','nodes'].includes(top)){
  nav.append(el('div','spacer'))
  if(name==='nodes')nav.append(button('Capture graph',capture))
  if(top==='panels')nav.append(button('Capture setup',capture))
  if(p.layout&&top==='panels')nav.append(button('Review setup',stageRig))
 }
 const showRig=rigPages.has(name)
 if(!rig.hidden&&!showRig)send({type:'page',page:'panels'})
 rig.hidden=!showRig;page.hidden=showRig
 page.className='pane pane-'+name
 if(showRig){
  if(!fromRig)send({type:'page',page:name})
  if(name==='nodes'&&!graphStaged&&!untitled&&ready){
   send({type:'graph',graph:p.graph})
   graphStaged=true
  }
 }else{
  try{
   switch(name){
    case 'home':home();break
    case 'perform':cleanup=perform(retained);break
    case 'links':mappings();break
    case 'sound':cleanup=mountSound(page,pageAPI());break
    case 'visual':cleanup=mountVisual(page,pageAPI());break
    case 'ai':cleanup=mountAI(page,pageAPI());break
    case 'assets':assets();break
    case 'preferences':preferences();break
   }
  }catch(e){page.replaceChildren(note(msg(e)),button('Back home',()=>go('home')))}
 }
 transport()
}
let install:any
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();install=e})
function preferences(){
 const wrap=el('div','mapping')
 wrap.append(el('h1','','App & diagnostics'),note('Patternflow Ensemble 0.1 · '+(location.protocol==='file:'?'Portable edition':'Web edition')))
 if(install)wrap.append(button('Install Ensemble',async()=>{await install.prompt();install=null}))
 const check=el('a','outline','Open Soundcheck ↗');check.href='./Soundcheck.html';check.target='_blank';check.rel='noopener'
 wrap.append(check,note('Soundcheck uses offline audio rendering. It does not change the system volume.'))
 const schema=el('a','outline','AI response schema ↗'),sample=el('a','outline','Example response ↗')
 schema.href='./authoring/ai.schema.json';sample.href='./authoring/example.json'
 for(const a of [schema,sample]){a.target='_blank';a.rel='noopener'}
 wrap.append(row(schema,sample))
 const info=note('Checking local storage…');wrap.append(info)
 local.space().then(s=>info.textContent=s||'Export a file to back up your work.').catch(()=>info.textContent='Local storage is not available.')
 wrap.append(el('h2','','Keyboard'),note('Ctrl+O  Open   ·   Ctrl+S  Save   ·   Ctrl+Shift+S  Export   ·   Ctrl+Z  Undo   ·   Ctrl+Y  Redo'),note('X  Stop  ·   V  Cue journey (when available)   ·   T  Scene link   ·   F  Full screen in the audience window'))
 wrap.append(note('In Perform or its Screen window, press 1 for Christmas Eve, 2 for Saturn Eclipse, 3 for Neon Shift or 0 for Origin. Use Panel sync to recall installed patterns. Select Visuals only to mute all sets.'))
 wrap.append(el('h2','','On this computer'),note('Connect USB or Wi-Fi in Panels. Perform follows a single physical panel automatically. With several panels, select an input in the footer. Choose Local only to ignore hardware knobs.'))
 const hint=note(location.protocol==='file:'?'Keep the whole folder together. Use a hosted HTTPS copy for installation and public links.':'Checking the offline cache…')
 wrap.append(hint);page.append(wrap)
 if(location.protocol!=='file:'){
  const missing='Offline files unavailable. Keep a portable copy.'
  if(!('serviceWorker' in navigator)||!('caches' in window))hint.textContent=missing
  else navigator.serviceWorker.getRegistration().then(reg=>{
   if(!reg){hint.textContent=missing;return}
   const worker=reg.installing||reg.waiting||reg.active
   if(!worker){hint.textContent=missing;return}
   function checkCache(){
    if(worker.state==='redundant'){hint.textContent=missing;return}
    if(worker.state!=='activated'){
     hint.textContent='Downloading offline files…'
     worker.addEventListener('statechange',checkCache,{once:true})
     return
    }
    caches.match(new URL('index.html',reg.scope)).then(cached=>{
     hint.textContent=cached?'Offline files ready. Open a new tab for updates. This window keeps running.':missing
    }).catch(()=>hint.textContent=missing)
   }
   checkCache()
  }).catch(()=>hint.textContent=missing)
 }
}
document.addEventListener('click',e=>{
 const target=(e.target as Element).closest?.('[data-page]') as HTMLElement
 if(target){let n=target.dataset.page;if(target.parentElement===$('nav'))n=n==='visual'?lastCreate:n==='panels'?lastPanel:n==='nodes'?lastNode:n;go(n)}
})
window.addEventListener('keydown',e=>{
 if(dialog.open||e.isComposing||e.repeat)return
 const editing=(e.target as Element).closest?.('textarea,input:not([type=range]),select,[contenteditable=true]')
 const key=e.key.toLowerCase()
 if(current==='home'&&!editing&&!locked&&!job&&!handoff&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey){
  const set=performances.find(item=>item.key===key)
  if(set){e.preventDefault();attempt(()=>example(set.name,false,true));return}
 }
 if(!editing&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&setKey(key)){e.preventDefault();return}
 if(handoff){
  if(key==='x'&&!editing&&!e.ctrlKey&&!e.metaKey)stop()
  if(key==='escape'&&!handoff.window)cancelSet()
  return
 }
 if(e.ctrlKey||e.metaKey){
  if(key==='s'){e.preventDefault();if(!untitled)e.shiftKey?exportProject():persist(true)}
  if(locked)return
  if(key==='o'){e.preventDefault();chooseFiles()}
  if(!editing&&['z','y'].includes(key)){e.preventDefault();historyStep(key==='z'&&!e.shiftKey)}
 }else if(!editing&&!e.altKey){
  if(key==='x')stop()
  if(current==='perform'&&key==='v'&&p.voyage.length)ctrl.cue()
  if(current==='perform'&&key==='t')toggleLink()
 }
})
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}})
setInterval(()=>{if(document.hidden&&(!win||win.closed)&&isLive())ctrl.tick(performance.now())},45)
window.addEventListener('pagehide',()=>{stop();output.stop();screen?.destroy();if(win&&!win.closed)win.close()})
let lastMeter=-100,lastWatch=''
function tick(now:number){
 requestAnimationFrame(tick)
 followScreen()
 if(!document.hidden||!win||win.closed){
  ctrl.tick(now)
  if(handoff?.controls)followKnobs(handoff.controls,now)
 }
 finishSet()
 if(!document.hidden)update?.(now)
 if(now-lastMeter<130)return
 lastMeter=now
 const watch=!!(ctrl.external||ctrl.learn||p.bindings.some(b=>b.source.startsWith('cc:')))
 if(ready&&String(watch)!==lastWatch){send({type:'watch',on:watch});lastWatch=String(watch)}
 $('signal').textContent=ctrl.monitor
 const level=player.mixer?.meters().peak||0
 $('meter').value=patternsOnly?0:handoff?.window?Math.min(1,level*player.master.gain.value+(handoff.player.mixer?.meters().peak||0)*handoff.player.master.gain.value):level
 if(player.playing)$('clock').textContent=(patternsOnly||player.visualOnly?'Visuals only':p.sound.bpm+' BPM')+'   '+player.position.bar+'.'+(player.position.beat+1)
}
function openLink(){
 const blocked=importBlocked()
 if(blocked){setAddress(sourceSet);notify(blocked);return}
 if(location.hash==='#rain'){
  setAddress(sourceSet)
  notify('After Rain is no longer bundled. Open a saved copy in Projects or choose Open file.')
  return
 }
 const name=performances.find(item=>item.hash===location.hash)?.name
 if(name){
  // Keep the previous address through confirmation, loading and cancellation.
  // A successful handoff or replaceProject publishes the new address.
  if(!untitled)setAddress(sourceSet)
  if(player.playing)modal('Switch to '+name+'?',note('The next set will fade in over '+fadeBars+' bars.'),button('Switch set',()=>{close();example(name)},'mint'))
  else if(isLive()||dirty)modal('Open '+name+'?',note('Switching projects will stop the current performance.'),button('Open example',()=>{close();example(name)},'mint'))
  else example(name)
  return
 }
 const addr=new URLSearchParams(location.hash.slice(1)).get('open')
 if(!addr)return
 if(!untitled)setAddress(sourceSet)
 attempt(()=>{
  const u=urlFor(addr)
  modal('Open shared project',note('Load the file from '+u.hostname+'? This replaces the current project and stops playback. An open audience screen will show the new visual. Connected inputs may still control it.'),
   button('Load preview',()=>{close();busy('Checking project…',async()=>openBytes(await loadURL(u)))},'mint'),
   note('If the host blocks direct downloads, download the .pfensemble file and use Open.'),button('Open file…',chooseFiles))
 })
}
go('home')
const bundledConsole=(window as any).__RIG_HTML
if(location.protocol==='file:'&&typeof bundledConsole==='string')rig.srcdoc=bundledConsole
else rig.src=(rig.dataset.console||'./rig/index.html')+'#demo'
requestAnimationFrame(tick)
window.addEventListener('hashchange',openLink);openLink()
if(W.launchQueue?.setConsumer)W.launchQueue.setConsumer(async({files})=>{if(files?.length)await openFiles([await files[0].getFile()])})
if(import.meta.env.PROD&&'serviceWorker' in navigator&&location.protocol!=='file:'){
 navigator.serviceWorker.register('./sw.js').catch(()=>notify('Offline setup unavailable. Keep a portable copy.'))
}


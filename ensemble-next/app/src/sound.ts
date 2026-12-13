import './sound.css'
import {performanceControls} from './performances'

type View = 'clip' | 'scene' | 'track'
type Child = HTMLElement | string
const order = ['cycle','wander','shuffle','hold']
const voices = ['kick','snare','hat','bass','felt','pluck','bell']
const cap = (s:string)=>s.charAt(0).toUpperCase()+s.slice(1)
const pad = (i:number)=>String(i+1).padStart(2,'0')
const bars = (n:number)=>n+(n===1?' bar':' bars')
const db = (v:number)=>v<=-60?'−∞ dB':(v>0?'+':'')+Number(v).toFixed(1)+' dB'
const pct = (v:number)=>Math.round(100*v)+'%'
const toneName = (p:number)=>p?['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][p%12]+(Math.floor(p/12)-1):'–'
const hz = (v:number)=>v>=19999?'Open':v>=1000?(v/1000).toFixed(1)+' kHz':Math.round(v)+' Hz'
function node<K extends keyof HTMLElementTagNameMap>(tag:K,cls='',...kids:Child[]){
  const e=document.createElement(tag)
  if(cls)e.className=cls
  e.append(...kids)
  return e
}
const row=(...children:Child[])=>node('div','snd-row',...children)
const note=(s:string)=>node('p','snd-note',s)
const field=(label:string,input:HTMLElement)=>node('label','snd-field',node('span','',label),input)
const pressed=(b:HTMLButtonElement,on:boolean)=>b.setAttribute('aria-pressed',String(on))
function button(label:string,fn:()=>void,cls='',title=''){
  const b=node('button',cls,label)
  b.type='button'; b.onclick=fn
  if(title){b.title=title;b.setAttribute('aria-label',title)}
  return b
}
function confirmBtn(label:string,fn:()=>void){
  const b=button(label,()=>{
    if(b.dataset.armed){delete b.dataset.armed;fn()}
    else {b.dataset.armed='true'; b.textContent='Confirm deletion'}
  },'snd-danger')
  b.onblur=()=>{delete b.dataset.armed;b.textContent=label}
  return b
}
function select(items:string[],value:string,onChange:(v:string)=>void,names?:string[]){
  const input=node('select')
  items.forEach((s,i)=>input.add(new Option(names?.[i]||cap(s),s)))
  input.value=value
  input.onchange=()=>onChange(input.value)
  return input
}
function integer(value:number,min:number,max:number,fn:(n:number)=>void){
  const x=node('input')
  x.type='number';x.min=String(min);x.max=String(max);x.step='1';x.value=String(value);x.required=true
  x.onchange=()=>{
    if(!x.checkValidity()){x.reportValidity();x.value=String(value);return}
    if(value!==x.valueAsNumber){value=x.valueAsNumber;fn(value)}
  }
  return x
}
function textField(value:string,fn:(name:string)=>void){
  const x=node('input');x.type='text';x.value=value;x.maxLength=128
  x.oninput=()=>x.setCustomValidity('')
  x.onchange=()=>{
    const t=x.value.trim()
    if(!t||/[\x00-\x1f\x7f<>\u202a-\u202e\u2066-\u2069]/.test(t)){
      x.setCustomValidity('Enter a plain text name.');x.reportValidity();x.value=value;return
    }
    x.value=t;if(value!==t){value=t;fn(t)}
  }
  return x
}
function range(title:string,min:number,max:number,step:number,read:()=>number,format:(v:number)=>string,
               update:(v:number)=>void,commit:()=>void,watch?:(f:()=>void)=>void){
  const input=node('input'),out=node('output')
  input.type='range';input.min=String(min);input.max=String(max);input.step=String(step)
  input.setAttribute('aria-label',title)
  const sync=()=>{
    const v=read()
    if(document.activeElement!==input&&Math.abs(input.valueAsNumber-v)>step*.48)input.value=String(v)
    const label=format(v)
    if(label!==out.textContent){out.textContent=label;input.setAttribute('aria-valuetext',label)}
  }
  input.value=String(read());sync();watch?.(sync)
  input.oninput=()=>{update(input.valueAsNumber);sync()}
  input.onchange=()=>{commit();sync()}
  return node('label','snd-range',node('span','',title),input,out)
}

/** One view owns only its DOM, preview decoder and meter timer. The parent
 * owns the transport, its audio clock and project persistence across pages. */
export function mountSound(host:HTMLElement,api:any):()=>void{
  const {pack:p,player}=api
  const {PFVoices:V,PFLibrary:L,PFTransport:T}=window as any
  const root=node('div','snd'),toolbar=node('div','snd-toolbar'),board=node('div','snd-board')
  const editor=node('section','snd-pane snd-editor'),channel=node('section','snd-pane snd-channel')
  const summary=node('span','snd-tag'),state=node('span','snd-tag')
  root.append(toolbar,board,node('div','snd-details',editor,channel))
  host.replaceChildren(root)
  board.setAttribute('aria-label','Scene clips');board.tabIndex=0
  let r=Math.min(p.scenes.length-1,Math.max(0,player.idx||0)), k=0, view:View='clip', fx=false, steps=false
  let closed=false, generation=0, importVersion=0
  let watches:Array<()=>void>=[], heads:HTMLElement[]=[], lanes:HTMLElement[]=[], cells:HTMLButtonElement[][]=[]
  let decoder:OfflineAudioContext, cached:string, pending:Promise<AudioBuffer>
  const current=()=>p.scenes[r].clips[k]
  const notify=(e:any)=>{if(!closed)api.notify(e?.message||String(e))}
  const saved=(restart=false)=>api.changed(restart)
  const mixNow=()=>player.apply()
  const watch=(fn:()=>void)=>watches.push(fn)
  function decode(src:string):Promise<AudioBuffer>{
    if(src===cached&&pending)return pending
    decoder??=new OfflineAudioContext(1,1,48000)
    const s=atob(src.slice(src.indexOf(',')+1)),bytes=new Uint8Array(s.length)
    for(let i=0;i<s.length;i++)bytes[i]=s.charCodeAt(i)
    cached=src;pending=decoder.decodeAudioData(bytes.buffer)
    return pending
  }
  function saveClip(i:number,j:number,clip:any){
    const old=p.scenes[i].clips[j]
    p.scenes[i].clips[j]=clip
    if(clip&&clip.src!==old?.src){
      try{L.clean(p)}catch(e){p.scenes[i].clips[j]=old;notify(e);return false}
    }
    saved(true);return true
  }
  async function load(file:File,i:number,j:number){
    if(!file)return
    const request=++importVersion,scene=p.scenes[i],track=p.tracks[j],old=scene.clips[j]
    const ok=()=>!closed&&request===importVersion&&api.pack===p&&scene===p.scenes[i]&&track===p.tracks[j]&&old===scene.clips[j]
    state.textContent='Reading audio…'
    try{
      const src=await L.audio(file)
      if(!ok())return
      const buf=await decode(src)
      if(!ok())return
      if(buf.duration<.02||buf.duration>720)throw Error('Choose audio between 20 ms and 12 minutes.')
      const clip={bars:Math.max(1,Math.min(128,Math.round(buf.duration*p.bpm/240))),src,
        chance:old?.chance??1,trimStart:0,trimEnd:1}
      T.timing(buf,clip,p.bpm)
      if(saveClip(i,j,clip)){
        show(i,j,'clip')
        api.notify(file.name+' · '+bars(clip.bars)+' estimated. Adjust length and trim below.')
      }
    }catch(e){if(ok())notify(e)}
    finally{if(!closed&&request===importVersion)state.textContent=''}
  }
  function acceptsDrop(el:HTMLElement,i:number,j:number){
    el.ondragover=e=>{e.preventDefault();el.classList.add('is-over')}
    el.ondragleave=()=>el.classList.remove('is-over')
    el.ondrop=e=>{
      e.preventDefault();el.classList.remove('is-over')
      if(e.dataTransfer?.files[0])void load(e.dataTransfer.files[0],i,j)
    }
  }
  function addTrack(){
    const n=p.tracks.length
    if(n>=16)return
    p.tracks.push({name:'Track '+pad(n),id:'t-'+crypto.randomUUID(),color:V.hues[n%V.hues.length],role:'neutral',macro:0,gain:0})
    p.mix.tracks.push({gain:0,mute:false,solo:false,send:.35,low:0,mid:0,high:0,cutoff:20000})
    p.scenes.forEach(s=>s.clips.push(null))
    saved(true);refresh(r,n,'track')
  }
  function addScene(){
    if(p.scenes.length>=32)return
    p.scenes.push({name:'Scene '+pad(p.scenes.length),bars:8,clips:p.tracks.map(()=>null),repeats:1,probability:1,follow:'inherit'})
    p.looks.push(null);saved(true);refresh(p.scenes.length-1,k,'scene')
  }
  function tempo(bpm:number){
    const memo=new Map<string,string>()
    const scenes=p.scenes.map(s=>({...s,clips:s.clips.map(c=>{
      if(!c?.seq)return c
      const key=JSON.stringify(c.seq)
      if(!memo.has(key))memo.set(key,V.synth(c.seq,bpm).src)
      return {...c,src:memo.get(key)}
    })}))
    try{L.clean({...p,bpm,scenes})}catch(e){notify(e);renderBar();return}
    p.bpm=bpm;p.scenes=scenes;saved(true);renderEditor()
  }
  function renderBar(){
    summary.textContent=p.tracks.length+' tracks · '+p.scenes.length+' scenes'
    const moreTr=button('+ Track',addTrack),moreSc=button('+ Scene',addScene)
    moreTr.disabled=p.tracks.length>=16;moreSc.disabled=p.scenes.length>=32
    toolbar.replaceChildren(row(node('h2','','Session'),summary,state),row(
      field('BPM',integer(p.bpm,45,220,tempo)),
      field('Follow',select(order,p.follow,v=>{p.follow=v;if(player.playing)player.plan();saved()})),moreTr,moreSc))
  }
  function refresh(i:number,j:number,what:View){
    renderBar();renderMatrix();show(i,j,what)
    const slot=cells[r][k]
    if(slot.offsetLeft<board.scrollLeft+172)board.scrollLeft=Math.max(0,slot.offsetLeft-172)
    else if(slot.offsetLeft+slot.offsetWidth>board.scrollLeft+board.clientWidth)
      board.scrollLeft=slot.offsetLeft+slot.offsetWidth-board.clientWidth
    if(slot.offsetTop<board.scrollTop+44)board.scrollTop=Math.max(0,slot.offsetTop-44)
    else if(slot.offsetTop+slot.offsetHeight>board.scrollTop+board.clientHeight)
      board.scrollTop=slot.offsetTop+slot.offsetHeight-board.clientHeight
  }
  function show(i:number,j:number,what:View){
    r=i;k=j;view=what;steps=!!current()?.seq||!current()
    root.style.setProperty('--track',p.tracks[k].color)
    for(const [x,h] of heads.entries())h.classList.toggle('selected',x===k)
    lanes.forEach((lane,x)=>lane.classList.toggle('selected',x===r))
    cells.forEach((line,i)=>line.forEach((b,j)=>pressed(b,i===r&&j===k)))
    if(view==='track')fx=false
    renderEditor();renderMix();tick()
  }
  function paintSlot(i:number,j:number){
    const scene=p.scenes[i],clip=scene.clips[j],track=p.tracks[j],b=cells[i][j]
    b.style.setProperty('--ink',track.color)
    b.classList.toggle('empty',!clip);b.replaceChildren()
    let label='Empty'
    if(!clip)b.append('+')
    else{
      label=clip.seq?cap(clip.seq.voice):bars(clip.bars)
      if(clip.seq){
        const steps=node('span','snd-dots')
        for(const n of clip.seq.steps)steps.append(node('i',n?'set':''))
        b.append(steps)
      }else b.append(node('span','snd-mark',clip.trimStart||clip.trimEnd<1?'✂':'≋'))
      b.append(node('span','snd-slot-label',label))
      if(clip.chance<1)b.append(node('small','',pct(clip.chance)))
    }
    b.title=scene.name+' · '+track.name+' · '+label+' · Drop audio or edit'
    b.setAttribute('aria-label',b.title)
  }
  function renderMatrix(){
    const left=board.scrollLeft,top=board.scrollTop
    const grid=node('div','snd-grid');grid.style.setProperty('--n',String(p.tracks.length))
    grid.append(node('div','snd-corner','Scenes / Tracks'))
    heads=p.tracks.map((t,j)=>{
      const b=button('',()=>show(r,j,'track'),'snd-head','Edit track '+t.name)
      b.style.setProperty('--ink',t.color)
      b.classList.toggle('selected',j===k)
      b.append(node('small','',pad(j)),node('span','',t.name))
      grid.append(b);return b
    })
    lanes=[];cells=[]
    p.scenes.forEach((s,i)=>{
      const play=button('▶',()=>api.play(i),'snd-launch','Launch '+s.name)
      const name=button('',()=>show(i,k,'scene'),'snd-scene-name','Edit scene '+s.name)
      name.append(node('b','',s.name),node('small','',bars(s.bars)+(s.repeats>1?' × '+s.repeats:'')+(s.probability<1?' · '+pct(s.probability):'')))
      const lane=node('div','snd-lane',play,name)
      lane.classList.toggle('selected',i===r)
      lanes.push(lane);grid.append(lane)
      cells[i]=[]
      s.clips.forEach((_,j)=>{
        const b=button('',()=>show(i,j,'clip'),'snd-slot')
        cells[i].push(b);paintSlot(i,j);pressed(b,i===r&&j===k)
        acceptsDrop(b,i,j);grid.append(b)
      })
    })
    board.replaceChildren(grid);board.scrollLeft=left;board.scrollTop=top
  }

  function renderEditor(){
    const token=++generation,track=p.tracks[k],scene=p.scenes[r],clip=current()
    const tabs=(['clip','scene','track'] as View[]).map(t=>{
      const b=button(cap(t),()=>{view=t;renderEditor()})
      pressed(b,t===view);return b
    })
    editor.replaceChildren(node('div','snd-between',row(...tabs),node('b','snd-context',scene.name+' / '+track.name)))
    if(view==='scene'){
      const remove=confirmBtn('Delete scene',()=>{
        p.scenes.splice(r,1);p.looks.splice(r,1);saved(true)
        refresh(Math.min(r,p.scenes.length-1),k,'scene')
      })
      remove.disabled=p.scenes.length<=1
      const duplicate=button('Duplicate',()=>{
        const copy={...scene,name:(scene.name.slice(0,118)+' copy'),clips:scene.clips.map(c=>c&&({...c,seq:c.seq?{...c.seq,steps:[...c.seq.steps]}:undefined}))}
        const scenes=[...p.scenes],looks=[...p.looks]
        scenes.splice(r+1,0,copy);looks.splice(r+1,0,p.looks[r]?.slice()||null)
        try{L.clean({...p,scenes,looks})}catch(e){notify(e);return}
        p.scenes=scenes;p.looks=looks;saved(true);refresh(r+1,k,'scene')
      })
      duplicate.disabled=p.scenes.length>=32
      const commit=()=>{if(player.playing)player.plan();saved();renderMatrix()}
      const snapshot=p.looks[r]
      const macro=button(snapshot?'Clear snapshot':'Add snapshot',()=>{
        p.looks[r]=snapshot?null:(api.knobs?.()||p.knobs).slice();saved();renderEditor()
      })
      editor.append(row(field('Name',textField(scene.name,t=>{scene.name=t;commit();renderEditor()})),
        field('Bars',integer(scene.bars,1,128,n=>{scene.bars=n;commit()})),
        field('Repeats',integer(scene.repeats,1,16,n=>{scene.repeats=n;commit()}))),
        field('After this scene',select(['inherit',...order],scene.follow,v=>{scene.follow=v;commit()},
          ['Use session order',...order.map(cap)])),
        range('Auto chance',0,1,.01,()=>scene.probability,pct,v=>scene.probability=v,commit),
        note('Repeats keep loops running. Auto chance sets how often the scene is considered for automatic playback. Manual launches ignore it.'),
        row(duplicate,macro,remove))
      if(snapshot){
        const controls=node('div','snd-macros')
        snapshot.forEach((_,i)=>controls.append(range('K'+(i+1),0,1,.001,()=>snapshot[i],pct,v=>snapshot[i]=v,()=>saved())))
        editor.append(note('Scene link recalls these macro positions when the scene starts.'),controls)
      }
      return
    }
    if(view==='track'){
      const color=node('input')
      color.type='color';color.value=track.color
      color.onchange=()=>{track.color=color.value;saved();refresh(r,k,'track')}
      const remove=confirmBtn('Delete track',()=>{
        p.tracks.splice(k,1);p.mix.tracks.splice(k,1);p.scenes.forEach(s=>s.clips.splice(k,1))
        saved(true);refresh(r,Math.min(k,p.tracks.length-1),'track')
      })
      remove.disabled=p.tracks.length<=1
      const move=(n:number)=>{
        const dest=k+n
        for(const list of [p.tracks,p.mix.tracks,...p.scenes.map(s=>s.clips)])
          list.splice(dest,0,...list.splice(k,1))
        saved(true);refresh(r,dest,'track')
      }
      const prev=button('← Left',()=>move(-1)),next=button('Right →',()=>move(1))
      prev.disabled=k===0;next.disabled=k===p.tracks.length-1
      const choices=row(field('Processing',select(L.roles,track.role,v=>{track.role=v;saved(true);renderEditor()})))
      if(track.role==='neutral')choices.append(field('Macro',select(['0','1','2','3','4'],String(track.macro),
        v=>{track.macro=Number(v);saved(true)},['Off','K1','K2','K3','K4'])))
      editor.append(row(field('Track name',textField(track.name,t=>{track.name=t;saved();refresh(r,k,'track')})),field('Color',color)),choices,
        note('Processing sets the channel EQ, sends and macro response. Select Neutral for a flat channel with an optional gain macro.'),row(prev,next,remove))
      return
    }
    const file=node('input')
    file.type='file';file.accept='.wav,.mp3,.m4a,.aac,.ogg,.flac,.webm';file.hidden=true
    file.onchange=()=>{const f=file.files?.[0];file.value='';if(f)void load(f,r,k)}
    const audio=button('Audio',()=>{steps=false;renderEditor()})
    const seq=button('16 steps',()=>{steps=true;renderEditor()})
    pressed(seq,steps);pressed(audio,!steps)
    const actions=row(audio,seq,file,button('Import audio',()=>file.click()))
    if(clip)actions.append(confirmBtn('Remove clip',()=>{
      if(saveClip(r,k,null)){paintSlot(r,k);show(r,k,'clip')}
    }))
    const body=node('div','snd-body')
    acceptsDrop(body,r,k)
    editor.append(actions,body)
    if(steps)sequence(body,clip)
    else if(clip)waveform(body,clip,token)
    else body.append(node('div','snd-drop','Drop an audio file here or choose Import audio.'))
    if(clip){
      const probability=range('Clip chance',0,1,.01,()=>clip.chance,pct,v=>clip.chance=v,()=>{
        saved(true);paintSlot(r,k)
      })
      probability.title='Roll once per launch. If every enabled clip misses, the most likely clip plays. Zero disables this clip.'
      editor.append(probability)
    }
  }
  function waveform(body:HTMLElement,clip:any,token:number){
    const canvas=node('canvas','snd-wave'),description=note('Reading waveform…')
    canvas.width=1200;canvas.height=136;canvas.setAttribute('aria-label','Audio waveform and loop region')
    body.append(canvas,description)
    decode(clip.src).then(buf=>{
      if(closed||generation!==token)return
      const data=buf.getChannelData(0),ctx=canvas.getContext('2d')
      const w=canvas.width,h=canvas.height
      // A fixed number of peaks avoids copying or drawing a full track per drag.
      const peaks=new Float32Array(w)
      for(let x=0;x<w;x++){
        const end=Math.floor(data.length*(x+1)/w)
        for(let n=Math.floor(data.length*x/w);n<end;n++)peaks[x]=Math.max(peaks[x],Math.abs(data[n]))
      }
      const norm=h*.46/Math.max(.001,...peaks),ink=p.tracks[k].color
      const paint=()=>{
        const a=Math.round(w*clip.trimStart),b=Math.round(w*clip.trimEnd)
        ctx.clearRect(0,0,w,h);ctx.fillStyle=ink+'19';ctx.fillRect(a,0,b-a,h)
        for(let x=0;x<w;x++){
          const z=Math.max(1,peaks[x]*norm)
          ctx.fillStyle=x<a||x>b?'#3b444d':ink;ctx.fillRect(x,h/2-z,1,2*z)
        }
        ctx.fillStyle='#fff';ctx.fillRect(a,0,2,h);ctx.fillRect(b-2,0,2,h)
        description.textContent=buf.duration.toFixed(2)+' s source · '+(buf.duration*(clip.trimEnd-clip.trimStart)).toFixed(2)+
          ' s selected · '+((clip.trimEnd-clip.trimStart)*buf.duration*p.bpm/(240*clip.bars)).toFixed(2)+'× speed · Pitch follows speed'
      }
      let good=[clip.trimStart,clip.trimEnd,clip.bars]
      const commit=()=>{
        try{T.timing(buf,clip,p.bpm)}catch(e){
          ;[clip.trimStart,clip.trimEnd,clip.bars]=good;notify(e);renderEditor();return
        }
        good=[clip.trimStart,clip.trimEnd,clip.bars];paint();paintSlot(r,k);saved(true)
      }
      const time=(v:number)=>(v*buf.duration).toFixed(3)+' s'
      const controls=row(field('Loop bars',integer(clip.bars,1,128,n=>{clip.bars=n;commit()})),button('Reset trim',()=>{
        clip.trimStart=0;clip.trimEnd=1;commit();renderEditor()
      }))
      body.append(controls,range('Start',0,.99999,.00001,()=>clip.trimStart,time,v=>{
        clip.trimStart=Math.min(v,clip.trimEnd-.00001);paint()
      },commit),range('End',.00001,1,.00001,()=>clip.trimEnd,time,v=>{
        clip.trimEnd=Math.max(v,clip.trimStart+.00001);paint()
      },commit))
      paint()
    }).catch(()=>{if(!closed&&generation===token)description.textContent='Cannot decode this clip. Choose a different audio file.'})
  }
  function sequence(body:HTMLElement,clip:any){
    const old=clip?.seq,initial=['kick','bass','felt','bell'][k%4]
    const draft={voice:old?.voice||initial,swing:old?.swing??0,
      steps:old?.steps.slice()||Array.from({length:16},(_,i)=>i%4?0:initial==='bass'?38:60)}
    const grid=node('div','snd-steps'),keys=row(),hint=note('')
    const apply=button(clip&&!old?'Replace with steps':'Apply steps',()=>{
      if(!draft.steps.some(Boolean)){notify('Enable at least one step.');return}
      const next={...V.synth(draft,p.bpm),chance:clip?.chance??1,trimStart:0,trimEnd:1}
      if(saveClip(r,k,next)){paintSlot(r,k);show(r,k,'clip')}
    },'snd-primary')
    let selected=Math.max(0,draft.steps.findIndex(Boolean)),pitch=draft.steps[selected]||60
    const voice=select(voices,draft.voice,v=>{draft.voice=v;paint()})
    const pitchList=Array.from({length:108},(_,i)=>String(i+1))
    const pitchPick=select(pitchList,String(pitch),v=>{
      pitch=Number(v);draft.steps[selected]=pitch;paint()
    },pitchList.map(k=>toneName(+k)))
    const stepButtons=Array.from({length:16},(_,i)=>{
      const b=button('',()=>{
        selected=i
        if(draft.steps[i]){pitch=draft.steps[i];draft.steps[i]=0}
        else draft.steps[i]=pitch
        paint()
      },'snd-step')
      // Arrow keys move the pitch cursor without toggling the step.
      b.onkeydown=e=>{
        if(!['ArrowRight','ArrowLeft','ArrowDown','ArrowUp'].includes(e.key))return
        e.preventDefault()
        if(e.key==='ArrowDown'||e.key==='ArrowUp'){
          selected=i;pitch=Math.min(108,Math.max(1,(draft.steps[i]||pitch)+(e.key==='ArrowUp'?1:-1)))
          draft.steps[i]=pitch
        }else{selected=(i+(e.key==='ArrowRight'?1:15))%16;pitch=draft.steps[selected]||pitch}
        paint();stepButtons[selected].focus()
      }
      grid.append(b);return b
    })
    const keyField=field('Pitch',pitchPick)
    function paint(){
      const drum=['kick','snare','hat'].includes(draft.voice)
      pitchPick.value=String(pitch);keyField.hidden=drum
      stepButtons.forEach((b,i)=>{
        const n=draft.steps[i]
        b.classList.toggle('cursor',i===selected);pressed(b,!!n)
        b.title='Step '+(i+1)+(drum?'':' · '+toneName(n))
        b.replaceChildren(node('span','',pad(i)),node('strong','',drum?n?'●':'·':toneName(n)))
      })
      hint.textContent=drum?'Toggle steps, then apply to save one bar.':'Step '+pad(selected)+' · Toggle to play. Use ← → to select and ↑ ↓ to transpose. Apply to save.'
      apply.disabled=!draft.steps.some(Boolean)
    }
    keys.append(field('Instrument',voice),keyField,button('Clear',()=>{draft.steps.fill(0);paint()}),apply)
    body.append(keys,grid,hint,range('Swing',0,1,.01,()=>draft.swing,pct,v=>draft.swing=v,()=>{}))
    paint()
  }

  let meter:HTMLElement, meterLabel:HTMLElement, levelTrack=0
  function renderMix(){
    watches=[]
    const tr=p.tracks[k],mix=p.mix.tracks[k]
    const track=button('Channel',()=>{fx=false;renderMix()}),effects=button('Effects',()=>{fx=true;renderMix()})
    pressed(track,!fx);pressed(effects,fx)
    const commit=()=>saved()
    const learn=(target:string,label:string)=>button('Learn',()=>api.learn(target),'snd-learn','Learn a MIDI control for '+label)
    function toggle(label:string,obj:any,key:string,alternate?:string){
      const b=button(label,()=>{obj[key]=!obj[key];mixNow();sync();commit()})
      const sync=()=>{
        pressed(b,obj[key])
        const text=obj[key]||!alternate?label:alternate
        if(text!==b.textContent)b.textContent=text
      }
      sync();watch(sync);return b
    }
    channel.replaceChildren(node('div','snd-between',row(track,effects),fx?toggle('Mono',p.mix,'mono','Stereo'):node('b','snd-context',tr.name)))
    if(fx){
      meter=null
      for(const key of ['room','echo','tone','drive']){
        channel.append(node('div','snd-fx',range(cap(key),0,1,.01,()=>p.mix[key],pct,v=>{p.mix[key]=v;mixNow()},commit,watch),learn(key,key)))
      }
      channel.append(note('Room and echo follow channel sends. Tone and drive shape the main output.'))
      const controls=performanceControls(p.mix.profile)
      if(controls)channel.append(note(controls.help))
      return
    }
    levelTrack=k
    meter=node('i');meterLabel=node('output','','–')
    channel.append(row(toggle('Mute',mix,'mute'),toggle('Solo',mix,'solo'),learn('track:'+tr.id,tr.name+' gain'),
      node('div','snd-level',meter),meterLabel))
    for(const [key,title,min,max,step,format] of [
      ['gain','Gain',-60,12,.5,db],['send','Send',0,1,.01,pct],['low','Low',-12,12,.5,db],
      ['mid','Mid',-12,12,.5,db],['high','High',-12,12,.5,db]
    ] as const){
      channel.append(range(title,min,max,step,()=>mix[key],format,v=>{mix[key]=v;mixNow()},commit,watch))
    }
    const scale=Math.log(20000/120)
    channel.append(range('Low-pass',0,1,.001,()=>Math.log(mix.cutoff/120)/scale,v=>hz(120*Math.exp(scale*v)),v=>{
      mix.cutoff=Math.round(120*Math.exp(scale*v));mixNow()
    },commit,watch))
  }
  function tick(){
    if(closed||document.hidden)return
    lanes.forEach((b,i)=>{
      b.classList.toggle('playing',player.playing&&player.idx===i)
      b.classList.toggle('queued',player.playing&&player.next?.i===i)
    })
    if(meter){
      const peak=player.mixer?.meters()?.levels?.[levelTrack]||0
      const level=peak>0?20*Math.log10(peak):-100
      meter.style.width=Math.max(0,Math.min(100,(60+level)*100/60))+'%'
      meterLabel.textContent=level<-60?'–':Math.round(level)+' dB'
    }
    watches.forEach(fn=>fn())
  }
  refresh(r,k,'clip')
  const job=window.setInterval(tick,120)
  return ()=>{
    closed=true;generation++;importVersion++;window.clearInterval(job)
    pending=null;decoder=null;cached='';watches=[]
    root.remove()
  }
}


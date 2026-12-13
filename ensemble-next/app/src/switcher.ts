import './switcher.css'
import {performances} from './performances'

type SetState = {
  active:number
  next:number
  following:number
  phase:'idle'|'loading'|'queued'|'fading'
  progress:number
  bars:number
  external:boolean
  playing:boolean
}

// Perform owns the clock, keyboard shortcuts and transport. This view only
// requests changes and displays the transport's current decision.
export function mountSwitcher(host:HTMLElement,choose:(index:number)=>void,duration:(bars:number)=>void,cancel:()=>void) {
  host.classList.add('set-switcher')
  host.setAttribute('role','group')
  host.setAttribute('aria-label','Performance sets')
  host.innerHTML=`
    <div class="sets-tools">
      <span class="sets-status" role="status" aria-atomic="true"></span>
      <label>Fade
        <select aria-label="Crossfade duration" title="Fade length when switching during playback">
          <option value="1">1 bar</option>
          <option value="2" selected>2 bars</option>
          <option value="4">4 bars</option>
        </select>
      </label>
      <span class="sets-percent" hidden></span>
      <button type="button" hidden>Cancel</button>
    </div>
    <div class="sets-grid"></div>`
  const status=host.querySelector<HTMLElement>('.sets-status')!
  const percent=host.querySelector<HTMLElement>('.sets-percent')!
  const fade=host.querySelector('label')!
  const select=host.querySelector('select')!
  const stop=host.querySelector('button')!
  const grid=host.querySelector<HTMLElement>('.sets-grid')!
  stop.onclick=()=>cancel()
  select.onchange=()=>{duration(Number(select.value));select.blur()}
  const buttons=performances.map(({name,art,key:shortcut},index)=>{
    const tile=document.createElement('button')
    tile.type='button'
    tile.className='sets-tile'
    tile.setAttribute('aria-keyshortcuts',shortcut)
    const img=document.createElement('img')
    img.src='./art/'+art+'.webp'
    img.alt=''
    img.draggable=false
    const key=document.createElement('kbd')
    key.textContent=shortcut
    key.setAttribute('aria-hidden','true')
    const title=document.createElement('span')
    title.textContent=name
    tile.append(img,key,title)
    tile.onclick=()=>choose(index)
    grid.append(tile)
    return tile
  })
  let last='',lastPercent=-1
  return ({active,next,following,phase,progress,bars,external,playing}:SetState)=>{
    const idle=phase==='idle'
    const pendingPanel=following>=0&&following!==(idle?active:next)?performances[following]:null
    const length=bars===1||bars===4?bars:2
    const signature=[active,next,following,phase,length,external,playing].join('/')
    if(signature!==last){
      last=signature
      lastPercent=-1
      const name=performances[next]?.name??'set'
      host.dataset.phase=phase
      fade.hidden=!idle||external
      select.disabled=fade.hidden
      if(select.value!==String(length))select.value=String(length)
      stop.hidden=phase!=='loading'
      status.textContent=pendingPanel?(idle?'Panel → ':'Up next · ')+pendingPanel.name:
        phase==='loading'?'Loading '+name:
        phase==='queued'?'Queued · '+name:
        phase==='fading'?'Fading to '+name:
        external?'Choose Internal to switch sets':playing?'Switch set':'Open set'
      buttons.forEach((button,i)=>{
        const current=active===i,pending=!idle&&next===i
        const item=performances[i]
        button.setAttribute('aria-current',String(current))
        button.classList.toggle('sets-next',pending)
        button.classList.toggle('sets-follow',item===pendingPanel)
        button.disabled=current||external||!idle
        const action=current?'Current set':pending?'Next set':external?'Live MIDI':playing?'Crossfade to':'Open'
        button.title=action+' · '+item.name+' · '+(item.art==='origin'?'Visual only':item.bpm+' BPM')
      })
    }
    // Keep progress out of the live region so the phase is announced just once.
    const value=Number.isFinite(progress)?Math.round(Math.min(1,Math.max(0,progress))*100):0
    if(value===lastPercent)return
    lastPercent=value
    const show=phase==='fading'||phase==='loading'&&value>0
    percent.hidden=!show
    if(show)percent.textContent=value+'%'
    host.style.setProperty('--set-progress',show?value+'%':'0%')
  }
}

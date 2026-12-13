// Overview and navigation. Hub state is read-only here. All commands go through the console adapter.
window.PFEnsemble=function(io){
 'use strict';
 const $=id=>document.getElementById(id),el=(tag,cls,txt)=>{const n=document.createElement(tag);n.className=cls||'';if(txt!=null)n.textContent=txt;return n;};
 const say=(node,t)=>{if(node.textContent!==t)node.textContent=t;};
 const show=(id,t)=>say($(id),t);
 const on=(id,fn)=>$(id).onclick=fn;
 const num=n=>String(n).padStart(2,'0'),pct=n=>Math.round((Number(n)||0)*.1);
 const swatch=['#93debd','#9ed3ed','#efadb3','#e9c37e'];
 const s=io.state();
 let picked='',device=null,page='',connection,last=-Infinity,navTime=-Infinity,lastOrder='',drag=null;
 const rows=new Map();
 function open(name){io.go(name);}
 function select(uid){
   if(picked===uid)return;
   picked=uid;traces.forEach(t=>t.samples.length=0);last=-Infinity;
 }
 function current(){return [...s.panels.values()].find(p=>p.uid===picked);}
 function pattern(p){return p.pn||s.names[p.pat]||(p.pat!=null?'Slot '+(p.pat+1):'—');}
 function name(p){return '#'+num(p.id)+'  '+(p.n||(io.isScreen(p)?'Screen':'Panel'));}
 const traces=swatch.map((color,i)=>{
   const card=el('div','en-trace'),header=el('div'),out=el('output'),canvas=el('canvas');
   canvas.width=374;canvas.height=80;canvas.setAttribute('aria-hidden','true');
   card.style.setProperty('--trace',color);header.append(el('span','','K'+(i+1)),out);
   const bar=el('input','en-fader');
   bar.type='range';bar.min=0;bar.max=1000;bar.step=1;bar.disabled=true;
   bar.setAttribute('aria-label','Set K'+(i+1)+' on selected device only');
   bar.onpointerdown=()=>{drag={uid:picked,i};};
   bar.oninput=()=>{
    const p=current();
    if(!p||!p.on||!io.connected()||bar.disabled||drag&&drag.uid!==p.uid)return;
    io.control(p,i,+bar.value);touched=performance.now()+360;say(out,pct(+bar.value)+'%');
   };
   let touched=0;
   bar.onblur=bar.onpointercancel=bar.onpointerup=()=>{drag=null;};
   card.append(header,canvas,bar);$('en-traces').append(card);
   return {out,c:canvas.getContext('2d'),color,samples:[],bar,get held(){return drag?.i===i||performance.now()<touched;}};
 });
 function drawKnob(t,value){
   const {out,c,color,samples:a}=t,fresh=Number.isFinite(value);
   say(out,fresh?pct(value)+'%':'—');
   if(!fresh){c.clearRect(0,0,374,80);a.length=0;return;}
   if(a.length===72&&a.every(x=>x===value))return;
   a.push(value);if(a.length>72)a.shift();
   c.clearRect(0,0,374,80);c.lineWidth=1;c.strokeStyle='#ffffff17';
   for(const y of [8,40,72]){c.beginPath();c.moveTo(0,y);c.lineTo(374,y);c.stroke();}
   c.strokeStyle=color;c.lineWidth=3;c.beginPath();
   a.forEach((v,i)=>{const x=366-(a.length-1-i)*5.1,y=72-v*.064;if(!i)c.moveTo(x,y);else c.lineTo(x,y);});
   c.stroke();c.fillStyle=color;c.beginPath();c.arc(366,72-value*.064,5,0,Math.PI*2);c.fill();
 }
 function make(p){
   const root=el('button','en-line en-device'),title=el('span','en-who'),dot=el('i'),label=el('b'),pn=el('span','en-pn'),
    needles=el('span','en-needles'),link=el('span','en-link'),status=el('span','en-state');
   title.append(dot,label);
   const bars=swatch.map(h=>{const rail=el('i'),inner=el('i');rail.append(inner);inner.style.background=h;needles.append(rail);return inner;});
   root.append(title,pn,needles,link,status);root.onclick=()=>select(p.uid);
   root.ondblclick=()=>{const q=current();if(q)io.inspect(q);};
   return {root,label,pn,bars,link,status};
 }
 function row(p){
   if(!rows.has(p.uid))rows.set(p.uid,make(p));
   const r=rows.get(p.uid),scr=io.isScreen(p),state=!p.on?'Offline':p.sl?'Sleeping':io.solo(p)?'Show':p.ok?'In sync':'Syncing';
   r.root.classList.toggle('offline',!p.on);r.root.classList.toggle('screen',scr);
   r.root.classList.toggle('en-moving',p.on&&performance.now()-(s.flash.get(p.i)||-Infinity)<430);
   const pressed=String(p.uid===picked);
   if(r.root.getAttribute('aria-pressed')!==pressed)r.root.setAttribute('aria-pressed',pressed);
   say(r.label,name(p));say(r.pn,pattern(p));say(r.link,p.l?'Linked':'Solo');say(r.status,state);
   r.bars.forEach((b,i)=>{const v=p.on?p.k?.[i]:0;b.style.width=pct(v)+'%';});
   return r.root;
 }
 function inspect(p){
   const real=p&&!io.isScreen(p),usable=p?.on&&io.connected();
   const screen=p&&!real,here=screen&&io.display?.()?.uid===p.uid;
   $('en-display-connect').hidden=!screen||!!p.on&&!here;
   $('en-display-connect').disabled=!io.connected();
   $('en-find').hidden=$('en-settings').hidden=!!screen;
   if(screen)show('en-display-connect',here?'Screen options':'Connect screen #'+p.id+' ↗');
   $('en-find').disabled=!real||!usable;$('en-settings').disabled=!real||!usable||s.mode==='demo';
   show('en-find',p?.idf?'Stop identifying':'Identify');
   $('en-inspect').disabled=!p;
   show('en-title',p?name(p):'Select a panel');
   const notes=p?[p.on?pattern(p):'Last seen with '+pattern(p),p.pc?p.pc+' slots':'',p.on&&p.fps?p.fps+' fps':'',
    p.on&&real&&p.rssi<0?p.rssi+' dBm':'',p.on&&p.br?'Brightness '+Math.round(p.br/2.55)+'%':'',
    p.on&&p.hands!=null?p.hands+' hand turns':''].filter(Boolean):[];
   show('en-meta',p?notes.join('   ·   '):'Connect the hub over USB or Wi-Fi, or choose Demo to try virtual panels.');
   traces.forEach((t,i)=>{
    t.bar.disabled=!usable||!!(s.cfg?.k4&&i===3)||!Number.isFinite(p?.k?.[i]);
    if(!t.held)t.bar.value=p?.on?p.tk?.[i]??p.k?.[i]??0:0;
    drawKnob(t,p?.on?p.k?.[i]:undefined);
    if(t.held)say(t.out,pct(+t.bar.value)+'%');
    if(s.cfg?.k4&&i===3)say(t.out,'Pattern');
   });
   show('en-source-label',!p?'':here?'This computer · audience output':screen&&!p.on?'Saved screen · reconnect to reuse its place and links.':!usable?'Offline':!real?'Remote screen':s.cfg?.k4?'K4 selects patterns':'Live knob values');
 }
 function devices(){
   const all=[...s.panels.values()].sort((a,b)=>+io.isScreen(a)-+io.isScreen(b)||a.id-b.id);
   const panels=all.filter(p=>!io.isScreen(p)),live=panels.filter(p=>p.on).length;
   const term=$('en-search').value.trim().toLowerCase(),filter=$('en-filter').value;
   const list=all.filter(p=>(filter==='all'||(filter==='online'&&p.on)||(filter==='offline'&&!p.on)||(filter==='linked'&&p.l)||(filter==='screens'&&io.isScreen(p)))&&(!term||(name(p)+' #'+p.id+' '+pattern(p)).toLowerCase().includes(term)));
   if(!list.some(p=>p.uid===picked))select((list.find(p=>p.on)||list[0])?.uid||'');
   show('en-online',live+' / '+panels.length+(s.mode==='demo'?' virtual':'')+(panels.length===1?' panel':' panels')+' online');
   const screens=all.filter(p=>p.on&&io.isScreen(p)).length;
   show('en-count',list.length!==all.length?list.length+' shown':screens?'＋ '+screens+' screen'+(screens>1?'s':''):'');
   const order=list.map(p=>p.uid).join(',');
   const built=list.map(row);
   $('panels-page').classList.toggle('few',list.length<=4);
   if(order!==lastOrder){$('en-list').replaceChildren(...built);lastOrder=order;
    for(const key of rows.keys())if(!all.some(p=>p.uid===key))rows.delete(key);}
   $('en-none').hidden=!!list.length;
   if(!list.length)show('en-none',all.length?'No matching devices. Try another name or filter.':'No panels yet. Select Add panels to connect your first device.');
   device=current();inspect(device);
 }
 const scenes=Array.from({length:8},(_,i)=>{
   const b=el('button'),a=el('span','',num(i+1)),n=el('strong');
   b.append(a,n);b.onclick=()=>{if(io.connected()&&s.scn.u[i])io.recall(i);};
   $('en-scenes').append(b);return {b,n};
 });
 function rack(){
   const sc=s.scn,sim=s.mode==='demo',up=io.connected(),m=s.midiOut;
   let used=0;
   scenes.forEach(({b,n},i)=>{
    const filled=sc.u[i]>0;
    if(filled)used++;
    say(n,filled?sc.n[i]||'Scene '+(i+1):'Empty');
    b.disabled=!filled||!up;b.setAttribute('aria-pressed',String(filled&&sc.cur===i));
    b.title=filled?'Recall panel scene '+(i+1):'Save a scene on the map';
   });
   show('en-scene-hint',used?'Recall saved patterns and knob settings.':'Save panel patterns and knobs in Map → Scenes.');
   show('en-mode',!up?'HUB OFFLINE':sim?'DEMO  /  SIMULATED DEVICES':s.mode==='usb'?'USB HUB  /  LIVE':'WI-FI HUB  /  LIVE');
   show('en-usb',!up?'Offline':sim?'Simulated':!m?'No report':!m.on?'Inactive':m.wait>3000?'Waiting':m.queued?m.queued+' queued':'Enabled');
   const graph=up?io.graph():null;
   show('en-nodes',!graph?'Open nodes ↗':graph.en?graph.on?'Nodes active ↗':'Nodes on ↗':'Default mapping ↗');
   show('en-midi-note',!up?'Connect a hub to monitor MIDI.':sim?'The demo uses virtual panels. Switch to USB for hardware MIDI.':graph?.en?'The hub is using the active node graph.':'Open MIDI to check the channel map and incoming controller values.');
   const trouble=up?io.issues():[];
   $('en-issue').hidden=!trouble.length;
   if(trouble.length){show('en-issue',trouble.map(t=>t[1]).join('   ·   '));$('en-issue').title=trouble.map(t=>t[2]).join(' ');}
 }
 const go={map:'stage',setup:'setup',midi:'midi',nodes:'nodes',patterns:'patterns',shows:'shows'};
 for(const [key,value] of Object.entries(go))on('en-'+key,()=>open(value));
 on('en-inspect',()=>{const p=current();if(p)io.inspect(p);});
 on('en-display-connect',()=>{const p=current();if(p&&io.isScreen(p))io.requestScreen(p.uid);});
 on('en-manage',io.scenes);
 on('en-settings',()=>{const p=current();if(p)io.calibrate(p.uid);});
 on('en-find',()=>{const p=current();if(p?.on&&io.connected())io.identify(p);});
 on('page-panels',()=>open('panels'));on('page-midi',()=>open('midi'));
 $('en-search').oninput=$('en-filter').onchange=()=>{last=-Infinity;devices();};
 const prefs=$('en-tools');
 document.addEventListener('pointerdown',e=>{if(!prefs.contains(e.target))prefs.open=false;});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')prefs.open=false;});
 function tick(now){
   if(document.hidden)return;
   if(page!=='panels'||now-last<105)return;last=now;
   if(connection!==s.transport){
     connection=s.transport;select('');rows.clear();$('en-list').replaceChildren();lastOrder='';
   }
   devices();rack();
 }
 return {tick,page(to){
   page=to;last=navTime=-Infinity;prefs.open=false;
   $('panels-page').hidden=to!=='panels';$('midi-page').hidden=to!=='midi';
   document.body.dataset.workspace=to;tick(performance.now());
 }};
};

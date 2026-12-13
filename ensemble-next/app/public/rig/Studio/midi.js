// Patternflow Ensemble • MIDI workspace
window.PFMidiDesk = function PFMidiDesk(host, io) {
  'use strict';
  // Read existing console observations. Do not add another serial client,
  // claim Nodes' monitor, forward MIDI, or request port access on startup.
  host.innerHTML = `
    <section class="md-head">
      <h2>MIDI monitor</h2><span id="md-link"></span>
      <div class="md-flex"></div>
      <button type="button" id="md-stage" class="bare">Map ↗</button>
      <button type="button" id="md-nodes" class="outline">Edit hub graph ↗</button>
    </section>
    <div class="md-layout">
      <div class="md-left">
        <section class="md-box md-panel" aria-labelledby="md-target-title">
          <div class="md-row">
            <h3 id="md-target-title">Panel targets</h3>
            <select id="md-panel" aria-label="Panel or screen"></select>
          </div>
          <div id="md-target-info" class="md-sub"></div>
          <div class="md-strip md-labels" aria-hidden="true"><span>Knob</span><span>CC in</span><span>CC out</span><span>Target</span><span>Value</span></div>
          <div id="md-ranges"></div>
          <div class="md-row md-foot">
            <span id="md-pattern"></span><span id="md-bright"></span>
          </div>
        </section>
        <section class="md-box md-routing" aria-labelledby="md-route-title">
          <div class="md-row">
            <h3 id="md-route-title">Hub routing</h3>
            <span id="md-route-state"></span>
            <button type="button" class="bare" id="md-refresh">Read hub</button>
          </div>
          <p class="md-sub" id="md-summary"></p>
          <div id="md-plain">
            <div><b>CH 01–15</b><span>One panel per channel</span></div>
            <div><b>CH 16</b><span>All panels in · shared gestures out</span></div>
            <div><b>CC 24–27</b><span>Relative input · 63 down, 64 hold, 65 up</span></div>
            <div><b>CC 28 / PC</b><span>Brightness / pattern number</span></div>
          </div>
          <div id="md-patch" hidden>
            <div class="md-row">
              <select aria-label="CC wired in the hub graph" id="md-cc"></select>
              <input type="range" aria-label="CC test value" id="md-value" min="0" max="127" value="64">
              <output for="md-value" id="md-test-val">64</output>
              <button type="button" id="md-test">Test CC</button>
            </div>
            <p class="md-sub">Tests the selected Nodes input on the hub. No USB MIDI message is sent.</p>
          </div>
          <div id="md-power-line" hidden><button type="button" id="md-power"></button>
            <span class="md-sub">Changes MIDI input for the whole hub.</span>
          </div>
          <div class="md-scenes">
            <label for="md-scene">Scene recall <small>CH 16 · Note On</small></label>
            <select id="md-scene" aria-label="Saved hub scene"></select>
            <button type="button" id="md-recall">Recall</button>
          </div>
        </section>
      </div>
      <section class="md-box md-activity" aria-labelledby="md-monitor-title">
        <div class="md-row">
          <h3 id="md-monitor-title">Activity</h3>
          <span id="md-count" class="md-quiet"></span>
          <button type="button" id="md-pause" aria-pressed="false">Pause</button>
          <button type="button" id="md-clear" class="bare">Clear</button>
        </div>
        <div class="md-stats">
          <div><small>Hub USB MIDI</small><b id="md-usb"></b></div>
          <div><small>Sent</small><b id="md-sent"></b></div>
          <div><small>Queued</small><b id="md-queued"></b></div>
          <div><small>Waiting</small><b id="md-wait"></b></div>
        </div>
        <div class="md-port">
          <div class="md-row">
            <label for="md-input">MIDI input</label>
            <select id="md-input" hidden></select>
            <button type="button" id="md-listen">Choose port</button>
          </div>
          <p class="md-sub" id="md-permission" role="status">To verify outbound CCs, listen to the Patternflow Ensemble port. Listening is read-only.</p>
        </div>
        <div class="md-row md-filters">
          <select id="md-source" aria-label="Filter by source">
            <option value="">All signals</option>
            <option value="hub">Hub input</option>
            <option value="port">MIDI port</option>
            <option value="target">Panel targets</option>
          </select>
          <select id="md-channel" aria-label="Filter by MIDI channel"></select>
          <span id="md-last" class="md-quiet"></span>
        </div>
        <div class="md-grid md-labels" aria-hidden="true">
          <span>Time</span><span>Source</span><span>Ch</span><span>Event</span><span>Value</span><span>0 – 127</span>
        </div>
        <div class="md-scroll" tabindex="0" role="region" aria-label="MIDI events, newest first">
          <div id="md-feed" role="list"></div>
          <p id="md-empty">Move a knob or send a CC to the hub.</p>
        </div>
        <p class="md-sub md-key">Targets are calculated from panel settings. USB out shows messages received from the Ensemble port.</p>
      </section>
    </div>`;
  const $ = id => host.querySelector('#md-' + id);
  const fmt = x => String(x).padStart(2,'0');
  const number = v => Number.isInteger(v) && v >= 0 && v < 128;
  const channel = c => Number.isInteger(c) && c >= 1 && c <= 16;
  const ccValue = v => Number.isFinite(v) && v >= 0 && v <= 1000 ? Math.round(v*127/1000) : null;
  const notes = ['C1','C♯1','D1','D♯1','E1','F1','F♯1','G1'];
  const accents = ['#93debd','#9ed3ed','#efadb3','#f3d294'];
  const set = (el, value) => { if (el.textContent !== String(value)) el.textContent = value; };
  const make = (tag,text) => { const el=document.createElement(tag); if(text!=null)el.textContent=text;return el; };
  function choices(el, pairs, fallback='') {
    const signature=JSON.stringify(pairs);
    if (el.dataset.items===signature) return;
    const value=el.value;
    el.replaceChildren(...pairs.map(([v,label])=>new Option(label,String(v))));
    for(const v of [value, fallback]) if(v!=='' && pairs.some(p=>String(p[0])===String(v))) {
      el.value=String(v); break;
    }
    el.dataset.items=signature;
  }
  const online = s => !!s.connected && !s.quiet && (io.connected?.() ?? true);
  const panels = s => online(s) ? [...s.panels.values()].filter(p=>p.on && p.id>0 && p.id<16)
    .sort((a,b)=>a.id-b.id) : [];
  const selected = () => panels(io.state()).find(p=>p.uid===$('panel').value);
  const graph = () => online(io.state()) ? io.graph?.() : null;
  let active=false, frozen=false, prevTick=-Infinity, transport, mode, dirty=true;
  let events=[], seen=new Map();
  let access=null, port=null, request=0, busy=false;
  const padTime = () => {
    const d=new Date();
    return [d.getHours(),d.getMinutes(),d.getSeconds()].map(fmt).join(':');
  };
  function record(kind,source,ch,msg,v,detail) {
    if(frozen || !channel(ch) || !number(v))return;
    events.unshift({kind,source,ch,msg,v,detail,time:padTime(),at:performance.now()});
    if(events.length>128)events.length=128;
    dirty=true;
  }
  function session(s) {
    if (s.transport===transport && s.mode===mode) return;
    transport=s.transport; mode=s.mode;
    seen.clear(); events=[]; dirty=true;
    for(const f of ranges)f.until=0;
  }
  // "mi" can be a wire event, a controller edit in Nodes or a recalled
  // graph value. The hub supplies no originating device for those messages.
  function hear(m) {
    if(!m || m.studio || !['mi','p','gone','hello','err'].includes(m.t)) return;
    const s=io.state();session(s);
    if(m.t==='hello'){seen.clear();return;}
    if(m.t==='gone'){seen.delete(m.i);return;}
    if(m.t==='err' && active && ['midi','graph','set'].includes(m.c)){
      io.toast(m.m || 'The hub rejected that change.');return;
    }
    const demo=s.mode==='demo';
    if(m.t==='mi' && number(m.cc)) {
      record('hub', demo?'Demo CC':'Hub input',m.ch,'CC '+m.cc,m.v,
        m.ch===16 && m.cc===85?'Hub monitor · Aurora beat input':'Hub monitor · Includes Nodes and scene values');
    }
    if(m.t!=='p' || !Array.isArray(m.tk))return;
    const previous=seen.get(m.i);
    if(!m.on || !m.uid || m.id>15){seen.delete(m.i);return;}
    const next=m.tk.slice(0,4).map(ccValue);
    seen.set(m.i,{uid:m.uid,id:m.id,k:next});
    if(!previous || previous.uid!==m.uid || previous.id!==m.id)return;
    for(let k=0;k<4;k++)if(number(previous.k[k]) && next[k]!==previous.k[k]) {
      if(k===3 && s.cfg?.k4)continue;
      const kind=io.isScreen?.(m)?'Screen':'Panel';
      record('target',(demo?'Demo ':'')+'Target '+fmt(m.id),m.id,'CC '+(24+k),next[k],
        `${kind} ${m.id} · ${m.n||m.pn||'Target'} · K${k+1} · Scaled from 0–1000`);
    }
  }

  const ranges=accents.map((color,k)=>{
    const line=make('div');line.className='md-strip md-control';
    line.style.setProperty('--md-accent',color);
    const label=make('label','K'+(k+1)), input=make('input'), out=make('output','—');
    input.type='range';input.min='0';input.max='127';input.step='1';input.id='md-knob-'+k;
    input.disabled=true;label.htmlFor=input.id;out.setAttribute('for',input.id);
    const incoming=make('span',20+k), outgoing=make('span',24+k);
    line.append(label,incoming,outgoing,input,out);$('ranges').append(line);
    const row={line,input,out,incoming,until:0};
    input.oninput=()=>{
      const p=selected(), value=+input.value;
      if(!active || !p || row.uid!==p.uid || !number(value) || (k===3 && io.state().cfg?.k4))return;
      set(out,value);
      row.until=performance.now()+230;
      // This is a direct panel edit. A "midi" console command would go
      // to Nodes' graph alone, bypassing the normal channel map.
      io.send({c:'set',to:p.uid,kn:k,v:Math.round(value*1000/127)});
    };
    return row;
  });
  function paintPanel(s, now) {
    const ps=panels(s);
    const options=ps.map(p=>[p.uid,`Ch ${fmt(p.id)} · ${p.n || (io.isScreen?.(p)?'Screen':'Panel '+p.id)}`]);
    choices($('panel'),options.length?options:[['','No panels online']],ps.find(p=>!io.isScreen?.(p))?.uid);
    const p=ps.find(t=>t.uid===$('panel').value);
    $('panel').disabled=!ps.length;
    const patch=graph()?.en;
    set($('target-info'),!p?'Connect a panel or open a screen to see its controls.':
      `${s.mode==='demo'?'Demo · ':''}Sliders set this ${io.isScreen?.(p)?'screen':'panel'} directly. `+
      (patch?'Nodes handles incoming CCs.':'CC in shows the standard absolute map.'));
    ranges.forEach((r,k)=>{
      const blocked=k===3 && s.cfg?.k4;
      const v=p && ccValue(p.tk?.[k]);
      r.input.disabled=!p || !!blocked || !number(v);
      set(r.incoming,patch?'—':20+k);
      if(now>=r.until || p?.uid!==r.uid || r.input.disabled) {
        r.input.value=r.input.disabled?'0':String(v);
        set(r.out,blocked?'PC':number(v)?v:'—');
        r.uid=p?.uid;
      }
      r.input.setAttribute('aria-label',`K${k+1} · ${p ? 'Channel '+p.id : 'No panel'} · Target`);
      r.line.title=blocked?'K4 changes the pattern on this hub.':`Set K${k+1} between 0 and 127`;
    });
    const pc=p?.tp>=0?p.tp:p?.pat;
    set($('pattern'),number(pc)?`PC ${pc} · ${(p.pat===pc && p.pn)||s.names?.[pc]||'Pattern '+(pc+1)}`:'Program —');
    set($('bright'),p?.br?`Brightness ${Math.round(p.br/255*100)}%`:'Brightness —');
  }

  function paintRoutes(s) {
    const g=graph(), wired=!!g?.en, known=g?.en != null;
    const list=(g?.cc||[]).filter(c=>Array.isArray(c) && channel(c[0]) && number(c[1]));
    const enabled=online(s);
    $('refresh').disabled=!enabled;
    set($('route-state'),known?(wired?'Nodes on':'Standard map'):'Unverified');
    $('route-state').dataset.on=String(known);
    set($('summary'),!known?(enabled?'Read the hub to check its current map. Standard assignments are shown below.':'Standard assignments · Connect a hub to check routing.'):
      wired?(list.length?'Only controllers wired in Nodes drive the panels.':'Nodes is on without any CC inputs.'):
      'The standard map accepts absolute CC 20–23 and relative CC 24–27.');
    $('plain').hidden=wired;
    $('patch').hidden=!wired || !list.length;
    choices($('cc'),list.map(([ch,cc])=>[ch+'-'+cc,`Ch ${fmt(ch)} · CC ${cc}`]));
    $('power-line').hidden=!known || (!wired && !g?.len) || !io.power;
    set($('power'),wired?'Use standard map':'Enable Nodes');
    $('power').disabled=!known || (!wired && !list.length);
    const sceneOptions=[];
    for(let i=0;i<8;i++)if(s.scn?.u?.[i]>0) {
      sceneOptions.push([i,`${notes[i]} · ${36+i} · ${s.scn.n?.[i] || 'Scene '+(i+1)}`]);
    }
    choices($('scene'),sceneOptions.length?sceneOptions:[['','No saved scenes']],s.scn?.cur);
    $('recall').disabled=$('scene').disabled=!enabled || !sceneOptions.length;
    $('recall').title='Recall the selected hub scene, including its saved routing';
  }
  $('refresh').onclick=()=>{if(active && online(io.state()))io.send({c:'graph',op:'get'});};
  $('power').onclick=()=>{
    const g=graph();
    if(!active || g?.en==null || (!g.en && !g.cc?.length))return;
    io.power?.(!g.en);
  };
  $('stage').onclick=()=>io.go('stage');
  $('nodes').onclick=()=>io.go('nodes');
  $('panel').onchange=()=>paintPanel(io.state(),performance.now());
  $('value').oninput=()=>set($('test-val'),$('value').value);
  $('test').onclick=()=>{
    const g=graph(),[ch,cc]=$('cc').value.split('-').map(Number), v=+$('value').value;
    if(active && g?.en && g.cc?.some(pair=>pair[0]===ch && pair[1]===cc) && number(v))
      io.send({c:'midi',ch,cc,v});
  };
  $('recall').onclick=()=>{
    const s=io.state(), slot=+$('scene').value;
    if(active && online(s) && $('scene').value!=='' && s.scn?.u?.[slot]>0)
      io.send({c:'midi',ch:16,note:36+slot,v:100});
  };

  // A port is opened only after the user explicitly selects Listen.
  // Read CC and program changes only. Never enumerate or write outputs.
  function portMessage(e) {
    if(!active || !port || e.target!==port)return;
    const [status,a,b]=e.data, ch=(status&15)+1, type=status&240;
    const detail=port.name||'MIDI port';
    const label=/patternflow.*ensemble/i.test(detail)?'USB out':'Port in';
    if(type===176 && number(a))record('port',label,ch,'CC '+a,b,detail);
    if(type===192)record('port',label,ch,'PC',a,detail);
  }
  function stopPort() {
    request++;busy=false;
    const p=port;port=null;
    if(p){
      p.removeEventListener('midimessage',portMessage);
      p.close().catch(()=>{});
    }
  }
  function ports(message='') {
    const selector=$('input'), btn=$('listen');
    const devices=access?[...access.inputs.values()].filter(p=>p.state==='connected'):[];
    if(port && !devices.includes(port)){stopPort();message='MIDI input disconnected.';}
    selector.hidden=!devices.length;
    choices(selector,devices.map(p=>[p.id,p.name||'MIDI input']),devices.find(p=>/patternflow.*ensemble/i.test(p.name))?.id);
    selector.disabled=busy || !!port;
    btn.disabled=busy;
    set(btn,busy?'Opening…':port?'Stop listening':devices.length?'Listen':access?'Scan again':'Choose port');
    btn.classList.toggle('outline',!!port);
    set($('permission'),message || (port?'Listening to CC and Program Change. Leaving MIDI closes the port.':
      devices.length?'Select the Ensemble input to check USB output. Close it here if your DAW needs exclusive access.':
      access?'No MIDI inputs found. Connect a device and scan again.':
      'To verify outbound CCs, listen to the Patternflow Ensemble port. Listening is read-only.'));
  }
  $('listen').onclick=async()=>{
    if(busy || !active)return;
    if(port){stopPort();ports();return;}
    if(!navigator.requestMIDIAccess){ports('Web MIDI is unavailable. Use Chrome in a secure context.');return;}
    const token=++request;
    const chosen=access?.inputs.get($('input').value);
    busy=true;ports();
    try {
      if(!chosen) {
        const api=await navigator.requestMIDIAccess({sysex:false});
        if(token!==request || !active)return;
        access=api;
      } else {
        await chosen.open();
        if(token!==request || !active){if(chosen!==port)await chosen.close();return;}
        port=chosen;port.addEventListener('midimessage',portMessage);
      }
      busy=false;ports();
    } catch(err) {
      if(token!==request)return;
      busy=false;
      ports(err.name==='NotAllowedError'?'MIDI access was declined. Check browser permissions.':
        'Could not open that input. Check the cable or close the port in other apps.');
    }
  };
  choices($('channel'),[['','All channels'],...Array.from({length:16},(_,i)=>[i+1,'Ch '+fmt(i+1)])]);
  $('source').onchange=$('channel').onchange=()=>{dirty=true;paintFeed(performance.now());};
  $('clear').onclick=()=>{events=[];dirty=true;paintFeed(performance.now());};
  $('pause').onclick=()=>{
    frozen=!frozen;set($('pause'),frozen?'Resume':'Pause');
    $('pause').setAttribute('aria-pressed',String(frozen));
    dirty=true;paintFeed(performance.now());
  };
  let lastSignal=0;
  function paintFeed(now) {
    if(dirty) {
      dirty=false;
      const ch=+$('channel').value, kind=$('source').value;
      const subset=events.filter(e=>(!kind||kind===e.kind)&&(!ch||ch===e.ch));
      lastSignal=subset[0]?.at||0;
      set($('count'),subset.length>48?'Latest 48':`${subset.length} event${subset.length===1?'':'s'}`);
      const rows=subset.slice(0,48).map(e=>{
        const row=make('div');row.className='md-grid md-event';row.setAttribute('role','listitem');
        row.dataset.source=e.kind; row.title=e.detail;
        const bar=make('i');bar.setAttribute('aria-hidden','true');bar.style.setProperty('--v',e.v/127);
        row.append(make('time',e.time),make('span',e.source),make('span',fmt(e.ch)),make('span',e.msg),make('b',e.v),bar);
        row.setAttribute('aria-label',`${e.time}, ${e.source}, ${e.detail}, Channel ${e.ch}, ${e.msg}, ${e.v}`);
        return row;
      });
      $('feed').replaceChildren(...rows);
      $('empty').hidden=!!rows.length;
      set($('empty'),frozen?'Capture paused.':kind||ch?'No matching events.':'Move a knob or send a CC to the hub.');
    }
    set($('last'),frozen?'Paused':!lastSignal?'Waiting':now-lastSignal<1100?'Receiving':Math.round((now-lastSignal)/1000)+' s ago');
    $('last').dataset.on=String(!frozen && !!lastSignal && now-lastSignal<1100);
  }
  let nextPoll=0;
  function tick(now=performance.now()) {
    if(!active || now-prevTick<100)return;
    prevTick=now;
    const s=io.state();session(s);
    const live=online(s), demo=s.mode==='demo';
    set($('link'),!live?'Disconnected':demo?'Demo · virtual panels':s.mode==='wifi'?'Hub via Wi-Fi':'Hub via USB');
    $('link').dataset.on=String(live && !demo);
    const info=live && !demo ? s.midiOut : null;
    set($('usb'),!info?(demo?'Demo':'—'):!info.on?'Offline':info.wait>3000?'Waiting':'Online');
    set($('sent'),info?.sent?.toLocaleString()??'—');
    set($('queued'),info?.queued??'—');
    set($('wait'),info?((info.wait||0)/1000).toFixed(1)+' s':'—');
    paintPanel(s,now);paintRoutes(s);paintFeed(now);
    if(access && !busy && now>nextPoll){nextPoll=now+1500;ports();}
  }
  function page(on) {
    const was=active;
    active=!!on;
    if(!active){if(was){stopPort();ports();}return;}
    prevTick=-Infinity;dirty=true;tick(performance.now());
  }
  return {page,tick,hear};
};


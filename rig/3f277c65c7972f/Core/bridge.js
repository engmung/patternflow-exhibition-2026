window.PFRigBridge = function PFRigBridge(io) {
  'use strict';
  const $ = id => document.getElementById('project-' + id);
  const ports = io.pages;
  const S = io.state;
  const panels = () => Array.from(S().panels.values());
  let session = 0;
  const arrivals = new WeakMap();
  // The hub republishes idle devices every two seconds. An old snapshot
  // retained in the map after a cable drop is not a live macro source.
  function fresh(p) {
    if (S().mode === 'demo') return true;
    const row = arrivals.get(p);
    return row?.session === session && performance.now() - row.at < 6000;
  }
  const live = uid => typeof uid === 'string' && uid && uid !== 'all' && io.connected() &&
    panels().find(p => p.on && p.uid === uid);
  const integer = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
  const count = (n, unit) => n + ' ' + unit + (n === 1 ? '' : 's');
  const short = (s, max = 64) => typeof s === 'string' ? s.slice(0, max) : '';
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  let port = null, last = -Infinity, previous = '', graphTimer, staged = null;
  let lastFrame = -Infinity;
  const post = data => port?.postMessage(data);
  const report = e => {
    const message = short(e.message, 180) || 'Could not read this project.';
    post({type:'error', message});
    io.toast(message);
  };

  const screen = window.PFRigScreen(io, message => report(new Error(message)));
  window.addEventListener('pagehide',screen.stop);
  const patternIndex = n => integer(n,0,254) ? n : -1; // 255 means no pattern
  const patternCount = p => integer(p.pc,0,255) ? p.pc : 0;
  // Every inventory belongs to one physical panel and one live link. The
  // hub's global names table cannot tell us what that panel has installed.
  const catalogs = new Map();
  function invalidateCatalog(uid) {
    if (uid === undefined) {
      catalogs.clear();
      post({type:'catalog-invalidated'});
    } else if (catalogs.delete(uid)) post({type:'catalog-invalidated',uid});
  }
  function current(uid) {
    const entry = catalogs.get(uid);
    if (!entry) return;
    const p = live(uid);
    if (entry.session === session && entry.transport === S().transport && p && fresh(p) &&
        entry.pc === patternCount(p)) return entry;
    invalidateCatalog(uid);
  }
  function seen(p) {
    const old = S().panels.get(p.i);
    if (old && (old.uid !== p.uid || !fresh(old))) invalidateCatalog(old.uid);
    const entry = catalogs.get(p.uid);
    if (entry && (!p.on || patternCount(p) !== entry.pc)) invalidateCatalog(p.uid);
    arrivals.set(p,{session,at:performance.now()});
  }
  function selected(uid, from) {
    assert(from === session && S().transport && io.connected(), 'The hub connection changed. Check the panels again.');
    assert(!io.uploading(), 'Wait for the current transfer to finish.');
    const p = live(uid);
    assert(p && fresh(p) && /^[0-9a-f]{12}$/i.test(uid), 'The selected panel is offline.');
    return p;
  }
  async function catalog(uid, from, refresh) {
    const p = selected(uid, from);
    assert(!io.isScreen(p), 'Choose a physical panel to read its patterns.');
    const cached = current(uid);
    // An explicit rescan checks for same-count changes installed elsewhere.
    // While it runs, recall must not fall back to the previous list.
    // The installed slots can be cached, the current selection cannot.
    if (cached && !cached.items) return cached.pending;
    if (cached && !refresh) return {items:cached.items};
    const entry = {session,transport:S().transport,pc:patternCount(p)};
    catalogs.set(uid,entry);
    const check = () => {
      selected(uid,from);
      assert(current(uid) === entry, 'This pattern list is out of date. Check again.');
    };
    entry.pending = io.panelList(uid,check).then(({items,active}) => {
      check();
      const indices = new Set();
      assert(Array.isArray(items) && items.length <= 255, 'Invalid panel pattern list.');
      entry.items = items.map(({index,name,module}) => {
        assert(integer(index,0,254) && (!entry.pc || index < entry.pc) && !indices.has(index) &&
          typeof name === 'string' && name.trim() && name.length <= 128 && !/[\x00-\x1f\x7f]/.test(name) &&
          typeof module === 'string' && /^[A-Za-z0-9_-]{0,64}$/.test(module),
          'The panel reported an invalid pattern. Check the installed set.');
        indices.add(index);
        return {index,name,module};
      });
      // A follower may report its desired slot in pat before the driver
      // loads it. Only a fresh firmware response names the current slot.
      return indices.has(active) ? {items:entry.items,active} : {items:entry.items};
    }).catch(error => {
      if (catalogs.get(uid) === entry) catalogs.delete(uid);
      throw error;
    });
    return entry.pending;
  }
  function recall({uid,ref,index,name,module,session:from}) {
    const p = selected(uid,from);
    if (io.isScreen(p)) {
      const display = screen.display();
      assert(display?.heard && display.uid === uid, 'Connect the current Screen first.');
      assert(!io.isScreen(selected(ref,from)), 'Choose a physical reference panel.');
    } else assert(ref === undefined, 'Use the selected panel’s own list.');
    const items = current(ref ?? uid)?.items;
    assert(items?.some(item => item.index === index && item.name === name && item.module === module),
      'Check the installed pattern on this panel again.');
    io.send({c:'set',to:uid,pat:index});
  }
  function tick(now) {
    screen.tick(now);
    if (!port || now - last < 100) return;
    for (const uid of catalogs.keys()) current(uid);
    const s = S(), m = s.midiOut || {};
    const data = {
      type:'status', mode:s.mode, session, total:s.hub?.panels ?? -1,
      connected:io.connected(), k4:!!s.cfg?.k4, display:screen.display(),
      midi:{sent:m.sent || 0, queued:m.queued || 0, wait:m.wait || 0, on:!!m.on},
      panels:panels().map(p => ({
        uid:p.uid, id:p.id, n:p.n || '', on:!!p.on && io.connected() && fresh(p), k:Array.from(p.k || []),
        hands:p.hands || 0, screen:io.isScreen(p), pn:p.pn || '', fps:p.fps || 0,
        pat:patternIndex(p.pat), pc:patternCount(p), tp:patternIndex(p.tp)
      }))
    };
    const key = JSON.stringify(data);
    if (key === previous && now - last < 1000) return;
    previous = key;
    last = now;
    post(data);
  }

  function knobs({uid, k, session:from}) {
    const p = live(uid);
    if (!p || io.isScreen(p) || !fresh(p) || (S().mode !== 'demo' && from !== session) ||
        !Array.isArray(k) || k.length !== 4) return;
    const values = Array.from(k, (v, i) =>
      integer(v, 0, 1000) && !(i === 3 && S().cfg?.k4) ? v : null);
    if (values.some(v => v !== null)) io.send({c:'set', to:p.uid, k:values});
  }

  const graph = () => ({nodes:io.NG.graph.nodes, links:io.NG.graph.links, view:io.NG.view});
  function publishGraph() {
    clearTimeout(graphTimer);
    post({type:'graph', graph:graph()});
  }
  function graphChanged() {
    clearTimeout(graphTimer);
    if (port) graphTimer = setTimeout(publishGraph, 75);
  }

  // Imports only edit the local drawing. The console's explicit Send button commits it.
  function stageGraph(g) {
    const {TYPES, create} = io.PFG;
    const validNodes = Array.isArray(g?.nodes) && g.nodes.length <= 512;
    const validLinks = Array.isArray(g?.links) && g.links.length <= 2048;
    assert(validNodes && validLinks, 'Invalid Nodes drawing.');
    const types = new Map();
    const coordinate = n => Number.isFinite(n) && Math.abs(n) < 1e7;
    const nodes = g.nodes.map(({id, type, x, y, p}) => {
      assert(typeof id === 'string' && /^[\w-]{1,64}$/.test(id) && !(id in {}) && !types.has(id) &&
        Object.hasOwn(TYPES, type) && coordinate(x) && coordinate(y), 'Invalid node.');
      const T = TYPES[type], n = create(type, id, x, y);
      types.set(id, T);
      for (const q of T.params) {
        const v = p?.[q.key];
        if (v == null) continue;
        if (q.kind === 'panels') {
          assert(Array.isArray(v) && v.every(x => integer(x, 0, 65535)), 'Invalid output targets.');
          n.p[q.key] = v.slice();
        } else if (typeof v === 'string' || typeof v === 'boolean' || Number.isFinite(v)) {
          assert(typeof v !== 'string' || v.length <= 4096, 'Node text is too long.');
          n.p[q.key] = v;
        }
      }
      T.ins.forEach((s, i) => {
        const key = 'in' + i;
        if (Number.isFinite(p?.[key])) n.p[key] = p[key];
      });
      return n;
    });
    const links = g.links.map(({a, o, b, i}) => {
      assert(types.has(a) && types.has(b) && integer(o, 0, types.get(a).outs.length - 1) &&
        integer(i, 0, types.get(b).ins.length - 1), 'Invalid node connection.');
      return {a, o, b, i};
    });
    const {x, y, z} = g.view || {};
    io.NG.graph = {nodes, links};
    io.NG.view = coordinate(x) && coordinate(y) && Number.isFinite(z) && z > 0 && z <= 10 ? {x,y,z} : {x:0,y:0,z:1};
    io.keepGraph();
    publishGraph();
    post({type:'staged', what:'graph', count:nodes.length});
  }

  // No device installation is exposed on the port. The native Patterns and Shows
  // pages retain their own target selectors, previews, and confirmation steps.
  async function assets(files) {
    assert(Array.isArray(files) && files.length <= 512, 'Invalid project files.');
    let total = 0;
    const inputs = files.map(({name, bytes}) => {
      assert(typeof name === 'string' && /^[\w .-]{1,120}\.(pfm|json|pfs)$/i.test(name) &&
        bytes instanceof Uint8Array && bytes.length && (total += bytes.length) <= 64 * 1024 * 1024,
        'Invalid pattern or show file.');
      if (/\.pfs$/i.test(name)) assert(io.pfsInfo(bytes), 'Invalid show file.');
      return new File([bytes],name);
    });
    if (inputs.length) await io.addFiles(inputs);
    post({type:'staged', what:'assets', count:inputs.length});
  }
  function localFiles() {
    const files = [], seen = new Set(), names = new Set();
    const add = (name, bytes) => {
      if (!bytes?.length) return;
      let key = name;
      for (let n = 2; names.has(key); n++) key = name.replace(/(\.\w+)$/, '_' + n + '$1');
      names.add(key);
      files.push({name:key, bytes:new Uint8Array(bytes)});
    };
    for (const p of io.P.set) {
      if (!p.pfm) continue;
      add(p.slug + '.pfm', p.pfm);
      add(p.slug + '.json', p.json);
    }
    for (const p of io.P.shows) {
      if (!p.data) continue;
      const key = io.b64(p.data);
      const edited = io.L.shows.find(e => e.src === key);
      add(p.slug + '.pfs', edited ? io.PFS.write(io.effective(edited)) : p.data);
      seen.add(key);
    }
    for (const e of io.L.shows) {
      if (!seen.has(e.src)) add(e.id + '.pfs', io.PFS.write(io.effective(e)));
    }
    return files;
  }

  function capture() {
    const s = S(), sc = s.scn, c = s.cfg;
    const logical = new Map(panels().map(p => [p.uid, p.id]));
    const layout = {
      version:1,
      panels:panels().map(p => ({id:p.id, n:p.n || '', screen:io.isScreen(p),
        x:p.x, y:p.y, z:p.z || 0, r:Array.from(p.r || [0,0,0]), l:!!p.l})),
      wires:io.wireList().map(([i,j]) => [s.panels.get(i).id, s.panels.get(j).id]),
      cfg:c ? {link:c.link, plink:c.plink, wired:c.wired, pwired:c.pwired, speed:c.speed,
        glide:c.glide, k4:c.k4, lock:c.lock, pmin:c.pmin, pmax:c.pmax, k4s:c.k4s} : null
    };
    const scenes = [];
    for (let slot = 0; slot < 8; slot++) {
      if (!sc.u[slot]) continue;
      const d = sc.data[slot];
      const entries = (d?.e || []).filter(row => logical.has(row[0]))
        .map(([uid, pat, ...k]) => ({id:logical.get(uid), pat, k:k.slice(0,4)}));
      const complete = !!d && !sc.part[slot] && d.h === (sc.h[slot] || 0) &&
        entries.length === sc.u[slot] && entries.length === d.e.length;
      scenes.push({slot, name:sc.n[slot] || '', entries, complete, hasNodes:d?.prog != null || (sc.k[slot] != null && sc.k[slot] >= 0)});
    }
    post({type:'capture', files:localFiles(), layout, scenes, graph:graph()});
  }

  // Keep portable project numbers separate from live UIDs until the user confirms.
  const dialog = $('dialog');
  function dismiss() {
    if (dialog.open) dialog.close();
    $('apply').onclick = null;
  }
  function stage({layout, scenes = []}) {
    dismiss();
    if (!layout) {
      staged = null;
      $('open').hidden = true;
      $('summary').textContent = 'Imported layouts and panel scenes appear here for review.';
      return;
    }
    assert(Array.isArray(layout.panels) && layout.panels.length <= 128 &&
      Array.isArray(scenes) && scenes.length <= 8, 'Invalid project layout.');
    const ids = new Set();
    for (const p of layout.panels) {
      assert(integer(p.id, 0, 65535) && !ids.has(p.id) && Array.isArray(p.r) && p.r.length === 3 &&
        [p.x,p.y,p.z,...p.r].every(n => Number.isFinite(n) && Math.abs(n) < 1e6), 'Invalid project device.');
      ids.add(p.id);
    }
    const wires = layout.wires || [];
    assert(Array.isArray(wires) && wires.length <= 4096 &&
      wires.every(([a,b]) => a !== b && ids.has(a) && ids.has(b)), 'Invalid project wire.');
    for (const scene of scenes) {
      assert(integer(scene.slot, 0, 7) && Array.isArray(scene.entries) && scene.entries.length <= ids.size &&
        scene.entries.every(e => ids.has(e.id) && integer(e.pat, 0, 65535) && Array.isArray(e.k) &&
          e.k.length === 4 && e.k.every(v => integer(v, 0, 1000))), 'Invalid project scene.');
    }
    staged = {devices:layout.panels, wires, scenes};
    $('summary').textContent = `${count(ids.size, 'device')} · ${count(scenes.length, 'scene')} · Awaiting review`;
    $('open').hidden = !ids.size;
    post({type:'staged', what:'layout', count:ids.size});
  }
  function line(box, label, control) {
    const row = document.createElement('label');
    row.append(document.createTextNode(label), control);
    $(box).append(row);
    return control;
  }
  function choice(label) {
    const item = document.createElement('input');
    item.type = 'checkbox';
    return line('parts', label, item);
  }
  const targetLabel = p => `${p.screen ? 'Screen' : 'Panel'} ${p.id} ${short(p.n, 32)}`.trim();
  function review() {
    if (!staged) return;
    const {devices, scenes, wires} = staged;
    const sim = S().mode === 'demo';
    const available = panels().filter(p => p.on);
    const mapping = new Map();
    $('match').replaceChildren();
    $('parts').replaceChildren();
    $('from').textContent = (sim ? 'Virtual demo. ' : 'Connected hardware. ') +
      'Match each device by number or choose another. Names, IDs and hub rules stay unchanged.';
    for (const p of devices) {
      const select = line('match',targetLabel(p),document.createElement('select'));
      select.add(new Option('Skip',''));
      for (const t of available.filter(t => io.isScreen(t) === p.screen)) {
        select.add(new Option(targetLabel({...t,screen:p.screen}),t.uid,false,t.id === p.id));
      }
      mapping.set(p.id,select);
    }
    const positions = choice('Positions, rotations and linked state');
    const cables = wires.length ? choice('Add wires between matched devices') : null;
    const empty = slot => S().scn.u[slot] === 0 && !S().scn.n[slot];
    const sceneChoices = scenes.map(s => {
      const target = line('parts', `${short(s.name) || 'Scene ' + (s.slot + 1)}${s.hasNodes ? ' · panels only' : ''}`, document.createElement('select'));
      target.add(new Option(s.complete ? 'Skip' : 'Incomplete scene', ''));
      target.disabled = !s.complete || !s.entries.length;
      if (!target.disabled) {
        for (let i = 0; i < 8; i++) if (empty(i)) target.add(new Option('Empty slot ' + (i+1),i));
        if (target.length === 1) {target.options[0].text = 'No empty slots'; target.disabled = true;}
      }
      return {s,target};
    });

    function plan() {
      const paired = new Map([...mapping].filter(([,el]) => el.value).map(([id,el]) => [id,el.value]));
      const commands = [], slots = new Set();
      assert(io.connected() && paired.size, 'Match at least one connected device.');
      assert(new Set(paired.values()).size === paired.size, 'Choose a different target for each device.');
      assert([...paired.values()].every(live), 'A device left the rig. Close and review again.');
      if (positions.checked) for (const p of devices) {
        if (!paired.has(p.id)) continue;
        commands.push({c:'panel', uid:paired.get(p.id), x:p.x,y:p.y,z:p.z,rx:p.r[0],ry:p.r[1],rz:p.r[2],linked:!!p.l});
      }
      if (cables?.checked) for (const [a,b] of wires) {
        if (paired.has(a) && paired.has(b)) commands.push({c:'wire',a:paired.get(a),b:paired.get(b),on:true});
      }
      for (const {s,target} of sceneChoices) {
        if (!target.value || target.disabled) continue;
        const slot = Number(target.value);
        assert(empty(slot) && !slots.has(slot), 'Use a different empty slot for each scene.');
        slots.add(slot);
        assert(s.entries.every(e => paired.has(e.id)), 'Match all devices used in the selected scene.');
        const entries = s.entries.map(e => [paired.get(e.id),e.pat,...e.k]);
        for (let at = 0; at < entries.length; at += 8) commands.push({c:'scene',op:'put',slot,at,e:entries.slice(at,at+8)});
        if (s.name) commands.push({c:'scene',op:'name',slot,name:short(s.name,31)});
      }
      assert(commands.length, 'Choose the changes to apply. Scene playback assumes the same pattern order.');
      return {commands,slots,paired};
    }
    function check() {
      try {
        const {slots,paired} = plan();
        $('apply').disabled = false;
        $('impact').textContent = `${sim ? 'Demo' : 'Hardware'} · ${paired.size} matched · ${count(slots.size, 'scene')}. ` +
          (slots.size ? 'Verify pattern order first. Node programs are separate.' : 'No scene changes.');
      } catch (e) {
        $('apply').disabled = true;
        $('impact').textContent = e.message;
      }
    }
    dialog.onchange = check;
    $('apply').onclick = () => {
      try {
        const {commands,slots} = plan();
        dismiss();
        for (const slot of slots) io.scnSetDrawing(slot,null);
        for (const command of commands) io.send(command);
        io.toast(sim ? 'Changes sent to Demo.' : 'Changes sent. Check the map and scene slots.');
      } catch (e) { report(e); }
    };
    check();
    dialog.showModal();
  }

  $('open').addEventListener('click', review);
  $('close').addEventListener('click', dismiss);
  let queue = Promise.resolve();
  function receive({data:m}) {
    if (!m) return;
    if (m.type === 'set-catalog' || m.type === 'set-recall') {
      const {type,uid,session,request,index} = m;
      if (!Number.isSafeInteger(request) || request < 0) return;
      const reply = result => post({type,uid,session,request,...result});
      if (type === 'set-catalog') {
        catalog(uid,session,m.refresh === true).then(reply,
          e => reply({items:[],error:short(e.message,180) || 'Could not read the installed patterns.'}));
      } else {
        try { recall(m); reply({index,ok:true}); }
        catch (e) { reply({index,ok:false,error:short(e.message,180) || 'Could not select the pattern.'}); }
      }
      return;
    }
    if (m.type === 'show-usb' && Number.isSafeInteger(m.request)) {
      const reply = result => post({type:'show-usb', request:m.request, result});
      io.showUsb(m.choose === true).then(reply, () => reply('failed'));
      return;
    }
    if (m.type === 'screen-frame') { screen.frame(m.fps); return; }
    if (m.type === 'screen') {
      if (m.on === false) screen.stop();
      if (m.on === true) screen.join(m.uid,m.fps);
      return;
    }
    if (m.type === 'knobs') { knobs(m); return; }
    queue = queue.then(() => {
      switch (m.type) {
        case 'page': if (ports.includes(m.page) && m.page !== S().page) io.go(m.page); break;
        case 'watch': if (typeof m.on === 'boolean') io.watch(m.on); break;
        case 'assets': return assets(m.files);
        case 'graph': stageGraph(m.graph); break;
        case 'stage': stage(m); break;
        case 'capture': capture(); break;
      }
    }).catch(report);
  }
  function connect(event) {
    if (port || window.parent === window || event.source !== window.parent ||
        event.data?.type !== 'pf-connect' || !event.ports?.[0]) return;
    const origin = location.protocol === 'about:' ? window.origin : location.origin;
    if (location.protocol !== 'file:' && event.origin !== origin) return;
    window.removeEventListener('message',connect);
    port = event.ports[0];
    port.onmessage = receive;
    tick(performance.now());
    publishGraph();
    post({type:'page',page:S().page});
    // Chromium can suspend animation frames in a hidden iframe. Keep the
    // simulator responsive to parent controls without polling a real hub.
    setInterval(() => {
      const now = performance.now();
      if (now - lastFrame > 150) {
        if (S().mode === 'demo') S().transport?.tick?.();
        else io.linkWatch(now);
      }
      tick(now);
    },125);
  }
  window.addEventListener('message',connect);
  window.addEventListener('keydown', e => {
    if (e.key?.toLowerCase() === 'x' && !e.repeat && !e.isComposing && !e.ctrlKey && !e.metaKey && !e.altKey &&
        !e.target?.closest?.('input:not([type=range]),textarea,select,[contenteditable=true]')) post({type:'stop'});
  });
  const reset = () => { session++; catalogs.clear(); dismiss(); previous = ''; screen.stop(); };
  return {tick:now => {lastFrame=now; tick(now);}, reset, stageGraph, graphChanged,
    seen, invalidateCatalog,
    drop:uid => { if (uid) invalidateCatalog(uid); dismiss(); previous=''; screen.drop(uid); },
    display:screen.display, screenLine:screen.line,
    requestScreen:(uid = '') => post({type:'request-screen',uid}),
    page:page => {dismiss(); post({type:'page',page});},
    cc:({ch,cc,v}) => post({type:'cc',ch,cc,v})};
};


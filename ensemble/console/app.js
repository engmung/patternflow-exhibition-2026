// Patternflow Ensemble - the console.
//
// One page, three ways to reach a hub:
//   demo    the hub's and the panels' own code, compiled to WebAssembly
//           (pfe_sim.wasm.js), running here with no hardware
//   USB     the hub's serial port, through Web Serial (Chrome / Edge)
//   Wi-Fi   the hub's WebSocket, when this page is on its hotspot
// All three speak the same lines of JSON (ensemble/PROTOCOL.md), so
// everything below the transports does not know which one is in use.
//
// License: MIT
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const KNOBS = 4;
  const LINKS = ['solo', 'sync', 'ripple'];
  const LINK_LABEL = { solo: 'Solo', sync: 'Sync', ripple: 'Ripple' };
  const CHANNEL_LABEL = ['K1', 'K2', 'K3', 'K4', 'Pattern'];
  const TILE_W = 0.84, TILE_H = 0.42;   // a panel on the map, in map units (128 x 64 LEDs)
  const SCREEN_H = TILE_W * 9 / 16;      // a screen: as wide as a panel, 16:9 like the displays it stands for
  // The mark a panel shows while it is identified, by its number: a shape and
  // a colour, both stepping with the number (1 red circle, 2 green square,
  // 3 blue triangle, 4 yellow circle, ...; twelve different marks). The same
  // lists as core/pfe_proto.h identifyMark (tools/build_console.py --check
  // holds them together).
  const IDENTIFY_COLOURS = [[255, 0, 0], [0, 220, 0], [0, 80, 255], [255, 210, 0]];
  const IDENTIFY_COLOUR_NAMES = ['red', 'green', 'blue', 'yellow'];
  const IDENTIFY_SHAPES = ['circle', 'square', 'triangle'];
  const IDENTIFY_SHAPE_NAMES = ['circle', 'square', 'triangle'];
  const idMark = (id) => {
    const n = (id || 1) - 1;
    const [r, g, b] = IDENTIFY_COLOURS[n % IDENTIFY_COLOURS.length];
    return { shape: IDENTIFY_SHAPES[n % IDENTIFY_SHAPES.length], colour: `rgb(${r},${g},${b})`,
             name: `${IDENTIFY_COLOUR_NAMES[n % IDENTIFY_COLOURS.length]} ${IDENTIFY_SHAPE_NAMES[n % IDENTIFY_SHAPES.length]}` };
  };

  // ── What the console knows ─────────────────────────────────────────────
  const S = {
    mode: 'demo',
    transport: null,
    connected: false,
    cfg: null,
    panels: new Map(),       // hub index -> the panel's last line
    names: [],
    scenes: [],
    // The hub's scenes: panels in each, names, marks of their content (h) and of the programs they keep (k),
    // the one called or saved last, this console's copies of them (data; part: one on its way), and whether
    // a knob was set from here since the current one was called.
    scn: { u: [], n: [], h: [], cur: -1, seq: null, k: [], run: 0, mine: new Map(), canGet: false, data: Array(8).fill(undefined), part: Array(8).fill(null), edit: false },
    hub: null,
    waves: [],               // rings being drawn
    wires: [],               // hub index -> a bit for every panel it is wired to
    wireMode: false,         // the Wire tool: the left button pulls wires instead of moving panels
    midiOut: null,           // how the hub's MIDI pipe to the computer is doing
    mem: null,               // the hub's free memory, as it last said
    sel: null,               // hub index of the chosen panel the side shows
    picked: new Set(),       // every chosen panel (the one above among them)
    turn: false,             // the side column sets as a turn of the panel's own knob: the rules on the left say who else takes it
    scope: 'one',            // and when not: who takes it whatever the rules say - 'one' the chosen panels, 'wave' or 'all' every panel
    cam: { x: 0, y: 0, z: 90, fitted: false },
    view: '2d',              // the map flat, or '3d': as a room
    page: 'stage',           // or 'patterns': the set of patterns and the panels it goes to
    flash: new Map(),        // hub index -> time a hand was last seen there
    lastHubLineAt: 0,
  };

  // ── Small things ───────────────────────────────────────────────────────
  let toastTimer = 0;
  function toast(text) {
    const t = $('toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 3800);
  }

  const nOf = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;       // 1 panel, 3 panels

  function setPressed(ids, on) {
    for (const id of ids) $(id).setAttribute('aria-pressed', String(id === on));
  }

  // The log. Closed it is one line at the bottom of the Stage: the last thing that happened. The lines
  // of what was done from here ('did') are the ink's colour, the hub's own are quieter, and a problem is red.
  // Every line of JSON ('raw' in, 'me' out) is for developers: in the log, never on its one line.
  const logEl = $('log');
  const LOG = { open: false, unseen: 0 };
  function logStamp() {
    const stamp = document.createElement('span');
    stamp.className = 't';
    stamp.textContent = new Date().toTimeString().slice(0, 8) + '  ';
    return stamp;
  }
  function log(kind, text) {
    const atBottom = logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 30;
    const row = document.createElement('div');
    if (kind) row.className = kind;
    row.append(logStamp(), text);
    logEl.append(row);
    while (logEl.childElementCount > 400) logEl.firstElementChild.remove();
    if (atBottom) logEl.scrollTop = logEl.scrollHeight;
    if (kind !== 'raw' && kind !== 'me') logLast(row);
    if (kind === 'err' && !LOG.open) { LOG.unseen++; logOpenSays(); }
    return row;
  }
  function logLast(row) {
    const last = $('log-last');
    last.className = 'log-last' + (row && row.className ? ' ' + row.className : '');
    if (row) last.replaceChildren(...[...row.childNodes].map((n) => n.cloneNode(true)));
    else last.textContent = 'Nothing yet';
    last.title = row ? row.textContent : '';
  }
  function logOpenSays() {
    const o = $('log-open');
    o.textContent = LOG.open ? 'Close' : 'Open';
    if (!LOG.open && LOG.unseen) {
      const b = document.createElement('span');
      b.className = 'bad';
      b.textContent = ` · ${nOf(LOG.unseen, 'problem')}`;
      o.append(b);
    }
  }
  function logShow(open) {
    LOG.open = open;
    if (open) LOG.unseen = 0;
    $('log-more').hidden = !open;
    $('log-box').classList.toggle('open', open);
    $('log-line').setAttribute('aria-expanded', String(open));
    $('log-line').title = open ? 'Close the log' : 'Open the log';
    logOpenSays();
    if (open) logEl.scrollTop = logEl.scrollHeight;
    try { localStorage.setItem('pfe-log-open', open ? '1' : '0'); } catch (_) { /* no storage here */ }
  }
  // One column (a phone): the rules are a line under the rest until pressed, and stay as they were left.
  function rulesShow(open) {
    $('rules-rest').classList.toggle('open', open);
    $('rules-fold').setAttribute('aria-expanded', String(open));
    $('rules-fold').title = open ? 'Close the rules' : 'Open the rules';
    $('rules-fold-open').textContent = open ? 'Close' : 'Open';
    try { localStorage.setItem('pfe-rules-open', open ? '1' : '0'); } catch (_) { /* no storage here */ }
  }
  // What was done from here, in words. Done again within a moment (a slider moving, the same pattern
  // for each of the selected panels) it is the same line, brought up to date, not a line more.
  const DID_JOIN = 2500;
  const DID = { quiet: false };
  function did(what, key, who) {
    const last = logEl.lastElementChild;
    const d = last && last.did;
    if (d && key && d.key === key && performance.now() - d.at < DID_JOIN) {
      if (who) d.who.add(who);
      d.what = what;
      d.at = performance.now();
      last.replaceChildren(logStamp(), didText(d));
      logLast(last);
      return;
    }
    const n = { key, what, who: new Set(who ? [who] : []), at: performance.now() };
    const row = log('did', didText(n));
    row.did = n;
  }
  // The demo plays by itself, as if somebody were at the panels, so the page shows what it is for before
  // anyone touches it. The map says so while it does, and which panel and knob it is turning. It stops as
  // soon as somebody sets the panels (a pattern, a knob, brightness, sleep, a scene called, a virtual knob
  // turned): what they set stays as they set it. Stop and Play on the map are kept in this browser.
  const DEMO = { auto: false, why: '' };
  function demoPlayStart() {
    let kept = null;
    try { kept = localStorage.getItem('pfe-demo-auto'); } catch (_) { /* no storage here */ }
    DEMO.auto = kept !== '0' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    DEMO.why = '';
    demoPlaySays();
  }
  function demoPlay(on, why) {
    DEMO.auto = on;
    DEMO.why = why || '';
    demoPlaySays();
  }
  function demoTookOver() {
    if (DEMO.auto && S.mode === 'demo') demoPlay(false, 'you');
  }
  function demoPlaySays() {
    const box = $('demo-play');
    box.hidden = S.mode !== 'demo';
    if (box.hidden) return;
    const t = S.transport, a = t && t.name === 'demo' ? t.auto : null;
    box.classList.toggle('on', DEMO.auto);
    box.classList.toggle('turning', !!a);
    let says;
    if (!DEMO.auto) says = DEMO.why === 'you' ? 'Auto-play off: the panels are yours' : 'Auto-play is off';
    else if (a) {
      const id = t.idOfSim(a.panel);
      says = `Auto-play: panel ${id != null ? id : '?'} · ${a.knob === 3 && S.cfg && S.cfg.k4 ? 'pattern' : 'K' + (a.knob + 1)}`;
    } else says = 'Auto-play: the demo turns knobs';
    if ($('demo-play-says').textContent !== says) $('demo-play-says').textContent = says;
    $('demo-play-btn').textContent = DEMO.auto ? 'Stop' : 'Play';
    $('demo-play-btn').title = DEMO.auto ? 'Stop turning knobs by itself' : 'Turn knobs by itself again, as if somebody were at the panels';
  }

  // Panels by number: "Panel 4", "Panels 1, 2, 3", "12 panels".
  function didText(d) {
    if (!d.who.size) return d.what;
    const ids = [...d.who].sort((a, b) => a - b);
    const who = ids.length === 1 ? `Panel ${ids[0]}` : ids.length <= 4 ? `Panels ${ids.join(', ')}` : `${ids.length} panels`;
    return `${who}: ${d.what}`;
  }

  function patternName(i) {
    if (i == null || i < 0) return 'unknown';
    return S.names[i] ? `${i} · ${S.names[i]}` : `${i}`;
  }

  // ── Transports ─────────────────────────────────────────────────────────
  // Each has start(), stop(), send(text) and hands every line to take().

  // A transport that is starting keeps its lines (held) until the page has
  // let go of the one before it; one that has been let go of says no more.
  function take(t, line) {
    if (t.held) t.held.push(line);
    else if (S.transport === t) onLine(line);
  }

  function splitLines(buffer, chunk, onLine) {
    buffer.text += chunk;
    let i;
    while ((i = buffer.text.indexOf('\n')) >= 0) {
      const line = buffer.text.slice(0, i).replace(/\r$/, '');
      buffer.text = buffer.text.slice(i + 1);
      if (line) onLine(line);
    }
    if (buffer.text.length > 65536) buffer.text = '';   // a port spewing no newlines
  }

  class DemoTransport {
    constructor() {
      this.name = 'demo';
      this.x = null;
      this.t0 = performance.now();
      this.uidToSim = new Map();
      this.enc = new TextEncoder();
      this.dec = new TextDecoder();
      this.nextAuto = 0;
      this.auto = null;
      this.count = 10;
    }
    now() { return (5000 + (performance.now() - this.t0)) >>> 0; }
    async start() {
      try {
        if (!window.PFE_SIM_WASM) throw new Error('pfe_sim.wasm.js is missing');
        const bin = Uint8Array.from(atob(window.PFE_SIM_WASM), (c) => c.charCodeAt(0));
        const { instance } = await WebAssembly.instantiate(bin, {});
        this.x = instance.exports;
      } catch (e) {
        // Some frames refuse WebAssembly. A page may carry the same module
        // as plain JavaScript (binaryen's wasm2js) for those; the copy in
        // the repository does not, and says so instead.
        if (typeof window.PFE_SIM_JS !== 'function') {
          throw new Error('The demo cannot run in this frame (WebAssembly is blocked). Open ensemble/console/index.html directly in a browser.');
        }
        this.x = window.PFE_SIM_JS();
      }
      this.boot(this.count);
    }
    boot(count) {
      this.count = count;
      fakePanels.clear();
      const x = this.x;
      x.pfe_init(count, (Math.random() * 0x7fffffff) | 1, this.now());
      this.uidToSim.clear();
      for (let i = 0; i < count; i++) {
        x.pfe_uid(i);
        this.uidToSim.set(this.dec.decode(new Uint8Array(x.memory.buffer, x.pfe_io(), 12)), i);
      }
      this.applyNet();
      this.send(JSON.stringify({ c: 'hello' }));
      this.arranged = false;
      this.nextAuto = performance.now() + 1200;
    }
    applyNet() {
      const lat = +$('demo-lat').value, loss = +$('demo-loss').value;
      this.x.pfe_net(lat, Math.round(lat * 0.8) + 3, loss * 10);
    }
    stop() { this.x = null; }
    send(text) {
      if (!this.x) return;
      if (fakeRelay(text)) return;          // HTTP for a panel: the demo's panels have no web server
      if (fakeSetup(text)) return;          // and no radio to look for new panels with
      const bytes = this.enc.encode(text);
      if (bytes.length >= this.x.pfe_io_size()) return;
      new Uint8Array(this.x.memory.buffer, this.x.pfe_io(), bytes.length).set(bytes);
      this.x.pfe_command(bytes.length);
    }
    tick() {
      const x = this.x;
      if (!x) return;
      this.autoplay();
      if (x.pfe_solo) fakeShowsTick(this);
      x.pfe_tick(this.now());
      const n = x.pfe_out_len();
      if (n) {
        const text = this.dec.decode(new Uint8Array(x.memory.buffer, x.pfe_out(), n));
        x.pfe_out_clear();
        for (const line of text.split('\n')) if (line) onLine(line);
      }
      // The hub numbers panels as they arrive, in a row. Give the demo a room.
      if (!this.arranged && S.panels.size === this.count) {
        this.arranged = true;
        byItself(() => arrange('stagger', true));         // the demo laying out its room: nobody did that
        S.cam.fitted = false;
      }
    }
    // Somebody at a panel, now and then, so the page shows what it is for
    // before anyone touches it.
    autoplay() {
      if (!DEMO.auto || !this.arranged) { if (this.auto) { this.auto = null; demoPlaySays(); } return; }
      const now = performance.now();
      if (this.auto) {
        const a = this.auto;
        if (now >= a.next) {
          this.x.pfe_hand(a.panel, a.knob, a.dir);
          a.left--;
          a.next = now + a.every;
          if (a.left <= 0) { this.auto = null; this.nextAuto = now + 1800 + Math.random() * 2600; demoPlaySays(); }
        }
        return;
      }
      if (now < this.nextAuto) return;
      const panel = Math.floor(Math.random() * this.count);
      if (!this.x.pfe_powered(panel)) { this.nextAuto = now + 500; return; }
      const k4 = S.cfg && S.cfg.k4;
      const pickPattern = k4 && Math.random() < 0.22;
      const knob = pickPattern ? 3 : Math.floor(Math.random() * 3);
      const lane = this.x.pfe_lane(panel, knob);
      const dir = pickPattern ? 1 : (lane > 0.7 ? -1 : lane < 0.3 ? 1 : (Math.random() < 0.5 ? -1 : 1));
      this.auto = { panel, knob, dir, left: pickPattern ? (S.cfg.k4s || 3) : 5 + Math.floor(Math.random() * 12),
                    every: pickPattern ? 40 : 60 + Math.random() * 60, next: now };
      demoPlaySays();
    }
    // The number on the map of the panel the demo is turning.
    idOfSim(sim) {
      for (const [uid, i] of this.uidToSim) if (i === sim) { for (const p of S.panels.values()) if (p.uid === uid) return p.id; }
      return null;
    }
    sim(uid) { return this.uidToSim.has(uid) ? this.uidToSim.get(uid) : -1; }
  }

  class SerialTransport {
    // With a port: one the browser already lets this page use, opened
    // without asking. Without: the person picks one in the browser's chooser.
    constructor(port) { this.name = 'usb'; this.port = port || null; this.buffer = { text: '' }; }
    async find() {
      if (!('serial' in navigator)) throw new Error('This browser has no Web Serial. Open this file in Chrome or Edge.');
      if (!this.port) this.port = await navigator.serial.requestPort();
    }
    async start() {
      await this.port.open({ baudRate: 115200 });
      // The hub's own USB jack (Espressif's vendor id) sends only while DTR
      // is up. Opening the port raises it; say so anyway, since the hub
      // goes by nothing else. On the COM jack - a USB-serial chip - DTR and
      // RTS are the board's reset lines: let go of both, or the hub
      // restarts and takes its hotspot down with it.
      const native = this.port.getInfo().usbVendorId === 0x303a;
      try {
        await this.port.setSignals(native ? { dataTerminalReady: true } : { dataTerminalReady: false, requestToSend: false });
      } catch (_) { /* not every port has them */ }
      this.writer = this.port.writable.getWriter();
      this.enc = new TextEncoder();
      this.reading = this.readLoop();
      this.send(JSON.stringify({ c: 'hello' }));
      this.ping = setInterval(() => this.send('{"c":"ping"}'), 3000);
    }
    async readLoop() {
      const dec = new TextDecoder();
      let why = 'the port closed';
      try {
        while (this.port && this.port.readable) {
          this.reader = this.port.readable.getReader();
          try {
            for (;;) {
              const { value, done } = await this.reader.read();
              if (done) break;
              splitLines(this.buffer, dec.decode(value, { stream: true }), (line) => take(this, line));
            }
          } finally {
            this.reader.releaseLock();
          }
          if (this.closing) break;
        }
      } catch (e) {
        why = e.message;
      }
      if (!this.closing) dropped(this, 'The USB connection dropped: ' + why);
    }
    send(text) {
      if (!this.writer) return;
      this.writer.write(this.enc.encode(text + '\n')).catch(() => {});
    }
    async stop() {
      this.closing = true;
      clearInterval(this.ping);
      try { if (this.reader) await this.reader.cancel(); } catch (_) { /* already gone */ }
      try { await this.reading; } catch (_) { /* already gone */ }       // the reader lets go of the port's stream, or it cannot close
      try { if (this.writer) { this.writer.releaseLock(); } } catch (_) { /* already gone */ }
      try { if (this.port) await this.port.close(); } catch (_) { /* already gone */ }
      this.writer = null;
    }
  }

  class SocketTransport {
    constructor(host) { this.name = 'wifi'; this.host = host; }
    start() {
      return new Promise((resolve, reject) => {
        let opened = false;
        const no = () => reject(new Error(`Could not connect to ${this.host}`));
        let ws;
        try { ws = new WebSocket(`ws://${this.host}/ws`); } catch (_) { no(); return; }      // not an address
        this.ws = ws;
        // An address nothing answers at is not refused for a long while: do not wait for that.
        const late = setTimeout(() => { if (!opened) { this.closing = true; try { ws.close(); } catch (_) { /* never opened */ } no(); } }, 6000);
        ws.onopen = () => {
          opened = true;
          clearTimeout(late);
          this.send(JSON.stringify({ c: 'hello' }));
          this.ping = setInterval(() => this.send('{"c":"ping"}'), 3000);
          resolve();
        };
        ws.onmessage = (ev) => { for (const line of String(ev.data).split('\n')) if (line) take(this, line); };
        ws.onerror = () => { if (!opened) { clearTimeout(late); no(); } };
        ws.onclose = () => { if (opened && !this.closing) dropped(this, 'The Wi-Fi connection dropped'); };
      });
    }
    send(text) { if (this.ws && this.ws.readyState === 1) this.ws.send(text); }
    stop() { this.closing = true; clearInterval(this.ping); if (this.ws) this.ws.close(); }
  }

  function send(obj) {
    undoNote(obj);
    scnNoteSet(obj);                      // a knob set from here: looked at against the scene the panels are in
    if (!UNDO.applying && !DID.quiet) didSend(obj);      // what Undo or Arrange sends is said once, as that
    const text = JSON.stringify(obj);
    if ($('log-raw').checked) log('me', '→ ' + (obj.pass ? JSON.stringify({ ...obj, pass: '…' }) : text));
    if (S.transport) S.transport.send(text);
  }

  // A command from this page that somebody did, said in the log in words. The rest (asking the hub
  // how things are, the node graph as it is drawn, a scene's contents) is not said.
  function didSend(o) {
    const idOf = (uid) => { for (const p of S.panels.values()) if (p.uid === uid) return p.id; return null; };
    const scene = (s) => `Scene ${s + 1}${S.scn.n[s] ? ' · ' + S.scn.n[s] : ''}`;
    if (o.c === 'scene') {
      if (o.op === 'recall') { demoTookOver(); did(`${scene(o.slot)} called`); }
      else if (o.op === 'save') did(`${scene(o.slot)} saved`);
      else if (o.op === 'clear') did(`${scene(o.slot)} emptied`);
      else if (o.op === 'name') did(o.name ? `Scene ${o.slot + 1} named ${o.name}` : `Scene ${o.slot + 1}: name taken away`, 'scnName' + o.slot);
      return;
    }
    if (o.c === 'set') {
      const parts = [], ch = [];
      if (o.pat != null) { parts.push(`pattern ${patternName(o.pat)}`); ch.push('pat'); }
      if (o.kn != null) { parts.push(`K${o.kn + 1} ${o.v}`); ch.push('k' + o.kn); }
      if (o.k) o.k.forEach((v, i) => { if (v != null) { parts.push(`K${i + 1} ${v}`); ch.push('k' + i); } });
      if (o.br != null) { parts.push(`brightness ${o.br}`); ch.push('br'); }
      if (o.sleep != null) { parts.push(o.sleep ? 'asleep' : 'awake'); ch.push('sl'); }
      if (!parts.length) return;
      demoTookOver();
      const what = parts.join(', ');
      if (o.to === 'all' && o.mode === 'ripple') { const id = idOf(o.from); did(`A wave from panel ${id != null ? id : '?'}: ${what}`, 'wave' + ch); }
      else if (o.to === 'all') did(`All panels: ${what}`, 'all' + ch);
      else {
        const id = idOf(o.to);
        did(o.turn ? `${what}, by the rules` : what, (o.turn ? 'turn' : 'one') + ch + (o.pat != null ? o.pat : ''), id != null ? id : undefined);
      }
      return;
    }
    if (o.c === 'cfg') {
      const says = [];
      const rowOf = (l) => LINK_LABEL[l] || l;
      if (o.link && o.plink != null && o.link.filter((l) => l != null).every((l) => l === o.plink)) says.push(`When a knob turns: ${rowOf(o.plink)}`);
      else {
        if (o.link) o.link.forEach((l, i) => { if (l != null) says.push(`${CHANNEL_LABEL[i]}: ${rowOf(l)}`); });
        if (o.plink != null) says.push(`Pattern: ${rowOf(o.plink)}`);
      }
      if (o.wired) says.push(`Only along wires: ${o.wired[0] ? 'On' : 'Off'}`);
      if (o.speed != null) says.push(`Ripple speed ${o.speed}`);
      if (o.glide != null) says.push(`Glide ${o.glide}`);
      if (o.k4 != null) says.push(o.k4 ? 'K4 steps patterns' : 'K4 is a fourth knob');
      if (o.pmin != null) says.push(`K4 from pattern ${o.pmin}`);
      if (o.pmax != null) says.push(`K4 to pattern ${o.pmax}`);
      if (o.k4s != null) says.push(`K4: ${nOf(o.k4s, 'click')} for one pattern`);
      if (o.lock != null) says.push(o.lock ? 'The panels\' long-press menus locked' : 'The panels\' long-press menus unlocked');
      if (says.length) did(says.join(' · '), 'cfg' + Object.keys(o).sort().join());
      return;
    }
    if (o.c === 'panel') {
      const id = idOf(o.uid);
      if (id == null) return;
      if (o.x != null || o.rx != null) did('moved', 'move', id);
      if (o.id != null && o.id !== id) did(`now number ${o.id}`, 'num' + o.uid, id);
      if (o.name != null) did(o.name ? `named ${o.name}` : 'name taken away', 'name' + o.uid, id);
      if (o.linked != null) did(o.linked ? 'linked' : 'unlinked', 'linked', id);
      return;
    }
    if (o.c === 'wire') {
      if (o.clear) { const id = idOf(o.a); did('its wires taken away', 'unwire', id != null ? id : undefined); return; }
      const a = idOf(o.a), b = idOf(o.b);
      did(`${o.on === false ? 'Wire cut' : 'Wire joined'}: panel ${a} – panel ${b}`);
      return;
    }
    if (o.c === 'graph' && (o.op === 'on' || o.op === 'off')) did(o.op === 'on' ? 'Nodes on: the graph drives the panels' : 'Nodes off');
  }

  function resetState() {
    S.cfg = null;
    S.panels.clear();
    S.names = [];
    S.scenes = [];
    S.scn = scnFresh();
    undoReset();
    S.hub = null;
    S.hubPast = [];
    S.waves = [];
    S.wires = [];
    S.midiOut = null;
    S.mem = null;
    S.sel = null;
    S.picked = new Set();
    S.flash.clear();
    S.cam.fitted = false;
    V.fitted = false;
    renderAll();
  }

  // ── The link to the hub ────────────────────────────────────────────────
  // The page goes to the hub by itself where the browser lets it. A USB port
  // this page was given before is opened without the chooser: when the page
  // opens, when the cable goes in, and after the port was lost (the cable
  // out, the computer asleep, the hub restarted). A Wi-Fi socket that was
  // lost is opened again the same way. While the hub is looked for the page
  // keeps what it last showed, and says that it is from before. Opened from a
  // file when the hub was last on Wi-Fi, the page starts the demo and tries
  // that address for a few seconds: the hub answers, and the page goes there.
  // (It used to open in the demo every time, ask for the port at every press
  // of USB, and say "Disconnected" until someone pressed USB and picked the
  // port again. Over Wi-Fi, Wi-Fi had to be pressed and the address sent at
  // every opening.)
  const USB_KEY = 'pfe-usb-port';       // vendor and product of the port used last: which one, when the browser knows several
  const WIFI_KEY = 'pfe-wifi-hub';      // the address a hub answered at over Wi-Fi, when that was the last hub this page was on
  const WIFI_AGAIN_MS = 12000;          // how long that address is tried as the page opens
  const STAY_KEY = 'pfe-stay-demo';     // this tab was put in the demo by hand: a hub on the cable does not take it away
  const LINK = {
    seq: 0,            // connect() calls are numbered: the one asked for last wins
    going: 0,          // somebody asked for a link and it is being opened
    lost: null,        // the link dropped and is looked for: { mode, arg, at, busy, freed }
    timer: 0,
    heard: false,      // the hub at the other end has said something
    deaf: false,       // the link is open and nothing like a hub answers
    openedAt: 0,
    helloAt: 0,
    flaps: 0,          // times in a row a link that was found again dropped within seconds
    hail: null,        // what to say once the hub on a link just opened has spoken: { text(), toast }
    usbHere: false,    // a port this page may use is on a cable
    wifiTry: null,     // the hub's last Wi-Fi address, tried as the page opens while the demo runs: { host }
    pill: '', stage: '',
  };

  const stayDemo = () => { try { return sessionStorage.getItem(STAY_KEY) === '1'; } catch (_) { return false; } };
  function setStayDemo(on) {
    try { if (on) sessionStorage.setItem(STAY_KEY, '1'); else sessionStorage.removeItem(STAY_KEY); } catch (_) { /* no storage here */ }
  }

  // The ports the browser lets this page use without asking, that are on a cable now.
  async function usbKnown() {
    if (!('serial' in navigator) || typeof navigator.serial.getPorts !== 'function') return [];
    try { return await navigator.serial.getPorts(); } catch (_) { return []; }      // a frame that may not ask
  }
  // Which of them is the hub: the one a hub answered on last, else the hub's own USB jack (hub_config.h:
  // 303A:8E50). No other port is opened without being asked: a page opened from a file shares the browser's
  // ports with every other such page, and opening one restarts many a board that is not a hub.
  function usbPick(ports) {
    const ids = (p) => { const i = p.getInfo(); return [i.usbVendorId || 0, i.usbProductId || 0]; };
    const is = (v, d) => ports.find((p) => { const [pv, pd] = ids(p); return pv === v && pd === d && (v || d); });
    let last = null;
    try { last = JSON.parse(localStorage.getItem(USB_KEY) || 'null'); } catch (_) { /* no storage here */ }
    return (Array.isArray(last) && is(last[0], last[1])) || is(0x303a, 0x8e50) || null;
  }
  // The lamp on the USB button: the hub is on the cable, one press away.
  async function usbMark() {
    LINK.usbHere = !!usbPick(await usbKnown());
    const b = $('conn-usb');
    const on = S.mode === 'usb' && S.connected;
    b.classList.toggle('here', LINK.usbHere && !on);
    b.title = !('serial' in navigator) ? 'Needs a browser with Web Serial (Chrome, Edge), with this file opened directly'
      : on ? 'Connected. Press to pick another port'
      : LINK.usbHere ? 'The hub is on the cable. Press to connect'
      : 'Pick the hub\'s port: Patternflow Ensemble';
  }

  // What the top bar and the map say of the link. Worked out from how things stand, so that nothing has to
  // remember to put it back.
  function linkSay() {
    const lost = LINK.lost;
    const usb = (lost ? lost.mode : S.mode) === 'usb';
    let text, tone, title = '', says = '', tip = '';
    if (LINK.going) { text = 'Connecting'; tone = 'warn'; }
    if (lost) {
      const secs = Math.floor((performance.now() - lost.at) / 1000);
      if (!text) { text = `Looking for the hub · ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`; tone = 'warn'; }
      title = usb ? 'Lost the hub on USB' : 'Lost the hub on Wi-Fi';
      says = usb ? 'Looking for it: the console connects by itself when the port is back. Plug the cable in again, or restart the hub. What is shown here is from before.'
                 : `Trying ${lost.arg} again every few seconds. Check that this device is still on the hub's Wi-Fi. What is shown here is from before.`;
    } else if (text) { /* being opened */ }
    else if (!S.connected) { text = 'Not connected'; tone = 'bad'; }
    else if (S.mode === 'demo' && LINK.wifiTry) {
      text = 'Demo · trying Wi-Fi'; tone = 'warn';
      tip = `Trying the hub at ${LINK.wifiTry.host}, the address it was on last time. The demo runs meanwhile.`;
    }
    else if (S.mode === 'demo') { text = 'Demo: virtual panels'; tone = 'ok'; }
    else if (!LINK.heard && !LINK.deaf) { text = 'Connecting'; tone = 'warn'; }
    else if (!LINK.heard) {
      text = 'No hub answers'; tone = 'warn';
      title = usb ? 'No hub answers on this port' : 'No hub answers at this address';
      says = usb ? 'The port is open and nothing on it speaks like a hub. A hub that was just switched on needs a few seconds. If this is another device, pick the port named Patternflow Ensemble.'
                 : 'Something took the connection and does not speak like a hub.';
    }
    else if (S.quiet) { text = 'The hub has gone quiet'; tone = 'warn'; }
    else { text = usb ? 'Connected to the hub over USB' : 'Connected to the hub over Wi-Fi'; tone = 'ok'; }
    if (LINK.pill !== text + tone + tip) {
      LINK.pill = text + tone + tip;
      const el = $('conn-status');
      el.textContent = text;
      el.className = 'pill' + (tone ? ' ' + tone : '');
      if (tip) el.title = tip; else el.removeAttribute('title');
    }
    const stage = title + '|' + says + '|' + usb;
    if (LINK.stage !== stage) {
      LINK.stage = stage;
      $('stage-lost').hidden = !title;
      $('stage-lost-title').textContent = title;
      $('stage-lost-says').textContent = says;
      $('stage-lost-port').hidden = !usb;
      $('conn-port').hidden = !(title && usb);
      $('stage-lost-port').textContent = $('conn-port').textContent = lost ? 'Pick the port …' : 'Other port …';
      document.body.classList.toggle('link-lost', !!lost);
    }
  }

  // The hub said something: the link is a link to a hub.
  function linkHeard() {
    S.lastHubLineAt = performance.now();
    if (LINK.heard && !S.quiet) return;
    if (!LINK.heard && S.mode === 'usb' && S.transport && S.transport.port) {
      const i = S.transport.port.getInfo();
      try {
        localStorage.setItem(USB_KEY, JSON.stringify([i.usbVendorId || 0, i.usbProductId || 0]));
        localStorage.removeItem(WIFI_KEY);                  // the hub was last on the cable: no address to try as the page opens
      } catch (_) { /* no storage here */ }
    }
    if (!LINK.heard && S.mode === 'wifi' && S.transport && S.transport.host) {
      try { localStorage.setItem(WIFI_KEY, S.transport.host); } catch (_) { /* no storage here */ }
    }
    // Only now is it "connected": an open port is not a hub.
    if (!LINK.heard && LINK.hail) {
      const text = LINK.hail.text();
      log('', text);
      if (LINK.hail.toast) toast(text);
      LINK.hail = null;
    }
    LINK.heard = true;
    LINK.deaf = false;
    S.quiet = false;
    linkSay();
  }

  // Every frame: a link that says nothing should not look alive.
  function linkWatch(now) {
    if (LINK.lost) { linkSay(); return; }                     // the clock in the top bar
    if (!S.connected || S.mode === 'demo') return;
    if (!LINK.heard) {
      if (!LINK.deaf && now - LINK.openedAt > 4000) {
        LINK.deaf = true;
        log('err', S.mode === 'usb' ? 'The port is open and no hub answers on it.' : 'The address answers and no hub speaks there.');
        linkSay();
      }
      // A hub that was still starting did not hear the first hello: say it until one answers.
      if (now - LINK.helloAt > 2000) { LINK.helloAt = now; S.transport.send('{"c":"hello"}'); }
      return;
    }
    if (!S.quiet && now - S.lastHubLineAt > 4000) { S.quiet = true; linkSay(); }
    // A socket stays open on a device that slept, with no hub at the other end any more. A new one finds it.
    // (Not so a USB port: opening one again can restart a hub on its COM jack.)
    if (S.quiet && S.mode === 'wifi' && now - S.lastHubLineAt > 9000) dropped(S.transport, 'The hub has said nothing for 9 s');
  }

  // What is on the page that goes by whether there is a hub.
  function linkChanged() {
    linkSay();
    usbMark();
    renderScenes();
    undoButtons();
    if (S.page === 'patterns') renderGo();
    if (S.page === 'setup') suRender();
    if (S.page === 'shows') renderLib();
    scrRender();
  }

  // The link went (t: the transport it was). Keep the page, and look for the hub.
  function dropped(t, why) {
    if (!t || S.transport !== t) return;          // one the page had let go of already
    const lost = { mode: S.mode, arg: t.host, at: performance.now(), busy: false, freed: null };
    // A link that drops as soon as it is found: do not open it over and over (a port that is opened can
    // restart the hub on its COM jack). Each such time waits twice as long, to a quarter of a minute.
    LINK.flaps = LINK.heard && lost.at - LINK.openedAt > 5000 ? 0 : LINK.flaps + 1;
    S.transport = null;
    S.connected = false;
    lost.freed = Promise.resolve().then(() => t.stop()).catch(() => {});      // let go of the port, or it cannot be opened again
    relayDropped();
    LINK.lost = lost;
    log('err', why + '. Looking for the hub: the console connects again by itself.');
    toast(lost.mode === 'usb' ? 'Lost the hub on USB. Looking for it.' : 'Lost the hub on Wi-Fi. Looking for it.');
    linkChanged();
    linkLook(700);
  }

  function linkLook(ms) {
    clearTimeout(LINK.timer);
    if (LINK.lost) LINK.timer = setTimeout(linkTry, Math.max(ms, LINK.flaps > 1 ? Math.min(15000, 1000 * 2 ** LINK.flaps) : 0));
  }
  async function linkTry() {
    const lost = LINK.lost;
    if (!lost || lost.busy) return;
    if (LINK.going) { linkLook(2000); return; }      // somebody is picking a port, or an address: theirs goes first
    lost.busy = true;
    let ok = false;
    try {
      await lost.freed;
      if (LINK.lost === lost) {
        if (lost.mode === 'usb') {
          const port = usbPick(await usbKnown());
          if (port && LINK.lost === lost && !LINK.going) ok = await connect('usb', port, { again: true });
        } else {
          ok = await connect('wifi', lost.arg, { again: true });
        }
      }
    } catch (_) { /* the next try */ }
    lost.busy = false;
    if (!ok && LINK.lost === lost) linkLook(2000);
  }

  // A port this page may use appeared: the cable went in, or the computer woke up.
  async function linkCable() {
    await usbMark();
    if (LINK.lost) { if (LINK.lost.mode === 'usb') linkLook(300); return; }
    // In the demo because no hub was there: go to the one that has come. Not when the demo was chosen in this tab.
    if (S.mode !== 'demo' || stayDemo() || LINK.going) return;
    const port = usbPick(await usbKnown());
    if (port) connect('usb', port, { auto: true });
  }

  // The USB button. The port the browser knows is opened without asking; the chooser comes when it knows
  // none, when asked for (choose), and when USB is pressed while already on USB.
  async function linkUsb(choose) {
    setStayDemo(false);
    if (choose || !LINK.usbHere || (S.mode === 'usb' && S.connected)) return connect('usb');      // straight from the press: the chooser needs one
    return connect('usb', usbPick(await usbKnown()) || undefined);
  }

  // Opened from a file, with the hub last on Wi-Fi and no hub on the cable: the demo is up, and the address the hub
  // was at is tried for a few seconds (a laptop may join the hub's Wi-Fi a moment after the page opens). It answers:
  // the page goes there, as it goes to a hub on the cable. It does not: the demo goes on, and the log line says so.
  // Anybody choosing anything meanwhile (Demo, USB, Wi-Fi, a cable that goes in) ends it.
  const wifiLast = () => { try { return localStorage.getItem(WIFI_KEY) || ''; } catch (_) { return ''; } };
  async function wifiAgain(host) {
    const me = LINK.wifiTry = { host };
    const until = performance.now() + WIFI_AGAIN_MS;
    log('', `Trying the hub at ${host}, the address it was on last time. The demo runs meanwhile.`);
    linkSay();
    for (;;) {
      await connect('wifi', host, { auto: true, quiet: true });
      if (LINK.wifiTry !== me) return;                        // there, or somebody chose something else
      if (performance.now() + 1500 > until) break;
      await new Promise((r) => setTimeout(r, 1500));
      if (LINK.wifiTry !== me) return;
    }
    LINK.wifiTry = null;
    log('', `No hub answered at ${host}. The demo goes on. Press Wi-Fi to try again.`);
    linkSay();
  }

  // Go to a hub: 'demo', 'usb' (arg: a port the browser already lets this page use; none: the person picks)
  // or 'wifi' (arg: the address). The new link is opened first and the page changes only once it is open:
  // a chooser that is closed, a port that does not open or an address that does not answer leaves
  // everything as it was. Says whether it got there.
  //   how.auto    the page went by itself (as it opened, as the cable went in)
  //   how.again   a lost link, found again: a try that fails says nothing
  //   how.orWait  if it fails, go on looking for it (the page the hub serves has nowhere else to go)
  //   how.quiet   the hub's last Wi-Fi address, tried as the page opens (wifiAgain): a try that fails says nothing
  async function connect(mode, arg, how = {}) {
    const my = ++LINK.seq;
    if (!how.quiet && LINK.wifiTry) { LINK.wifiTry = null; linkSay(); }      // somebody chose: that goes first
    const t = mode === 'demo' ? new DemoTransport() : mode === 'usb' ? new SerialTransport(arg) : new SocketTransport(arg);
    if (mode === 'demo') t.count = +$('demo-count').value;
    t.held = [];
    const mine = !how.again && !how.quiet;
    let shown = false;
    const show = (on) => { if (mine && on !== shown) { shown = on; LINK.going += on ? 1 : -1; linkSay(); } };
    try {
      if (mode === 'usb' && !arg) LINK.going++;                // the chooser is up: nothing else opens a port meanwhile
      try { if (t.find) await t.find(); } finally { if (mode === 'usb' && !arg) LINK.going--; }
      if (my !== LINK.seq) return false;
      const now = S.transport;
      if (mode === 'usb' && now && now.port === t.port && S.connected) { toast('That is the port in use.'); return true; }
      show(true);
      await t.start();
    } catch (e) {
      show(false);
      try { await t.stop(); } catch (_) { /* never started */ }
      if (my !== LINK.seq) return false;
      if (mine) {
        // A page inside a preview frame is refused the serial port outright;
        // a person who closes the port chooser picked nothing.
        const why = e.name === 'NotFoundError' ? 'No port was chosen.'
          : e.name === 'SecurityError' || e.name === 'NotAllowedError'
            ? 'This frame cannot open a USB port. Open ensemble/console/index.html from the repository directly in Chrome or Edge.'
            : mode === 'usb' && (e.name === 'NetworkError' || e.name === 'InvalidStateError')
              ? 'The port did not open. Another tab or program may have it: close it there, then press USB.'
              : (e.message || String(e));
        log('err', why);
        toast(why);
      }
      if (how.orWait && !S.transport && !LINK.lost) {
        S.mode = mode;
        setPressed(['conn-demo', 'conn-usb', 'conn-wifi'], 'conn-' + mode);
        LINK.lost = { mode, arg, at: performance.now(), busy: false, freed: null };
        linkLook(2000);
      }
      linkSay();
      if (!S.transport && !LINK.lost && mode !== 'demo') connect('demo', undefined, { auto: true });      // never leave the page with nothing on it
      return false;
    }
    if (my !== LINK.seq) { show(false); try { await t.stop(); } catch (_) { /* gone */ } return false; }

    // It is open. Let go of the one before, and start the page afresh for this one.
    const before = S.transport;
    S.transport = null;
    S.connected = false;
    if (before) { try { await before.stop(); } catch (_) { /* gone */ } }
    show(false);
    if (my !== LINK.seq) { try { await t.stop(); } catch (_) { /* gone */ } return false; }
    const was = LINK.lost;
    LINK.lost = null;
    const tried = how.quiet && LINK.wifiTry;
    LINK.wifiTry = null;
    clearTimeout(LINK.timer);
    relayDropped();
    shows.clear();
    NG.said = '';
    NG.live = null;
    NG.hub = null;
    NG.on = false;
    if (REC.on) { REC.on = false; clearInterval(REC.timer); REC.panels.clear(); }
    P.panels.clear();
    P.presets = null;
    P.presetNames = [];
    P.ask = '';
    const view = how.again ? { cam: { ...S.cam }, three: V.fitted } : null;
    resetState();
    if (view) { Object.assign(S.cam, view.cam); V.fitted = view.three; }      // the same hub: the map stays where it was looked at
    S.mode = mode;
    setPressed(['conn-demo', 'conn-usb', 'conn-wifi'], 'conn-' + mode);
    $('demo-box').hidden = mode !== 'demo';
    S.transport = t;
    demoPlaySays();
    S.connected = true;
    S.quiet = false;
    LINK.heard = false;
    LINK.deaf = false;
    LINK.openedAt = LINK.helloAt = performance.now();
    if (!how.again) LINK.flaps = 0;
    scrFresh();
    SCR.named = false;
    LINK.hail = null;
    if (mode === 'demo') log('', 'Demo started: the hub\'s and the panels\' own code, with no hardware.');
    else if (how.again && was) LINK.hail = { text: () => `Found the hub again after ${linkSpan(performance.now() - was.at)}.`, toast: true };
    else if (how.auto && mode === 'usb') LINK.hail = { text: () => 'Connected to the hub on the port used before. Nobody had to pick it.' };
    else if (tried) LINK.hail = { text: () => `Connected to the hub at ${t.host}, the address used before. Nobody had to type it.`, toast: true };      // the demo was up: say why it went
    else LINK.hail = { text: () => 'Connected to the hub.' };
    const held = t.held;
    t.held = null;
    for (const line of held) onLine(line);
    linkChanged();
    renderAll();
    return true;
  }
  const linkSpan = (ms) => { const secs = Math.max(1, Math.round(ms / 1000)); return secs < 90 ? `${secs} s` : `${Math.round(secs / 60)} min`; };

  // ── Lines from the hub ─────────────────────────────────────────────────
  function onLine(text) {
    if (text[0] !== '{') { log('raw', text); return; }   // the hub's own boot log on the same port
    let m;
    try { m = JSON.parse(text); } catch (_) { log('raw', text); return; }
    if ($('log-raw').checked && m.t !== 'p' && m.t !== 'hub' && m.t !== 'hb' && m.t !== 'hk' && m.t !== 'nv' && m.t !== 'mi' && m.t !== 'midiout' && m.t !== 'mem' && m.t !== 'dg' && !(m.t === 'setup' && m.op === 'net')) log('raw', '← ' + text);
    switch (m.t) {
      case 'hello':
        wfHello();
        if (S.mode === 'demo') fakeNet('{"c":"net"}');
        linkHeard();
        log('', `Hub: protocol ${m.proto}${m.fw ? ', firmware ' + m.fw : ''}${m.ssid ? ', Wi-Fi ' + m.ssid : ''}`);
        if (S.page === 'nodes') setTimeout(ngOpen, 300);      // a hub (again): what does it run, and watch it
        break;
      case 'cfg': S.cfg = m; renderRules(); renderInspector(); break;
      case 'names': {
        // In pieces: `at` is where this one starts, `of` how many there are.
        const at = m.at || 0;
        if (!at) S.names = [];
        (m.n || []).forEach((name, i) => { S.names[at + i] = name; });
        for (let i = 0; i < (m.of || 0); i++) if (S.names[i] == null) S.names[i] = '';
        renderInspector();
        renderAllPanels();
        break;
      }
      case 'hk': case 'http': case 'hb': case 'he': {      // a panel's web server, through the hub
        const r = relay.open.get(m.id);
        if (r) r.on(m);
        break;
      }
      case 'scenes': S.scenes = m.u || []; scnLine(m); break;
      case 'sn': S.scn.k = m.k || []; S.scn.run = m.run || 0; scnFetchStale(); renderScenes(); break;      // the programs the scenes keep
      case 'scene': case 'scenep': scnContentLine(m); break;                                                  // a scene's content, for this console's copy
      case 'wires': S.wires = m.m || []; renderInspector(); break;
      case 'setup': suLine(m); break;
      case 'net': wfLine(m); break;
      case 'midiout': S.midiOut = m; renderStats(); break;
      case 'mem': S.mem = m; renderStats(); break;
      case 'usb': log('', 'USB: ' + JSON.stringify(m.d)); break;
      case 'hub':
        S.hub = m;
        hubHeard(m);
        linkHeard();
        renderStats();
        break;
      case 'p': {
        const prev = S.panels.get(m.i);
        if (prev && m.hands !== prev.hands) S.flash.set(m.i, performance.now());
        const mine = held.get(m.i);               // being moved or turned here right now
        if (mine) {
          m.x = mine.x; m.y = mine.y; m.z = mine.z;
          if (mine.r) m.r = mine.r;
        }
        S.panels.set(m.i, m);
        recSample(m);
        // Is the scene still what the panels show? Its patterns, and the knobs set from here.
        if (prev && (targetPattern(prev) !== targetPattern(m) || (S.scn.mine.size && String(prev.tk) !== String(m.tk)))) throttled('scnState', renderScenes, 300);
        // It started or stopped a show: what the side column says of its player is from before.
        if (prev && ((prev.fl ^ m.fl) & RF_SOLO) && shows.has(m.uid)) loadShows(m.uid);
        if (S.page === 'nodes' && (!prev || prev.on !== m.on)) throttled('ngPanels', ngRender, 600);
        if (S.page === 'nodes' && (!prev || prev.on !== m.on || prev.x !== m.x || prev.y !== m.y || prev.id !== m.id)) throttled('ngMini', ngMini, 300);
        if (S.page === 'shows' && (!prev || prev.on !== m.on || prev.n !== m.n || ((prev.fl ^ m.fl) & RF_SOLO))) throttled('libPanels', renderLib, 300);
        if (S.page === 'setup' && (!prev || prev.on !== m.on || prev.var !== m.var || prev.n !== m.n)) throttled('suPanels', suRender, 300);
        if (S.page === 'patterns' && (!prev || prev.on !== m.on || prev.n !== m.n)) {
          renderGo();
          if (m.on) throttled('patCompare', compareAll, 1500);
        }
        if (S.sel === m.i) renderInspector();
        else if (S.sel != null && (!prev || prev.l !== m.l || prev.id !== m.id || ((prev.fl ^ m.fl) & RF_SOLO))) throttled('setSays', renderSetHow, 200);
        throttled('allPanels', renderAllPanels, 250);
        $('stage-empty').hidden = true;
        break;
      }
      case 'gone':
        S.panels.delete(m.i);
        S.picked.delete(m.i);
        if (S.sel === m.i) { S.sel = null; renderInspector(); }
        renderAllPanels();
        break;
      case 'w': {
        // A turning knob sends a value every few frames. One ring per
        // quarter second from the same place says the same thing.
        const at = performance.now();
        const last = S.waves[S.waves.length - 1];
        if (last && last.o === m.o && last.c === m.c && at - last.at < 250) break;
        // One that keeps to the wires is drawn along them: the ways it takes, as the wires lie now.
        S.waves.push({ x: m.x, y: m.y, z: m.z || 0, c: m.c, at, now: !!m.now, d: m.d, speed: S.cfg ? S.cfg.speed : 2, o: m.o,
                       wr: !!m.wr, tree: m.wr && m.o >= 0 ? wireTree(m.o) : null });
        if (S.waves.length > 60) S.waves.shift();
        break;
      }
      case 'log': log('', m.m); break;
      case 'dg':                                            // for the panel this computer is: what the hub tells it
        if (SCR.on && m.v === SCR.v && typeof m.d === 'string') {
          try { scrHear(Uint8Array.from(atob(m.d), (c) => c.charCodeAt(0))); } catch (_) { /* not base64 */ }
        }
        break;
      case 'err':
        if (m.c === 'dg') { scrRefused(); break; }          // a hub from before a screen: said once, not twice a second
        if (m.c === 'graph') ngLine(m);
        if (m.c === 'net') wfErr(m.m);
        log('err', `${m.c}: ${m.m}`);
        toast(m.m);
        break;
      case 'ack': if (m.c === 'graph') ngLine(m); break;
      case 'graph': case 'nv': case 'mi': ngLine(m); break;      // the node page's
      default: break;
    }
  }

  // ── Scenes ─────────────────────────────────────────────────────────────
  // The hub keeps eight: every panel's pattern and knobs under a number and
  // a name and, when "Save the nodes too" is ticked, the node graph's
  // program and its switch with them. A call brings them back - from here,
  // or from a DAW by a note (channel 16, C1 upward), which is how a scene
  // of Live's launches one of these.
  //
  // A scene is treated as the thing being worked on: the one called or saved
  // last is the current one, and when what the panels show (or the graph) is
  // no longer what it keeps, a button offers to save it - one press, no
  // question, because Ctrl+Z puts back what a save replaced. For that, and
  // to tell "no longer what it keeps", this console holds a copy of every
  // scene's content, which the hub says on request.
  //
  // The hub keeps a scene's program; the drawing it was made from is this
  // browser's (a hub cannot draw one). So a scene's drawing is kept here
  // under the scene's number, with the mark of the program it compiles to,
  // and comes back onto the node page when that scene is called and the
  // hub's mark for it is the same.
  const SCENE_COUNT = 8;
  const SCENE_NOTES = ['C1', 'C#1', 'D1', 'D#1', 'E1', 'F1', 'F#1', 'G1'];
  const scnKey = (slot) => 'pfe-scene-graph-' + slot;
  const scnFresh = () => ({ u: [], n: [], h: [], cur: -1, seq: null, k: [], run: 0, mine: new Map(), canGet: false,
                            data: Array(SCENE_COUNT).fill(undefined), part: Array(SCENE_COUNT).fill(null), edit: S.scn ? S.scn.edit : false });
  // A program's fingerprint, as the hub works it out (core/pfe_graph.h, programMark).
  function programMark(bytes) {
    if (!bytes || !bytes.length) return 0;
    let h = 0x811c9dc5;
    for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 16777619) >>> 0; }
    return h || 1;
  }
  // The same with every controller's starting value left out: the mark of a drawing. A controller node's value
  // follows the real controller (and its own fader) and is in the program as "where it starts", so the program
  // the page would compile now and the one the hub was sent a minute ago differ there whenever MIDI is coming
  // in - and are one drawing. (Comparing whole programs, a scene saved while Live was sending kept no drawing,
  // and calling it left another scene's graph on the page, 2026-11-22.)
  function drawingMark(bytes) {
    if (!bytes || !bytes.length) return 0;
    const b = Uint8Array.from(bytes);
    for (let i = 0; i < b[5] && 6 + i * 3 + 2 < b.length; i++) b[6 + i * 3 + 2] = 0;
    return programMark(b);
  }
  // A kept drawing's mark (one kept before there was such a mark is compiled to find it).
  function scnDrawingMark(saved) {
    if (saved.nm != null) return saved.nm;
    const made = PFG.compile({ nodes: saved.nodes.filter((n) => PFG.TYPES[n.type] && n.p), links: Array.isArray(saved.links) ? saved.links : [] });
    return made.errors.length ? -1 : drawingMark(made.bytes);
  }
  // Is the drawing kept here for a scene the drawing of the program the hub keeps for it? Unknown counts as yes.
  function scnDrawingFits(slot) {
    const saved = scnDrawing(slot), d = S.scn.data[slot];
    if (!saved) return false;
    if (!d || d.prog == null) return true;
    return scnDrawingMark(saved) === drawingMark(d.prog);
  }
  const scnKeeps = (slot) => S.scn.k[slot] != null && S.scn.k[slot] >= 0;
  const scnUsed = (slot) => (S.scn.u[slot] || 0) > 0;
  const scnLabel = (slot) => `scene ${slot + 1}${S.scn.n[slot] ? ' · ' + S.scn.n[slot] : ''}`;
  const targetPattern = (p) => (p.tp >= 0 ? p.tp : p.pat);
  // The drawings, read once: a copy is taken of them several times a second (undo).
  const scnDraw = Array(SCENE_COUNT).fill(null);
  for (let s = 0; s < SCENE_COUNT; s++) { try { scnDraw[s] = localStorage.getItem(scnKey(s)); } catch (_) { /* no storage here */ } }
  function scnDrawing(slot) {
    try {
      const saved = JSON.parse(scnDraw[slot] || 'null');
      return saved && Array.isArray(saved.nodes) ? saved : null;
    } catch (_) { return null; }
  }
  function scnSetDrawing(slot, text) {
    scnDraw[slot] = text || null;
    try { if (text) localStorage.setItem(scnKey(slot), text); else localStorage.removeItem(scnKey(slot)); } catch (_) { /* no storage here */ }
  }

  // Is what there is now still what the current scene keeps? Its patterns
  // (as the hub's copy says), its graph (by the marks), and the knobs and
  // controllers' faders set from this console since, each against what the
  // scene has for it - so one set back to where the scene has it is no
  // change. Knobs that MIDI or a hand moves are playing, not a change to
  // save: they do not count. A knob set from here is watched from when the
  // hub shows the value sent until it is back where the scene has it, and
  // then let go: a hand on it after that is playing again. (It used to be
  // "something was set from here since": a knob set back, by hand or by
  // Ctrl+Z, still read "changed" until the scene was saved or called.)
  function scnModified() {
    const sc = S.scn;
    if (!(sc.cur >= 0) || !scnUsed(sc.cur)) return false;
    if (scnKeeps(sc.cur) && sc.k[sc.cur] !== sc.run) return true;
    const d = sc.data[sc.cur];
    if (!d || !d.e) return sc.mine.size > 0;              // no copy of it here (yet): anything set from here is a change
    const rows = new Map(d.e.map((e) => [e[0], e]));
    let changed = false;
    for (const p of S.panels.values()) { const e = rows.get(p.uid); if (e && targetPattern(p) !== e[1]) changed = true; }
    for (const [key, w] of sc.mine) {
      const still = scnStill(key, w, rows, d.prog);
      if (still === null) sc.mine.delete(key);
      else if (still) changed = true;
    }
    return changed;
  }
  // A knob or a controller set from here: true while it is somewhere other than where the scene has it, false
  // while the value sent has not shown yet, null when it is where the scene has it (let go of it).
  function scnStill(key, w, rows, prog) {
    const [kind, a, b] = key.split(' ');
    if (kind === 'c') {
      const node = NG.graph.nodes.find((n) => n.type === 'cc' && +n.p.ch === +a && +n.p.cc === +b);
      if (!node) return null;                             // no such controller on the page any more
      const kept = scnController(prog, +a, +b);
      return kept != null && (node.p.v || 0) === kept ? null : true;      // one the scene does not know of cannot be where it has it
    }
    const k = +b;
    const ps = [...S.panels.values()].filter((p) => (a === '*' || p.uid === a) && rows.has(p.uid) && p.tk && p.tk[k] != null);
    if (ps.every((p) => rows.get(p.uid)[2 + k] === w.v)) return null;    // sent to where the scene has it
    if (!w.shown) w.shown = ps.some((p) => p.tk[k] === w.v);
    if (!w.shown) return false;
    return ps.some((p) => p.tk[k] !== rows.get(p.uid)[2 + k]) ? true : null;
  }
  // Where a scene's program (or its list of controllers) has a controller: 0-127, or null.
  function scnController(prog, ch, cc) {
    for (let i = 0; prog && i < prog[5] && 6 + i * 3 + 2 < prog.length; i++)
      if (prog[6 + i * 3] === ch && prog[6 + i * 3 + 1] === cc) return prog[6 + i * 3 + 2];
    return null;
  }
  // Something set from this console that a scene keeps: a knob ('k', a panel's uid or '*' for all, the knob) or a
  // controller ('c', channel, number), and the value sent.
  function scnMine(key, v) {
    if (!(S.scn.cur >= 0)) return;
    S.scn.mine.set(key, { v, shown: false });
    throttled('scnState', renderScenes, 200);
  }
  function scnNoteSet(o) {
    if (o.c !== 'set' || (o.kn == null && !o.k)) return;
    const who = o.to === 'all' ? '*' : o.to;
    if (o.kn != null) scnMine(`k ${who} ${o.kn}`, o.v);
    if (o.k) o.k.forEach((v, i) => { if (v != null) scnMine(`k ${who} ${i}`, v); });
  }

  function buildScenes() {
    for (let s = 0; s < SCENE_COUNT; s++) {
      // Play: a big Go for every scene. An empty one opens Edit at its row; it saves nothing.
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'scn-go';
      go.id = `scn-go-${s}`;
      go.innerHTML = `<span class="scn-go-num">${s + 1}</span><span class="scn-go-name" id="scn-go-name-${s}"></span>` +
        `<span class="scn-marks"><span class="scn-n" id="scn-n-${s}" title="This scene keeps the nodes: calling it brings its graph and the Nodes switch back" hidden>N</span>` +
        `<span class="scn-few" id="scn-few-${s}" hidden></span></span>`;
      go.addEventListener('click', () => (scnUsed(s) ? scnCall(s) : scnEdit(true, s)));
      $('scn-grid').append(go);

      // Edit: a row for every scene - its name, Save, and ✕ to empty it.
      const row = document.createElement('div');
      row.className = 'scn';
      row.id = `scn-${s}`;
      row.innerHTML = `<span class="scn-num num">${s + 1}</span>` +
        `<input type="text" id="scn-name-${s}" maxlength="20" aria-label="Name of scene ${s + 1}" placeholder="empty" autocomplete="off" spellcheck="false">` +
        `<button type="button" class="btn small" id="scn-save-${s}">Save</button>` +
        `<button type="button" class="btn small quiet" id="scn-clear-${s}" aria-label="Empty scene ${s + 1}" title="Empty this scene (Ctrl+Z brings it back)" hidden>✕</button>`;
      $('scn-rows').append(row);
      $(`scn-name-${s}`).addEventListener('change', (ev) => send({ c: 'scene', op: 'name', slot: s, name: ev.target.value.trim() }));
      $(`scn-name-${s}`).addEventListener('keydown', (ev) => { if (ev.key === 'Enter') ev.target.blur(); });
      $(`scn-save-${s}`).addEventListener('click', () => scnSave(s));
      $(`scn-clear-${s}`).addEventListener('click', () => { send({ c: 'scene', op: 'clear', slot: s }); scnSetDrawing(s, null); });

      // The same eight, small, on the node page.
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'scn-chip';
      chip.id = `ng-scn-${s}`;
      chip.addEventListener('click', () => (scnUsed(s) ? scnCall(s) : scnSave(s)));
      $('ng-scn-chips').append(chip);
    }
    try { $('scn-nodes').checked = localStorage.getItem('pfe-scene-nodes') !== '0'; } catch (_) { /* no storage here */ }
    $('scn-nodes').addEventListener('change', (ev) => {
      try { localStorage.setItem('pfe-scene-nodes', ev.target.checked ? '1' : '0'); } catch (_) { /* no storage here */ }
    });
    $('scn-edit').addEventListener('click', () => scnEdit(!S.scn.edit));
    for (const id of ['scn-quick', 'ng-scn-save']) $(id).addEventListener('click', () => { if (S.scn.cur >= 0) scnSave(S.scn.cur); });
    renderScenes();
  }
  // Edit on or off. Every page load starts without it: on a show day the Stage has only the Go buttons.
  function scnEdit(on, slot) {
    S.scn.edit = on;
    renderScenes();
    if (on && slot != null) {
      const save = $(`scn-save-${slot}`);
      save.scrollIntoView({ block: 'nearest' });
      if (!save.disabled) save.focus();
    } else if (!on) $('scn-edit').focus();
  }

  function renderScenes() {
    const sc = S.scn;
    const changed = scnModified();
    const any = sc.u.some((n) => n > 0);
    for (let s = 0; s < SCENE_COUNT; s++) {
      const used = scnUsed(s), cur = sc.cur === s;
      const go = $(`scn-go-${s}`);
      go.className = 'scn-go' + (cur && used ? ' cur' : '') + (used ? '' : ' empty') + (cur && used && changed ? ' due' : '');
      go.disabled = !S.connected;
      go.setAttribute('aria-pressed', String(cur && used));
      $(`scn-go-name-${s}`).textContent = used ? (sc.n[s] || '') : 'empty';
      go.title = used ? `Call ${scnLabel(s)}. From a DAW: the note ${SCENE_NOTES[s]} on MIDI channel 16`
        : `Scene ${s + 1} is empty. Opens Edit, where Save keeps what the panels show now as scene ${s + 1}`;
      go.setAttribute('aria-label', used ? `Call ${scnLabel(s)}${cur ? (changed ? ', the current one, changed since' : ', the current one') : ''}` : `Scene ${s + 1}, empty: edit`);
      $(`scn-n-${s}`).hidden = !(used && scnKeeps(s));
      // A scene that holds only some of the panels: calling it leaves the others showing what they showed,
      // which looks like another scene's values having got into this one.
      const few = $(`scn-few-${s}`), known = S.panels.size;
      few.hidden = !(used && known && sc.u[s] < known);
      if (!few.hidden) {
        few.textContent = `${sc.u[s]}/${known}`;
        few.title = `This scene holds ${sc.u[s]} of the hub's ${nOf(known, 'panel')}: calling it leaves the others as they are. Switch every panel on, set it and save it again`;
      }

      $(`scn-${s}`).classList.toggle('cur', cur && used);
      const name = $(`scn-name-${s}`);
      if (!busy(name)) name.value = sc.n[s] || '';
      name.placeholder = used ? `Scene ${s + 1}` : 'empty';
      name.disabled = !S.connected;
      const save = $(`scn-save-${s}`);
      save.disabled = !S.connected;
      save.classList.toggle('due', cur && changed);
      save.title = cur && changed ? 'What the panels show (or the graph) is no longer what this scene keeps. Save keeps it as it is now'
        : used ? `Replace scene ${s + 1} with what the panels show now (Ctrl+Z brings the old one back)` : `Keep what the panels show now as scene ${s + 1}`;
      $(`scn-clear-${s}`).hidden = !used;
      $(`scn-clear-${s}`).disabled = !S.connected;

      const chip = $(`ng-scn-${s}`);
      chip.className = 'scn-chip' + (cur ? ' cur' : '') + (used ? '' : ' empty') + (used && scnKeeps(s) ? ' keeps' : '');
      chip.disabled = !S.connected;
      chip.textContent = '';
      const num = document.createElement('b');
      num.textContent = String(s + 1);
      chip.append(num, document.createTextNode(used ? (sc.n[s] || '') : '+'));
      chip.title = used ? `Call ${scnLabel(s)}${scnKeeps(s) ? ' (it keeps its nodes)' : ''}` : `Keep the present state as scene ${s + 1}`;
    }
    // Play or Edit: the Go buttons, or the rows that save, name and empty.
    $('scn-grid').hidden = sc.edit;
    $('scn-more').hidden = !sc.edit;
    $('scn-edit').setAttribute('aria-pressed', String(sc.edit));
    $('scn-edit').textContent = sc.edit ? 'Done' : 'Edit';
    $('scn-edit').title = sc.edit ? 'Back to the Go buttons' : 'Save, name and empty scenes';
    $('scn-none').hidden = sc.edit || any || !S.connected;
    const has = sc.cur >= 0 && scnUsed(sc.cur);
    $('scn-now').textContent = has ? `${sc.cur + 1}${sc.n[sc.cur] ? ' · ' + sc.n[sc.cur] : ''}${changed ? ' · changed' : ''}` : '';
    $('scn-now').classList.toggle('due', has && changed);
    for (const id of ['scn-quick', 'ng-scn-save']) {
      const b = $(id);
      b.hidden = !(has && changed && S.connected) || (id === 'scn-quick' && sc.edit);
      if (!b.hidden) {
        b.textContent = id === 'scn-quick' ? `Save changes to ${scnLabel(sc.cur)}` : `Save to ${scnLabel(sc.cur)}`;
        b.title = `What there is now is no longer what ${scnLabel(sc.cur)} keeps. One press saves it there (Ctrl+Z undoes it)`;
      }
    }
    const undrawn = has && sc.undrawn === sc.cur;
    $('ng-scn-now').textContent = has ? `${scnLabel(sc.cur)}${changed ? ' · changed' : ''}${undrawn ? ' · its drawing is not here' : ''}` : 'none called yet';
    $('ng-scn-now').title = undrawn ? 'The hub runs this scene\'s graph, and the graph on this page is another one: this scene\'s drawing was not kept in this browser. Draw it here and save the scene again' : '';
  }

  function scnCall(slot) {
    send({ c: 'scene', op: 'recall', slot });
  }

  function scnSave(slot) {
    const nodes = $('scn-nodes').checked;
    // A change to the graph that has not gone to the hub yet goes first: what the hub keeps is what is on the page.
    if (nodes && NG.unsent) { clearTimeout(NG.timer); ngApply(); }
    send({ c: 'scene', op: 'save', slot, nodes });
    if (!nodes) { scnSetDrawing(slot, null); return; }
    // The hub keeps what it is running, and the page's drawing is kept here with it. Whether the two belong
    // together is looked at when the hub's copy of the scene comes back (scnContentLine), by the drawings' marks.
    const made = PFG.compile(NG.graph);
    if (made.errors.length) {
      scnSetDrawing(slot, null);
      toast(`Scene ${slot + 1} keeps the nodes the hub is running. The graph on the Nodes page has a mistake in it, so its drawing was not kept`);
      return;
    }
    scnSetDrawing(slot, JSON.stringify({ nodes: NG.graph.nodes, links: NG.graph.links, view: NG.view, nm: drawingMark(made.bytes) }));
    S.scn.justSaved = { slot, at: performance.now() };
  }

  function scnLine(m) {
    const sc = S.scn;
    const called = sc.seq != null && m.seq != null && m.seq !== sc.seq;
    const was = sc.cur, wasMark = sc.h[sc.cur];
    sc.u = m.u || [];
    sc.n = m.n || [];
    sc.cur = m.cur != null ? m.cur : -1;
    sc.seq = m.seq != null ? m.seq : null;
    sc.canGet = Array.isArray(m.h);                  // a hub that says marks says contents too
    sc.h = m.h || [];
    // Called, saved, or another scene now: knobs set before that are not a change to this one.
    if (called || sc.cur !== was || sc.h[sc.cur] !== wasMark) sc.mine.clear();
    if (sc.cur !== was) sc.undrawn = -1;                                               // another scene now
    scnFetchStale();
    renderScenes();
    if (called && sc.cur >= 0) scnCalled(sc.cur);
  }

  // This console's copies of the scenes: asked for where the hub's mark is not the copy's.
  function scnFetchStale() {
    const sc = S.scn;
    if (!sc.canGet || !S.connected) return;
    for (let s = 0; s < SCENE_COUNT; s++) {
      const d = sc.data[s];
      const mark = sc.k[s] != null ? sc.k[s] : -1;
      if (d && d.h === (sc.h[s] || 0) && d.mark === mark) continue;
      if (sc.part[s] && sc.part[s].h === (sc.h[s] || 0) && sc.part[s].mark === mark) continue;      // on its way
      sc.part[s] = { h: sc.h[s] || 0, mark, e: null, prog: undefined, en: false, bytes: [] };
      send({ c: 'scene', op: 'get', slot: s });
    }
  }
  function scnContentLine(m) {
    const part = S.scn.part[m.slot];
    if (!part) return;
    if (m.t === 'scene') {
      if (!m.at) part.list = [];
      part.list = (part.list || []).concat(m.e || []);
      if (part.list.length >= (m.of || 0)) part.e = part.list;
    } else {
      part.en = !!m.en;
      if (m.len < 0) part.prog = null;
      else {
        if (!m.at) part.bytes = [];
        if (m.d) part.bytes.push(...unb64(m.d));
        if (part.bytes.length >= m.len) part.prog = Uint8Array.from(part.bytes);
      }
    }
    if (part.e && part.prog !== undefined) {
      S.scn.data[m.slot] = { h: part.h, mark: part.mark, e: part.e, prog: part.prog, en: part.en };
      S.scn.part[m.slot] = null;
      // Just saved from here with its nodes: is the drawing kept with it the drawing of what the hub kept?
      const js = S.scn.justSaved;
      if (js && js.slot === m.slot && performance.now() - js.at < 8000 && part.prog != null) {
        S.scn.justSaved = null;
        if (!scnDrawingFits(m.slot))
          toast(`Scene ${m.slot + 1} keeps the nodes the hub was running, and those are not the graph on the Nodes page (see the line at the top of that page). Its drawing will not come back when it is called`);
      }
      scnFetchStale();                               // it may have changed again meanwhile
      renderScenes();
    }
  }

  // A scene was called, here or by a note. If it keeps nodes the hub is
  // running them already: the node page shows their drawing, and sends
  // nothing.
  function scnCalled(slot) {
    send({ c: 'graph', op: 'get' });                 // the switch and the program may have changed with it
    if (!scnKeeps(slot)) return;                     // it keeps none: the graph is as it was
    const saved = scnDrawing(slot);
    S.scn.undrawn = saved && scnDrawingFits(slot) ? -1 : slot;
    if (S.scn.undrawn === slot) {
      if (S.page === 'nodes') toast(`Scene ${slot + 1}'s graph is running on the hub, but its drawing is not in this browser: the page still shows another graph. To have it here, draw scene ${slot + 1}'s graph and save the scene again`);
      renderScenes();
      return;
    }
    // Called from outside (a note) while the graph on the page is kept in no scene: it is not lost.
    if (!UNDO.step && NG.graph.nodes.length) {
      const mine = NG.made && !NG.made.errors.length ? drawingMark(NG.made.bytes) : -1;
      const keptSomewhere = scnDraw.some((_, s) => { const d = scnDrawing(s); return d && scnDrawingMark(d) === mine; });
      if (!keptSomewhere) {
        undoTouch('graph');
        if (UNDO.step) UNDO.step.what = `the unsaved graph, from before scene ${slot + 1} was called`;
        toast(`Scene ${slot + 1} was called and its graph is on the page. The graph that was here was in no scene: Ctrl+Z brings it back`);
      }
    }
    NG.graph = { nodes: saved.nodes.filter((n) => PFG.TYPES[n.type] && n.p), links: Array.isArray(saved.links) ? saved.links : [] };
    // The controllers' faders where the scene has them: the hub's copy of its program says (the drawing was
    // kept by a page that may not have been hearing the controllers).
    const kept = S.scn.data[slot] && S.scn.data[slot].prog;
    for (let i = 0; kept && i < kept[5]; i++) {
      for (const n of NG.graph.nodes)
        if (n.type === 'cc' && +n.p.ch === kept[6 + i * 3] && +n.p.cc === kept[6 + i * 3 + 1]) n.p.v = kept[6 + i * 3 + 2];
    }
    if (saved.view && saved.view.z > 0) NG.view = saved.view;
    NG.sel.clear();
    clearTimeout(NG.timer);
    NG.made = PFG.compile(NG.graph);
    NG.said = NG.made.bytes ? b64(NG.made.bytes) : '';
    NG.pending = 0;
    ngSave();
    if (S.page === 'nodes') { ngRender(); ngApplyView(); $('ng-hint').hidden = NG.graph.nodes.length > 0; }
    renderScenes();
  }

  // ── Undo ───────────────────────────────────────────────────────────────
  // Ctrl+Z, and Ctrl+Shift+Z (or Ctrl+Y) to do it again, for what is done
  // from this console: where the panels are and how they are turned, their
  // numbers and names, the wires, the rules, values set from here, the node
  // graph and its switch, and the scenes (saved, replaced, emptied, named,
  // called).
  //
  // It does not record what was done; it keeps how things were. Several
  // times a second, while nothing is going on, a copy is taken of what this
  // console knows. The first command of something being done opens a step
  // that holds the last such copy, and notes which parts the commands touch;
  // undoing sends whatever brings those parts back to the copy. So a drag of
  // twelve panels, "Arrange: grid" and a typed number are each one step
  // without any of them knowing about undo - and what a hand at a panel or
  // MIDI does meanwhile is nobody's step and is left alone.
  //
  // Just after a connection the hub is still saying how things are, and the
  // first settled copy waits for that. Meanwhile a copy is kept up to date
  // (`early`, never in the middle of a press), and something done in that time
  // goes back to it: the first thing done is a step too. What the console does
  // by itself (the demo laying out its room) is nobody's: `byItself`.
  const UNDO = { past: [], future: [], step: null, lastAt: 0, applying: false, settled: null, early: null, holding: false, self: false };
  const UNDO_MAX = 80, UNDO_QUIET = 900;

  // The drawing as text, for telling whether it has changed: without the controllers' values, which follow
  // the real controllers and are no change of anybody's.
  const graphKey = () => JSON.stringify({ nodes: NG.graph.nodes.map((n) => (n.type === 'cc' ? { ...n, p: { ...n.p, v: 0 } } : n)), links: NG.graph.links });

  function undoSnap() {
    const sc = S.scn, cfg = S.cfg;
    return {
      panels: [...S.panels.values()].map((p) => ({ uid: p.uid, id: p.id, n: p.n || '', x: p.x, y: p.y, z: p.z || 0, r: (p.r || [0, 0, 0]).slice(),
        l: !!p.l, tp: targetPattern(p), tk: (p.tk || []).slice(), br: p.br || 0 })),
      wires: wireList().map(([i, j]) => [S.panels.get(i).uid, S.panels.get(j).uid].sort().join('-')),
      cfg: cfg ? { link: (cfg.link || []).slice(0, 4), plink: cfg.plink, wired: (cfg.wired || []).slice(0, 4), pwired: !!cfg.pwired, speed: cfg.speed,
        glide: cfg.glide, k4: !!cfg.k4, lock: !!cfg.lock, pmin: cfg.pmin, pmax: cfg.pmax, k4s: cfg.k4s } : null,
      graph: JSON.stringify({ nodes: NG.graph.nodes, links: NG.graph.links }),
      graphKey: graphKey(),
      power: NG.on,
      scn: { n: sc.n.slice(), cur: sc.cur, data: sc.data.slice(), draw: scnDraw.slice() },
    };
  }
  function undoTick() {
    if (!UNDO.settled && S.connected && !UNDO.holding) UNDO.early = undoSnap();
    if (UNDO.holding || performance.now() - UNDO.lastAt < UNDO_QUIET) return;
    UNDO.step = null;
    if (S.connected) UNDO.settled = undoSnap();
  }
  function undoOpen() {
    if (!UNDO.step) {
      UNDO.step = { before: UNDO.settled || UNDO.early || undoSnap(), after: null, at: performance.now(), aspects: new Set(), what: '',
                    vals: { all: false, uids: new Set(), ch: new Set() }, scenes: new Set(), names: new Set() };
      UNDO.past.push(UNDO.step);
      if (UNDO.past.length > UNDO_MAX) UNDO.past.shift();
      UNDO.future = [];
      undoButtons();
    }
    UNDO.lastAt = performance.now();
    return UNDO.step;
  }
  // What Undo sends, and what the console does by itself, is no step.
  const undoNobody = () => UNDO.applying || UNDO.self || !S.connected;
  function byItself(fn) {
    const was = UNDO.self;
    UNDO.self = true;
    try { fn(); } finally { UNDO.self = was; }
  }
  function undoTouch(aspect) {
    if (undoNobody()) return;
    undoOpen().aspects.add(aspect);
    undoButtons();
  }
  // The drawing changed without a command for the hub (a node moved): a step, if it did change.
  function undoGraphMoved() {
    if (undoNobody()) return;
    const was = UNDO.settled || UNDO.early;
    if (!was || graphKey() !== was.graphKey) undoTouch('graph');
  }
  // A command on its way to the hub: which part of things it changes, if it is one to undo.
  function undoNote(o) {
    // Right after a connection too: the step then goes back to the copy kept while the hub was saying how things are.
    if (undoNobody()) return;
    if (o.c === 'panel') undoTouch('layout');
    else if (o.c === 'wire') undoTouch('wires');
    else if (o.c === 'cfg') undoTouch('cfg');
    else if (o.c === 'graph' && (o.op === 'begin' || o.op === 'clear')) undoTouch('graph');
    else if (o.c === 'graph' && (o.op === 'on' || o.op === 'off')) undoTouch('power');
    else if (o.c === 'set' && (o.pat != null || o.kn != null || o.k || o.br != null)) {
      const st = undoOpen();
      st.aspects.add('values');
      if (o.to === 'all' || o.turn) st.vals.all = true; else st.vals.uids.add(o.to);
      if (o.pat != null) st.vals.ch.add('pat');
      if (o.kn != null) st.vals.ch.add('k' + o.kn);
      if (o.k) o.k.forEach((v, i) => { if (v != null) st.vals.ch.add('k' + i); });
      if (o.br != null) st.vals.ch.add('br');
    } else if (o.c === 'scene' && (o.op === 'save' || o.op === 'clear' || o.op === 'name' || o.op === 'recall')) {
      const st = undoOpen();
      st.aspects.add('scene');
      if (o.op === 'save' || o.op === 'clear') { st.scenes.add(o.slot); st.aspects.add('cur'); }
      if (o.op === 'name') st.names.add(o.slot);
      if (o.op === 'recall') {
        st.aspects.add('values').add('graph').add('power').add('cur');
        st.vals.all = true;
        for (const c of ['pat', 'k0', 'k1', 'k2', 'k3']) st.vals.ch.add(c);
      }
      st.what = `scene ${o.slot + 1} ${{ save: 'saved', clear: 'emptied', name: 'named', recall: 'called' }[o.op]}`;
    }
    undoButtons();
  }
  function undoLabel(st) {
    if (st.what) return st.what;
    const names = { layout: 'the layout', wires: 'the wires', cfg: 'the rules', values: 'values set here', graph: 'the node graph', power: 'the Nodes switch' };
    return [...st.aspects].map((a) => names[a]).filter(Boolean).join(', ') || 'a change';
  }

  // Send what brings the step's parts back to how the copy `t` has them. True: something was sent.
  function undoApply(t, st) {
    let changed = false;
    // A step just made: its echoes may not be here yet, so everything of it is put back, differing or not.
    const fresh = performance.now() - st.at < 1500;
    const byUid = new Map([...S.panels.values()].map((p) => [p.uid, p]));
    const say = (o) => { send(o); changed = true; };

    if (st.aspects.has('layout')) {
      for (const q of t.panels) {
        const p = byUid.get(q.uid);
        if (!p) continue;
        const r = p.r || [0, 0, 0], m = { c: 'panel', uid: q.uid };
        if (fresh || p.x !== q.x || p.y !== q.y || (p.z || 0) !== q.z) { m.x = q.x; m.y = q.y; m.z = q.z; }
        if (fresh || r[0] !== q.r[0] || r[1] !== q.r[1] || r[2] !== q.r[2]) { m.rx = q.r[0]; m.ry = q.r[1]; m.rz = q.r[2]; }
        if (fresh || p.id !== q.id) m.id = q.id;
        if (fresh || (p.n || '') !== q.n) m.name = q.n;
        if (fresh || !!p.l !== q.l) m.linked = q.l;
        if (Object.keys(m).length > 2) say(m);
      }
    }
    if (st.aspects.has('wires')) {
      const want = new Set(t.wires);
      const have = new Set(wireList().map(([i, j]) => [S.panels.get(i).uid, S.panels.get(j).uid].sort().join('-')));
      for (const k of want) if (!have.has(k)) say({ c: 'wire', a: k.split('-')[0], b: k.split('-')[1], on: true });
      for (const k of have) if (!want.has(k)) say({ c: 'wire', a: k.split('-')[0], b: k.split('-')[1], on: false });
    }
    if (st.aspects.has('cfg') && t.cfg) {
      const now = undoSnap().cfg;
      if (fresh || JSON.stringify(now) !== JSON.stringify(t.cfg)) say({ c: 'cfg', ...t.cfg });
    }
    if (st.aspects.has('values')) {
      for (const q of t.panels) {
        if (!st.vals.all && !st.vals.uids.has(q.uid)) continue;
        const p = byUid.get(q.uid);
        if (!p) continue;
        const m = { c: 'set', to: q.uid };
        if (st.vals.ch.has('pat') && q.tp >= 0 && q.tp < 255 && (fresh || targetPattern(p) !== q.tp)) m.pat = q.tp;
        const k = [null, null, null, null];
        let any = false;
        for (let i = 0; i < 4; i++) if (st.vals.ch.has('k' + i) && q.tk[i] != null && (fresh || p.tk[i] !== q.tk[i])) { k[i] = q.tk[i]; any = true; }
        if (any) m.k = k;
        if (st.vals.ch.has('br') && q.br && (fresh || p.br !== q.br)) m.br = q.br;
        if (Object.keys(m).length > 2) say(m);
      }
    }
    for (const slot of st.scenes) {
      const d = t.scn.data[slot];
      if (d === undefined) { toast(`Scene ${slot + 1} could not be put back: this hub does not say what a scene holds`); continue; }
      if (!d || !d.e || !d.e.length) say({ c: 'scene', op: 'clear', slot });
      else {
        for (let at = 0; at < d.e.length; at += 8) say({ c: 'scene', op: 'put', slot, at, e: d.e.slice(at, at + 8) });
        if (d.prog === null) say({ c: 'scene', op: 'nodes', slot, keep: false });
        else if (!d.prog.length) say({ c: 'scene', op: 'nodes', slot, en: !!d.en });
        else {
          say({ c: 'graph', op: 'begin', len: d.prog.length });
          for (let at = 0; at < d.prog.length; at += 240) say({ c: 'graph', op: 'data', d: b64(d.prog.subarray(at, at + 240)) });
          say({ c: 'scene', op: 'nodes', slot, staged: true, en: !!d.en });
        }
      }
      scnSetDrawing(slot, t.scn.draw[slot]);
    }
    if (st.aspects.has('scene')) {
      for (let s = 0; s < SCENE_COUNT; s++) {
        const want = t.scn.n[s] || '';
        if ((S.scn.n[s] || '') !== want || (fresh && st.names.has(s)) || (st.scenes.has(s) && want)) say({ c: 'scene', op: 'name', slot: s, name: want });
      }
    }
    if (st.aspects.has('graph')) {
      if (graphKey() !== t.graphKey) {
        const g = JSON.parse(t.graph);
        NG.graph = { nodes: g.nodes, links: g.links };
        NG.sel.clear();
        NG.open = null;
        clearTimeout(NG.timer);
        ngSave();
        if (S.page === 'nodes') ngRender();
        ngApply();                                   // compiled and sent now, as part of this
        changed = true;
      }
    }
    if (st.aspects.has('power') && (fresh || NG.on !== t.power)) {
      NG.on = t.power;
      say({ c: 'graph', op: t.power ? 'on' : 'off' });
      send({ c: 'graph', op: 'get' });
    }
    if (st.aspects.has('cur') && (fresh || S.scn.cur !== t.scn.cur)) say({ c: 'scene', op: 'cur', slot: t.scn.cur });
    return changed;
  }

  function undoGo(dir) {             // -1: undo, 1: redo
    if (!S.connected) return;
    const from = dir < 0 ? UNDO.past : UNDO.future, to = dir < 0 ? UNDO.future : UNDO.past;
    UNDO.step = null;                // whatever was being gathered is a step of its own
    while (from.length) {
      const st = from.pop();
      const now = undoSnap();
      UNDO.applying = true;
      let changed = false;
      try { changed = undoApply(dir < 0 ? st.before : st.after, st); } finally { UNDO.applying = false; }
      UNDO.lastAt = performance.now();
      if (!changed) continue;        // a step that left nothing to put back
      if (dir < 0) st.after = now;
      st.at = 0;                     // from here on it is compared, not assumed
      to.push(st);
      toast(`${dir < 0 ? 'Undo' : 'Redo'}: ${undoLabel(st)}`);
      did(`${dir < 0 ? 'Undo' : 'Redo'}: ${undoLabel(st)}`);
      undoButtons();
      return;
    }
    undoButtons();
    toast(dir < 0 ? 'Nothing to undo' : 'Nothing to redo');
  }
  function undoButtons() {
    $('undo-btn').disabled = !UNDO.past.length || !S.connected;
    $('redo-btn').disabled = !UNDO.future.length || !S.connected;
    $('undo-btn').title = UNDO.past.length ? `Undo: ${undoLabel(UNDO.past[UNDO.past.length - 1])} (Ctrl+Z)` : 'Undo (Ctrl+Z)';
    $('redo-btn').title = UNDO.future.length ? `Redo: ${undoLabel(UNDO.future[UNDO.future.length - 1])} (Ctrl+Shift+Z)` : 'Redo (Ctrl+Shift+Z)';
  }
  function undoReset() {
    UNDO.past = [];
    UNDO.future = [];
    UNDO.step = null;
    UNDO.settled = null;
    UNDO.early = null;
    UNDO.lastAt = performance.now() + 1200;      // the first settled copy once the hub has said how things are
    undoButtons();
  }
  function wireUndo() {
    setInterval(undoTick, 300);
    // While a button of the mouse is down something is being done: no copy is taken in the middle of it.
    // Before the first settled copy, the copy is the moment a press or a key begins (before anything it does).
    const early = () => { if (!UNDO.settled && S.connected && !UNDO.holding) UNDO.early = undoSnap(); };
    window.addEventListener('pointerdown', () => { early(); UNDO.holding = true; }, true);
    window.addEventListener('keydown', early, true);
    for (const type of ['pointerup', 'pointercancel']) {
      window.addEventListener(type, () => {
        UNDO.holding = false;
        UNDO.lastAt = Math.max(UNDO.lastAt, performance.now() - UNDO_QUIET + 300);      // what the release sends comes first
      }, true);
    }
    document.addEventListener('keydown', (ev) => {
      if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
      const key = ev.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      const el = document.activeElement;
      // In a field of text it is the text's own undo.
      const typing = el && (el.tagName === 'TEXTAREA' || el.isContentEditable || (el.tagName === 'INPUT' && !/^(range|checkbox|radio|button|file)$/.test(el.type)));
      if (typing || $('help').open || $('scr-setup').open) return;
      ev.preventDefault();
      ev.stopPropagation();
      undoGo(key === 'y' || ev.shiftKey ? 1 : -1);
    }, true);
    $('undo-btn').addEventListener('click', () => undoGo(-1));
    $('redo-btn').addEventListener('click', () => undoGo(1));
    undoButtons();
  }

  // ── The rules column ───────────────────────────────────────────────────
  // One row says where a turn goes, for every knob and the pattern: the way
  // a show is mostly set. Each knob and the pattern keep a row of their own,
  // folded under it with the ripple's Speed and Glide (2026-12-12: seven
  // rows of Solo · Sync · Ripple were a wall to read before the one that
  // counted). A line under the row says what it does, or how the knobs
  // differ when they are not all alike.
  const RULE_TITLE = {
    solo: 'A turn stays on the panel it was made on',
    sync: 'Every linked panel takes a turn at once',
    ripple: 'A turn spreads out from its panel as a wave',
  };
  function linkRow(id, label, aria, onPick) {
    const row = document.createElement('div');
    row.className = 'row';
    const lab = document.createElement('span');
    lab.className = 'lab';
    lab.id = `rule-lab-${id}`;
    lab.textContent = label;
    const seg = document.createElement('div');
    seg.className = 'seg small';
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', aria);
    for (const l of LINKS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.id = `link-${id}-${l}`;
      b.textContent = LINK_LABEL[l];
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => onPick(l));
      seg.append(b);
    }
    row.append(lab, seg);
    return row;
  }
  function buildRules() {
    const box = $('links');
    {
      const seg = document.createElement('div');
      seg.className = 'seg wide';
      seg.setAttribute('role', 'group');
      seg.setAttribute('aria-label', 'Where a turn of any knob goes');
      for (const l of LINKS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.id = `link-all-${l}`;
        b.textContent = LINK_LABEL[l];
        b.title = RULE_TITLE[l];
        b.setAttribute('aria-pressed', 'false');
        // Every knob and the pattern. While K4 steps the patterns it has no value to link.
        b.addEventListener('click', () => send({ c: 'cfg', link: S.cfg && S.cfg.k4 ? [l, l, l, null] : [l, l, l, l], plink: l }));
        seg.append(b);
      }
      const says = document.createElement('p');
      says.className = 'note';
      says.id = 'rule-says';
      says.setAttribute('aria-live', 'polite');
      box.append(seg, says);
    }
    // Whether a turn keeps to the wires drawn on the map. One switch for all
    // of them: the hub can be told knob by knob, and that was a row of five
    // more buttons nobody needed (2026-11-21).
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = '<span class="lab" style="width:auto;flex:1" title="On: a turn goes only to the panels joined to that panel by wires on the map, and a ripple travels along the wires. Off: to every linked panel. Wires: right-drag from panel to panel, or F with panels selected">Only along wires</span>';
    const seg = document.createElement('div');
    seg.className = 'seg small';
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', 'Whether a turn goes only along the wires on the map');
    for (const on of [false, true]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.id = on ? 'wired-on' : 'wired-off';
      b.textContent = on ? 'On' : 'Off';
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => send({ c: 'cfg', wired: [on, on, on, on], pwired: on }));
      seg.append(b);
    }
    row.append(seg);
    box.append(row);
    // Knob by knob, in the fold.
    const each = $('links-each');
    for (let c = 0; c < 5; c++)
      each.append(linkRow(c, CHANNEL_LABEL[c], 'How ' + CHANNEL_LABEL[c] + ' is linked', (l) => {
        if (c < 4) { const link = [null, null, null, null]; link[c] = l; send({ c: 'cfg', link }); }
        else send({ c: 'cfg', plink: l });
      }));
  }

  // What the one row means as things stand: the rule in words, or how the
  // knobs differ. [text, html] - the html marks the names.
  function rulesSays(cfg) {
    const chans = [0, 1, 2, ...(cfg.k4 ? [] : [3]), 4];
    const linkOf = (c) => (c < 4 ? cfg.link[c] : cfg.plink);
    const wired = Array.isArray(cfg.wired) && cfg.wired.every(Boolean) && !!cfg.pwired;
    const first = linkOf(chans[0]);
    if (chans.every((c) => linkOf(c) === first)) {
      const words = first === 'solo' ? 'A turn stays on the panel it was made on.'
        : first === 'sync' ? (wired ? 'The panels its wires reach take a turn at once.' : 'Every linked panel takes a turn at once.')
        : (wired ? 'A turn travels along the wires as a wave.' : 'A turn spreads out from its panel as a wave.');
      return { all: first, text: words };
    }
    const groups = [];
    for (const c of chans) {
      const name = c < 4 ? `K${c + 1}` : cfg.k4 ? 'K4 pattern' : 'Pattern';
      const g = groups.find((x) => x.link === linkOf(c));
      if (g) g.names.push(name); else groups.push({ link: linkOf(c), names: [name] });
    }
    return { all: null, text: 'Not all alike. ' + groups.map((g) => `${g.names.join(', ')}: ${LINK_LABEL[g.link]}`).join(' · ') };
  }

  function busy(el) { return document.activeElement === el; }

  // The ◀ ▶ beside a pattern list. The panels report a new pattern a moment
  // after it was asked for; until they do the list shows what was asked,
  // so that pressing three times quickly goes three on and not one.
  const stepHeld = new Map();          // list id -> { value, until }
  function heldStep(sel) {
    const h = stepHeld.get(sel.id);
    if (!h) return null;
    if (performance.now() < h.until && +h.value < sel.options.length) return h.value;
    stepHeld.delete(sel.id);
    return null;
  }
  function stepPattern(sel, by, apply) {
    const count = sel.options.length;
    if (!count || sel.disabled) return;
    const at = +(heldStep(sel) ?? sel.value) || 0;
    const next = ((at + by) % count + count) % count;      // round the ends
    stepHeld.set(sel.id, { value: String(next), until: performance.now() + 1500 });
    sel.value = String(next);
    apply(next);
  }

  function renderRules() {
    const cfg = S.cfg;
    if (!cfg) return;
    for (let c = 0; c < 5; c++) {
      const cur = c < 4 ? cfg.link[c] : cfg.plink;
      for (const l of LINKS) $(`link-${c}-${l}`).setAttribute('aria-pressed', String(l === cur));
    }
    const says = rulesSays(cfg);
    for (const l of LINKS) $(`link-all-${l}`).setAttribute('aria-pressed', String(l === says.all));
    $('rule-says').textContent = says.text;
    // On when every one of them keeps to the wires (a hub set knob by knob before shows Off until switched).
    const wired = Array.isArray(cfg.wired) && cfg.wired.every(Boolean) && !!cfg.pwired;
    setPressed(['wired-off', 'wired-on'], wired ? 'wired-on' : 'wired-off');
    // In one column (a phone) the rules are folded into a line: it says what they are.
    const folded = `${says.all ? LINK_LABEL[says.all] + (wired ? ' on wires' : '') : 'Not all alike'} · ${cfg.k4 ? 'K4 steps patterns' : 'K4 is a knob'}`;
    $('rules-fold-now').textContent = folded;
    $('rules-fold-now').title = says.text;
    $('link-3-solo').closest('.row').hidden = !!cfg.k4;   // K4 has no value to share while it switches patterns
    if (!busy($('cfg-speed'))) $('cfg-speed').value = cfg.speed;
    $('cfg-speed-v').textContent = `${cfg.speed} units/s`;
    if (!busy($('cfg-glide'))) $('cfg-glide').value = cfg.glide;
    $('cfg-glide-v').textContent = cfg.glide ? `${cfg.glide} ms` : 'At once';
    setPressed(['cfg-k4-pattern', 'cfg-k4-knob'], cfg.k4 ? 'cfg-k4-pattern' : 'cfg-k4-knob');
    $('k4-range').hidden = !cfg.k4;
    $('k4-range-sum').textContent = `Patterns ${cfg.pmin} to ${cfg.pmax >= 255 ? 'the last' : cfg.pmax} · ${nOf(cfg.k4s, 'click')} each`;
    // While K4 switches patterns, the pattern row is K4's row: say so.
    $('rule-lab-4').textContent = cfg.k4 ? 'K4 pattern' : 'Pattern';
    for (const [id, v] of [['cfg-pmin', cfg.pmin], ['cfg-pmax', cfg.pmax], ['cfg-k4s', cfg.k4s]])
      if (!busy($(id))) $(id).value = v;
    $('cfg-lock').checked = !!cfg.lock;
  }

  function selUid() {
    const p = S.sel != null ? S.panels.get(S.sel) : null;
    return p ? p.uid : null;
  }

  // Choosing panels: one (the others let go), or with Shift one more or one fewer.
  function pick(i, more) {
    if (more) {
      if (S.picked.has(i)) {
        S.picked.delete(i);
        if (S.sel === i) S.sel = S.picked.size ? [...S.picked][S.picked.size - 1] : null;
      } else {
        S.picked.add(i);
        S.sel = i;
      }
    } else {
      if (!S.picked.has(i)) S.picked = new Set([i]);     // one of several already chosen keeps them, to be dragged together
      S.sel = i;
    }
    renderInspector();
  }
  function pickBox(ids, more) {
    if (!more) S.picked = new Set();
    for (const i of ids) S.picked.add(i);
    if (S.sel == null || !S.picked.has(S.sel)) S.sel = S.picked.size ? [...S.picked][S.picked.size - 1] : null;
    renderInspector();
  }
  function pickNone() {
    if (!S.picked.size && S.sel == null) return;
    S.picked = new Set();
    S.sel = null;
    renderInspector();
  }
  const pickedPanels = () => [...S.picked].map((i) => S.panels.get(i)).filter(Boolean);

  // ── The hub in one line ────────────────────────────────────────────────
  // How many panels answer, and that all is well - or what is not. The
  // hub's counters (the `hub` line, PROTOCOL.md) say little on their own:
  // a fault shows as one that keeps growing. So a minute of them is kept,
  // and a counter is spoken of only while it grows. The numbers themselves
  // are behind a press on that line, for finding a fault.
  const HUB_MINUTE = 60000;
  const STALE_SOME = 10, STALE_SHARE = 0.02;   // late reports worth a word: at least this many in a minute, and this share of what came in
  function hubHeard(m) {
    const past = S.hubPast || (S.hubPast = []);
    const last = past[past.length - 1];
    if (last && m.ms < last.ms) past.length = 0;          // the hub started again, and its counts with it
    const now = performance.now();
    past.push({ at: now, ms: m.ms, bad: m.bad || 0, stale: m.stale || 0, full: m.full || 0, drop: m.drop || 0, rx: m.rx || 0 });
    while (past.length > 1 && now - past[0].at > HUB_MINUTE) past.shift();
  }
  // How much a counter grew in the last minute.
  function hubGrew(k) {
    const past = S.hubPast || [];
    return past.length > 1 ? Math.max(0, past[past.length - 1][k] - past[0][k]) : 0;
  }
  const hubKB = (n) => Math.round(n / 1024);
  // The hub's memory. With too little of it the hub still hears the panels
  // and can no longer open a connection to one: every request to a panel
  // then fails with "The panel does not answer", which says nothing of
  // memory (2026-11-22). So it is said, and in red, before that happens.
  const MEM_LOW = 24000, MEM_PIECE = 8000;       // at about 18 KB free every connection to a panel timed out; 52 KB is a quiet hub with two panels
  const memLow = () => !!S.mem && (S.mem.free < MEM_LOW || S.mem.big < MEM_PIECE);
  // The hub's MIDI to the computer. A computer that reads the port takes a
  // message within a millisecond or two; one waiting for seconds means that
  // nothing is reading, or that the pipe has stopped (seen once, 2026-11-21:
  // it stood still until the hub restarted).
  const midiStuck = () => !!S.midiOut && !!S.midiOut.on && S.midiOut.wait > 3000;
  let memSaid = false, midiOutSaid = false;
  function hubTellLog() {          // each of these goes to the log once, when it starts
    const m = S.mem, mo = S.midiOut;
    if (memLow() && !memSaid) {
      memSaid = true;
      log('err', `The hub is short of memory: ${hubKB(m.free)} KB free, the largest piece ${hubKB(m.big)} KB. Requests to panels (patterns, shows, firmware) may fail with "The panel does not answer"`);
    }
    if (!memLow()) memSaid = false;
    if (midiStuck() && mo.queued > 0 && !midiOutSaid) {
      midiOutSaid = true;
      log('err', `MIDI out: the computer has not taken a message for ${Math.round(mo.wait / 1000)} s and ${mo.queued} more are waiting. If a program is listening and hears nothing, restart the hub`);
    }
    if (!midiStuck()) midiOutSaid = false;
  }

  // What is wrong now, as [how bad, what, why and what to do], the most pressing first.
  function hubTrouble() {
    const h = S.hub, out = [];
    if (h.online < h.panels) {
      const off = [...S.panels.values()].filter((p) => !p.on).sort((a, b) => a.id - b.id);
      const who = off.length && off.length <= 3 ? off.map((p) => '#' + p.id).join(' ') : String(h.panels - h.online);
      out.push(['warn', `${who} not answering`,
        `${h.panels - h.online} of the ${h.panels} panels the hub knows have gone quiet. Is it on, and in reach of the hub's Wi-Fi? A panel you no longer use: choose it, then Diagnostics → Remove from the list.`]);
    }
    if (memLow()) {
      const m = S.mem;
      out.push(['bad', `Hub memory ${hubKB(m.free)} KB`,
        `The hub is short of memory (the largest piece is ${hubKB(m.big)} KB). Requests to panels - patterns, shows, firmware - may fail with "The panel does not answer". Restart the hub.`]);
    }
    const full = hubGrew('full');
    if (full) {
      const most = S.cfg && S.cfg.maxPanels;
      out.push(['bad', 'No room for another panel',
        `A panel was turned away ${full} times in the last minute: the hub keeps ${most ? 'up to ' + most : 'only so many'} panels. Remove one you no longer use (choose it, then Diagnostics → Remove from the list).`]);
    }
    if (midiStuck()) {
      out.push(['warn', `MIDI out waiting ${Math.round(S.midiOut.wait / 1000)} s`,
        'The hub has had a MIDI message waiting for the computer this long. That is normal while no program has the MIDI port open. If one is open and hears nothing, restart the hub.']);
    }
    const drop = hubGrew('drop');
    if (drop) {
      out.push(['warn', 'Ripples cut short',
        `The hub had more values on their way than it can hold, and landed ${drop} of them at once in the last minute. Fewer knobs at a time, or a faster Ripple speed.`]);
    }
    const bad = hubGrew('bad');
    if (bad) {
      out.push(['warn', 'Packets it cannot read',
        `${bad} packets in the last minute were not Patternflow's. A panel on other firmware, or another device sending to the hub.`]);
    }
    const stale = hubGrew('stale'), came = hubGrew('rx');
    if (stale >= STALE_SOME && stale >= came * STALE_SHARE) {
      out.push(['warn', 'Wi-Fi is busy',
        `${stale} of ${came + stale} panel reports in the last minute came after newer ones. The air is crowded, or a panel is far from the hub.`]);
    }
    return out;
  }

  const escHtml = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  function renderStats() {
    const h = S.hub;
    const sum = $('hub-sum');
    if (!h) { sum.hidden = true; sum.textContent = ''; delete sum.dataset.html; hubMore(false); return; }     // emptied: the same line written again later must not look unchanged
    hubTellLog();
    const trouble = hubTrouble();
    const sep = ' <span class="sep" aria-hidden="true">·</span> ';     // the spaces are for reading it aloud and for copying; the gap lays it out
    const panels = h.panels ? `<span class="${h.online < h.panels ? 'warn' : ''}">Panels <b>${h.online}/${h.panels}</b></span>` : '<span>No panels yet</span>';
    const said = trouble.length ? trouble.map(([how, what, why]) => `<span class="${how}" title="${escHtml(why)}">${escHtml(what)}</span>`).join(sep)
      : '<span class="ok">Hub OK</span>';
    const html = panels + sep + said;
    if (sum.dataset.html !== html) { sum.dataset.html = html; sum.innerHTML = html; }
    sum.hidden = false;
    sum.title = trouble.length ? trouble.map((t) => t[2]).join('\n') + '\n\nPress for what the hub counts.' : 'All is well. Press for what the hub counts.';
    if (!$('hub-more').hidden) hubNumbers(trouble);
  }

  // What the hub counts, each with what it is and how much it grew in the last minute.
  function hubNumbers(trouble) {
    const h = S.hub;
    const up = Math.floor(h.ms / 1000);
    const hh = Math.floor(up / 3600), mm = Math.floor(up / 60) % 60, ss = up % 60;
    const time = (hh ? hh + ':' + String(mm).padStart(2, '0') : mm) + ':' + String(ss).padStart(2, '0');
    const grew = (k) => { const n = hubGrew(k); return n ? ` <small>+${n}</small>` : ''; };
    const hot = new Set(trouble.map((t) => t[1]));
    const is = (what) => [...hot].some((t) => t.startsWith(what));
    const rows = [
      ['Panels answering', `${h.online} of ${h.panels}`, h.online < h.panels ? 'warn' : '', 'Panels the hub knows, and of them the ones it has heard lately'],
      ['Hub up', time, '', 'Since the hub last started'],
      ['Received · sent', `${h.rx} · ${h.tx}`, '', 'Panel reports the hub understood · what it sent the panels'],
      ['Values on their way', `${h.fly}`, '', 'Knob turns travelling as a ripple, not landed everywhere yet'],
      ['Landed early', `${h.drop || 0}${grew('drop')}`, is('Ripples') ? 'warn' : '', 'Values landed at once because too many were on their way'],
      ['Turned away', `${h.full || 0}${grew('full')}`, is('No room') ? 'bad' : '', 'Reports from a panel the hub had no room for'],
      ['Unreadable packets', `${h.bad}${grew('bad')}`, is('Packets') ? 'warn' : '', 'Packets that were not Patternflow\'s'],
      ['Late reports', `${h.stale}${grew('stale')}`, is('Wi-Fi') ? 'warn' : '', 'Panel reports that came after a newer one and were left out'],
    ];
    if (S.mem) {
      const m = S.mem;
      rows.push(['Hub memory', `${hubKB(m.free)} KB free <small>least ${hubKB(m.low)} · largest piece ${hubKB(m.big)}</small>`, memLow() ? 'bad' : '', 'Free memory on the hub. Too little and requests to panels fail']);
    }
    if (S.midiOut && S.midiOut.on) {
      const mo = S.midiOut;
      rows.push(['MIDI out', midiStuck() ? `waiting ${Math.round(mo.wait / 1000)} s <small>${mo.queued} behind</small>` : `${mo.sent} sent`, midiStuck() ? 'warn' : '',
        'Messages the hub gave the computer on its MIDI port']);
    }
    const html = rows.map(([k, v, how, what]) => `<dt title="${escHtml(what)}">${k}</dt><dd class="${how}">${v}</dd>`).join('');
    const dl = $('hub-nums');
    if (dl.dataset.html !== html) { dl.dataset.html = html; dl.innerHTML = html; }
  }
  function hubMore(open) {
    const more = $('hub-more');
    if (more.hidden === !open) return;
    more.hidden = !open;
    $('hub-sum').setAttribute('aria-expanded', String(open));
    if (open && S.hub) hubNumbers(hubTrouble());
  }

  // ── Colours ────────────────────────────────────────────────────────────
  // Auto follows the computer. Light or Dark, chosen in the top bar, is kept
  // in this browser (the page's <head> puts it on before anything is drawn).
  // A dark room wants Dark: the map goes dark with the rest.
  const THEMES = ['auto', 'light', 'dark'];
  const THEME_KEY = 'pfe-theme';
  function themeNow() {
    const t = document.documentElement.dataset.theme;
    return t === 'light' || t === 'dark' ? t : 'auto';
  }
  function themeShow() {
    for (const t of THEMES) $('theme-' + t).setAttribute('aria-pressed', String(t === themeNow()));
  }
  function themeSet(t) {
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
    else delete document.documentElement.dataset.theme;
    try { if (t === 'light' || t === 'dark') localStorage.setItem(THEME_KEY, t); else localStorage.removeItem(THEME_KEY); } catch (_) { /* no storage here */ }
    themeShow();
  }

  // ── The inspector ──────────────────────────────────────────────────────
  const throttles = new Map();
  function throttled(key, fn, ms = 70) {
    const t = throttles.get(key) || { timer: 0, last: 0 };
    throttles.set(key, t);
    t.fn = fn;
    const wait = ms - (performance.now() - t.last);
    if (wait <= 0) { t.last = performance.now(); fn(); return; }
    if (!t.timer) t.timer = setTimeout(() => { t.timer = 0; t.last = performance.now(); t.fn(); }, wait);
  }

  function buildInspector() {
    const knobs = $('p-knobs');
    const hand = $('p-hand');
    for (let k = 0; k < KNOBS; k++) {
      const row = document.createElement('div');
      row.className = 'knob';
      row.id = `p-knob-row-${k}`;
      row.style.marginBottom = '6px';
      row.innerHTML = `<label class="lab" for="p-k${k}">K${k + 1}</label>` +
        `<input type="range" id="p-k${k}" min="0" max="1000" step="1" value="500">` +
        `<span class="val num" id="p-k${k}-v">500</span>`;
      knobs.append(row);
      row.querySelector('input').addEventListener('input', (ev) => {
        const v = +ev.target.value;
        $(`p-k${k}-v`).textContent = v;
        throttled('knob' + k, () => setFromConsole({ kn: k, v }));
      });

      const h = document.createElement('div');
      h.className = 'hand';
      h.id = `p-hand-row-${k}`;
      h.style.marginBottom = '6px';
      h.innerHTML = `<span class="lab">K${k + 1}</span>` +
        `<button type="button" class="btn small" id="p-hand-${k}-down" aria-label="K${k + 1} one click left">◀ Left</button>` +
        `<button type="button" class="btn small" id="p-hand-${k}-up" aria-label="K${k + 1} one click right">Right ▶</button>`;
      hand.append(h);
      for (const [suffix, dir] of [['down', -1], ['up', 1]]) {
        const b = h.querySelector(`#p-hand-${k}-${suffix}`);
        let rep = 0;
        const turn = () => virtualHand(k, dir);
        b.addEventListener('pointerdown', () => { turn(); rep = setInterval(turn, 90); });
        for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => clearInterval(rep));
        b.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); turn(); } });
      }
    }
    // Brightness: the panel's own setting, not a channel - it does not travel.
    const br = document.createElement('div');
    br.className = 'knob';
    br.id = 'p-bright-row';
    br.style.marginBottom = '6px';
    br.innerHTML = '<label class="lab" for="p-br">Bri</label>' +
      '<input type="range" id="p-br" min="5" max="255" step="1" value="128">' +
      '<span class="val num" id="p-br-v">–</span>';
    knobs.append(br);
    $('p-br').addEventListener('input', (ev) => {
      const v = +ev.target.value;
      $('p-br-v').textContent = v;
      throttled('bright', () => setFromConsole({ br: v }), 120);
    });

    // K4's place while it switches patterns: not a missing slider, a role.
    const k4 = document.createElement('div');
    k4.className = 'knob';
    k4.id = 'p-k4-pattern';
    k4.hidden = true;
    k4.style.marginBottom = '6px';
    k4.style.gridTemplateColumns = '26px minmax(0, 1fr) auto';
    k4.innerHTML = '<span class="lab">K4</span><span class="note" style="margin:0">steps patterns (choose above)</span>' +
      '<button type="button" class="btn small" id="p-k4-as-knob">Use as a knob</button>';
    knobs.append(k4);
    $('p-k4-as-knob').addEventListener('click', () => send({ c: 'cfg', k4: false }));
  }

  function virtualHand(knob, detents) {
    const uid = selUid();
    const t = S.transport;
    if (!uid || !t || t.name !== 'demo') return;
    const sim = t.sim(uid);
    if (sim < 0) return;
    demoTookOver();                   // somebody real is here now
    t.x.pfe_hand(sim, knob, detents);
  }

  function setFromConsole(what) {
    const uid = selUid();
    if (!uid) return;
    // As a turn of that panel's own knob: the rules on the left (solo, sync, ripple, only along wires) say who else takes it.
    if (S.turn) for (const p of pickedPanels()) send({ c: 'set', to: p.uid, turn: true, ...what });
    else if (S.scope === 'one') for (const p of pickedPanels()) send({ c: 'set', to: p.uid, ...what });
    else if (S.scope === 'wave') send({ c: 'set', to: 'all', mode: 'ripple', from: uid, ...what });
    else send({ c: 'set', to: 'all', ...what });
  }

  // Who takes a turn of channel `c` (0-3 a knob, 4 the pattern) at the chosen
  // panels, as things stand - what the hub will do with it (Conductor::hand):
  // { alone: why } or { link, wired, to: [hub indexes] }.
  function turnReach(c) {
    const cfg = S.cfg;
    const link = c < 4 ? cfg.link[c] : cfg.plink;
    const wired = c < 4 ? !!(cfg.wired && cfg.wired[c]) : !!cfg.pwired;
    if (link === 'solo') return { alone: 'Solo in the rules' };
    const from = [...S.picked].filter((i) => S.panels.has(i) && S.panels.get(i).l);
    if (!from.length) return { alone: 'not linked' };
    const to = new Set();
    for (const i of from)
      for (const j of (wired ? wireGroup(i) : S.panels.keys()))
        if (!S.picked.has(j) && S.panels.get(j).l) to.add(j);
    if (to.size) return { link, wired, to: [...to] };
    if (!wired) return { alone: 'no other linked panel' };
    return { alone: from.some((i) => wiredTo(i).length) ? 'its wires lead to no linked panel' : 'no wires, and Only along wires is on' };
  }

  // The side column says who takes what is set in it. The answer is made of
  // five links, the wires switch, the wires themselves and each panel's own
  // "linked" and whether it is playing a show - none of which is in sight
  // beside the sliders, and a slider that moves one panel when three were
  // meant looks like a fault (2026-11-22).
  function renderSetHow() {
    // One choice of four: the selected panels, a wave to all, all at once, or as a turn (the rules decide).
    setPressed(['scope-one', 'scope-wave', 'scope-all', 'set-turn'], S.turn ? 'set-turn' : 'scope-' + S.scope);
    const says = $('set-says'), wait = $('set-wait');
    const picked = pickedPanels();
    $('scope-one').textContent = picked.length > 1 ? `These ${picked.length}` : 'This panel';
    const cfg = S.cfg;
    if (!picked.length || !cfg || S.sel == null) { says.textContent = ''; wait.hidden = true; return; }
    const many = picked.length > 1;
    const mine = many ? `the ${picked.length} selected panels` : 'this panel';
    const numbers = (list) => list.map((p) => p.id).sort((a, b) => a - b).join(', ');
    let takers = picked;
    if (!S.turn) {
      says.textContent = S.scope === 'one' ? `Only ${mine}, whatever the rules say.`
        : S.scope === 'wave' ? `Every panel, in a wave out from ${many ? `panel ${S.panels.get(S.sel).id}` : 'this one'}, whatever the rules say.` : 'Every panel at once, whatever the rules say.';
      if (S.scope !== 'one') takers = [...S.panels.values()];
    } else {
      const groups = [];                            // channels that go the same way, said once
      const all = new Set(picked);
      for (const c of [0, 1, 2, ...(cfg.k4 ? [] : [3]), 4]) {
        const r = turnReach(c);
        let words;
        if (r.alone) words = `only ${mine} (${r.alone})`;
        else {
          const to = r.to.map((j) => S.panels.get(j));
          to.forEach((p) => all.add(p));
          words = `${r.link === 'sync' ? 'at once' : 'as a ripple'} to ` +
            (r.wired ? `${nOf(to.length, 'panel').replace(/^\d+ /, '')} ${numbers(to)} along the wires`
                     : to.length === 1 ? `panel ${to[0].id}` : `the other ${to.length} panels`);
        }
        const g = groups.find((x) => x.words === words);
        if (g) g.names.push(c < 4 ? `K${c + 1}` : 'Pattern'); else groups.push({ words, names: [c < 4 ? `K${c + 1}` : 'Pattern'] });
      }
      says.textContent = groups.length === 1 ? groups[0].words[0].toUpperCase() + groups[0].words.slice(1) + '.'
        : groups.map((g) => `${g.names.join(', ')}: ${g.words}`).join('\n');
      takers = [...all];
    }
    // A panel playing a show stands outside the ensemble: what is set waits until its show stops.
    const showing = takers.filter(isSolo);
    renderSetHow.showing = showing;
    wait.hidden = !showing.length;
    if (showing.length)
      $('set-wait-says').textContent = `Panel ${numbers(showing)} ${showing.length === 1 ? 'is' : 'are'} playing a show: what is set here waits until it stops.`;
  }

  function renderInspector() {
    const p = S.sel != null ? S.panels.get(S.sel) : null;
    if (renderInspector.shown !== S.sel) {      // another panel: what was stepped to on the last one is not its pattern
      renderInspector.shown = S.sel;
      stepHeld.delete('p-pattern');
    }
    const demo = S.mode === 'demo';
    $('insp-none').hidden = !!p;
    for (const id of ['insp', 'insp-set', 'insp-act', 'insp-diag']) $(id).hidden = !p;
    renderShow();
    scrRender();
    $('insp-hand').hidden = !p || !demo || isScreen(p);      // a screen is no panel of the simulator's
    if (!p) return;
    const k4 = S.cfg && S.cfg.k4;
    $('insp-id').textContent = p.id;
    $('insp-title').textContent = (p.n || `Panel ${p.id}`) + (S.picked.size > 1 ? ` + ${S.picked.size - 1} more` : '');
    $('insp-uid').textContent = p.uid;
    const st = $('insp-state');
    if (!p.on) { st.textContent = 'Offline'; st.className = 'pill bad'; }
    else if (isSolo(p)) { st.textContent = 'Playing a show'; st.className = 'pill ok'; }
    else if (!p.ok) { st.textContent = 'Catching up'; st.className = 'pill warn'; }
    else { st.textContent = 'In sync'; st.className = 'pill ok'; }
    const turn = p.r || [0, 0, 0];
    for (const [id, v] of [['p-id', p.id], ['p-name', p.n], ['p-x', p.x], ['p-y', p.y], ['p-z', p.z || 0],
                           ['p-rx', turn[0]], ['p-ry', turn[1]], ['p-rz', turn[2]]])
      if (!busy($(id))) $(id).value = v;
    $('p-linked').checked = !!p.l;
    const to = wiredTo(S.sel).map((j) => S.panels.get(j).id).sort((a, b) => a - b);
    $('p-wires').textContent = to.length ? `Wired to ${to.join(', ')}` : 'No wires';
    $('p-unwire').hidden = !to.length;
    $('p-sleep').textContent = p.sl ? 'Wake' : 'Sleep';

    // Patterns: as many as this panel says it has, named where a name is known.
    const sel = $('p-pattern');
    const count = Math.max(p.pc || 0, S.names.length, (p.tp >= 0 ? p.tp : 0) + 1, 1);
    if (sel.options.length !== count || sel.dataset.names !== S.names.join('|')) {
      sel.dataset.names = S.names.join('|');
      sel.textContent = '';
      for (let i = 0; i < count; i++) sel.append(new Option(patternName(i), String(i)));
    }
    if (!busy(sel)) sel.value = heldStep(sel) ?? String(p.tp >= 0 ? p.tp : p.pat);
    for (let k = 0; k < KNOBS; k++) {
      $(`p-knob-row-${k}`).hidden = k === 3 && k4;
      $(`p-hand-row-${k}`).hidden = false;
      const input = $(`p-k${k}`);
      if (!busy(input)) { input.value = p.tk[k]; $(`p-k${k}-v`).textContent = p.tk[k]; }
    }
    $('p-k4-pattern').hidden = !k4;
    renderSetHow();
    // The brightness the panel reports; a panel of the first version says none.
    $('p-bright-row').hidden = !p.br;
    if (p.br && !busy($('p-br'))) { $('p-br').value = p.br; $('p-br-v').textContent = p.br; }
    $('p-hand-3-down').textContent = k4 ? '◀ Previous' : '◀ Left';
    $('p-hand-3-up').textContent = k4 ? 'Next ▶' : 'Right ▶';
    if (demo && S.transport && S.transport.x) {
      const sim = S.transport.sim(p.uid);
      $('p-power').textContent = sim >= 0 && S.transport.x.pfe_powered(sim) ? 'Power off' : 'Power on';
    }
    $('p-identify').textContent = p.idf ? 'Hide mark' : `Mark (${idMark(p.id).name})`;
    $('p-forget').disabled = !!p.on;
    $('p-forget').title = p.on ? 'Only a panel that is offline can be removed' : '';
    $('p-reboot').disabled = !p.on;

    const flags = [];
    if (p.fl & 1) flags.push('just started');
    if (p.fl & 2) flags.push('asleep');
    if (p.fl & 4) flags.push('panel menu open');
    if (p.fl & 8) flags.push('choosing a pattern');
    const up = p.up >= 3600 ? `${Math.floor(p.up / 3600)} h ${Math.floor(p.up / 60) % 60} min` : `${Math.floor(p.up / 60)} min ${p.up % 60} s`;
    const rows = [
      ...(isScreen(p) ? [['Where', p.uid === SCR.uid && SCR.on ? 'This computer, on the console\'s own link' : 'A console, on its own link']]
        : [['Address', p.ip], ['Signal', `${p.rssi} dBm`]]),
      ['Display', `${p.fps} fps`], ['Up for', up],
      ['Firmware', `${p.fw || '?'}${p.var ? ' · ' + p.var : ''}`],
      ['Pattern', `${patternName(p.pat)}${p.pn && !S.names[p.pat] ? ' · ' + p.pn : ''}`],
      ['Knobs', p.k.join(' / ')], ['Knob targets', p.tk.join(' / ')],
      ['Last report', `${p.age} ms ago`], ['Reports / lost', `${p.rep} / ${p.lost}`],
      ['Hand turns', p.hands], ['Restarts', p.rst], ['State', flags.join(', ') || 'normal'],
    ];
    const dl = $('p-diag');
    dl.textContent = '';
    for (const [k, v] of rows) {
      const dt = document.createElement('dt'); dt.textContent = k;
      const dd = document.createElement('dd'); dd.textContent = v;
      dl.append(dt, dd);
    }
  }

  // ── Every panel at once ────────────────────────────────────────────────
  // The controls show what most of the connected panels show now.
  function mostCommon(values) {
    const seen = new Map();
    let best = null, bestN = 0;
    for (const v of values) {
      const n = (seen.get(v) || 0) + 1;
      seen.set(v, n);
      if (n > bestN) { best = v; bestN = n; }
    }
    return best;
  }

  function anyIdentified() {
    return [...S.panels.values()].some((p) => p.on && p.idf);
  }

  function renderAllPanels() {
    const ps = [...S.panels.values()].filter((p) => p.on);
    const allAsleep = ps.length > 0 && ps.every((p) => p.sl);
    $('all-sleep').textContent = allAsleep ? 'Wake' : 'Sleep';
    $('all-sleep').setAttribute('aria-pressed', String(allAsleep));
    $('all-sleep').disabled = !ps.length;
    $('map-identify').textContent = anyIdentified() ? 'Hide marks' : 'Show all marks';
    $('map-identify').setAttribute('aria-pressed', String(anyIdentified()));
    const sel = $('all-pattern');
    const count = Math.max(1, S.names.length, ...ps.map((p) => p.pc || 0));
    const key = count + '|' + S.names.join('|');
    if (sel.dataset.key !== key) {
      sel.dataset.key = key;
      sel.textContent = '';
      for (let i = 0; i < count; i++) sel.append(new Option(patternName(i), String(i)));
    }
    const pat = mostCommon(ps.map((p) => p.pat).filter((v) => v >= 0));
    if (!busy(sel) && pat != null) sel.value = heldStep(sel) ?? String(pat);
    sel.disabled = !ps.length;
    $('all-pattern-prev').disabled = $('all-pattern-next').disabled = !ps.length;
    // Patterns travel by number: panels that hold different lists show
    // different patterns under one number. Their counts give it away.
    const counts = ps.filter((p) => p.pc > 0).sort((a, b) => a.id - b.id);
    const warn = $('all-pattern-warn');
    warn.hidden = new Set(counts.map((p) => p.pc)).size < 2;
    if (!warn.hidden) {
      warn.textContent = `The panels hold different numbers of patterns (${counts.map((p) => `#${p.id}: ${p.pc}`).join(', ')}). ` +
        'The same number is then a different pattern on each. Put one set on all of them from the Patterns page.';
    }
    const slider = $('all-bright');
    const br = mostCommon(ps.map((p) => p.br).filter((v) => v > 0));
    slider.disabled = br == null;     // no panel says its brightness: old firmware, or none connected
    if (!busy(slider)) {
      if (br != null) slider.value = br;
      $('all-bright-v').textContent = br != null ? br : '–';
    }
  }

  function renderAll() {
    renderRules();
    renderStats();
    renderInspector();
    renderAllPanels();
    $('stage-empty').hidden = S.panels.size > 0 || S.mode === 'demo';
  }

  // ── The map ────────────────────────────────────────────────────────────
  // Two views of the same places. Flat (2D): the wall as seen from the
  // front, x across and y down. Room (3D): the same with depth, z, looked at
  // the way Blender looks at things.
  const canvas = $('map');
  const ctx = canvas.getContext('2d');
  let pen = ctx;                 // what a tile is drawn on: the map itself, or a tile's face for the 3D view
  let W = 0, H = 0, dpr = 1;
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  let colors = {};
  // The room the map draws: on white in Light, dark in Dark (the --stage
  // tokens). The panels on it are dark in both, as they are on the wall.
  const ROOM = {};
  function readColors() {
    colors = { stage: css('--stage'), grid: css('--stage-grid'), ink: css('--stage-ink'), muted: css('--stage-muted'),
               led: css('--led'), ok: css('--ok'), warn: css('--warn'), bad: css('--bad'), sans: css('--sans') };
    Object.assign(ROOM, { bg: css('--stage'), dot: css('--stage-dot'), grid: css('--stage-grid'), text: css('--stage-ink'),
                          line: css('--stage-line'), dark: css('--stage-strong'), off: css('--stage-off') });
  }

  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(50, r.width);
    H = Math.max(50, r.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    readColors();
  }

  const toScreen = (x, y) => [W / 2 + (x - S.cam.x) * S.cam.z, H / 2 + (y - S.cam.y) * S.cam.z];
  const tileH = (p) => (isScreen(p) ? SCREEN_H : TILE_H);      // in map units: a screen is a little taller than a panel
  const toWorld = (sx, sy) => [(sx - W / 2) / S.cam.z + S.cam.x, (sy - H / 2) / S.cam.z + S.cam.y];
  const round2 = (v) => Math.round(v * 100) / 100 || 0;

  // A place being moved by hand here. The hub's lines about that panel are a
  // moment behind and must not pull it back under the pointer.
  const held = new Map();        // hub index -> { x, y, z, r }
  const hold = (i, p) => held.set(i, { x: p.x, y: p.y, z: p.z || 0, r: p.r });
  function letGo(ids) {
    const mine = ids.map((i) => [i, held.get(i)]);
    setTimeout(() => { for (const [i, v] of mine) if (held.get(i) === v) held.delete(i); }, 400);
  }

  function fit() {
    const ps = [...S.panels.values()];
    if (!ps.length) return;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of ps) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    const w = x1 - x0 + TILE_W + 0.6, h = y1 - y0 + TILE_H + 1.1;
    S.cam.x = (x0 + x1) / 2;
    S.cam.y = (y0 + y1) / 2;
    S.cam.z = clamp(Math.min(W / w, H / h), 18, 260);
    S.cam.fitted = true;
  }

  // What a panel shows on the map: what it is set to, not a picture of it.
  // The console cannot know how a pattern looks on a panel (two panels may
  // even hold different patterns under one number), so the tile gives the
  // pattern number and draws the four knob positions as bars.
  // The pattern goes on the top strip, right of the number chip (`chip` wide): "Pattern 12" where it fits,
  // "Pat 12" or "P12" on a small tile (a phone, many panels), nothing where not even that fits. Never cut
  // short and never under the chip (it was "1 ●tern 0").
  const headFits = new Map();
  function headFit(pat, base, room) {
    const key = `${pat}|${base}|${Math.floor(room)}`;
    let fit = headFits.get(key);
    if (fit) return fit;
    fit = [null, base];
    // The whole word a little smaller before a shorter one.
    for (const [w, least] of [[`Pattern ${pat}`, Math.max(9, Math.round(base * 0.75))], [`Pat ${pat}`, 9], [`P${pat}`, 8]]) {
      for (let size = base; size >= least && !fit[0]; size--) {
        pen.font = `700 ${size}px ${colors.sans}`;
        if (pen.measureText(w).width <= room) fit = [w, size];
      }
      if (fit[0]) break;
    }
    if (headFits.size > 400) headFits.clear();
    headFits.set(key, fit);
    return fit;
  }
  function drawInfo(x, y, tw, th, pat, k, lit, chip = 0) {
    pen.fillStyle = lit ? '#1B1813' : '#0E0D0B';
    pen.fillRect(x, y, tw, th);
    const pad = Math.max(2, Math.round(tw * 0.04));
    const head = Math.max(15, th * 0.36);       // the number chip sits at this strip's left
    pen.textBaseline = 'middle';
    pen.textAlign = 'right';
    const [say, size] = headFit(pat, clamp(Math.round(head * 0.62), 9, 26), tw - pad - chip - 3);
    pen.fillStyle = lit ? '#EDE7DB' : '#6F685D';
    if (say) {
      pen.font = `700 ${size}px ${colors.sans}`;
      pen.fillText(say, x + tw - pad, y + head / 2 + 1);
    }

    const rows = th - head - pad;
    if (rows < 8) return;
    const gap = Math.max(1, rows * 0.08);
    const bh = (rows - gap * 3) / 4;
    const labelled = bh >= 7 && tw >= 70;
    pen.font = `${clamp(Math.round(bh * 0.85), 7, 12)}px ${colors.sans}`;
    pen.textAlign = 'left';
    const labelW = labelled ? pen.measureText('K4 ').width : 0;
    const bx = x + pad + labelW, bw = tw - pad * 2 - labelW;
    for (let n = 0; n < 4; n++) {
      const by = y + head + n * (bh + gap);
      if (labelled) {
        pen.fillStyle = '#8F877A';
        pen.fillText(`K${n + 1}`, x + pad, by + bh / 2 + 0.5);
      }
      pen.fillStyle = 'rgba(237,231,219,0.10)';
      pen.fillRect(bx, by, bw, bh);
      pen.fillStyle = lit ? colors.led : '#4A453D';
      pen.fillRect(bx, by, bw * clamp(k[n], 0, 1), bh);
    }
  }

  // In the demo a tile shows the virtual panel itself; with hardware, what
  // the panel last reported.
  function tileState(p) {
    const demo = S.transport && S.transport.name === 'demo' && S.transport.x ? S.transport : null;
    let k = p.k.map((v) => v / 1000), pat = p.pat, lit = !!p.on && !p.sl, idf = !!p.idf;
    if (demo) {
      const sim = demo.sim(p.uid);
      if (sim >= 0) {
        lit = !!demo.x.pfe_powered(sim) && !p.sl;
        pat = demo.x.pfe_pattern(sim);
        k = [0, 1, 2, 3].map((n) => demo.x.pfe_lane(sim, n));
        idf = !!demo.x.pfe_identify(sim);
      }
    }
    return { k, pat, lit, idf, asleep: !!p.on && !!p.sl };
  }

  // A tile's face: its information or its mark, and its number on the corner.
  // Every tile keeps room beside its number for the widest number on the map, so that all of them say
  // their pattern the same way ("P0" on all, not "Pat 0" on panel 1 and "P0" on panel 3).
  const chipRoom = { n: -1, w: 0, fresh: false };    // measured once a frame (draw)
  function chipWide() {
    if (chipRoom.fresh) return chipRoom.w;
    let n = 0;
    for (const p of S.panels.values()) n = Math.max(n, p.id || 0);
    if (n !== chipRoom.n) {
      pen.font = `700 11px ${colors.sans}`;
      chipRoom.n = n;
      chipRoom.w = pen.measureText(String(n)).width + 17;
    }
    chipRoom.fresh = true;
    return chipRoom.w;
  }
  function tileFace(p, st, x, y, tw, th) {
    if (isScreen(p)) screenFace(p, st, x, y, tw, th);
    else panelFace(p, st, x, y, tw, th);
    // The number rides on the tile's corner, with the state as a dot beside it.
    const chip = String(p.id);
    pen.font = `700 11px ${colors.sans}`;
    pen.textAlign = 'left';
    pen.textBaseline = 'middle';
    const cw = pen.measureText(chip).width + 17;
    pen.fillStyle = 'rgba(12,11,9,0.78)';
    pen.fillRect(x, y, cw, 15);
    pen.fillStyle = '#EDE7DB';
    pen.fillText(chip, x + 4, y + 8);
    pen.fillStyle = !p.on ? colors.bad : p.ok ? colors.ok : colors.warn;
    pen.beginPath();
    pen.arc(x + cw - 6, y + 7.5, 2.5, 0, Math.PI * 2);
    pen.fill();
  }
  // The shape a panel shows while it is identified, in a box (the whole tile, or a screen's glass).
  function markIn(p, x, y, w, h) {
    const m = idMark(p.id), cx = x + w / 2, cy = y + h / 2;
    pen.fillStyle = '#000';
    pen.fillRect(x, y, w, h);
    pen.fillStyle = m.colour;
    const r = h / 2 - Math.max(1, h * 0.05);
    pen.beginPath();
    if (m.shape === 'circle') pen.arc(cx, cy, r, 0, Math.PI * 2);
    else if (m.shape === 'square') pen.rect(cx - r, cy - r, 2 * r, 2 * r);
    else { pen.moveTo(cx, cy - r); pen.lineTo(cx - r * 1.2, cy + r); pen.lineTo(cx + r * 1.2, cy + r); pen.closePath(); }
    pen.fill();
  }
  // Asleep: dark, as the panel is.
  function asleepIn(x, y, w, h) {
    pen.fillStyle = '#0B0A09';
    pen.fillRect(x, y, w, h);
    pen.fillStyle = '#6F685D';
    pen.font = `${clamp(Math.round(h * 0.22), 9, 16)}px ${colors.sans}`;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillText('Asleep', x + w / 2, y + h / 2);
  }
  function panelFace(p, st, x, y, tw, th) {
    drawInfo(x, y, tw, th, st.pat, st.k, st.lit, chipWide());
    // Showing its mark: the tile shows the same shape in the same colour as
    // the panel in the room, so the one on the wall and the one on the map
    // are matched by eye. No number in it, as on the panel.
    if (st.idf && st.lit) markIn(p, x, y, tw, th);
    if (st.asleep) asleepIn(x, y, tw, th);
  }
  // A screen (a computer's display, in the ensemble as one more panel) looks like a screen on the map, so it
  // is not taken for a panel: 16:9, a frame round dark glass, and in the glass what it shows. That is its
  // own picture while this page draws it (its window is open, or it is chosen and its preview runs beside
  // the map), else the word Screen. Its number and pattern sit on the frame's top as on a panel, and its four
  // knobs are a thin row of bars under the glass.
  function screenFace(p, st, x, y, tw, th) {
    pen.fillStyle = st.lit ? '#2B2721' : '#15130F';
    pen.fillRect(x, y, tw, th);
    const pad = Math.max(2, Math.round(tw * 0.04));
    const head = Math.max(15, th * 0.3);
    pen.textBaseline = 'middle';
    pen.textAlign = 'right';
    const [say, size] = headFit(st.pat, clamp(Math.round(head * 0.62), 9, 26), tw - pad - chipWide() - 3);
    if (say) {
      pen.fillStyle = st.lit ? '#EDE7DB' : '#6F685D';
      pen.font = `700 ${size}px ${colors.sans}`;
      pen.fillText(say, x + tw - pad, y + head / 2 + 1);
    }
    const kh = th >= 40 ? Math.max(2, Math.round(th * 0.06)) : 0;
    const gx = x + pad, gy = y + head, gw = tw - pad * 2, gh = th - head - pad - (kh ? kh + pad : 0);
    if (gh < 4) return;
    pen.fillStyle = st.lit ? '#050505' : '#0B0A09';
    pen.fillRect(gx, gy, gw, gh);
    if (st.idf && st.lit) markIn(p, gx, gy, gw, gh);
    else if (st.asleep) asleepIn(gx, gy, gw, gh);
    else if (!(st.lit && scrThumbOn(p, gx, gy, gw, gh))) {
      pen.fillStyle = st.lit ? '#8F877A' : '#4A453D';
      pen.font = `600 ${clamp(Math.round(gh * 0.42), 8, 18)}px ${colors.sans}`;
      pen.textAlign = 'center';
      pen.textBaseline = 'middle';
      if (pen.measureText('Screen').width <= gw - 4) pen.fillText('Screen', gx + gw / 2, gy + gh / 2 + 0.5);
    }
    if (!kh) return;
    const gap = Math.max(2, Math.round(gw * 0.03)), bw = (gw - gap * 3) / 4, by = gy + gh + pad;
    for (let n = 0; n < 4; n++) {
      const bx = gx + n * (bw + gap);
      pen.fillStyle = 'rgba(237,231,219,0.12)';
      pen.fillRect(bx, by, bw, kh);
      pen.fillStyle = st.lit ? colors.led : '#4A453D';
      pen.fillRect(bx, by, bw * clamp(st.k[n], 0, 1), kh);
    }
  }

  const subLabel = (p, pat) => (p.n ? p.n + ' · ' : '') + (!p.on ? 'Offline' : isSolo(p) ? 'Playing a show' : (S.names[pat] || `Pattern ${pat}`)) + (p.l ? '' : ' · unlinked');

  function draw2d(now) {
    if (!S.cam.fitted && S.panels.size) fit();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = ROOM.bg;
    ctx.fillRect(0, 0, W, H);

    // A dot at every whole unit: the map's ruler.
    const z = S.cam.z;
    if (z > 26) {
      ctx.fillStyle = ROOM.dot;
      const [wx0, wy0] = toWorld(0, 0), [wx1, wy1] = toWorld(W, H);
      for (let gx = Math.floor(wx0); gx <= wx1; gx++)
        for (let gy = Math.floor(wy0); gy <= wy1; gy++) {
          const [sx, sy] = toScreen(gx, gy);
          ctx.fillRect(sx - 1, sy - 1, 2, 2);
        }
    }

    // Values on their way: a ring from where the turn was made.
    S.waves = S.waves.filter((w) => now - w.at < (w.now ? 500 : w.d + 500));
    for (const w of S.waves) {
      if (w.wr) continue;                  // one that keeps to the wires is drawn along them
      const age = (now - w.at) / 1000;
      const [sx, sy] = toScreen(w.x, w.y);
      const radius = (w.now ? age * 14 : age * w.speed) * z;
      const fade = w.now ? 1 - age / 0.5 : clamp(1 - (age * 1000 - w.d) / 500, 0, 1);
      ctx.strokeStyle = w.c === 4 || w.c === 5 ? ROOM.dark : colors.led;
      ctx.globalAlpha = 0.5 * clamp(fade, 0, 1);
      ctx.lineWidth = w.c === 4 || w.c === 5 ? 2 : 1.25;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(0, radius), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    drawWires((i) => { const p = S.panels.get(i); return p ? toScreen(p.x, p.y) : null; }, now);

    const tw = TILE_W * z;
    for (const [i, p] of S.panels) {
      const [cx, cy] = toScreen(p.x, p.y);
      const th = tileH(p) * z;
      const x = cx - tw / 2, y = cy - th / 2;
      if (x > W || y > H || x + tw < 0 || y + th + 12 < 0) continue;
      const st = tileState(p);
      tileFace(p, st, x, y, tw, th);

      // The chosen ones in orange; the one the side shows a little heavier.
      const flashed = S.flash.get(i);
      const hot = flashed && now - flashed < 450, chosen = S.picked.has(i);
      ctx.lineWidth = chosen ? (i === S.sel ? 3 : 2) : hot ? 2 : 1;
      ctx.strokeStyle = hot || chosen ? colors.led : ROOM.line;
      ctx.strokeRect(x - 1.5, y - 1.5, tw + 3, th + 3);

      // The name and the pattern go underneath when there is room, and what
      // the flat map cannot show: depth, and that a panel is turned.
      if (z >= 84) {
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = `11px ${colors.sans}`;
        ctx.fillStyle = p.on ? ROOM.text : colors.bad;
        ctx.fillText(subLabel(p, st.pat) + (p.z ? ` · depth ${p.z}` : '') + (turned3(p) ? ' · rotated' : ''), x, y + th + 5, tw);
      }
    }
    drawBox();
  }

  function tileAt(sx, sy) {
    const tw = TILE_W * S.cam.z;
    let hit = null;
    for (const [i, p] of S.panels) {
      const [cx, cy] = toScreen(p.x, p.y);
      if (Math.abs(sx - cx) <= tw / 2 + 3 && Math.abs(sy - cy) <= tileH(p) * S.cam.z / 2 + 3) hit = i;
    }
    return hit;
  }

  // ── Wires: panels joined two by two ────────────────────────────────────
  // The hub keeps them (core/pfe_conductor.h) and says which there are; a
  // channel whose "Wires" switch is on spreads along them only.
  const wiredTo = (i) => [...S.panels.keys()].filter((j) => j !== i && (((S.wires[i] || 0) >>> j) & 1));
  function wireGroup(i) {          // every panel a way along the wires leads to from panel i (not i itself)
    const seen = new Set([i]), todo = [i];
    while (todo.length)
      for (const j of wiredTo(todo.pop())) if (!seen.has(j)) { seen.add(j); todo.push(j); }
    seen.delete(i);
    return [...seen];
  }
  function wireList() {            // [i, j], i < j, both on the map
    const out = [];
    for (const i of S.panels.keys())
      for (const j of S.panels.keys())
        if (i < j && (((S.wires[i] || 0) >>> j) & 1)) out.push([i, j]);
    return out;
  }
  function setWire(i, j, on) {     // on: true or false, or left out to change it over
    const a = S.panels.get(i), b = S.panels.get(j);
    if (!a || !b || i === j) return;
    const m = { c: 'wire', a: a.uid, b: b.uid };
    if (on != null) m.on = !!on;
    send(m);
  }
  const apart = (p, q) => Math.hypot(p.x - q.x, p.y - q.y, (p.z || 0) - (q.z || 0));

  // The ways a value takes from panel `o` along the wires, for drawing it:
  // every wire that lies on a shortest way, from its nearer end (a) to its
  // farther (b), and how far along the way each end is.
  function wireTree(o) {
    const dist = new Map([[o, 0]]), done = new Set();
    for (;;) {
      let u = null;
      for (const [k, d] of dist) if (!done.has(k) && (u == null || d < dist.get(u))) u = k;
      if (u == null) break;
      done.add(u);
      const pu = S.panels.get(u);
      if (!pu) continue;
      for (const v of wiredTo(u)) {
        const d = dist.get(u) + apart(pu, S.panels.get(v));
        if (!dist.has(v) || d < dist.get(v)) dist.set(v, d);
      }
    }
    const segs = [];
    for (const [i, j] of wireList()) {
      if (!dist.has(i) || !dist.has(j)) continue;
      const [a, b] = dist.get(i) <= dist.get(j) ? [i, j] : [j, i];
      if (Math.abs(dist.get(a) + apart(S.panels.get(a), S.panels.get(b)) - dist.get(b)) > 1e-6) continue;
      segs.push({ a, b, d0: dist.get(a), d1: dist.get(b) });
    }
    return segs;
  }

  // The wires, and what is travelling along them. `at(i)` is where panel i
  // is on the canvas in the view being drawn, or null.
  function drawWires(at, now) {
    const list = wireList();
    ctx.lineCap = 'round';
    for (const [i, j] of list) {
      const a = at(i), b = at(j);
      if (!a || !b) continue;
      const mine = S.picked.has(i) || S.picked.has(j);
      ctx.strokeStyle = mine ? colors.led : ROOM.line;
      ctx.globalAlpha = mine ? 0.95 : 0.75;
      ctx.lineWidth = mine ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    }
    for (const w of S.waves) {
      if (!w.wr || !w.tree) continue;
      const age = (now - w.at) / 1000, gone = age * w.speed;
      ctx.fillStyle = ctx.strokeStyle = w.c === 4 || w.c === 5 ? ROOM.dark : colors.led;
      for (const s of w.tree) {
        const a = at(s.a), b = at(s.b);
        if (!a || !b) continue;
        if (w.now) {                       // at once: the whole way lights up, and fades
          ctx.globalAlpha = 0.85 * clamp(1 - age / 0.5, 0, 1);
          ctx.lineWidth = 4.5;
          ctx.beginPath();
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(b[0], b[1]);
          ctx.stroke();
        } else if (s.d1 > s.d0 && gone >= s.d0 && gone <= s.d1) {
          const t = (gone - s.d0) / (s.d1 - s.d0);      // a dot where the value is now
          ctx.globalAlpha = 1;
          ctx.beginPath();
          ctx.arc(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.lineCap = 'butt';
  }

  // Pulling a wire from a panel to another, or drawing a cut across wires.
  let wireDrag = null;             // { kind: 'wire', from, x, y } or { kind: 'cut', pts }
  const tileUnder = (sx, sy) => (S.view === '3d' ? tileAt3(sx, sy) : tileAt(sx, sy));
  function wireAt(i) {             // where panel i is on the canvas, in the view shown
    const p = S.panels.get(i);
    if (!p) return null;
    return S.view === '3d' ? project(place(p), basis()) : toScreen(p.x, p.y);
  }
  function segCross(p, q, a, b) {  // do the segments p-q and a-b meet
    const o = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
    const d1 = o(p, q, a), d2 = o(p, q, b), d3 = o(a, b, p), d4 = o(a, b, q);
    return d1 * d2 <= 0 && d3 * d4 <= 0 && !(d1 === 0 && d2 === 0 && d3 === 0 && d4 === 0);
  }
  function startWire(ev) {
    const [sx, sy] = pointerAt(ev);
    const i = tileUnder(sx, sy);
    // A cut: Ctrl with the right button, as in the node editor; with the Wire tool, a drag that starts on nothing.
    const cut = ev.button === 2 ? ev.ctrlKey : i == null;
    if (!cut && i == null) return false;                // the right button on nothing does nothing
    ev.preventDefault();
    canvas.focus({ preventScroll: true });
    try { canvas.setPointerCapture(ev.pointerId); } catch (_) { /* a pointer made by a script */ }
    wireDrag = cut ? { kind: 'cut', pts: [[sx, sy]] } : { kind: 'wire', from: i, x: sx, y: sy };
    return true;
  }
  function endWire() {
    const w = wireDrag;
    wireDrag = null;
    if (w.kind === 'wire') {
      const to = tileUnder(w.x, w.y);
      if (to != null && to !== w.from) setWire(w.from, to);          // one there already: it is taken away
      return;
    }
    let cut = 0;
    for (const [i, j] of wireList()) {
      const a = wireAt(i), b = wireAt(j);
      if (!a || !b) continue;
      for (let n = 1; n < w.pts.length; n++) {
        if (!segCross(w.pts[n - 1], w.pts[n], a, b)) continue;
        setWire(i, j, false);
        cut++;
        break;
      }
    }
    if (cut) toast(`${nOf(cut, 'wire')} cut`);
  }
  function drawWireTool() {
    if (!wireDrag) return;
    if (wireDrag.kind === 'wire') {
      const a = wireAt(wireDrag.from);
      if (!a) return;
      const over = tileUnder(wireDrag.x, wireDrag.y);
      const b = over != null && over !== wireDrag.from ? wireAt(over) : null;
      ctx.strokeStyle = colors.led;
      ctx.lineWidth = 2.5;
      ctx.setLineDash(b ? [] : [6, 4]);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b ? b[0] : wireDrag.x, b ? b[1] : wireDrag.y);
      ctx.stroke();
    } else if (wireDrag.pts.length > 1) {
      ctx.strokeStyle = colors.bad;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      wireDrag.pts.forEach((q, n) => (n ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  // F, as Blender joins what is selected. Two panels: a wire between them,
  // or away with the one they have. More: a chain from an end, each to the
  // nearest not yet on it (and the same again takes the chain away).
  function wirePicked() {
    const ids = [...S.picked].filter((i) => S.panels.has(i));
    if (ids.length < 2) { toast('Select two or more panels to wire them'); return; }
    if (ids.length === 2) { setWire(ids[0], ids[1]); return; }
    const ps = ids.map((i) => S.panels.get(i));
    const mid = { x: ps.reduce((s, p) => s + p.x, 0) / ps.length, y: ps.reduce((s, p) => s + p.y, 0) / ps.length,
                  z: ps.reduce((s, p) => s + (p.z || 0), 0) / ps.length };
    let at = ids.reduce((best, i) => (apart(S.panels.get(i), mid) > apart(S.panels.get(best), mid) ? i : best), ids[0]);
    const left = new Set(ids);
    left.delete(at);
    const pairs = [];
    while (left.size) {
      let next = null;
      for (const j of left) if (next == null || apart(S.panels.get(at), S.panels.get(j)) < apart(S.panels.get(at), S.panels.get(next))) next = j;
      pairs.push([at, next]);
      left.delete(next);
      at = next;
    }
    const all = pairs.every(([a, b]) => ((S.wires[a] || 0) >>> b) & 1);
    for (const [a, b] of pairs) setWire(a, b, !all);
    toast(all ? 'Wires between them removed' : `${ids.length} panels wired in a chain`);
  }

  // ── The map as a room (3D) ─────────────────────────────────────────────
  // Blender's view, because that is what its user knows: Z is up, the flat
  // map is the Front view, and the mouse and the keys do what they do
  // there. A panel's place (x across, y down, z depth) is the point
  // (x, z, -y) in that space.
  //   middle button            orbit   (Alt + left button without one)
  //   Shift + middle button    pan
  //   Ctrl + middle, wheel     zoom    (Shift / Ctrl + wheel: pan up-down / sideways)
  //   numpad 1 3 7             front, right, top (Ctrl: the opposite); 9 the other side
  //   numpad 5                 perspective / orthographic; 2 4 6 8 orbit in steps
  //   Home, numpad .           everything in view, the chosen panel in view
  //   click, drag              choose a panel, move it in the plane of the view
  //   G                        grab: X Y Z along an axis, Shift + X Y Z across it,
  //                            Ctrl snaps to quarters, numbers type the distance,
  //                            click or Enter keeps, right button or Esc puts back
  //   R                        turn: about the line of sight, X Y Z about an axis,
  //                            Ctrl snaps to five degrees, numbers type the angle;
  //                            Alt + R takes every turn off
  // The number row does for the numpad on a laptop.
  const V = { yaw: 0.6, pitch: 0.42, dist: 8, target: [0, 0, 0], ortho: false, auto: false, fitted: false };
  const FOV = 40 * Math.PI / 180, NEAR = 0.05;
  const AXIS = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const AXIS_COLOUR = ['#FF3352', '#8BDC00', '#2890FF'], AXIS_NAME = ['X', 'Y', 'Z'];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
  const place = (p) => [p.x, p.z || 0, -p.y];
  const mouse = { x: 0, y: 0, over: false };

  // How a panel is turned: three angles in degrees about X, Y and Z, in that
  // order, as Blender keeps them (XYZ Euler). Matrices are rows.
  function matEuler(a, b, c) {
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
    return [[cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa],
            [sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa],
            [-sb, cb * sa, cb * ca]];
  }
  function matAxis(axis, t) {    // a turn by t about a unit axis
    const [x, y, z] = axis, c = Math.cos(t), s = Math.sin(t), k = 1 - c;
    return [[c + x * x * k, x * y * k - z * s, x * z * k + y * s],
            [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
            [z * x * k - y * s, z * y * k + x * s, c + z * z * k]];
  }
  const matMul = (A, M) => A.map((row) => [0, 1, 2].map((j) => row[0] * M[0][j] + row[1] * M[1][j] + row[2] * M[2][j]));
  const apply = (M, v) => [dot(M[0], v), dot(M[1], v), dot(M[2], v)];
  function eulerOf(M) {          // back to the three angles, to a tenth of a degree
    const sb = clamp(-M[2][0], -1, 1), b = Math.asin(sb);
    let a, c;
    if (Math.abs(sb) < 0.99999) { a = Math.atan2(M[2][1], M[2][2]); c = Math.atan2(M[1][0], M[0][0]); }
    else { a = Math.atan2(-M[1][2], M[1][1]); c = 0; }
    return [a, b, c].map((v) => Math.round(v * 1800 / Math.PI) / 10 || 0);
  }
  function rotOf(p) {
    const r = p.r || [0, 0, 0], d = Math.PI / 180;
    return matEuler(r[0] * d, r[1] * d, r[2] * d);
  }
  const turned3 = (p) => !!p.r && (p.r[0] || p.r[1] || p.r[2]);
  let nav = null;                // turning, sliding or zooming the view with the mouse
  let press = null;              // a press that may become a move of a tile, or of the view by its gizmo
  let grab = null;               // panels being moved or turned, Blender's G and R
  let box = null;                // a rectangle being dragged round the panels to choose, in either view

  // The eye looks along f; r is to its right, u is up. yaw 0, pitch 0 is the Front view.
  function basis() {
    const cy = Math.cos(V.yaw), sy = Math.sin(V.yaw), cp = Math.cos(V.pitch), sp = Math.sin(V.pitch);
    const r = [cy, sy, 0], f = [-sy * cp, cy * cp, -sp], u = [-sy * sp, cy * sp, cp];
    const focal = (H / 2) / Math.tan(FOV / 2);
    return { r, u, f, eye: add(V.target, f, -V.dist), focal, scale: focal / V.dist };
  }
  function toView(P, B) {
    const d = add(P, B.eye, -1);
    return [dot(d, B.r), dot(d, B.u), dot(d, B.f)];
  }
  function fromView(v, B) {      // -> [x, y, pixels a unit] on the canvas
    const s = V.ortho ? B.scale : B.focal / v[2];
    return [W / 2 + v[0] * s, H / 2 - v[1] * s, s];
  }
  function project(P, B) {       // -> [x, y, depth, pixels a unit], or null behind the eye
    const v = toView(P, B);
    if (!V.ortho && v[2] < NEAR) return null;
    const s = fromView(v, B);
    return [s[0], s[1], v[2], s[2]];
  }
  function line3(A, C, B) {      // a segment, cut where it passes behind the eye
    let a = toView(A, B), c = toView(C, B);
    if (!V.ortho) {
      if (a[2] < NEAR && c[2] < NEAR) return;
      if (a[2] < NEAR || c[2] < NEAR) {
        const t = (NEAR - a[2]) / (c[2] - a[2]);
        const m = [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, NEAR];
        if (a[2] < NEAR) a = m; else c = m;
      }
    }
    const p = fromView(a, B), q = fromView(c, B);
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(q[0], q[1]);
    ctx.stroke();
  }

  const sameAngle = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 0.01;
  // Which axis the view looks along, as [axis, side it looks from], or null.
  function axisView() {
    if (Math.abs(V.pitch - Math.PI / 2) < 0.01) return [2, 1];
    if (Math.abs(V.pitch + Math.PI / 2) < 0.01) return [2, -1];
    if (Math.abs(V.pitch) >= 0.01) return null;
    if (sameAngle(V.yaw, 0)) return [1, -1];
    if (sameAngle(V.yaw, Math.PI)) return [1, 1];
    if (sameAngle(V.yaw, Math.PI / 2)) return [0, 1];
    if (sameAngle(V.yaw, -Math.PI / 2)) return [0, -1];
    return null;
  }
  function viewName() {
    const v = axisView();
    const side = !v ? 'User' : v[0] === 2 ? (v[1] > 0 ? 'Top' : 'Bottom') : v[0] === 1 ? (v[1] > 0 ? 'Back' : 'Front') : (v[1] > 0 ? 'Right' : 'Left');
    return `${side} ${V.ortho ? 'Orthographic' : 'Perspective'}`;
  }
  // Look from that end of an axis, flat, as the numpad does.
  function viewFrom(axis, side) {
    if (axis === 2) { V.yaw = 0; V.pitch = side * Math.PI / 2; }
    else { V.pitch = 0; V.yaw = axis === 0 ? side * Math.PI / 2 : side > 0 ? Math.PI : 0; }
    V.ortho = true;
    V.auto = true;               // turning the view by hand goes back to perspective, as Blender does
  }
  function turned() {
    if (V.auto) { V.ortho = false; V.auto = false; }
  }

  // Everything in view, or one panel.
  function frame3(only) {
    const ps = only && only.length ? only : [...S.panels.values()];
    if (!ps.length) return;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const p of ps) {
      const c = place(p);
      for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], c[a]); hi[a] = Math.max(hi[a], c[a]); }
    }
    V.target = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    const radius = Math.hypot(hi[0] - lo[0] + TILE_W, hi[1] - lo[1], hi[2] - lo[2] + TILE_H) / 2 + (ps.length === 1 ? 0.9 : 0.4);
    const half = Math.min(FOV / 2, Math.atan(Math.tan(FOV / 2) * W / H));
    V.dist = clamp(radius / Math.sin(half), 1.5, 150);
    V.fitted = true;
  }

  // The ground, a line at every unit, with the axes in Blender's colours. An
  // axis view shows the plane it looks at instead.
  function drawGrid(B) {
    const v = V.ortho ? axisView() : null;
    const n = v && v[0] !== 2 ? v[0] : 2;
    const a = (n + 1) % 3, b = (n + 2) % 3;
    const ext = V.ortho ? Math.min(60, Math.ceil(Math.max(W, H) / B.scale / 2) + 1) : clamp(Math.ceil(V.dist * 2.5), 8, 40);
    ctx.lineWidth = 1;
    for (const [u, w] of [[a, b], [b, a]]) {
      const cu = Math.round(V.target[u]), cw = Math.round(V.target[w]);
      for (let k = -ext; k <= ext; k++) {
        const P = [0, 0, 0], Q = [0, 0, 0];
        P[u] = Q[u] = cu + k;
        P[w] = cw - ext;
        Q[w] = cw + ext;
        const isAxis = cu + k === 0;
        ctx.strokeStyle = isAxis ? AXIS_COLOUR[w] : ROOM.grid;
        ctx.globalAlpha = isAxis ? 0.8 : V.ortho ? 0.9 : clamp(1.15 - Math.abs(k) / ext, 0.12, 0.9);
        line3(P, Q, B);
      }
    }
    ctx.globalAlpha = 1;
  }

  // A tile's face is drawn flat, once, and laid on its four corners as two triangles.
  const FACE_W = 168, FACE_H = 84, FACE_SCALE = 2;
  const FACE_SH = FACE_W * SCREEN_H / TILE_W;      // a screen's face: the same width, 16:9
  const face = document.createElement('canvas');
  face.width = FACE_W * FACE_SCALE;
  face.height = Math.ceil(Math.max(FACE_H, FACE_SH)) * FACE_SCALE;
  const faceCtx = face.getContext('2d');
  function texTriangle(p0, p1, p2, u0, v0, u1, v1, u2, v2) {
    const d = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
    if (!d) return;
    const a = ((p1[0] - p0[0]) * (v2 - v0) - (p2[0] - p0[0]) * (v1 - v0)) / d;
    const b = ((p1[1] - p0[1]) * (v2 - v0) - (p2[1] - p0[1]) * (v1 - v0)) / d;
    const c = ((p2[0] - p0[0]) * (u1 - u0) - (p1[0] - p0[0]) * (u2 - u0)) / d;
    const e = ((p2[1] - p0[1]) * (u1 - u0) - (p1[1] - p0[1]) * (u2 - u0)) / d;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p1[0], p1[1]);
    ctx.lineTo(p2[0], p2[1]);
    ctx.closePath();
    ctx.clip();
    ctx.transform(a, b, c, e, p0[0] - a * u0 - c * v0, p0[1] - b * u0 - e * v0);
    ctx.drawImage(face, 0, 0);
    ctx.restore();
  }
  // The four corners of a panel on the canvas: top left, top right, bottom right, bottom left as its front shows them.
  function corners(p, B) {
    const c = place(p), M = rotOf(p), hw = TILE_W / 2, hh = tileH(p) / 2;
    const q = [[-hw, 0, hh], [hw, 0, hh], [hw, 0, -hh], [-hw, 0, -hh]].map((v) => project(add(c, apply(M, v)), B));
    return q.every(Boolean) ? q : null;
  }

  // A panel seen edge-on (from above, from the side) is a line: its two ends, or null.
  function edgeOn(q) {
    const area = Math.abs((q[2][0] - q[0][0]) * (q[3][1] - q[1][1]) - (q[3][0] - q[1][0]) * (q[2][1] - q[0][1])) / 2;
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const len = (e) => Math.hypot(e[1][0] - e[0][0], e[1][1] - e[0][1]);
    const across = [mid(q[0], q[3]), mid(q[1], q[2])], down = [mid(q[0], q[1]), mid(q[3], q[2])];
    const longer = len(across) >= len(down) ? across : down;
    return area > len(longer) * 5 ? null : longer;
  }

  function drawTile3(i, p, c, B, now) {
    const q = corners(p, B);
    if (!q) return;
    const edge = edgeOn(q);
    if (edge) {
      // Thick enough to see and to take hold of, with its number beside it.
      const flashedAt = S.flash.get(i);
      ctx.strokeStyle = S.picked.has(i) || (flashedAt && now - flashedAt < 450) ? colors.led : p.on ? ROOM.dark : ROOM.off;
      ctx.lineWidth = S.picked.has(i) ? 5 : 4;
      ctx.beginPath();
      ctx.moveTo(edge[0][0], edge[0][1]);
      ctx.lineTo(edge[1][0], edge[1][1]);
      ctx.stroke();
      ctx.fillStyle = S.picked.has(i) ? colors.led : ROOM.text;
      ctx.font = `700 11px ${colors.sans}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(String(p.id), c[0], c[1] - 5);
      return;
    }
    const outline = () => {
      ctx.beginPath();
      ctx.moveTo(q[0][0], q[0][1]);
      for (let n = 1; n < 4; n++) ctx.lineTo(q[n][0], q[n][1]);
      ctx.closePath();
    };
    const st = tileState(p);
    // A panel faces whoever stands in front of the wall, towards -Y, until it is turned.
    const normal = apply(rotOf(p), [0, -1, 0]);
    const front = V.ortho ? dot(normal, B.f) < -1e-6 : dot(normal, add(B.eye, place(p), -1)) > 0;
    const wide = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]);
    outline();
    ctx.fillStyle = st.lit ? '#1B1813' : '#0E0D0B';
    ctx.fill();
    if (front && wide >= 14) {
      pen = faceCtx;
      faceCtx.setTransform(FACE_SCALE, 0, 0, FACE_SCALE, 0, 0);
      const fh = isScreen(p) ? FACE_SH : FACE_H;
      tileFace(p, st, 0, 0, FACE_W, fh);
      pen = ctx;
      const w = face.width, h = fh * FACE_SCALE;
      texTriangle(q[0], q[1], q[2], 0, 0, w, 0, w, h);
      texTriangle(q[0], q[2], q[3], 0, 0, w, h, 0, h);
    } else if (!front) {
      // From behind: the number, the right way round.
      ctx.fillStyle = colors.muted;
      ctx.font = `700 ${clamp(Math.round(wide * 0.16), 9, 22)}px ${colors.sans}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(p.id), c[0], c[1]);
    }
    const flashed = S.flash.get(i);
    const hot = flashed && now - flashed < 450;
    outline();
    ctx.lineWidth = S.picked.has(i) ? (i === S.sel ? 3 : 2) : hot ? 2 : 1;   // the chosen ones in orange, as Blender marks them
    ctx.strokeStyle = hot || S.picked.has(i) ? colors.led : ROOM.line;
    ctx.stroke();
    if (wide >= 84) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.font = `11px ${colors.sans}`;
      ctx.fillStyle = p.on ? ROOM.text : colors.bad;
      ctx.fillText(subLabel(p, st.pat), (q[2][0] + q[3][0]) / 2, Math.max(q[2][1], q[3][1]) + 5, wide);
    }
  }

  // The little axes in the corner: which way is which, and a click on an end looks from there.
  const GIZMO_R = 30;
  const gizmoAt = () => [W - 52, 58];
  function gizmoEnds(B) {
    const [gx, gy] = gizmoAt(), out = [];
    for (let a = 0; a < 3; a++)
      for (const s of [1, -1]) {
        const d = AXIS[a].map((v) => v * s);
        out.push({ a, s, x: gx + dot(d, B.r) * GIZMO_R, y: gy - dot(d, B.u) * GIZMO_R, z: dot(d, B.f) });
      }
    return out.sort((p, q) => q.z - p.z);      // the far ones first
  }
  function drawGizmo(B) {
    const [gx, gy] = gizmoAt();
    for (const e of gizmoEnds(B)) {
      if (e.s > 0) {
        ctx.strokeStyle = AXIS_COLOUR[e.a];
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(e.x, e.y);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.s > 0 ? 9 : 6.5, 0, Math.PI * 2);
      ctx.fillStyle = AXIS_COLOUR[e.a];
      ctx.globalAlpha = e.s > 0 ? 1 : 0.4;
      ctx.fill();
      ctx.globalAlpha = 1;
      if (e.s > 0) {
        ctx.fillStyle = '#000';
        ctx.font = `700 10px ${colors.sans}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(AXIS_NAME[e.a], e.x, e.y + 0.5);
      }
    }
  }
  function gizmoHit(sx, sy) {
    const ends = gizmoEnds(basis()).reverse();   // the near ones first
    for (const e of ends) if (Math.hypot(sx - e.x, sy - e.y) <= (e.s > 0 ? 10 : 8)) return e;
    const [gx, gy] = gizmoAt();
    return Math.hypot(sx - gx, sy - gy) <= GIZMO_R + 12 ? { area: true } : null;
  }

  function draw3d(now) {
    if (!V.fitted && S.panels.size) frame3();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = ROOM.bg;
    ctx.fillRect(0, 0, W, H);
    const B = basis();
    drawGrid(B);

    // Values on their way: a sphere from where the turn was made, seen as its outline.
    S.waves = S.waves.filter((w) => now - w.at < (w.now ? 500 : w.d + 500));
    for (const w of S.waves) {
      if (w.wr) continue;
      const c = project([w.x, w.z || 0, -w.y], B);
      if (!c) continue;
      const age = (now - w.at) / 1000;
      const radius = (w.now ? age * 14 : age * w.speed) * c[3];
      const fade = w.now ? 1 - age / 0.5 : clamp(1 - (age * 1000 - w.d) / 500, 0, 1);
      ctx.strokeStyle = w.c === 4 || w.c === 5 ? ROOM.dark : colors.led;
      ctx.globalAlpha = 0.5 * clamp(fade, 0, 1);
      ctx.lineWidth = w.c === 4 || w.c === 5 ? 2 : 1.25;
      ctx.beginPath();
      ctx.arc(c[0], c[1], Math.max(0, radius), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    drawWires((i) => { const p = S.panels.get(i); return p ? project(place(p), B) : null; }, now);

    // The far panels first.
    const list = [];
    for (const [i, p] of S.panels) {
      const c = project(place(p), B);
      if (c) list.push([i, p, c]);
    }
    list.sort((p, q) => q[2][2] - p[2][2]);
    for (const [i, p, c] of list) drawTile3(i, p, c, B, now);

    // A grab along an axis or across one shows the axes it may move on.
    if (grab && grab.axis != null) {
      ctx.lineWidth = 1.25;
      for (let a = 0; a < 3; a++) {
        if (grab.plane ? a === grab.axis : a !== grab.axis) continue;
        ctx.strokeStyle = AXIS_COLOUR[a];
        line3(add(grab.start, AXIS[a], -60), add(grab.start, AXIS[a], 60), B);
      }
    }
    drawBox();
    drawGizmo(B);

    ctx.font = `12px ${colors.sans}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = ROOM.text;
    ctx.fillText(viewName(), 12, 44);
    if (grab) {
      const d = grab.delta, f = (v) => (Math.round(v * 100) / 100 || 0).toFixed(2), len = Math.hypot(d[0], d[1], d[2]);
      const typed = grab.typed ? `[${grab.typed}|]` : null;
      let text;
      if (grab.mode === 'turn') text = `Rot: ${typed || f(grab.angle * 180 / Math.PI)}°  ${grab.axis == null ? 'about the view' : 'about ' + AXIS_NAME[grab.axis]}`;
      else if (grab.axis != null && !grab.plane) text = `D: ${typed || f(d[grab.axis])}  (${f(len)})  along ${AXIS_NAME[grab.axis]}`;
      else text = `Dx: ${f(d[0])}  Dy: ${f(d[1])}  Dz: ${f(d[2])}  (${f(len)})` + (grab.plane ? `  locking ${AXIS_NAME[grab.axis]}` : '');
      ctx.fillStyle = ROOM.dark;
      ctx.fillText(text + (grab.snap ? '  · snap' : ''), 12, 62);
    }
  }

  function draw(now) {
    chipRoom.fresh = false;
    if (S.view === '3d') draw3d(now);
    else draw2d(now);
    drawWireTool();
  }

  function tileAt3(sx, sy) {
    const B = basis();
    let best = null, depth = Infinity;
    for (const [i, p] of S.panels) {
      const q = corners(p, B), c = project(place(p), B);
      if (!q || !c || c[2] >= depth) continue;
      const edge = edgeOn(q);
      if (edge) {
        // Edge-on: near enough to the line it has become.
        const ex = edge[1][0] - edge[0][0], ey = edge[1][1] - edge[0][1];
        const t = clamp(((sx - edge[0][0]) * ex + (sy - edge[0][1]) * ey) / (ex * ex + ey * ey || 1), 0, 1);
        if (Math.hypot(sx - edge[0][0] - ex * t, sy - edge[0][1] - ey * t) <= 7) { best = i; depth = c[2]; }
        continue;
      }
      let sign = 0, inside = true;
      for (let n = 0; n < 4 && inside; n++) {
        const a = q[n], b = q[(n + 1) % 4];
        const cr = (b[0] - a[0]) * (sy - a[1]) - (b[1] - a[1]) * (sx - a[0]);
        if (Math.abs(cr) < 1e-9) continue;
        if (!sign) sign = Math.sign(cr);
        else if (Math.sign(cr) !== sign) inside = false;
      }
      if (inside) { best = i; depth = c[2]; }
    }
    return best;
  }

  // Where the line of sight through a point of the canvas meets a plane.
  function onPlane(sx, sy, P0, n, B) {
    const ax = sx - W / 2, ay = -(sy - H / 2);
    const o = V.ortho ? add(add(B.eye, B.r, ax / B.scale), B.u, ay / B.scale) : B.eye;
    const d = V.ortho ? B.f : add(add(B.f, B.r, ax / B.focal), B.u, ay / B.focal);
    const dn = dot(d, n);
    if (Math.abs(dn) < 1e-4) return null;
    return add(o, d, dot(add(P0, o, -1), n) / dn);
  }

  // The numbers of the panel the side shows, as they change under the pointer.
  function showPlace() {
    const p = S.sel != null ? S.panels.get(S.sel) : null;
    if (!p) return;
    const r = p.r || [0, 0, 0];
    for (const [id, v] of [['p-x', p.x], ['p-y', p.y], ['p-z', p.z || 0], ['p-rx', r[0]], ['p-ry', r[1]], ['p-rz', r[2]]])
      if (!busy($(id))) $(id).value = v;
  }

  // Blender's G and R on every chosen panel at once. A move is measured on
  // the panel the side shows; a turn goes round the middle of them all.
  function startGrab(mode, sx, sy, tweak) {
    const items = [];
    for (const i of S.picked) {
      const p = S.panels.get(i);
      if (p) items.push({ i, start: place(p), M0: rotOf(p), orig: { x: p.x, y: p.y, z: p.z || 0, r: (p.r || [0, 0, 0]).slice() } });
    }
    if (!items.length) return;
    const lead = items.find((it) => it.i === S.sel) || items[0];
    const middle = [0, 1, 2].map((a) => items.reduce((sum, it) => sum + it.start[a], 0) / items.length);
    grab = { mode, tweak, items, start: mode === 'turn' ? middle : lead.start, axis: null, plane: false, typed: '',
             mx0: sx, my0: sy, snap: false, delta: [0, 0, 0], angle: 0 };
    for (const it of items) held.set(it.i, { ...it.orig });
    canvas.style.cursor = mode === 'turn' ? 'crosshair' : 'move';
  }
  function moveGrab() {
    const g = grab, B = basis();
    const typed = parseFloat(g.typed), hasTyped = !!g.typed && !Number.isNaN(typed);
    if (g.mode === 'turn') {
      // About the line of sight, or about an axis; the pointer's angle
      // around the middle is the angle they turn by.
      const c = project(g.start, B);
      if (!c) return;
      const axis = g.axis == null ? B.f.map((v) => -v) : AXIS[g.axis];
      let t;
      if (hasTyped) t = typed * Math.PI / 180;
      else {
        const a0 = Math.atan2(-(g.my0 - c[1]), g.mx0 - c[0]), a1 = Math.atan2(-(mouse.y - c[1]), mouse.x - c[0]);
        t = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
        if (dot(axis, B.f) > 0) t = -t;        // an axis pointing away turns the other way on the screen
        if (g.snap) t = Math.round(t / (5 * Math.PI / 180)) * (5 * Math.PI / 180);
      }
      g.angle = t;
      const R = matAxis(axis, t);
      for (const it of g.items) {
        const p = S.panels.get(it.i);
        if (!p) continue;
        const P = add(g.start, apply(R, add(it.start, g.start, -1)));
        p.x = round2(P[0]);
        p.z = round2(P[1]);
        p.y = round2(-P[2]);
        p.r = eulerOf(matMul(R, it.M0));
        hold(it.i, p);
        throttled('move' + it.i, () => send({ c: 'panel', uid: p.uid, x: p.x, y: p.y, z: p.z, rx: p.r[0], ry: p.r[1], rz: p.r[2] }), 120);
      }
      showPlace();
      return;
    }
    let d = [0, 0, 0];
    if (hasTyped) {
      // A typed distance goes along the locked axis; with none, along X, as in Blender.
      d[g.axis == null ? 0 : g.plane ? (g.axis + 1) % 3 : g.axis] = typed;
    } else if (g.axis != null && !g.plane) {
      // Along one axis: how far the pointer went along that axis as the screen shows it.
      const a0 = project(g.start, B), a1 = project(add(g.start, AXIS[g.axis]), B);
      if (a0 && a1) {
        const ax = a1[0] - a0[0], ay = a1[1] - a0[1], l2 = ax * ax + ay * ay;
        if (l2 > 0.5) d[g.axis] = ((mouse.x - g.mx0) * ax + (mouse.y - g.my0) * ay) / l2;
      }
    } else {
      // On a plane: the view's own through the panel, or the one a locked axis stands on.
      const n = g.plane ? AXIS[g.axis] : B.f;
      const p0 = onPlane(g.mx0, g.my0, g.start, n, B), p1 = onPlane(mouse.x, mouse.y, g.start, n, B);
      if (p0 && p1) d = add(p1, p0, -1);
      if (g.plane) d[g.axis] = 0;
    }
    const step = g.snap && !g.typed ? 0.25 : 0.01;
    const P = g.start.map((v, a) => (Math.abs(d[a]) > 1e-9 ? Math.round((v + d[a]) / step) * step : v));
    g.delta = P.map((v, a) => v - g.start[a]);
    for (const it of g.items) {
      const p = S.panels.get(it.i);
      if (!p) continue;
      p.x = round2(it.start[0] + g.delta[0]);
      p.z = round2(it.start[1] + g.delta[1]);
      p.y = round2(-(it.start[2] + g.delta[2]));
      hold(it.i, p);
      throttled('move' + it.i, () => send({ c: 'panel', uid: p.uid, x: p.x, y: p.y, z: p.z }), 120);
    }
    showPlace();
  }
  function endGrab(keep) {
    const g = grab;
    grab = null;
    canvas.style.cursor = '';
    for (const it of g.items) {
      const p = S.panels.get(it.i);
      if (!p) continue;
      if (!keep) { p.x = it.orig.x; p.y = it.orig.y; p.z = it.orig.z; p.r = it.orig.r; }
      hold(it.i, p);
      const r = p.r || [0, 0, 0];
      send({ c: 'panel', uid: p.uid, x: p.x, y: p.y, z: p.z || 0, rx: r[0], ry: r[1], rz: r[2] });
    }
    renderInspector();
    letGo(g.items.map((it) => it.i));
  }

  const pointerAt = (ev) => {
    const r = canvas.getBoundingClientRect();
    return [ev.clientX - r.left, ev.clientY - r.top];
  };
  // The panels a dragged rectangle takes in.
  function inBox(b) {
    const x0 = Math.min(b.sx, b.x), x1 = Math.max(b.sx, b.x), y0 = Math.min(b.sy, b.y), y1 = Math.max(b.sy, b.y);
    const out = [];
    if (S.view === '3d') {
      const B = basis();
      for (const [i, p] of S.panels) {
        const pts = (corners(p, B) || []).concat([project(place(p), B)]).filter(Boolean);
        if (pts.some((q) => q[0] >= x0 && q[0] <= x1 && q[1] >= y0 && q[1] <= y1)) out.push(i);
      }
    } else {
      const tw = TILE_W * S.cam.z / 2;
      for (const [i, p] of S.panels) {
        const [cx, cy] = toScreen(p.x, p.y), th = tileH(p) * S.cam.z / 2;
        if (cx + tw >= x0 && cx - tw <= x1 && cy + th >= y0 && cy - th <= y1) out.push(i);
      }
    }
    return out;
  }
  function drawBox() {
    if (!box) return;
    const x = Math.min(box.sx, box.x), y = Math.min(box.sy, box.y), w = Math.abs(box.x - box.sx), h = Math.abs(box.y - box.sy);
    ctx.fillStyle = 'rgba(255, 92, 46, 0.08)';
    ctx.fillRect(x, y, w, h);
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = ROOM.text;
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    ctx.setLineDash([]);
  }

  function startNav(kind, sx, sy) {
    nav = { kind, sx, sy, yaw: V.yaw, pitch: V.pitch, dist: V.dist, target: V.target.slice(), B: basis() };
    if (kind === 'orbit') turned();
  }
  function down3(ev) {
    const [sx, sy] = pointerAt(ev);
    mouse.x = sx;
    mouse.y = sy;
    canvas.focus({ preventScroll: true });
    if (grab) {
      if (ev.button === 0) endGrab(true);
      else if (ev.button === 2) endGrab(false);
      return;
    }
    if (ev.button === 1 || (ev.button === 0 && ev.altKey)) {
      ev.preventDefault();
      canvas.setPointerCapture(ev.pointerId);
      startNav(ev.ctrlKey ? 'zoom' : ev.shiftKey ? 'pan' : 'orbit', sx, sy);
      return;
    }
    if (ev.button !== 0) return;
    canvas.setPointerCapture(ev.pointerId);
    const gizmo = gizmoHit(sx, sy);
    if (gizmo) { press = { gizmo, sx, sy }; return; }
    const i = tileAt3(sx, sy);
    if (i != null && ev.shiftKey) { pick(i, true); return; }
    if (i != null) pick(i, false);
    press = { i, sx, sy, moved: false, add: ev.shiftKey };
  }
  function move3(ev) {
    const [sx, sy] = pointerAt(ev);
    mouse.x = sx;
    mouse.y = sy;
    if (grab) { grab.snap = ev.ctrlKey; moveGrab(); return; }
    if (nav) {
      const dx = sx - nav.sx, dy = sy - nav.sy;
      if (nav.kind === 'orbit') {
        // The room follows the pointer: right turns it right, down tips it to show its top.
        V.yaw = nav.yaw - dx * 0.008;
        V.pitch = clamp(nav.pitch + dy * 0.008, -Math.PI / 2, Math.PI / 2);
      } else if (nav.kind === 'pan') {
        const s = V.ortho ? nav.B.scale : nav.B.focal / nav.dist;
        V.target = add(add(nav.target, nav.B.r, -dx / s), nav.B.u, dy / s);
      } else {
        V.dist = clamp(nav.dist * Math.exp(dy * 0.01), 0.5, 200);
      }
      return;
    }
    if (!press || (!press.moved && Math.hypot(sx - press.sx, sy - press.sy) <= 4)) return;
    if (press.gizmo) {
      startNav('orbit', press.sx, press.sy);
      press = null;
    } else if (press.i != null) {
      startGrab('move', press.sx, press.sy, true);
      press = null;
      if (grab) moveGrab();
    } else {
      // A drag over nothing draws a box round the panels to choose.
      press.moved = true;
      box = { sx: press.sx, sy: press.sy, x: sx, y: sy };
    }
  }
  function up3() {
    if (grab && grab.tweak) endGrab(true);
    if (press) {
      if (press.gizmo) { if (press.gizmo.a != null) viewFrom(press.gizmo.a, press.gizmo.s); }
      else if (press.i == null) {
        if (press.moved && box) pickBox(inBox(box), press.add);
        else if (!press.add) pickNone();
      } else if (S.picked.size > 1) {
        pickBox([press.i], false);        // a plain click on one of several chosen: that one alone
      }
    }
    box = null;
    press = null;
    nav = null;
  }
  function wheel3(ev) {
    if (ev.ctrlKey || ev.shiftKey) {
      const B = basis(), s = V.ortho ? B.scale : B.focal / V.dist, d = (ev.deltaY || ev.deltaX) * 0.6 / s;
      V.target = ev.ctrlKey ? add(V.target, B.r, d) : add(V.target, B.u, -d);
      return;
    }
    V.dist = clamp(V.dist * Math.exp(ev.deltaY * 0.0012), 0.5, 200);
  }

  function mapKey(ev) {
    if (S.page !== 'stage' || $('help').open || $('scr-setup').open) return;
    const el = document.activeElement;
    const key = ev.key.toLowerCase();
    if (grab) {
      if (key === 'escape') endGrab(false);
      else if (key === 'enter' || key === ' ') endGrab(true);
      else if (key === 'x' || key === 'y' || key === 'z') {
        const a = 'xyz'.indexOf(key);
        const across = ev.shiftKey && grab.mode === 'move';
        if (grab.axis === a && grab.plane === across) { grab.axis = null; grab.plane = false; }
        else { grab.axis = a; grab.plane = across; }
        moveGrab();
      } else if (/^[0-9.]$/.test(ev.key)) { grab.typed += ev.key; moveGrab(); }
      else if (ev.key === '-') { grab.typed = grab.typed.startsWith('-') ? grab.typed.slice(1) : '-' + grab.typed; moveGrab(); }
      else if (key === 'backspace') { grab.typed = grab.typed.slice(0, -1); moveGrab(); }
      else if (key === 'control') { grab.snap = true; moveGrab(); }
      else return;
      ev.preventDefault();
      return;
    }
    const typing = el && el !== canvas && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
    if (typing || !(mouse.over || el === canvas) || ev.metaKey) return;
    // Both views: A chooses every panel, Alt + A or Esc none.
    if (key === 'a' && !ev.ctrlKey) {
      if (ev.altKey) pickNone();
      else pickBox([...S.panels.keys()], false);
      ev.preventDefault();
      return;
    }
    if (key === 'escape') { pickNone(); return; }
    if (key === 'f' && !ev.ctrlKey && !ev.altKey) { wirePicked(); ev.preventDefault(); return; }
    if (S.view !== '3d') return;
    if (ev.altKey) {
      // Alt + R: no turn at all, as in Blender.
      if (key !== 'r' || !S.picked.size) return;
      for (const i of S.picked) {
        const p = S.panels.get(i);
        if (!p) continue;
        p.r = [0, 0, 0];
        send({ c: 'panel', uid: p.uid, rx: 0, ry: 0, rz: 0 });
      }
      renderInspector();
      ev.preventDefault();
      return;
    }
    const digit = /^(?:Numpad|Digit)(\d)$/.exec(ev.code);
    const side = ev.ctrlKey ? -1 : 1;
    if ((key === 'g' || key === 'r') && !ev.ctrlKey) {
      startGrab(key === 'r' ? 'turn' : 'move', mouse.x, mouse.y, false);
    } else if (digit) {
      const n = +digit[1], step = 15 * Math.PI / 180;
      if (n === 1) viewFrom(1, -side);
      else if (n === 3) viewFrom(0, side);
      else if (n === 7) viewFrom(2, side);
      else if (n === 9) { V.yaw += Math.PI; V.pitch = -V.pitch; }
      else if (n === 5) { V.ortho = !V.ortho; V.auto = false; }
      else if (n === 4 || n === 6) { turned(); V.yaw += n === 4 ? -step : step; }
      else if (n === 8 || n === 2) { turned(); V.pitch = clamp(V.pitch + (n === 8 ? step : -step), -Math.PI / 2, Math.PI / 2); }
      else return;
    } else if (key === 'home') frame3();
    else if (ev.code === 'NumpadDecimal' || key === '.') frame3([...S.picked].map((i) => S.panels.get(i)).filter(Boolean));
    else if (ev.code === 'NumpadAdd' || key === '+' || key === '=') V.dist = clamp(V.dist / 1.2, 0.5, 200);
    else if (ev.code === 'NumpadSubtract' || key === '-') V.dist = clamp(V.dist * 1.2, 0.5, 200);
    else return;
    ev.preventDefault();
  }
  document.addEventListener('keydown', mapKey);
  document.addEventListener('keyup', (ev) => {
    if (grab && ev.key === 'Control') { grab.snap = false; moveGrab(); }
  });
  canvas.addEventListener('pointerenter', () => { mouse.over = true; });
  canvas.addEventListener('pointerleave', () => { mouse.over = false; });
  // The middle button moves the view; the browser's own scrolling by it would take it away.
  canvas.addEventListener('mousedown', (ev) => { if (ev.button === 1) ev.preventDefault(); });
  canvas.addEventListener('auxclick', (ev) => ev.preventDefault());
  canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());    // the right button pulls wires and cancels grabs

  function setView(view) {
    if (grab) endGrab(false);
    nav = null;
    press = null;
    drag = null;
    box = null;
    S.view = view === '3d' ? '3d' : '2d';
    $('view-2d').setAttribute('aria-pressed', String(S.view === '2d'));
    $('view-3d').setAttribute('aria-pressed', String(S.view === '3d'));
    $('stage').classList.toggle('three', S.view === '3d');
    try { localStorage.setItem('pfe-view', S.view); } catch (_) { /* no storage here */ }
  }

  // The flat map: a drag on a panel moves every chosen one, a drag on nothing
  // draws a box round the ones to choose, Shift adds to the choice. The
  // middle button (or Alt, or a finger) slides the map, the wheel zooms.
  let drag = null;
  canvas.addEventListener('pointerdown', (ev) => {
    // Wires, in either view: the right button from a panel to a panel, Ctrl
    // + right button to cut; with the Wire tool on, the left button does both.
    if (!grab && (ev.button === 2 || (S.wireMode && ev.button === 0 && !ev.altKey)) && startWire(ev)) return;
    if (S.view === '3d') { down3(ev); return; }
    const [sx, sy] = pointerAt(ev);
    canvas.focus({ preventScroll: true });
    const i = ev.button === 0 ? tileAt(sx, sy) : null;
    if (ev.button === 1 || (ev.button === 0 && i == null && (ev.altKey || ev.pointerType === 'touch'))) {
      ev.preventDefault();
      canvas.setPointerCapture(ev.pointerId);
      drag = { kind: 'pan', sx, sy, cx: S.cam.x, cy: S.cam.y, moved: false, touch: ev.pointerType === 'touch' };
      return;
    }
    if (ev.button !== 0) return;
    canvas.setPointerCapture(ev.pointerId);
    if (i == null) { drag = { kind: 'box', sx, sy, add: ev.shiftKey, moved: false }; return; }
    if (ev.shiftKey) { pick(i, true); return; }
    pick(i, false);
    const from = new Map();
    for (const j of S.picked) {
      const q = S.panels.get(j);
      if (q) from.set(j, { x: q.x, y: q.y });
    }
    drag = { kind: 'tile', i, sx, sy, from, moved: false };
  });
  canvas.addEventListener('pointermove', (ev) => {
    if (wireDrag) {
      const [sx, sy] = pointerAt(ev);
      if (wireDrag.kind === 'wire') { wireDrag.x = sx; wireDrag.y = sy; }
      else wireDrag.pts.push([sx, sy]);
      return;
    }
    if (S.view === '3d') { move3(ev); return; }
    if (!drag) return;
    const [sx, sy] = pointerAt(ev);
    if (!drag.moved && Math.hypot(sx - drag.sx, sy - drag.sy) < 5) return;
    drag.moved = true;
    const dx = (sx - drag.sx) / S.cam.z, dy = (sy - drag.sy) / S.cam.z;
    if (drag.kind === 'pan') { S.cam.x = drag.cx - dx; S.cam.y = drag.cy - dy; return; }
    if (drag.kind === 'box') { box = { sx: drag.sx, sy: drag.sy, x: sx, y: sy }; return; }
    const lead = drag.from.get(drag.i);
    if (!lead) return;
    // The panel under the pointer lands on the grid; the others keep their places beside it.
    const snap = ev.altKey ? 0.01 : 0.25;
    const mx = Math.round((lead.x + dx) / snap) * snap - lead.x, my = Math.round((lead.y + dy) / snap) * snap - lead.y;
    for (const [j, f] of drag.from) {
      const p = S.panels.get(j);
      if (!p) continue;
      p.x = round2(f.x + mx);
      p.y = round2(f.y + my);
      hold(j, p);
      throttled('move' + j, () => send({ c: 'panel', uid: p.uid, x: p.x, y: p.y }), 120);
    }
    showPlace();
  });
  const endDrag = () => {
    if (wireDrag) { endWire(); return; }
    if (S.view === '3d') { up3(); return; }
    if (drag && drag.kind === 'tile' && drag.moved) {
      for (const j of drag.from.keys()) {
        const p = S.panels.get(j);
        if (p) send({ c: 'panel', uid: p.uid, x: p.x, y: p.y });
      }
      letGo([...drag.from.keys()]);
    } else if (drag && drag.kind === 'tile' && S.picked.size > 1) {
      pickBox([drag.i], false);           // a plain click on one of several chosen: that one alone
    } else if (drag && drag.kind === 'box') {
      if (drag.moved && box) pickBox(inBox(box), drag.add);
      else if (!drag.add) pickNone();
    } else if (drag && drag.kind === 'pan' && !drag.moved && drag.touch) {
      pickNone();
    }
    box = null;
    drag = null;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    if (S.view === '3d') { wheel3(ev); return; }
    const r = canvas.getBoundingClientRect();
    const sx = ev.clientX - r.left, sy = ev.clientY - r.top;
    const i = tileAt(sx, sy);
    if (i != null && i === S.sel && S.mode === 'demo') {
      const knob = ev.ctrlKey || ev.metaKey ? 3 : ev.altKey ? 2 : ev.shiftKey ? 1 : 0;
      virtualHand(knob, (ev.deltaY || ev.deltaX) < 0 ? 1 : -1);
      return;
    }
    const [wx, wy] = toWorld(sx, sy);
    S.cam.z = clamp(S.cam.z * Math.exp(-ev.deltaY * 0.0015), 18, 320);
    S.cam.x = wx - (sx - W / 2) / S.cam.z;
    S.cam.y = wy - (sy - H / 2) / S.cam.z;
  }, { passive: false });

  // Places for every panel at once, in the order of their numbers.
  function arrange(kind, unsaid) {
    const ps = [...S.panels.values()].sort((a, b) => a.id - b.id);
    const n = ps.length;
    if (!n) return;
    DID.quiet = true;
    try { arrangeAll(ps, kind); } finally { DID.quiet = false; }
    if (!unsaid) did(`Arranged in ${{ row: 'a row', grid: 'a grid', ring: 'a ring', stagger: 'staggered rows' }[kind] || kind}`);
  }
  function arrangeAll(ps, kind) {
    const n = ps.length;
    ps.forEach((p, i) => {
      let x = i, y = 0;
      if (kind === 'grid') {
        const cols = Math.ceil(Math.sqrt(n * 1.6));
        x = i % cols;
        y = Math.floor(i / cols) * 0.75;
      } else if (kind === 'ring') {
        const r = Math.max(1, n / (2 * Math.PI) * 1.05);
        const a = (i / n) * Math.PI * 2 - Math.PI / 2;
        x = Math.round(Math.cos(a) * r * 100) / 100;
        y = Math.round(Math.sin(a) * r * 100) / 100;
      } else if (kind === 'stagger') {
        x = i * 0.5;
        y = (i % 2) * 0.75;
      }
      p.x = x;
      p.y = y;
      p.z = 0;                 // every arrangement here is flat on the wall
      send({ c: 'panel', uid: p.uid, x, y, z: 0 });
    });
    S.cam.fitted = false;
    V.fitted = false;
  }

  // ── A panel's own web server, through the hub ──────────────────────────
  // The console is on a cable to the hub and the panels are on the hub's
  // Wi-Fi, so HTTP for a panel goes as lines: the hub passes it on and sends
  // the answer back (core/pfe_relay.h). Up to four panels at once.
  const RELAY_SLOTS = 4;
  const relay = { next: 1, open: new Map(), busy: 0, waiting: [], again: 0, flying: 0, turns: [] };

  // Pieces of request bodies on their way to the hub at once, all requests
  // together. The hub reads its USB port into a buffer of 4096 bytes, and
  // while it is passing one piece on to a panel it reads nothing: with four
  // uploads each allowed a 1.5 KB line in flight, the buffer overflowed and
  // the hub got lines with holes in them ("not the bytes that were
  // promised"). Measured 2026-11-21 on five panels and a set of twenty
  // modules: 13 of 266 requests lost and four of five panels failed without
  // this; none of 225 with it, and no slower - the hub passes one piece on
  // at a time whatever is waiting.
  const BODY_LINES = 2;
  function bodyLineTurn() {
    return new Promise((go) => {
      if (relay.flying < BODY_LINES) { relay.flying++; go(); } else relay.turns.push(go);
    });
  }
  function bodyLineDone() {
    const next = relay.turns.shift();
    if (next) next(); else relay.flying = Math.max(0, relay.flying - 1);
  }

  function b64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x6000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x6000));
    return btoa(s);
  }
  function unb64(text) { return Uint8Array.from(atob(text), (c) => c.charCodeAt(0)); }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function relayLine(obj) {       // not through send(): a file in the log is no use to anyone
    if (S.transport) S.transport.send(JSON.stringify(obj));
  }

  // -> { status, bytes, text, json }, or throws with what went wrong.
  //
  // A request that was lost on the way (not answered, cut off, damaged, the
  // hub's slots full) is asked again, twice, a little later each time.
  // Putting a set of twenty modules on a panel is forty-five requests, and
  // with one in twenty lost four panels of five failed and had to be done
  // over by hand (2026-11-21; what lost them is at BODY_LINES below).
  // GET, PUT and DELETE say the same thing however often they are said; a
  // POST is asked again only where the caller says it may be (opt.retry).
  const RELAY_AGAIN = /does not answer|closed the connection|busy with another request|reached the hub damaged/;
  async function panelHttp(uid, method, path, opt = {}) {
    const again = opt.retry != null ? opt.retry : (method === 'POST' ? 0 : 2);
    for (let n = 0; ; n++) {
      try {
        return await panelHttpOnce(uid, method, path, opt);
      } catch (e) {
        if (n >= again || !RELAY_AGAIN.test(e.message) || !S.connected) throw e;
        relay.again++;
        await sleep(600 * (n + 1));
      }
    }
  }
  async function panelHttpOnce(uid, method, path, opt = {}) {
    if (!S.transport || !S.connected) throw new Error('Not connected to a hub');
    if (relay.busy >= RELAY_SLOTS) await new Promise((go) => relay.waiting.push(go));
    relay.busy++;
    const id = relay.next++;
    const body = opt.body || new Uint8Array(0);
    const piece = S.transport.name === 'wifi' ? 720 : 1080;     // a WebSocket line has to fit one packet
    const tmo = opt.timeout || 15000;
    try {
      return await new Promise((resolve, reject) => {
        const r = { status: 0, parts: [], sent: 0, timer: 0, holding: false, asking: false, over: false };
        const letGo = () => { if (r.holding) { r.holding = false; bodyLineDone(); } };
        const fail = (why) => { r.over = true; letGo(); clearTimeout(r.timer); relay.open.delete(id); reject(new Error(why)); };
        const arm = () => { clearTimeout(r.timer); r.timer = setTimeout(() => fail('The hub does not answer'), tmo + 4000); };
        // The next piece of the body, when it is this request's turn to have one on its way (bodyLineTurn).
        const more = () => {
          if (r.sent >= body.length || r.asking || r.over) return;
          r.asking = true;
          bodyLineTurn().then(() => {
            r.asking = false;
            if (r.over) { bodyLineDone(); return; }
            r.holding = true;
            const part = body.subarray(r.sent, r.sent + piece);
            r.sent += part.length;
            relayLine({ c: 'hb', id, d: b64(part) });
            arm();
          });
        };
        r.on = (m) => {
          arm();
          if (m.t === 'hk') { letGo(); if (opt.progress) opt.progress(m.n, body.length); if (m.n === r.sent) more(); }
          else if (m.t === 'http') r.status = m.s;
          else if (m.t === 'hb') r.parts.push(unb64(m.d));
          else if (m.t === 'he') {
            if (m.err) { fail(RELAY_ERRORS[m.err] || m.err); return; }
            r.over = true;
            letGo();
            clearTimeout(r.timer);
            relay.open.delete(id);
            const bytes = new Uint8Array(r.parts.reduce((n, p) => n + p.length, 0));
            let at = 0;
            for (const p of r.parts) { bytes.set(p, at); at += p.length; }
            const text = new TextDecoder().decode(bytes);
            let json = null;
            try { json = JSON.parse(text); } catch (_) { /* not JSON */ }
            resolve({ status: r.status, bytes, text, json });
          }
        };
        relay.open.set(id, r);
        arm();
        // A panel by its uid; or, for a device on the hub's Wi-Fi that is no panel of the ensemble yet, { ip }.
        relayLine({ c: 'http', id, ...(uid && typeof uid === 'object' ? { ip: uid.ip } : { to: uid }), m: method, path, h: opt.headers || {}, len: body.length, tmo });
        more();
      });
    } finally {
      relay.busy--;
      const next = relay.waiting.shift();
      if (next) next();
    }
  }
  const RELAY_ERRORS = {
    'timeout': 'The panel does not answer',
    'the panel does not answer': 'The panel does not answer',
    'no such panel, or it is not connected': 'The panel is not connected',
    'the panel closed the connection': 'The panel closed the connection',
    'the panel closed the connection without answering': 'The panel closed the connection without answering',
    'busy with another request': 'The hub is busy with another request',
    'd: not the bytes that were promised': 'A piece of the file reached the hub damaged',
  };
  function relayDropped() {       // the link to the hub went: nothing under way will be answered
    for (const [, r] of relay.open) r.on({ t: 'he', err: 'The connection to the hub dropped' });
  }

  // The demo has no panels with web servers. These stand in for them: a
  // status, a pattern list, and a store that takes what is sent.
  const fakePanels = new Map();
  function fakePanel(uid) {
    if (!fakePanels.has(uid)) {
      const modules = ['ember_tide', 'paper_lanterns', 'slow_orbit'];
      fakePanels.set(uid, { modules, staged: new Map(), names: new Map(modules.map((s) => [s, s.replace(/_/g, ' ')])), born: performance.now(),
                            shows: new Map([['demo_loop', { title: 'Demo loop', length: 12, cues: 6 }]]), playing: '', loop: false, startedAt: 0 });
    }
    return fakePanels.get(uid);
  }
  function fakeHttp(m, body) {
    const p = fakePanel(m.to);
    const json = (status, obj) => ({ status, text: JSON.stringify(obj) });
    const path = m.path.split('?')[0];
    if (m.m === 'POST' && path === '/update') return json(200, { ok: true });
    if (m.m === 'GET' && path === '/api/status')
      return json(200, { uptime: Math.round((performance.now() - p.born) / 1000), heapLargest: 150000, variant: 'ensemble' });
    if (m.m === 'GET' && path === '/api/patterns') {
      const presets = ['Origin', 'Tide', 'Weave'];
      return json(200, { mounted: true, patterns: [
        ...presets.map((name, index) => ({ index, name })),
        ...p.modules.map((slug, n) => ({ index: presets.length + n, name: p.names.get(slug) || slug, module: slug })),
      ] });
    }
    if (m.m === 'POST' && path === '/api/patterns/delete') {
      const which = new TextDecoder().decode(body).split('\n').map((s) => s.trim()).filter(Boolean);
      p.modules = which.includes('*') ? [] : p.modules.filter((s) => !which.includes(s));
      return json(200, { ok: true });
    }
    if (m.m === 'PUT' && path === '/api/patterns') {
      const name = (m.h || {})['X-PF-Name'] || '';
      if (!/^[a-z0-9_]+\.(pfm|json)$|^catalog\.txt$/.test(name)) return json(400, { error: 'bad name' });
      p.staged.set(name, body);
      if (name.endsWith('.json')) {
        try { p.names.set(name.slice(0, -5), JSON.parse(new TextDecoder().decode(body)).name); } catch (_) { /* no name */ }
      }
      if (name === 'catalog.txt') {
        p.modules = new TextDecoder().decode(body).split('\n').map((s) => s.trim()).filter((s) => s && p.staged.has(s + '.pfm'));
        p.staged.clear();
      }
      return json(200, { ok: true });
    }
    if (path === '/api/wifi' || path === '/api/wifi/boot') {
      const nets = p.wifi || (p.wifi = ['PatternflowEnsemble']), sent = new URLSearchParams(new TextDecoder().decode(body));
      if (m.m === 'POST' && sent.get('ssid') && !nets.includes(sent.get('ssid'))) nets.push(sent.get('ssid'));
      if (m.m === 'DELETE') p.wifi = nets.filter((n) => n !== new URLSearchParams(m.path.split('?')[1] || '').get('ssid'));
      return json(200, { ok: true, bootIdx: 0, networks: p.wifi.map((ssid) => ({ ssid })) });
    }
    if (m.m === 'POST' && path === '/api/wifi/reboot') { p.born = performance.now(); return json(200, { ok: true }); }
    // The player. What plays is only a pattern that changes every two seconds (fakeShowsTick).
    const showStatus = () => {
      const cur = p.shows.get(p.playing);
      return { playing: !!cur, paused: false, loop: p.loop, t: cur ? Math.floor((performance.now() - p.startedAt) / 1000) % Math.max(1, cur.length) : 0,
               length: cur ? cur.length : 0, cues: cur ? cur.cues : 0, slug: p.playing, title: cur ? cur.title : '', missing: [] };
    };
    const setPlaying = (slug) => {
      p.playing = slug;
      p.startedAt = performance.now();
      const sim = S.transport && S.transport.sim ? S.transport.sim(m.to) : -1;
      if (sim >= 0 && S.transport.x.pfe_solo) S.transport.x.pfe_solo(sim, slug ? 1 : 0);
    };
    if (m.m === 'GET' && path === '/api/shows/status') return json(200, showStatus());
    if (m.m === 'GET' && path === '/api/shows')
      return json(200, { ...showStatus(), shows: [...p.shows].map(([slug, s]) => ({ slug, title: s.title, length: s.length, cues: s.cues, loop: false })) });
    if (m.m === 'PUT' && path === '/api/shows') {
      const name = (m.h || {})['X-PF-Name'] || '';
      const info = pfsInfo(body);
      if (!/\.pfs$/i.test(name) || !info) return json(400, { ok: false, error: 'only .pfs tables accepted' });
      p.shows.set(showSlug(name), { title: info.title || showSlug(name), length: Math.round(info.seconds), cues: info.cues });
      return json(200, { ok: true });
    }
    if (m.m === 'DELETE' && path === '/api/shows') {
      const slug = new URLSearchParams(m.path.split('?')[1] || '').get('slug') || '';
      if (p.playing === slug) setPlaying('');
      return p.shows.delete(slug) ? json(200, { ok: true }) : json(404, { ok: false, error: 'no such sequence' });
    }
    if (m.m === 'POST' && path === '/api/shows/control') {
      const args = new URLSearchParams(new TextDecoder().decode(body));
      const op = args.get('op');
      if (op === 'stop') setPlaying('');
      else if (op === 'loop') p.loop = args.get('loop') === '1';
      else if (op === 'play') {
        if (!p.shows.has(args.get('slug'))) return json(400, { ok: false, error: 'no such sequence' });
        if (args.has('loop')) p.loop = args.get('loop') === '1';
        setPlaying(args.get('slug'));
      } else return json(400, { ok: false, error: 'op must be play, stop or loop' });
      return json(200, { ok: true, ...showStatus() });
    }
    return json(404, { error: 'not found' });
  }
  // The demo's shows: a pattern of their own every two seconds, and an end.
  function fakeShowsTick(demo) {
    const now = performance.now();
    for (const [uid, p] of fakePanels) {
      const cur = p.shows.get(p.playing);
      if (!cur) continue;
      const sim = demo.sim(uid);
      if (sim < 0) continue;
      const at = (now - p.startedAt) / 1000;
      if (!p.loop && at >= cur.length) {
        p.playing = '';
        demo.x.pfe_solo(sim, 0);
        continue;
      }
      const step = Math.floor(at / 2);
      if (step !== p.step) {
        p.step = step;
        demo.x.pfe_show_pattern(sim, 1 + (step % 5));
      }
    }
  }
  const fakeOpen = new Map();     // id -> { m, parts, got }
  // The stand-in's lines, in order and after the caller is done - and not by
  // timers, which a browser slows to one a second in a tab nobody is looking at.
  const fakeLines = [];
  const fakeChannel = new MessageChannel();
  fakeChannel.port1.onmessage = () => { const text = fakeLines.shift(); if (text) onLine(text); };
  // A line the demo's hub would have passed to a panel; true if it was one.
  function fakeRelay(text) {
    if (!text.startsWith('{"c":"h')) return false;
    let m;
    try { m = JSON.parse(text); } catch (_) { return false; }
    if (m.c !== 'http' && m.c !== 'hb') return false;
    const say = (obj) => { fakeLines.push(JSON.stringify(obj)); fakeChannel.port2.postMessage(0); };
    const answer = (req) => {
      const body = new Uint8Array(req.got);
      let at = 0;
      for (const p of req.parts) { body.set(p, at); at += p.length; }
      const known = [...S.panels.values()].some((p) => p.uid === req.m.to && p.on);
      if (!known) { say({ t: 'he', id: req.m.id, err: 'no such panel, or it is not connected' }); return; }
      const res = fakeHttp(req.m, body);
      const bytes = new TextEncoder().encode(res.text);
      say({ t: 'http', id: req.m.id, s: res.status, len: bytes.length });
      for (let i = 0; i < bytes.length; i += 360) say({ t: 'hb', id: req.m.id, d: b64(bytes.subarray(i, i + 360)) });
      say({ t: 'he', id: req.m.id, n: bytes.length });
    };
    if (m.c === 'http') {
      const req = { m, parts: [], got: 0 };
      if (m.len > 0) fakeOpen.set(m.id, req); else answer(req);
    } else {
      const req = fakeOpen.get(m.id);
      if (!req) return true;
      const part = unb64(m.d);
      req.parts.push(part);
      req.got += part.length;
      say({ t: 'hk', id: m.id, n: req.got });
      if (req.got >= req.m.len) { fakeOpen.delete(m.id); answer(req); }
    }
    return true;
  }

  // ── Patterns: a set from the community, onto every panel ───────────────
  // The set is a list of modules in the order the panels are to number them.
  // Each comes from the Patternflow community as two files, <slug>.pfm and
  // <slug>.json, through the routes it opens to any page:
  //   /api/community/patterns/<id>/zip   and   /api/community/decks/<id>/zip
  // with ?status=1, ?list=1 and ?file=<name>.
  const COMMUNITY = 'https://community.patternflow.work';
  const COMMUNITY_PAGE = 'https://patternflow.work/community';
  const SET_KEY = 'pfe-pattern-set';
  const P = {
    set: [],                 // { slug, name, author, size, from:{kind,id}|null, pfm, json, state, error }
    shows: [],               // { slug, title, seconds, size, from, data, state, error }: .pfs tables for the panels' players
    adding: 0,
    panels: new Map(),       // uid -> { checked, touched, have, state, text, done, total, tone }
    running: false,
    presets: null,           // the patterns built into the panels' firmware, in front of the set
    presetNames: [],         // and what they are called
    undo: null,              // the set as it was before the last row was removed, or before Clear
    ask: '',                 // Install was pressed and waits for a yes: the set and the panels it was pressed for
    job: null,               // the install under way: { started, units, uids }
  };

  function saveSet() {
    try {
      localStorage.setItem(SET_KEY, JSON.stringify({
        patterns: P.set.filter((e) => e.from).map((e) => ({ slug: e.slug, name: e.name, author: e.author, size: e.size, from: e.from })),
        shows: P.shows.filter((e) => e.from).map((e) => ({ slug: e.slug, title: e.title, seconds: e.seconds, size: e.size, from: e.from })),
      }));
    } catch (_) { /* no storage here */ }
  }
  function loadSet() {
    try {
      const saved = JSON.parse(localStorage.getItem(SET_KEY) || '[]');
      const patterns = Array.isArray(saved) ? saved : saved.patterns || [];       // a list alone: from before there were shows
      P.set = patterns.filter((e) => e && e.slug && e.from).map((e) => ({ ...e, pfm: null, json: null, state: 'idle', error: '' }));
      P.shows = (saved.shows || []).filter((e) => e && e.slug && e.from).map((e) => ({ ...e, data: null, state: 'idle', error: '' }));
    } catch (_) { P.set = []; P.shows = []; }
  }

  function communityUrl(from, query) {
    return `${COMMUNITY}/api/community/${from.kind === 'd' ? 'decks' : 'patterns'}/${encodeURIComponent(from.id)}/zip?${query}`;
  }
  async function communityJson(from, query) {
    let res;
    try { res = await fetch(communityUrl(from, query), { cache: 'no-store' }); }
    catch (_) { throw new Error('Cannot reach the community (check the internet connection)'); }
    let data = null;
    try { data = await res.json(); } catch (_) { /* no body */ }
    return { status: res.status, data: data || {} };
  }
  async function communityFile(from, name) {
    let res;
    try { res = await fetch(communityUrl(from, 'file=' + encodeURIComponent(name))); }
    catch (_) { throw new Error('Cannot reach the community (check the internet connection)'); }
    if (!res.ok) throw new Error(res.status === 404 ? 'The community does not have this file' : `The community answered ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  }
  // The files of a pattern or a deck, once the community has them built.
  async function communityFiles(from) {
    for (let tries = 0; tries < 60; tries++) {
      const { status, data } = await communityJson(from, 'status=1');
      if (status === 404) throw new Error(from.kind === 'd' ? 'There is no such deck' : 'There is no such pattern');
      if (data.state === 'ready') break;
      if (data.state !== 'building' && status !== 202) throw new Error(data.error || 'This pattern has no file for a panel');
      patSay('The community is building the panel file …');
      await sleep(2000);
    }
    const { status, data } = await communityJson(from, 'list=1');
    if (status !== 200 || !Array.isArray(data.files)) throw new Error(data.error || 'Could not get the list of files');
    return data.files;
  }

  async function mapLimit(items, limit, fn) {
    let next = 0;
    const run = async () => { while (next < items.length) { const i = next++; await fn(items[i], i); } };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  }

  // Bring one entry's two files here (again, after a reload).
  async function fetchEntry(e) {
    if (e.pfm || !e.from) return;
    e.state = 'loading';
    e.error = '';
    renderSet();
    try {
      const [pfm, json] = await Promise.all([communityFile(e.from, e.slug + '.pfm'),
                                             communityFile(e.from, e.slug + '.json').catch(() => null)]);
      e.pfm = pfm;
      e.json = json;
      e.size = pfm.length;
      if (json) {
        try {
          const info = JSON.parse(new TextDecoder().decode(json));
          e.name = info.name || e.name;
          e.author = info.author || e.author;
        } catch (_) { /* a sidecar that is not JSON: the slug will do */ }
      }
      e.state = 'ready';
    } catch (err) {
      e.state = 'error';
      e.error = err.message;
    }
    renderSet();
  }

  function putEntry(e) {
    const at = P.set.findIndex((x) => x.slug === e.slug);
    if (at >= 0) P.set[at] = e; else P.set.push(e);
  }
  function putShow(e) {
    const at = P.shows.findIndex((x) => x.slug === e.slug);
    if (at >= 0) P.shows[at] = e; else P.shows.push(e);
  }
  // A show's table, here (again, after a reload).
  async function fetchShow(e) {
    if (e.data || !e.from) return;
    e.state = 'loading';
    e.error = '';
    renderSet();
    try {
      const data = await communityFile(e.from, e.file || e.slug + '.pfs');
      const info = pfsInfo(data);
      if (!info) throw new Error('Not a show file (.pfs)');
      e.data = data;
      e.size = data.length;
      e.title = info.title || e.title || e.slug;
      e.seconds = info.seconds;
      e.state = 'ready';
      libAdd(data, { title: e.title, slug: e.slug });
    } catch (err) {
      e.state = 'error';
      e.error = err.message;
    }
    renderSet();
  }

  // Every link to a deck or a pattern in a piece of text.
  function linksIn(text) {
    const out = [];
    const seen = new Set();
    const re = /\/community\/(p|d|patterns|decks)\/([A-Za-z0-9_-]{6,40})/g;
    let m;
    while ((m = re.exec(text))) {
      const from = { kind: m[1][0] === 'd' ? 'd' : 'p', id: m[2] };
      if (!seen.has(from.kind + from.id)) { seen.add(from.kind + from.id); out.push(from); }
    }
    if (!out.length) {
      for (const word of text.split(/[\s,]+/)) {
        if (/^[0-9a-f]{16}$/i.test(word) && !seen.has(word)) { seen.add(word); out.push({ kind: '?', id: word.toLowerCase() }); }
      }
    }
    return out;
  }

  async function addFrom(from) {
    let files;
    if (from.kind === '?') {            // a bare id: a pattern's, or else a deck's
      try { from = { kind: 'p', id: from.id }; files = await communityFiles(from); }
      catch (_) { from = { kind: 'd', id: from.id }; files = await communityFiles(from); }
    } else {
      files = await communityFiles(from);
    }
    let slugs = files.filter((f) => f.endsWith('.pfm')).map((f) => f.slice(0, -4));
    if (files.includes('catalog.txt')) {          // a deck: in the deck's order
      const order = new TextDecoder().decode(await communityFile(from, 'catalog.txt')).split('\n').map((s) => s.trim()).filter(Boolean);
      slugs = [...order.filter((s) => slugs.includes(s)), ...slugs.filter((s) => !order.includes(s))];
    }
    // A deck with a performance attached carries its show table too.
    const tables = files.filter((f) => /\.pfs$/i.test(f)).map((f) =>
      ({ slug: showSlug(f), file: f, title: showSlug(f), seconds: 0, size: 0, from, data: null, state: 'idle', error: '' }));
    if (!slugs.length && !tables.length) throw new Error('There are no files for a panel there');
    const fresh = slugs.map((slug) => ({ slug, name: slug, author: '', size: 0, from, pfm: null, json: null, state: 'idle', error: '' }));
    const had = new Set([...P.set.map((e) => e.slug), ...P.shows.map((e) => 'show ' + e.slug)]);
    const again = fresh.filter((e) => had.has(e.slug)).length + tables.filter((e) => had.has('show ' + e.slug)).length;
    for (const e of fresh) putEntry(e);
    for (const e of tables) putShow(e);
    renderSet();
    await Promise.all([mapLimit(fresh, 4, fetchEntry), mapLimit(tables, 2, fetchShow)]);
    return { patterns: fresh.filter((e) => !had.has(e.slug)).length, shows: tables.filter((e) => !had.has('show ' + e.slug)).length, again };
  }

  // What the box under "Set" has to say: it stays there until the next thing
  // is done, and what was typed stays in the box until it has worked.
  function patSay(text, tone, undo) {
    $('pat-says-text').textContent = text || '';
    $('pat-says').className = 'pat-says' + (tone ? ' ' + tone : '');
    $('pat-says').hidden = !text;
    $('pat-undo').hidden = !undo;
    if (!undo) P.undo = null;
    $('pat-link').setAttribute('aria-invalid', String(tone === 'bad' && !!$('pat-link').value.trim()));
  }
  const linkText = (from) => (from.kind === '?' ? from.id : `${COMMUNITY_PAGE}/${from.kind}/${from.id}`);
  const countOf = (patterns, tables) => [patterns ? nOf(patterns, 'pattern') : '', tables ? nOf(tables, 'show') : ''].filter(Boolean).join(' and ');

  async function addText(text) {
    const box = $('pat-link');
    const found = linksIn(text);
    if (!found.length) {
      if (!box.value.trim()) box.value = text.trim().replace(/\s+/g, ' ').slice(0, 300);
      patSay('That is not a community link. Copy the address of a deck or of a pattern from the community and paste it here.', 'bad');
      return;
    }
    if (P.adding) return;                    // one fetch at a time: what is in the box is being fetched
    P.adding++;
    box.value = found.map(linkText).join(' ');
    renderGo();
    patSay('Fetching from the community …');
    let patterns = 0, tables = 0, again = 0;
    const problems = [];
    try {
      for (const from of found) {
        try { const got = await addFrom(from); patterns += got.patterns; tables += got.shows; again += got.again; }
        catch (e) { problems.push({ from, why: e.message }); }
      }
    } finally {
      P.adding--;
    }
    saveSet();
    renderSet();
    compareAll();
    const added = countOf(patterns, tables);
    const came = added ? `Added ${added}.${again ? ` ${again} more ${again === 1 ? 'was' : 'were'} in the set already.` : ''}`
      : again ? `${again === 1 ? 'That one is' : `Those ${again} are`} in the set already.` : '';
    if (problems.length) {
      // What did not come stays in the box, to press Add again when the reason is gone.
      box.value = problems.map((x) => linkText(x.from)).join(' ');
      const rest = problems.length > 1 ? ` (and ${nOf(problems.length - 1, 'more link')})` : '';
      patSay(`${problems[0].why}${rest}. ${came ? came + ' ' : ''}${problems.length > 1 ? 'Those links are' : 'The link is'} still in the box: Add tries again.`, 'bad');
    } else {
      box.value = '';
      patSay(came, 'ok');
    }
  }

  // Files from this computer: <slug>.pfm, with its <slug>.json if it came along.
  async function addFiles(fileList) {
    const files = [...fileList];
    const mods = files.filter((f) => /\.pfm$/i.test(f.name));
    const tables = files.filter((f) => /\.pfs$/i.test(f.name));
    if (!mods.length && !tables.length) { patSay('There are no pattern files (.pfm) or shows (.pfs) among those.', 'bad'); return; }
    const refused = [];
    let shown = 0;
    for (const f of tables) {
      const data = new Uint8Array(await f.arrayBuffer());
      const info = pfsInfo(data);
      if (!info) { refused.push(f.name); continue; }
      putShow({ slug: showSlug(f.name), title: info.title || showSlug(f.name), seconds: info.seconds, size: data.length, from: null, data, state: 'ready', error: '' });
      libAdd(data, { title: info.title || showSlug(f.name), slug: showSlug(f.name) });
      shown++;
    }
    for (const f of mods) {
      const slug = f.name.slice(0, -4).toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 40);
      const side = files.find((x) => x.name.toLowerCase() === f.name.slice(0, -4).toLowerCase() + '.json');
      const e = { slug, name: slug, author: '', size: f.size, from: null, pfm: new Uint8Array(await f.arrayBuffer()),
                  json: side ? new Uint8Array(await side.arrayBuffer()) : null, state: 'ready', error: '' };
      if (e.json) {
        try { const info = JSON.parse(new TextDecoder().decode(e.json)); e.name = info.name || slug; e.author = info.author || ''; } catch (_) { /* slug */ }
      }
      putEntry(e);
    }
    renderSet();
    compareAll();
    const added = countOf(mods.length, shown);
    if (refused.length) patSay(`${refused[0]} is not a show file (.pfs)${refused.length > 1 ? `, and ${refused.length - 1} more are not` : ''}.${added ? ` Added ${added} from this computer.` : ''}`, 'bad');
    else patSay(`Added ${added} from this computer.`, 'ok');
  }

  function setPatStatus(text, tone) {
    const el = $('pat-status');
    el.textContent = text || '';
    el.style.color = tone === 'bad' ? 'var(--bad)' : '';
  }

  const kb = (n) => (n >= 1024 * 1024 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

  let dragFrom = -1;
  // One of a row's small buttons.
  function rowButton(text, label, onClick, cls) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn small quiet' + (cls ? ' ' + cls : '');
    b.textContent = text;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', onClick);
    return b;
  }
  // The set as it is now, for the Undo beside what the box says.
  function patKeep() { P.undo = { set: P.set.slice(), shows: P.shows.slice() }; }
  // A row to another place: by its arrows, so the order does not need a mouse.
  function moveEntry(from, to, which) {
    if (P.running || from < 0 || to < 0 || to >= P.set.length) return;
    const [moved] = P.set.splice(from, 1);
    P.set.splice(to, 0, moved);
    if (P.undo) patSay('');                 // the order is newer than what Undo would bring back
    saveSet();
    renderSet();
    compareAll();
    // The hand stays on the row it moved, on the same arrow.
    const row = $('pat-list').children[to];
    const b = row && row.querySelector('.' + which);
    if (b) b.focus();
  }
  function renderSet() {
    const list = $('pat-list');
    // The list is drawn again whenever a file or a panel's answer comes in. A button that had the
    // keyboard's focus has it again afterwards, on the row in the same place.
    const hand = document.activeElement, held = list.contains(hand) && hand.closest('li')
      ? { i: +hand.closest('li').dataset.i, cls: ['play', 'up', 'down', 'drop'].find((c) => hand.classList.contains(c)) } : null;
    list.textContent = '';
    P.set.forEach((e, i) => {
      const li = document.createElement('li');
      li.draggable = !P.running;
      li.dataset.i = i;
      if (e.state === 'error') li.className = 'bad';
      const n = document.createElement('span');
      n.className = 'n num';
      n.textContent = P.presets != null ? P.presets + i : i + 1;
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = e.name;
      const by = document.createElement('span');
      by.className = 'by';
      by.textContent = e.state === 'error' ? e.error : e.state === 'loading' ? 'fetching …' : (e.author || (e.from ? '' : 'a file from this computer'));
      const size = document.createElement('span');
      size.className = 'size num';
      size.textContent = e.size ? kb(e.size) : '';
      const at = () => P.set.indexOf(e);
      const play = rowButton('▶', `Play ${e.name} on every panel`, () => send({ c: 'set', to: 'all', pat: P.presets + at() }), 'play');
      play.hidden = P.presets == null || !isEverywhere(e.slug);
      // At the list's end an arrow goes grey but keeps the focus: a key held on it stops there
      // instead of landing on the other arrow and sending the row back.
      const up = rowButton('↑', `Move ${e.name} up`, () => moveEntry(at(), at() - 1, 'up'), 'up');
      up.disabled = P.running;
      up.setAttribute('aria-disabled', String(i === 0));
      const down = rowButton('↓', `Move ${e.name} down`, () => moveEntry(at(), at() + 1, 'down'), 'down');
      down.disabled = P.running;
      down.setAttribute('aria-disabled', String(i === P.set.length - 1));
      const drop = rowButton('✕', `Remove ${e.name} from the set`, () => {
        patKeep();
        P.set.splice(at(), 1);
        saveSet();
        patSay(`Removed ${e.name}.`, '', true);
        renderSet();
        compareAll();
      }, 'drop');
      drop.disabled = P.running;
      const acts = document.createElement('span');
      acts.className = 'acts';
      acts.append(play, up, down, drop);
      li.append(n, name, by, size, acts);
      list.append(li);
    });
    if (held && held.cls) {
      const row = list.children[Math.min(held.i, list.children.length - 1)];
      const b = row ? row.querySelector('.' + held.cls) : $('pat-undo');          // the last row went: Undo is what is left to press
      if (b && !b.hidden && !b.disabled) b.focus();
    }
    const showList = $('pat-shows');
    showList.textContent = '';
    for (const e of P.shows) {
      const li = document.createElement('li');
      if (e.state === 'error') li.className = 'bad';
      const n = document.createElement('span');
      n.className = 'n';
      n.textContent = 'Show';
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = e.title || e.slug;
      const by = document.createElement('span');
      by.className = 'by';
      by.textContent = e.state === 'error' ? e.error : e.state === 'loading' ? 'fetching …' : (e.seconds ? `${Math.round(e.seconds)} s` : '');
      const size = document.createElement('span');
      size.className = 'size num';
      size.textContent = e.size ? kb(e.size) : '';
      const drop = rowButton('✕', `Remove ${e.title || e.slug} from the set`, () => {
        patKeep();
        P.shows.splice(P.shows.indexOf(e), 1);
        saveSet();
        patSay(`Removed ${e.title || e.slug}.`, '', true);
        renderSet();
      });
      drop.disabled = P.running;
      const acts = document.createElement('span');
      acts.className = 'acts';
      acts.append(drop);
      li.append(n, name, by, size, acts);
      showList.append(li);
    }
    $('pat-shows-head').hidden = !P.shows.length;
    $('pat-empty').hidden = P.set.length > 0 || P.shows.length > 0;
    // The numbers in front of the set are the firmware's own patterns: said, so a set that starts at 3 is no riddle.
    const built = $('pat-built');
    built.hidden = !(P.presetNames.length && P.set.length);
    if (!built.hidden) {
      built.textContent = 'Built into the panels: ';
      numbered(built, P.presetNames.map((name, i) => [i, name || `pattern ${i}`]));
      built.append(`. The set starts at ${P.presetNames.length}.`);
    }
    const total = P.set.reduce((n, e) => n + (e.size || 0), 0);
    $('pat-total').textContent = P.set.length ? `${nOf(P.set.length, 'pattern')} · ${kb(total)}` : '';
    $('pat-clear').hidden = !P.set.length && !P.shows.length;
    $('pat-clear').disabled = P.running;
    renderGo();
  }
  // "3 ember tide · 4 slow orbit" into an element, the numbers set apart from the names.
  function numbered(el, pairs) {
    pairs.forEach(([n, name], i) => {
      if (i) el.append(' · ');
      const num = document.createElement('i');
      num.textContent = n;
      el.append(num, ' ' + name);
    });
  }

  // ── The panels' side ───────────────────────────────────────────────────
  function patPanels() {
    return [...S.panels.values()].filter((p) => p.on && !isScreen(p)).sort((a, b) => a.id - b.id);      // a screen has no web server to put files on
  }
  function panelRow(uid) {
    if (!P.panels.has(uid)) P.panels.set(uid, { checked: true, touched: false, have: null, state: '', text: '', done: 0, total: 0, tone: '' });
    return P.panels.get(uid);
  }
  const setOrder = () => P.set.map((e) => e.slug);
  const sameList = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  function isEverywhere(slug) {
    const rows = patPanels().map((p) => panelRow(p.uid));
    return rows.length > 0 && rows.every((r) => r.have && sameList(r.have, setOrder())) && setOrder().includes(slug);
  }

  async function panelList(uid) {
    const res = await panelHttp(uid, 'GET', '/api/patterns', { timeout: 8000 });
    if (res.status !== 200 || !res.json || !Array.isArray(res.json.patterns)) throw new Error('Could not get the pattern list');
    const entries = [...res.json.patterns].sort((a, b) => (a.index || 0) - (b.index || 0));
    return { mounted: res.json.mounted !== false, presets: entries.filter((p) => !p.module).map((p) => p.name || ''),
             modules: entries.filter((p) => p.module).map((p) => p.module),
             names: new Map(entries.filter((p) => p.module).map((p) => [p.module, p.name || p.module])) };
  }

  // What each panel holds now, next to the set.
  let comparing = 0;
  async function compareAll() {
    if (P.running || S.page !== 'patterns') return;
    const run = ++comparing;
    const panels = patPanels();
    await mapLimit(panels, RELAY_SLOTS, async (p) => {
      const row = panelRow(p.uid);
      try {
        const list = await panelList(p.uid);
        if (run !== comparing || P.running) return;
        row.have = list.modules;
        row.names = list.names;
        P.presets = list.presets.length;
        P.presetNames = list.presets;
        row.text = '';                  // what it holds is said from the list itself (renderGo)
        row.tone = '';
        if (!row.touched) row.checked = !(P.set.length > 0 && sameList(list.modules, setOrder()));
      } catch (e) {
        if (run !== comparing || P.running) return;
        row.have = null;
        row.text = e.message;
        row.tone = 'bad';
      }
      renderGo();
    });
    if (run === comparing) renderSet();
  }

  // What a panel calls one of its modules; the set's name for it if the panel gave none.
  function moduleName(row, slug) {
    const mine = P.set.find((e) => e.slug === slug);
    return (row.names && row.names.get(slug)) || (mine && mine.name) || slug;
  }

  // 3, 4, 5, 8 -> "3–5 and 8"
  function numberRuns(nums) {
    const parts = [];
    for (let i = 0; i < nums.length; i++) {
      let j = i;
      while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++;
      if (j - i >= 2) { parts.push(`${nums[i]}–${nums[j]}`); i = j; } else parts.push(`${nums[i]}`);
    }
    return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0] || '';
  }

  // How long an install takes. No install was timed on real panels when this
  // was written (2026-12): the figures are a first guess. So after every
  // install over USB or Wi-Fi the console keeps how far off the guess was,
  // and the next estimate is the guess times that.
  const PAT_PACE_KEY = 'pfe-install-pace';
  function installGuess(load) {
    const sending = load.panels * (load.files * 0.4 + load.bytes / 25000);                  // one line to the hub, which the panels share
    const waiting = Math.ceil(load.panels / RELAY_SLOTS) * (4 + load.patterns * 0.6);       // checking, clearing, the panel reading them in: four panels at a time
    return sending + waiting;
  }
  function installPace() {
    try { return +JSON.parse(localStorage.getItem(PAT_PACE_KEY) || '{}')[S.mode] || 0; } catch (_) { return 0; }
  }
  function installTimed(secs, load) {
    const guess = installGuess(load);
    if (S.mode === 'demo' || !(guess > 0) || secs < 3) return;
    try {
      const all = JSON.parse(localStorage.getItem(PAT_PACE_KEY) || '{}');
      all[S.mode] = Math.min(10, Math.max(0.1, secs / guess));
      localStorage.setItem(PAT_PACE_KEY, JSON.stringify(all));
    } catch (_) { /* no storage here: the guess stays a guess */ }
  }
  const about = (secs) => (secs < 50 ? `${Math.max(10, Math.round(secs / 10) * 10)} s` : `${Math.max(1, Math.round(secs / 60))} min`);

  // What Install would do to the ticked panels: how much goes there, and
  // which pattern numbers come to mean another pattern. A scene keeps a
  // number for each panel, and so does a Program Change in a DAW's clip;
  // neither is told when the set behind the numbers changes, so it is said
  // here, before the panels are emptied.
  function installPlan(chosen) {
    const order = setOrder();
    const pre = P.presets || 0;
    const rows = new Map(chosen.map((p) => [p.uid, panelRow(p.uid)]));
    const plan = {
      panels: chosen.length, patterns: order.length, shows: P.shows.length,
      bytes: P.set.reduce((n, e) => n + (e.size || 0), 0) + P.shows.reduce((n, e) => n + (e.size || 0), 0),
      files: P.set.reduce((n, e) => n + (e.json || (e.from && !e.pfm) ? 2 : 1), 0) + (order.length ? 1 : 0) + P.shows.length,
      holding: [...rows.values()].filter((r) => !r.have || r.have.length).length,
      moved: [], scenes: [], scenesKnown: true,
    };
    if (!order.length) return plan;               // shows alone: the patterns stay as they are
    const moved = new Set();
    for (const r of rows.values()) (r.have || []).forEach((slug, i) => { if (order[i] !== slug) moved.add(pre + i); });
    plan.moved = [...moved].sort((a, b) => a - b);
    if (!plan.moved.length) return plan;
    for (let s = 0; s < SCENE_COUNT; s++) {
      if (!scnUsed(s)) continue;
      const d = S.scn.data[s];
      if (!d || !d.e) { plan.scenesKnown = false; continue; }       // a hub that does not say what its scenes hold
      const lines = new Map();
      for (const e of d.e) {
        const r = rows.get(e[0]);
        const i = e[1] - pre;
        if (!r || !r.have || i < 0 || i >= r.have.length || order[i] === r.have[i]) continue;
        const was = moduleName(r, r.have[i]), now = i < P.set.length ? P.set[i].name : '';
        lines.set(`${e[1]}|${was}|${now}`, { n: e[1], was, now });
      }
      if (lines.size) plan.scenes.push({ slot: s, lines: [...lines.values()].sort((a, b) => a.n - b.n) });
    }
    return plan;
  }
  // The set and the panels an Install was asked for: if either changes, it is asked again.
  const planKey = (chosen) => [setOrder().join(' '), P.shows.map((e) => e.slug).join(' '), chosen.map((p) => p.uid).join(' ')].join('|');

  function renderPlan(plan) {
    const box = $('pat-plan');
    box.hidden = !plan;
    if (!plan) return;
    box.classList.toggle('ask', !!P.ask);
    const n = plan.panels, what = countOf(plan.patterns, plan.shows);
    $('pat-plan-what').textContent = !plan.patterns
      ? `Adds ${what} to ${nOf(n, 'panel')}. The patterns on ${n === 1 ? 'it' : 'them'} stay.`
      : plan.holding
        ? `Empties ${nOf(n, 'panel')} and fills ${n === 1 ? 'it' : 'each'} with ${what} (${kb(plan.bytes)}).`
        : `Fills ${nOf(n, 'panel')} with ${what} (${kb(plan.bytes)}). ${n === 1 ? 'It holds' : 'They hold'} no patterns now.`;
    const pace = installPace();
    const secs = installGuess(plan) * (pace || 1);
    $('pat-plan-when').textContent = S.mode === 'demo' ? 'A few seconds here: the demo\'s panels are not real ones.'
      : pace ? `Takes about ${about(secs)}.` : `Takes perhaps ${about(secs)}. That is a guess until one install has been timed here.`;
    const moved = plan.moved.length > 0, one = plan.moved.length === 1, nums = numberRuns(plan.moved);
    $('pat-plan-nums').hidden = !moved;
    $('pat-plan-midi').hidden = !moved;
    const ul = $('pat-plan-scenes');
    ul.hidden = !plan.scenes.length;
    ul.textContent = '';
    if (!moved) return;
    const called = plan.scenes.length;
    $('pat-plan-nums').textContent = `${one ? 'Number' : 'Numbers'} ${nums} will be ${one ? 'another pattern' : 'other patterns'}.` +
      (called ? ` ${nOf(called, 'scene')} ${called === 1 ? 'calls' : 'call'} ${one ? 'it' : 'them'}:` : '');
    for (const sc of plan.scenes) {
      const li = document.createElement('li');
      const name = document.createElement('b');
      name.textContent = `Scene ${sc.slot + 1}${S.scn.n[sc.slot] ? ' · ' + S.scn.n[sc.slot] : ''}`;
      const to = document.createElement('span');
      numbered(to, sc.lines.map((l) => [l.n, `${l.was} → ${l.now || 'nothing'}`]));
      li.append(name, to);
      ul.append(li);
    }
    $('pat-plan-midi').textContent = (called ? '' : plan.scenesKnown ? `No scene calls ${one ? 'it' : 'them'}. ` : `A scene that calls ${one ? 'it' : 'them'} will show the new ${one ? 'pattern' : 'patterns'}. `) +
      `A MIDI Program Change ${nums} gets the new ${one ? 'pattern' : 'patterns'} too.`;
  }

  // The install under way, in one line: how many panels are through and how long the rest takes at this pace.
  function jobSays() {
    const j = P.job;
    const rows = j.uids.map((uid) => panelRow(uid));
    const through = rows.filter((r) => r.over).length;
    const done = rows.reduce((n, r) => n + (r.over ? j.units : Math.min(r.done || 0, j.units)), 0);
    const part = done / Math.max(1, j.units * rows.length);
    const secs = (performance.now() - j.started) / 1000;
    const left = part > 0.1 && part < 1 && secs > 4 ? ` · about ${about(secs * (1 - part) / part)} left` : '';
    return `${through} of ${nOf(rows.length, 'panel')} done${left}`;
  }

  function renderGo() {
    const panels = patPanels();
    const order = setOrder();
    const pre = P.presets || 0;
    const ul = $('pat-panels');
    const heldBox = ul.contains(document.activeElement) ? [...ul.children].indexOf(document.activeElement.closest('li')) : -1;      // a tick box in hand keeps the focus
    ul.textContent = '';
    const firstWith = new Map();          // a list of modules -> the first panel that holds exactly that
    for (const p of panels) {
      const row = panelRow(p.uid);
      const li = document.createElement('li');
      const label = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = row.checked;
      box.disabled = P.running;
      box.addEventListener('change', () => { row.checked = box.checked; row.touched = true; renderGo(); });
      const id = document.createElement('b');
      id.className = 'num';
      id.textContent = p.id;
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = p.n || `Panel ${p.id}`;
      label.append(box, id, name);
      // What it holds now: by name, once for each different list (ten panels with one list say it once).
      let text = row.text, tone = row.tone, holds = null;
      if (!text && row.have) {
        const key = row.have.join('\n');
        if (P.set.length && sameList(row.have, order)) { text = 'Same as the set'; tone = 'ok'; }
        else if (!row.have.length) text = 'No patterns yet';
        else if (firstWith.has(key)) text = `Same as panel ${firstWith.get(key)}`;
        else { firstWith.set(key, p.id); text = nOf(row.have.length, 'pattern'); holds = row.have; }
      }
      const state = document.createElement('span');
      state.className = 'state' + (tone ? ' ' + tone : '');
      state.textContent = text;
      li.append(label, state);
      if (holds) {
        const line = document.createElement('p');
        line.className = 'holds';
        numbered(line, holds.map((slug, i) => [pre + i, moduleName(row, slug)]));
        line.title = line.textContent;
        li.append(line);
      }
      if (row.total) {
        const bar = document.createElement('progress');
        bar.max = row.total;
        bar.value = row.done;
        li.append(bar);
      }
      ul.append(li);
    }
    if (heldBox >= 0 && ul.children[heldBox]) { const box = ul.children[heldBox].querySelector('input'); if (box && !box.disabled) box.focus(); }
    $('pat-none').hidden = panels.length > 0;
    const chosen = panels.filter((p) => panelRow(p.uid).checked);
    const ready = (P.set.length > 0 || P.shows.length > 0) && !P.adding &&
                  P.set.every((e) => e.state !== 'loading') && P.shows.every((e) => e.state !== 'loading');
    const can = !P.running && chosen.length > 0 && ready && S.connected;
    if (P.ask && (!can || P.ask !== planKey(chosen))) P.ask = '';        // not what the yes was asked for any more
    const plan = can ? installPlan(chosen) : null;
    renderPlan(plan);
    const go = $('pat-install');
    go.textContent = P.running ? 'Installing …' : chosen.length ? `Install on ${nOf(chosen.length, 'panel')} …` : 'Install';
    go.disabled = !can;
    go.hidden = !!P.ask;
    $('pat-confirm').hidden = !P.ask;
    if (P.ask) $('pat-yes').textContent = !plan.patterns ? `Put on ${nOf(plan.panels, 'panel')}` : plan.holding ? `Empty and fill ${nOf(plan.panels, 'panel')}` : `Fill ${nOf(plan.panels, 'panel')}`;
    if (P.running && P.job) setPatStatus(jobSays());
    // Why Install cannot be pressed, when it cannot.
    const why = can || P.running || !panels.length ? ''
      : !S.connected ? 'Not connected to a hub.'
      : !P.set.length && !P.shows.length ? 'The set is empty: add patterns on the left first.'
      : !ready ? 'Waiting for the set\'s files …'
      : order.length && panels.every((p) => { const h = panelRow(p.uid).have; return h && sameList(h, order); }) ? ''      // every panel holds the set: nothing to do
      : 'Tick the panels to fill.';
    $('pat-why').textContent = why;
    $('pat-why').hidden = !why;
    $('pat-check-all').hidden = panels.length < 2;
    $('pat-check-all').disabled = P.running;
    $('pat-add-go').disabled = P.adding > 0 || P.running;
    $('pat-file-pick').disabled = P.running;
  }

  async function panelStatus(uid, timeout = 6000) {
    const res = await panelHttp(uid, 'GET', '/api/status', { timeout });
    if (res.status !== 200 || !res.json) throw new Error('Could not get the panel status');
    return res.json;
  }

  // A panel takes a module into one piece of its memory. One that has been
  // on for a while may have no piece that long left; a restart gives it back.
  async function makeRoom(p, row, biggest) {
    const before = await panelStatus(p.uid);
    if (!Number.isInteger(before.heapLargest) || before.heapLargest >= biggest + 2048) return;
    row.text = 'Restarting to free memory …';
    renderGo();
    await panelHttp(p.uid, 'POST', '/api/wifi/reboot', { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }).catch(() => null);
    await sleep(6000);
    const until = performance.now() + 75000;
    while (performance.now() < until) {
      await sleep(1500);
      const now = [...S.panels.values()].find((q) => q.uid === p.uid);
      if (!now || !now.on) continue;                  // the hub has not seen it back yet
      const st = await panelStatus(p.uid, 3000).catch(() => null);
      if (st && (st.uptime || 0) < (before.uptime || 1e9)) {
        if (Number.isInteger(st.heapLargest) && st.heapLargest < biggest) throw new Error('Still not enough memory after a restart');
        return;
      }
    }
    throw new Error('The panel did not come back after its restart');
  }

  async function putFile(uid, name, data, last) {
    for (let tries = 0; ; tries++) {
      const res = await panelHttp(uid, 'PUT', '/api/patterns', {
        headers: { 'Content-Type': 'application/octet-stream', 'X-PF-Name': name, 'X-PF-Last': last ? '1' : '0' },
        body: data, timeout: 30000 });
      if (res.status === 200) return;
      if (res.status === 503 && tries < 3) { await sleep(1500); continue; }      // "still loading; retry"
      throw new Error(`${name}: ${(res.json && res.json.error) || 'HTTP ' + res.status}`);
    }
  }

  // Make one panel's modules the set's: clear it, send everything, and wait
  // for the panel to have read it back in.
  async function installOn(p, row, order, files, tables) {
    row.total = (order.length ? files.length + 2 : 0) + tables.length;
    row.done = 0;
    row.tone = '';
    row.noPlayer = false;
    if (order.length) await installPatterns(p, row, order, files);
    // The shows, into the panel's player. An image without one keeps its patterns and says so.
    for (const t of tables) {
      row.text = 'Sending shows …';
      renderGo();
      const res = await panelHttp(p.uid, 'PUT', '/api/shows', {
        headers: { 'Content-Type': 'application/octet-stream', 'X-PF-Name': t.name }, body: t.data, timeout: 20000 });
      if (res.status === 404) { row.noPlayer = true; break; }
      if (res.status !== 200) throw new Error(`${t.name}: ${(res.json && res.json.error) || 'HTTP ' + res.status}`);
      row.done++;
    }
    shows.delete(p.uid);          // what the side column knows of this panel's shows is from before
    row.done = row.total;
  }

  async function installPatterns(p, row, order, files) {
    row.text = 'Checking …';
    renderGo();
    const have = await panelList(p.uid);
    if (!have.mounted) throw new Error('The pattern storage does not open (see the panel\'s own /patterns page)');
    await makeRoom(p, row, Math.max(...files.map((f) => f.data.length)));
    row.text = 'Clearing …';
    renderGo();
    for (let tries = 0; ; tries++) {
      const res = await panelHttp(p.uid, 'POST', '/api/patterns/delete', {       // clearing twice clears once
        headers: { 'Content-Type': 'text/plain' }, body: new TextEncoder().encode('*'), timeout: 30000, retry: 2 });
      if (res.status === 200) break;
      if (res.status === 503 && tries < 3) { await sleep(1500); continue; }
      throw new Error(`Could not clear it (HTTP ${res.status})`);
    }
    row.done = 1;
    for (let i = 0; i < files.length; i++) {
      row.text = `Sending ${i + 1}/${files.length}`;
      renderGo();
      await putFile(p.uid, files[i].name, files[i].data, i === files.length - 1);
      row.done = 2 + i;
    }
    row.text = 'The panel is loading them …';
    renderGo();
    // It reads them in one after another, and a panel busy with that answers
    // slowly or not at all. Forty seconds, and more for as long as its list
    // is still growing: a long set on a busy hub is not a failure.
    let until = performance.now() + 40000, seen = -1;
    for (;;) {
      await sleep(1200);
      const now = await panelList(p.uid).catch(() => null);
      if (now && sameList(now.modules, order)) { row.have = now.modules; P.presets = now.presets.length; break; }
      if (now && now.modules.length > seen) {
        seen = now.modules.length;
        until = Math.max(until, performance.now() + 25000);
        row.text = `The panel is loading them … ${seen}/${order.length}`;
        renderGo();
      }
      if (performance.now() > until) throw new Error(now ? `Sent, but the panel's list differs (${now.modules.length} of ${nOf(order.length, 'module')} loaded)` : 'No answer after sending');
    }
    row.done = files.length + 2;
  }

  async function installAll() {
    if (P.running) return;
    const panels = patPanels().filter((p) => panelRow(p.uid).checked);
    if (!panels.length || (!P.set.length && !P.shows.length)) return;
    const plan = installPlan(panels);       // what the numbers meant, before the panels forget it
    let sending = false;
    P.running = true;
    P.job = null;
    comparing++;
    for (const p of panels) { const row = panelRow(p.uid); row.over = false; row.done = 0; row.total = 0; row.text = 'Waiting …'; row.tone = ''; }
    renderSet();
    setPatStatus('Getting the files ready …');
    try {
      // Everything here first: a set with a hole in it goes to no panel.
      await mapLimit(P.set.filter((e) => !e.pfm), 4, fetchEntry);
      const missing = P.set.filter((e) => !e.pfm);
      if (missing.length) throw new Error(`${missing[0].name}: ${missing[0].error || 'the file is missing'}`);
      await mapLimit(P.shows.filter((e) => !e.data), 2, fetchShow);
      const lost = P.shows.filter((e) => !e.data);
      if (lost.length) throw new Error(`${lost[0].title}: ${lost[0].error || 'the file is missing'}`);
      const tables = P.shows.map((e) => ({ name: e.slug + '.pfs', data: e.data }));
      const order = setOrder();
      // The largest first, while a panel's memory is at its least broken up;
      // the running order goes last and closes the batch.
      const files = [];
      for (const e of [...P.set].sort((a, b) => b.pfm.length - a.pfm.length)) {
        files.push({ name: e.slug + '.pfm', data: e.pfm });
        if (e.json) files.push({ name: e.slug + '.json', data: e.json });
      }
      if (order.length) files.push({ name: 'catalog.txt', data: new TextEncoder().encode(order.map((s) => s + '\n').join('')) });
      let failed = 0;
      const started = performance.now(), againBefore = relay.again;
      const load = { panels: panels.length, files: files.length + tables.length, patterns: order.length,
                     bytes: files.reduce((n, x) => n + x.data.length, 0) + tables.reduce((n, x) => n + x.data.length, 0) };
      P.job = { started, units: (order.length ? files.length + 2 : 0) + tables.length, uids: panels.map((p) => p.uid) };
      sending = true;
      renderGo();
      await mapLimit(panels, RELAY_SLOTS, async (p) => {
        const row = panelRow(p.uid);
        try {
          await installOn(p, row, order, files, tables);
          row.text = row.noPlayer ? 'Patterns only: this firmware has no show player' : 'Done';
          row.tone = 'ok';
          row.checked = false;
          row.touched = false;
        } catch (e) {
          failed++;
          row.text = e.message;
          row.tone = 'bad';
          if (order.length) row.have = null;          // emptied, or half filled: what it holds is not known now
          log('err', `Panel ${p.id}: ${e.message}`);
        }
        row.total = 0;
        row.over = true;
        renderGo();
      });
      P.job = null;
      const secs = Math.round((performance.now() - started) / 1000);
      // The hub's list of names is from before: give it this one.
      if (!failed && order.length) sendNames();
      if (!failed) installTimed(secs, load);
      const what = countOf(order.length, tables.length);
      // The scenes that kept the old numbers, said once more now that it has happened.
      const slots = plan.scenes.map((sc) => sc.slot + 1);
      const scenesNow = failed || !slots.length ? '' :
        ` ${slots.length === 1 ? `Scene ${slots[0]} calls` : `Scenes ${numberRuns(slots)} call`} other patterns now: on the Stage, call ${slots.length === 1 ? 'it' : 'each'}, choose the patterns again and save.`;
      setPatStatus(failed ? `${panels.length - failed} done, ${failed} failed. A panel that failed may be empty now. ${failed === 1 ? 'It is' : 'They are'} still ticked: Install tries ${failed === 1 ? 'it' : 'them'} again.`
        : `Put ${what} on ${nOf(panels.length, 'panel')} (${secs} s).${scenesNow}`, failed ? 'bad' : '');
      const again = relay.again - againBefore;
      log(failed ? 'err' : '', `Install: ${panels.length - failed} done${failed ? `, ${failed} failed` : ''} (${secs} s${again ? `, ${nOf(again, 'request')} asked again` : ''})`);
    } catch (e) {
      for (const p of panels) { const row = panelRow(p.uid); if (row.text === 'Waiting …') row.text = ''; }
      setPatStatus(sending ? e.message : `${e.message}. Nothing was sent: no panel was emptied.`, 'bad');
    } finally {
      P.running = false;
      P.job = null;
      renderSet();
    }
  }

  // The hub learns a pattern's name when a panel shows it. After a new set
  // the numbers mean other patterns: tell the hub the modules' names now.
  function sendNames() {
    if (P.presets == null) return;
    if (S.mode === 'demo') return;          // the demo's panels are the simulator's, with its own names
    send({ c: 'names', clear: true, from: P.presets });
    for (let i = 0; i < P.set.length; i += 6) {
      send({ c: 'names', at: P.presets + i, n: P.set.slice(i, i + 6).map((e) => String(e.name).slice(0, 24)) });
    }
  }

  function setPage(page) {
    if (S.page === 'nodes' && page !== 'nodes') ngWatch(false);
    S.page = page;
    setPressed(['page-stage', 'page-patterns', 'page-shows', 'page-nodes', 'page-setup'], 'page-' + page);
    $('stage-page').hidden = page !== 'stage';
    $('pat-page').hidden = page !== 'patterns';
    $('show-page').hidden = page !== 'shows';
    $('node-page').hidden = page !== 'nodes';
    $('setup-page').hidden = page !== 'setup';
    if (page === 'nodes') { ngOpen(); ngMini(); return; }
    if (page === 'setup') { suOpen(); return; }
    if (page === 'shows') {
      if (!L.sel && L.shows.length) L.sel = L.shows[0].id;
      L.touched = false;
      renderLib();
      if (performance.now() - L.knownAt > 15000 || !L.known.length) loadKnownPatterns();
      return;
    }
    if (page === 'patterns') {
      renderSet();
      mapLimit(P.set.filter((e) => !e.pfm && e.state !== 'loading'), 4, fetchEntry);
      mapLimit(P.shows.filter((e) => !e.data && e.state !== 'loading'), 2, fetchShow);
      compareAll();
    } else {
      resize();
      S.cam.fitted = false;
    }
  }


  // ── Setup: new panels brought in, and the panels' firmware ─────────────
  // A panel that knows no Wi-Fi sits on a hotspot of its own. The hub goes
  // onto that hotspot, gives the panel the hub's network and comes back
  // (hub/src/main.cpp, "Setup"); if the panel runs some other firmware, the
  // ensemble's image is then sent to it through the hub, as files for a
  // panel are. Nothing here needs a second computer or a script.
  const SU = { nets: [], rows: new Map(), busy: false, image: null, waitJoin: null, stations: [], looking: false, recalled: false,
               net: null, waitNet: null, lanExtra: [] };
  const suRow = (key, ticked = true) => {
    if (!SU.rows.has(key)) SU.rows.set(key, { checked: ticked, text: '', tone: '', done: 0, total: 0 });
    return SU.rows.get(key);
  };
  const suTail = (ssid) => ssid.slice(-4).toLowerCase();        // the four digits a hotspot's name ends in are the panel's address's
  const suPanel = (tail) => [...S.panels.values()].find((p) => p.on && p.uid.toLowerCase().endsWith(tail));

  // The image, as the browser keeps it between visits.
  function suDb() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('pfe-setup', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function suKeep(image) {
    try { (await suDb()).transaction('files', 'readwrite').objectStore('files').put({ name: image.name, bytes: image.bytes }, 'firmware'); } catch (_) { /* then it is chosen again next time */ }
  }
  async function suRecall() {
    try {
      const db = await suDb();
      return await new Promise((res) => {
        const q = db.transaction('files').objectStore('files').get('firmware');
        q.onsuccess = () => res(q.result || null);
        q.onerror = () => res(null);
      });
    } catch (_) { return null; }
  }
  // Why a file may not go on a panel (tools/panels.py inspect_image has the same checks), or what it is.
  function suInspect(bytes, name) {
    if (bytes.length < 65536 || bytes[0] !== 0xE9 || bytes[0x20] !== 0x32 || bytes[0x21] !== 0x54 || bytes[0x22] !== 0xCD || bytes[0x23] !== 0xAB)
      throw new Error('Not an ESP32 app image. It has to be firmware.bin, not bootloader.bin or a .zip');
    if ((bytes[12] | (bytes[13] << 8)) !== 9) throw new Error('Not an image for the ESP32-S3');
    if (bytes.length > 3 * 1024 * 1024) throw new Error('Larger than a panel\'s app slot (3 MB)');
    const text = new TextDecoder('latin1').decode(bytes);
    if (!text.includes('/update/status')) throw new Error('This image has no /update: once on a panel it could not be replaced over Wi-Fi. Is it the hub\'s firmware?');
    const m = /ensemble v\d+\.\d+\.\d+/.exec(text);
    if (!m) throw new Error('Not the ensemble\'s panel image (it does not call itself "ensemble v…")');
    return { bytes, name, version: m[0], size: bytes.length };
  }
  async function suTake(file) {
    try {
      SU.image = suInspect(new Uint8Array(await file.arrayBuffer()), file.name);
      suKeep(SU.image);
      for (const p of patPanels()) suRow(p.uid).checked = p.var !== SU.image.version;
    } catch (e) {
      toast(e.message);
    }
    suRender();
  }

  function suSay(text, tone) {
    const el = $('su-status');
    el.textContent = text || '';
    el.style.color = tone === 'bad' ? 'var(--bad)' : tone === 'ok' ? 'var(--ok)' : '';
  }

  // The image onto one panel, through the hub. `target`: a panel's uid, or { ip } for one that is no panel of the ensemble yet.
  async function suFlash(target, row) {
    const bytes = SU.image.bytes;
    const boundary = '----pfe' + Math.random().toString(16).slice(2) + Date.now().toString(16);
    const enc = new TextEncoder();
    const head = enc.encode(`--${boundary}\r\nContent-Disposition: form-data; name="firmware"; filename="firmware.bin"\r\nContent-Type: application/octet-stream\r\n\r\n`);
    const tail = enc.encode(`\r\n--${boundary}--\r\n`);
    const body = new Uint8Array(head.length + bytes.length + tail.length);
    body.set(head, 0);
    body.set(bytes, head.length);
    body.set(tail, head.length + bytes.length);
    row.total = body.length;
    row.done = 0;
    let pct = -1;
    const res = await panelHttp(target, 'POST', '/update?size=' + bytes.length, {
      headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` }, body, timeout: 90000, retry: 0,
      progress: (sent) => {
        row.done = sent;
        const now = Math.floor(sent * 100 / body.length);
        if (now !== pct) { pct = now; row.text = `Sending firmware ${now}%`; suRender(); }
      } });
    row.total = 0;
    if (res.status === 403) throw new Error('The panel refuses updates. On the panel: hold K2 for NETWORK, turn K4 to UPDATE, then try again');
    if (res.status !== 200) throw new Error(`The panel refused the image: ${(res.json && res.json.error) || 'HTTP ' + res.status}`);
  }
  // After an image, or after it was sent to the hub's Wi-Fi: the panel with these four digits, there and (if asked) on this version.
  async function suAwait(tail, version, secs) {
    const until = performance.now() + secs * 1000;
    while (performance.now() < until) {
      await sleep(1500);
      const p = suPanel(tail);
      if (p && (!version || p.var === version)) return p;
    }
    return null;
  }
  async function suStation(tail) {         // its address on the hub's network, if it is there
    send({ c: 'setup', op: 'stations' });
    await sleep(1200);
    const s = SU.stations.find((x) => x.mac.toLowerCase().endsWith(tail));
    return s ? s.ip : null;
  }

  function suJoin(ssid, row) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => { SU.waitJoin = null; resolve({ step: 'failed', m: 'The hub does not answer' }); }, 45000);
      const words = { connecting: 'The hub is going onto its hotspot …', asking: 'Asking the panel what it is …', saving: 'Giving it the hub\'s Wi-Fi …' };
      SU.waitJoin = { ssid, resolve: (m) => { clearTimeout(timer); resolve(m); }, step: (s) => { row.text = words[s] || s; suRender(); } };
      send({ c: 'setup', op: 'join', ssid, pass: $('su-pass').value || 'patternflow' });
    });
  }

  // One new panel, from its hotspot to a panel of the ensemble.
  async function suBring(net) {
    const row = suRow(net.ssid), tail = suTail(net.ssid);
    row.tone = '';
    const said = await suJoin(net.ssid, row);
    if (said.step !== 'done') throw new Error(said.m || 'It did not work');
    if (S.mode === 'demo') return 'Done (the demo changes nothing)';
    row.text = 'Waiting for it on the hub\'s Wi-Fi …';
    suRender();
    const who = await suArrival(tail, new Set(), 75);
    if (!who) throw new Error('It was sent to the hub\'s Wi-Fi but has not shown up. Is the hub\'s Wi-Fi in its reach?');
    return suFirmware(who, row);
  }

  async function suBringAll() {
    if (SU.busy) return;
    const nets = SU.nets.filter((n) => suRow(n.ssid).checked);
    if (!nets.length) return;
    SU.busy = true;
    suSay('');
    let ok = 0;
    for (const net of nets) {
      const row = suRow(net.ssid);
      try {
        row.text = await suBring(net);
        row.tone = 'ok';
        row.checked = false;
        ok++;
      } catch (e) {
        row.text = e.message;
        row.tone = 'bad';
        log('err', `Setup, ${net.ssid}: ${e.message}`);
      }
      row.total = 0;
      suRender();
      await sleep(S.mode === 'demo' ? 200 : 2500);       // the ensemble finds the hub again before it leaves once more
    }
    SU.busy = false;
    suSay(`${ok} of ${nOf(nets.length, 'panel')} brought in` + (ok ? '. Place them on the Stage, and give them the set on Patterns' : ''), ok === nets.length ? 'ok' : 'bad');
    log(ok === nets.length ? '' : 'err', `Setup: ${ok} of ${nets.length} brought in`);
    suRender();
  }

  async function suUpdateAll() {
    if (SU.busy || !SU.image) return;
    const panels = patPanels().filter((p) => suRow(p.uid).checked);
    if (!panels.length) return;
    SU.busy = true;
    let ok = 0;
    for (const p of panels) {
      const row = suRow(p.uid);
      row.tone = '';
      try {
        await suFlash(p.uid, row);
        row.text = 'Restarting with the new firmware …';
        suRender();
        if (S.mode !== 'demo' && !(await suAwait(p.uid.slice(-4).toLowerCase(), SU.image.version, 120))) throw new Error('The image was sent, but the panel has not come back with it');
        row.text = S.mode === 'demo' ? 'Done (the demo changes nothing)' : 'Updated';
        row.tone = 'ok';
        row.checked = false;
        ok++;
      } catch (e) {
        row.text = e.message;
        row.tone = 'bad';
        log('err', `Setup, panel ${p.id}: ${e.message}`);
      }
      row.total = 0;
      suRender();
    }
    SU.busy = false;
    log(ok === panels.length ? '' : 'err', `Firmware: ${ok} of ${panels.length} updated`);
    suRender();
  }


  // ── Setup: panels on this computer's Wi-Fi ─────────────────────────────
  // A panel that knows another Wi-Fi it can reach (the room's) joins that
  // and starts no hotspot, so the hub never sees it. This computer does, if
  // it is on that Wi-Fi too: the page tells the panel the hub's network
  // itself. A panel's Wi-Fi settings answer no page but its own, so nothing
  // can be read back - the request is sent blind, and the rest (making the
  // hub's network the one the panel starts from, its firmware) is done
  // through the hub once the panel has arrived there.
  const SU_LAN_KEY = 'pfe-setup-lan';
  const suHost = (text) => {
    let h = String(text || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (/^[0-9a-f]{4}$/.test(h)) h = 'patternflow-' + h;
    if (/^patternflow-[0-9a-f]{4}$/.test(h)) h += '.local';
    return /^[a-z0-9.-]+$/.test(h) && h.length > 3 ? h : '';
  };
  const suHostTail = (host) => { const m = /^patternflow-([0-9a-f]{4})\.local$/.exec(host); return m ? m[1] : ''; };
  function suLanList() {
    const known = [...S.panels.values()].filter((p) => !p.on && !isScreen(p)).sort((a, b) => a.id - b.id)
      .map((p) => ({ host: `patternflow-${p.uid.slice(-4).toLowerCase()}.local`, label: `Panel ${p.id} (not here now)` }));
    const extra = SU.lanExtra.filter((h) => !known.some((k) => k.host === h)).map((h) => ({ host: h, label: 'Added here' }));
    return [...known, ...extra];
  }
  // The hub's own network, from the hub (over the cable only).
  function suNet() {
    if (SU.net) return Promise.resolve(SU.net);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { SU.waitNet = null; reject(new Error('The hub did not say what its Wi-Fi is. This needs the USB cable to the hub')); }, 5000);
      SU.waitNet = (m) => {
        clearTimeout(timer);
        SU.waitNet = null;
        if (!m.ssid) { reject(new Error('The hub says its Wi-Fi ' + (m.m || 'to nobody') + '. Connect with the USB cable')); return; }
        SU.net = { ssid: m.ssid, pass: m.pass || '' };
        resolve(SU.net);
      };
      send({ c: 'setup', op: 'net' });
    });
  }
  // Blind requests to a panel on this computer's network: whether it is there, and a form for it.
  async function suReach(host) {
    try { await fetch(`http://${host}/api/status`, { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(6000) }); return true; } catch (_) { return false; }
  }
  function suPost(host, path, fields) {
    return fetch(`http://${host}${path}`, { method: 'POST', mode: 'no-cors', cache: 'no-store', body: new URLSearchParams(fields), signal: AbortSignal.timeout(8000) });
  }
  // Who is on the hub's Wi-Fi now: the ensemble's panels and everything else, by the twelve digits of their addresses.
  async function suPresent() {
    send({ c: 'setup', op: 'stations' });
    await sleep(1200);
    return new Set([...[...S.panels.values()].filter((p) => p.on).map((p) => p.uid.toLowerCase()), ...SU.stations.map((x) => x.mac.toLowerCase())]);
  }
  // A panel that was sent to the hub's Wi-Fi: there as one of the ensemble's, or (after a while with no sign of that) as a device with an address.
  async function suArrival(tail, before, secs) {
    const until = performance.now() + secs * 1000;
    let station = null, since = 0;
    while (performance.now() < until) {
      await sleep(1500);
      const p = tail ? suPanel(tail) : [...S.panels.values()].find((q) => q.on && !before.has(q.uid.toLowerCase()));
      if (p) return { panel: p };
      send({ c: 'setup', op: 'stations' });
      await sleep(900);
      const s = SU.stations.find((x) => (tail ? x.mac.toLowerCase().endsWith(tail) : !before.has(x.mac.toLowerCase())));
      if (!s) continue;
      if (!station) { station = s; since = performance.now(); }
      if (performance.now() - since > 12000) return { ip: s.ip, mac: s.mac };       // here for a while and no panel of the ensemble: another firmware
    }
    return station ? { ip: station.ip, mac: station.mac } : null;
  }
  // On the hub's Wi-Fi: the ensemble's firmware if it runs another, and it is a panel of the ensemble.
  async function suFirmware(who, row) {
    const tail = (who.panel ? who.panel.uid : who.mac).slice(-4).toLowerCase();
    if (who.panel && (!SU.image || who.panel.var === SU.image.version)) return `Panel ${who.panel.id} · ${who.panel.var}`;
    if (!SU.image) throw new Error(`It is on the hub's Wi-Fi (${who.ip}) but runs another firmware. Choose firmware.bin on the right and try again`);
    row.text = who.panel ? `Panel ${who.panel.id}: updating ${who.panel.var} to ${SU.image.version}` : 'Sending the ensemble\'s firmware …';
    suRender();
    if (!who.panel) await sleep(1500);
    await suFlash(who.panel ? who.panel.uid : { ip: who.ip }, row);
    row.text = 'Restarting with the new firmware …';
    suRender();
    const p = await suAwait(tail, SU.image.version, 120);
    if (!p) throw new Error('The image was sent, but the panel has not come back with it');
    return `Panel ${p.id} · ${p.var}`;
  }

  async function suLanOne(item) {
    const row = suRow('lan:' + item.host);
    row.tone = '';
    row.text = 'Looking for it on this computer\'s Wi-Fi …';
    suRender();
    if (S.mode === 'demo') { await sleep(600); return 'Done (the demo changes nothing)'; }
    const net = await suNet();
    if (!(await suReach(item.host))) throw new Error(`Not found on this computer's Wi-Fi (${item.host}). Is it switched on, and is this computer on the same Wi-Fi?`);
    const before = await suPresent();
    row.text = 'Giving it the hub\'s Wi-Fi …';
    suRender();
    await suPost(item.host, '/api/wifi', { ssid: net.ssid, pass: net.pass });
    await sleep(700);
    await suPost(item.host, '/api/wifi', { ssid: net.ssid, pass: net.pass, connect: '1' }).catch(() => {});      // it leaves this Wi-Fi to do so: the answer may not come
    row.text = 'Waiting for it on the hub\'s Wi-Fi …';
    suRender();
    const who = await suArrival(suHostTail(item.host), before, 75);
    if (!who) throw new Error('It was told the hub\'s Wi-Fi but has not shown up there. Is the hub in its reach?');
    // The hub's network is to be the one it starts from, or the next restart takes it back to the room's Wi-Fi.
    const target = who.panel ? who.panel.uid : { ip: who.ip };
    const list = await panelHttp(target, 'GET', '/api/wifi', { timeout: 8000 });
    const names = ((list.json && list.json.networks) || []).map((n) => n && n.ssid);
    const at = names.indexOf(net.ssid);
    if (at < 0) throw new Error('It is on the hub\'s Wi-Fi, but the network is not in its list: after a restart it may go back');
    const boot = await panelHttp(target, 'POST', '/api/wifi/boot', {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new TextEncoder().encode('bootIdx=' + at), timeout: 8000, retry: 2 });
    if (boot.status !== 200) throw new Error('It is on the hub\'s Wi-Fi, but could not be told to start from it (HTTP ' + boot.status + ')');
    return suFirmware(who, row);
  }

  async function suLanAll() {
    if (SU.busy) return;
    const items = suLanList().filter((it) => suRow('lan:' + it.host).checked);
    if (!items.length) return;
    SU.busy = true;
    let ok = 0;
    for (const item of items) {
      const row = suRow('lan:' + item.host);
      try {
        row.text = await suLanOne(item);
        row.tone = 'ok';
        row.checked = false;
        ok++;
      } catch (e) {
        row.text = e.message;
        row.tone = 'bad';
        log('err', `Setup, ${item.host}: ${e.message}`);
      }
      row.total = 0;
      suRender();
    }
    SU.busy = false;
    log(ok === items.length ? '' : 'err', `Setup: ${ok} of ${items.length} sent to the hub from this computer's Wi-Fi`);
    suRender();
  }

  // The hub's lines about Setup.
  function suLine(m) {
    if (m.op === 'net') { if (SU.waitNet) SU.waitNet(m); return; }
    if (m.op === 'scan') {
      SU.looking = false;
      SU.nets = (m.nets || []).filter((n) => n && typeof n.ssid === 'string').sort((a, b) => b.rssi - a.rssi);
      // A panel that lost the hub for a while (the hub restarted) starts its hotspot too, and keeps it a
      // little after it is back: one that is here already is not a new panel.
      for (const n of SU.nets) {
        const here = suPanel(suTail(n.ssid)), row = suRow(n.ssid);
        if (here) { row.checked = false; row.text = `Already here: panel ${here.id}`; row.tone = 'ok'; }
        else if (row.tone === 'ok') { row.checked = true; row.text = ''; row.tone = ''; }
      }
      if (m.step === 'failed' || m.m) suSay(m.m || 'The scan failed', 'bad');
      else if (m.seen === 0) suSay('The hub heard no network at all. Look again', 'bad');
      else suSay(SU.nets.length ? '' : 'No new panels found. Look again if one was just switched on: its hotspot takes about half a minute to appear. A panel that already knows a Wi-Fi it can reach does not start one');
      suRender();
    } else if (m.op === 'stations') {
      SU.stations = m.list || [];
    } else if (m.op === 'join') {
      const w = SU.waitJoin;
      if (!w || w.ssid !== m.ssid) return;
      if (m.step === 'done' || m.step === 'failed') { SU.waitJoin = null; w.resolve(m); } else w.step(m.step);
    } else if (m.op === 'busy') {
      toast('The hub is busy: ' + (m.m || ''));
      SU.looking = false;
      if (SU.waitJoin) { const w = SU.waitJoin; SU.waitJoin = null; w.resolve({ step: 'failed', m: m.m }); }
      suRender();
    }
  }

  function suRender() {
    if (S.page !== 'setup') return;
    const fill = (ul, items, key, label) => {
      ul.textContent = '';
      for (const it of items) {
        const row = suRow(key(it), !String(key(it)).startsWith('lan:'));      // one on the room's Wi-Fi is ticked by whoever knows it is there
        const li = document.createElement('li');
        const lab = document.createElement('label');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = row.checked;
        box.disabled = SU.busy;
        box.addEventListener('change', () => { row.checked = box.checked; suRender(); });
        lab.append(box);
        lab.insertAdjacentHTML('beforeend', label(it));
        const state = document.createElement('span');
        state.className = 'state ' + (row.tone || '');
        state.textContent = row.text;
        li.append(lab, state);
        if (row.total) {
          const bar = document.createElement('progress');
          bar.max = row.total;
          bar.value = row.done;
          li.append(bar);
        }
        ul.append(li);
      }
    };
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    fill($('su-new'), SU.nets, (n) => n.ssid, (n) => `<b class="mono">${esc(n.ssid)}</b><span class="name">signal ${n.rssi}</span>`);
    $('su-new-none').hidden = SU.nets.length > 0;
    $('su-new-none').textContent = SU.looking ? 'Looking … (a few seconds)' : 'Nothing looked for yet.';
    const ticked = SU.nets.filter((n) => suRow(n.ssid).checked).length;
    $('su-go').disabled = SU.busy || !ticked || !S.connected;
    $('su-go').textContent = SU.busy ? 'Working …' : ticked ? `Bring ${nOf(ticked, 'panel')} in` : 'Bring them in';
    $('su-scan').disabled = SU.busy || SU.looking || !S.connected;

    const lan = suLanList();
    fill($('su-lan'), lan, (it) => 'lan:' + it.host, (it) => `<b class="mono">${esc(it.host.replace(/\.local$/, ''))}</b><span class="name">${esc(it.label)}</span>`);
    const sending = lan.filter((it) => suRow('lan:' + it.host).checked).length;
    $('su-lan-go').disabled = SU.busy || !sending || !S.connected;
    $('su-lan-go').textContent = sending ? `Send ${nOf(sending, 'panel')} to the hub` : 'Send them to the hub';

    const panels = patPanels();
    for (const p of panels) {
      const row = suRow(p.uid);
      if (!row.text || row.tone === '') { if (!row.total && !SU.busy) row.text = p.var || 'firmware not known yet'; }
      if (!SU.image) row.checked = false;
    }
    fill($('su-panels'), panels, (p) => p.uid, (p) => `<b>${p.id}</b><span class="name">${esc(p.n || 'Panel ' + p.id)}</span>`);
    $('su-panels-none').hidden = panels.length > 0;
    $('su-file-info').textContent = SU.image ? `${SU.image.version} · ${(SU.image.size / 1024).toFixed(0)} KB · ${SU.image.name}` : 'None chosen';
    const due = panels.filter((p) => suRow(p.uid).checked).length;
    $('su-update').disabled = SU.busy || !SU.image || !due || !S.connected;
    $('su-update').textContent = !SU.image ? 'Choose firmware.bin first' : due ? `Put ${SU.image.version} on ${nOf(due, 'panel')}` : 'Update the ticked panels';
    wfRender();
  }

  async function suOpen() {
    if (!SU.recalled) {
      SU.recalled = true;
      const kept = await suRecall();
      if (kept && kept.bytes) {
        try { SU.image = suInspect(new Uint8Array(kept.bytes), kept.name || 'firmware.bin'); } catch (_) { /* what was kept is no image any more */ }
        if (SU.image) for (const p of patPanels()) suRow(p.uid).checked = p.var !== SU.image.version;
      }
    }
    suRender();
  }

  // ── Setup: which Wi-Fi the hub and the panels are on ───────────────────
  // The hub's own hotspot, or the room's Wi-Fi. The hub decides by itself
  // when to give the room's up (core/pfe_air.h). A panel goes after it to any
  // network it knows, so the panels are given the room's first, stored and
  // not joined, and then the hub is sent there. The network a panel starts
  // from stays the hub's hotspot: that is where it looks for the hub when the
  // room's Wi-Fi has gone.
  const WF = { net: null, list: [], looking: false, busy: false, moving: false, stop: false, typed: false, good: null, rows: new Map(), without: [], wait: null, said: '', of: '' };
  const wfRow = (uid) => { if (!WF.rows.has(uid)) WF.rows.set(uid, { text: '', tone: '' }); return WF.rows.get(uid); };
  const wfHere = (uid) => [...S.panels.values()].find((p) => p.uid === uid && p.on);
  const wfIds = (uids) => {
    const ids = uids.map((uid) => ([...S.panels.values()].find((p) => p.uid === uid) || { id: '?' }).id);
    return ids.length === 1 ? `Panel ${ids[0]}` : `Panels ${ids.slice(0, -1).join(', ')} and ${ids[ids.length - 1]}`;
  };
  // Where a hub is, as one word to compare. A sentence in the box is about the place the hub was at when it was said.
  const wfPlace = (n) => (!n ? '' : n.at === 'room' ? `room ${n.room}` : n.at);
  function wfSay(text, tone) {
    const el = $('wf-status');
    WF.said = text ? wfPlace(WF.net) : '';
    el.textContent = text || '';
    el.style.color = tone === 'bad' ? 'var(--bad)' : tone === 'ok' ? 'var(--ok)' : '';
  }

  // What a panel knows, by name: a panel gives no password back.
  async function wfKnows(uid) {
    const r = await panelHttp(uid, 'GET', '/api/wifi', { timeout: 8000 });
    if (r.status !== 200 || !r.json) throw new Error(`It did not say which Wi-Fi it knows (HTTP ${r.status})`);
    return { names: (r.json.networks || []).map((n) => n && n.ssid), boot: r.json.bootIdx };
  }
  const wfForm = (fields) => ({ headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new TextEncoder().encode(new URLSearchParams(fields).toString()), timeout: 8000, retry: 2 });
  // The room's Wi-Fi into one panel. -> whether it is new to it. One that
  // knows it already keeps the password it has, until the hub has been on
  // that Wi-Fi with this one: a slip of the finger is not to cost a panel a
  // password that was right.
  async function wfGive(uid, name, pass, proven) {
    let has = await wfKnows(uid);
    const fresh = !has.names.includes(name);
    if (fresh && pass == null) throw new Error('It does not know this Wi-Fi yet. Type the password once more');
    if (fresh || proven) {
      const r = await panelHttp(uid, 'POST', '/api/wifi', wfForm({ ssid: name, pass }));
      if (r.status !== 200) throw new Error(`It did not take the Wi-Fi: ${(r.json && r.json.error) || 'HTTP ' + r.status}`);
      has = await wfKnows(uid);
    }
    const own = has.names.indexOf(WF.net.own);
    if (own < 0 || !has.names.includes(name)) throw new Error('Its list of Wi-Fi is not what it should be. Look at it on the panel\'s own page');
    if (has.boot !== own) {
      const r = await panelHttp(uid, 'POST', '/api/wifi/boot', wfForm({ bootIdx: own }));
      if (r.status !== 200) throw new Error(`It could not be told to start from the hub's hotspot (HTTP ${r.status})`);
    }
    return fresh;
  }
  // Off those panels again: the hub did not get onto that Wi-Fi.
  async function wfTakeBack(uids, name) {
    await mapLimit(uids, 2, async (uid) => {
      const until = performance.now() + 40000;
      while (!wfHere(uid) && performance.now() < until && S.connected) await sleep(500);
      try {
        await panelHttp(uid, 'DELETE', '/api/wifi?ssid=' + encodeURIComponent(name), { timeout: 8000 });
        wfRow(uid).text = '';
      } catch (_) {
        wfRow(uid).text = `Still has ${name} in its list`;
      }
      wfRender();
    });
  }

  // Tells the hub to go somewhere. -> what it says once it is there, or has given up.
  function wfMove(line, want, secs) {
    return new Promise((resolve) => {
      let begun = false;
      const done = (m) => { clearTimeout(timer); WF.wait = null; resolve(m); };
      const timer = setTimeout(() => done({ at: '', m: 'the hub does not answer' }), secs * 1000);
      WF.wait = (m) => {
        if (m.at === want && !m.try) done(m);
        else if (m.try) begun = true;
        else if (m.at === '' || (begun && m.at !== 'none')) done(m);
      };
      send(line);
    });
  }
  // The panels, after the hub has moved. -> the ones that have not come along.
  async function wfFollow(uids, at, secs) {
    for (const uid of uids) Object.assign(wfRow(uid), { text: 'On its way …', tone: '' });
    wfRender();
    await sleep(S.mode === 'demo' ? 400 : 4000);          // for three seconds the hub still counts one as here that is not
    const until = performance.now() + secs * 1000;
    let left = uids;
    while (performance.now() < until && S.connected && WF.net && WF.net.at === at) {
      left = uids.filter((uid) => !wfHere(uid));
      for (const uid of uids) Object.assign(wfRow(uid), left.includes(uid) ? { text: 'On its way …', tone: '' } : { text: 'Here', tone: 'ok' });
      wfRender();
      if (!left.length) break;
      await sleep(500);
    }
    for (const uid of left) Object.assign(wfRow(uid), { text: 'Has not come along', tone: 'bad' });
    return left;
  }

  async function wfGo(anyway) {
    const net = WF.net;
    if (WF.busy || !net || !S.connected) return;
    const typed = $('wf-name').value, name = WF.list.some((n) => n.ssid === typed) ? typed : typed.trim();
    const heard = WF.list.find((n) => n.ssid === name), good = WF.good && WF.good.name === name ? WF.good.pass : null;
    let pass = $('wf-pass').value;
    if (!pass) pass = good != null ? good : name === net.kept ? null : '';
    let why = '';
    if (!name) why = 'Which Wi-Fi? Press Look around, or type its name';
    else if (name === net.own) why = 'That is the hub\'s own hotspot';
    else if (new TextEncoder().encode(name).length > 32) why = 'That is longer than the name of a Wi-Fi can be';
    else if (heard && heard.lock === 2) why = `${name} asks for a user name as well. The hub and the panels cannot join such a Wi-Fi`;
    else if (pass ? pass.length < 8 || pass.length > 63 : pass != null && heard && heard.lock) why = 'The password has 8 to 63 characters';
    if (why) { wfSay(why, 'bad'); $(name ? 'wf-pass' : 'wf-name').focus(); return; }

    const panels = patPanels().map((p) => p.uid).filter((uid) => !anyway || !WF.without.includes(uid));
    const fresh = [], failed = [];
    WF.busy = true;
    WF.stop = false;
    WF.rows.clear();
    try {
      wfSay(panels.length ? `Giving ${name} to ${nOf(panels.length, 'panel')} …` : '');
      wfRender();
      await mapLimit(panels, 3, async (uid) => {
        const row = wfRow(uid);
        row.text = 'Giving it the Wi-Fi …';
        wfRender();
        try {
          if (await wfGive(uid, name, pass, good != null && good === pass)) fresh.push(uid);
          Object.assign(row, { text: 'Knows it', tone: 'ok' });
        } catch (e) {
          failed.push(uid);
          Object.assign(row, { text: e.message, tone: 'bad' });
          log('err', `Wi-Fi, ${wfIds([uid])}: ${e.message}`);
        }
        wfRender();
      });
      WF.without = failed;
      if (failed.length) { wfSay(`${wfIds(failed)} did not take it, so nothing has moved. Try again, or move without`, 'bad'); return; }

      WF.moving = true;
      wfSay(`The hub is getting onto ${name} …`);
      wfRender();
      let said = await wfMove({ c: 'net', op: 'room', ssid: name, ...(pass == null ? {} : { pass }) }, 'room', 45);
      let left = [];
      if (said.at === 'room') {
        if (pass != null) WF.good = { name, pass };
        $('wf-pass').value = '';
        wfSay(`The hub is on ${name}. The panels are on their way …`);
        left = await wfFollow(panels, 'room', 100);
        if (WF.net && WF.net.at !== 'room') said = WF.net;
      }
      if (said.at === 'room') {
        if (left.length) wfSay(`${wfIds(left)} did not come along to ${name}. Go back to the hub's hotspot and move once more: then every panel gets this password afresh`, 'bad');
        else wfSay(`Everything is on ${name}.` + (panels.length ? ' The address beside a panel opens its page, for anyone on that Wi-Fi' : ''), 'ok');
        log(left.length ? 'err' : '', `Wi-Fi: the hub and ${panels.length - left.length} of ${nOf(panels.length, 'panel')} are on ${name}`);
        return;
      }
      wfSay(WF.stop ? 'Back on the hub\'s hotspot' : `${name}: ${said.m || 'the hub did not get onto it'}. The hub stays on its own hotspot`, WF.stop ? '' : 'bad');
      await wfFollow(panels, 'own', 60);
      await wfTakeBack(fresh, name);
    } finally {
      WF.busy = WF.moving = false;
      wfRender();
    }
  }

  async function wfOwn() {
    if (!WF.net || !S.connected) return;
    if (WF.busy) {                       // on the way to the room's: turn round, and wfGo sees to the rest
      if (WF.moving) { WF.stop = true; send({ c: 'net', op: 'own' }); }
      return;
    }
    const panels = WF.net.at === 'room' ? patPanels().map((p) => p.uid) : [];
    WF.busy = true;
    WF.rows.clear();
    try {
      wfSay('The hub opens its hotspot …');
      wfRender();
      const said = await wfMove({ c: 'net', op: 'own' }, 'own', 20);
      if (said.at !== 'own') { wfSay(said.m || 'The hub did not open its hotspot', 'bad'); return; }
      const left = await wfFollow(panels, 'own', 90);
      if (left.length) wfSay(`${wfIds(left)} did not come back to the hub's hotspot. Switch it off and on`, 'bad');
      else wfSay('Everything is on the hub\'s own hotspot', 'ok');
    } finally {
      WF.busy = false;
      wfRender();
    }
  }

  // A hub said hello. Where it is comes in a line of its own, from a hub that can move. What was
  // heard and typed for another hub, the demo's say, is of no use to this one.
  function wfHello() {
    WF.net = null;
    if (WF.of === S.mode) return;
    WF.of = S.mode;
    WF.list = [];
    WF.typed = false;
    $('wf-name').value = $('wf-pass').value = '';
  }
  // The hub's lines about it.
  function wfLine(m) {
    if (m.op === 'scan') {
      WF.looking = false;
      WF.list = (m.list || []).filter((n) => n && n.ssid);
      if (m.m) wfSay(m.m, 'bad');
      else wfSay(WF.list.length ? '' : 'No Wi-Fi heard. The hub and the panels hear 2.4 GHz only', 'bad');
      wfRender();
      return;
    }
    const before = WF.net;
    WF.net = m;
    if (before && before.at === 'room' && m.at !== 'room' && m.m && !WF.busy) {       // by itself, perhaps in the middle of a show
      const what = `The hub is back on its own hotspot. ${m.not}: ${m.m}`;
      WF.rows.clear();
      wfSay(what, 'bad');
      toast(what);
    } else if (!WF.busy && WF.said && WF.said !== wfPlace(m)) {       // it moved without this page (a restart, another hub), so what the box says is over
      WF.rows.clear();
      wfSay('');
    }
    if (!before && !WF.busy && m.at === 'own' && m.m) wfSay(`${m.not}: ${m.m}`, 'bad');      // what happened while no console was looking
    if (WF.wait) WF.wait(m);
    wfRender();
  }
  function wfErr(why) {
    WF.looking = false;
    wfSay(why, 'bad');
    if (WF.wait) WF.wait({ at: '', m: why });
    wfRender();
  }

  function wfRender() {
    const n = WF.net;
    $('wf-group').hidden = !n;           // a hub from before it could move says nothing of this
    if (!n || S.page !== 'setup') return;
    const room = n.at === 'room', cable = S.mode !== 'wifi', name = $('wf-name');
    $('wf-at').textContent = n.try ? `Getting onto ${n.room} …` : room ? `On ${n.room}, as ${n.ip}` : n.at === 'own' ? `On the hub's hotspot, ${n.own}` : 'Its hotspot opens in a moment';
    if (!WF.typed && !name.value && n.kept) name.value = n.kept;
    const same = name.value.trim() === n.kept && n.kept !== '';
    $('wf-pass').placeholder = same ? 'The hub has it' : '';
    name.disabled = $('wf-pass').disabled = WF.busy || !cable;
    $('wf-scan').disabled = WF.busy || WF.looking || !S.connected;
    $('wf-scan').textContent = WF.looking ? 'Looking …' : 'Look around';
    $('wf-go').disabled = WF.busy || !S.connected || !cable || !name.value.trim() || (room && same && !$('wf-pass').value);
    $('wf-go').textContent = WF.busy ? 'Moving …' : 'Move to the room\'s Wi-Fi';
    const skip = !WF.busy && WF.without.length > 0;
    $('wf-skip').hidden = !skip;
    if (skip) $('wf-skip').textContent = `Move without ${wfIds(WF.without).toLowerCase()}`;
    $('wf-own').hidden = !(room || n.try || n.start === 'room');
    $('wf-own').disabled = !S.connected || !cable || (WF.busy && !WF.moving);
    $('wf-own').textContent = room || n.try ? 'Back to the hub\'s hotspot' : 'Stay on the hub\'s hotspot';
    $('wf-next').hidden = cable && !(n.at === 'own' && n.start === 'room' && !n.try);
    $('wf-next').textContent = !cable ? 'Moving is for a console on the USB cable: this one would cut itself off.' : `When the hub starts next, it looks for ${n.kept} again.`;

    const nets = $('wf-nets');
    nets.textContent = '';
    nets.hidden = !WF.list.length;
    for (const w of WF.list) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn small toggle';
      b.textContent = `${w.ssid}  ${w.rssi}`;
      b.setAttribute('aria-pressed', String(w.ssid === name.value));
      b.disabled = WF.busy || !cable || w.lock === 2;
      b.title = w.lock === 2 ? 'Asks for a user name as well: not for the hub and the panels' : w.lock ? 'With a password' : 'Open, no password';
      b.addEventListener('click', () => {
        WF.typed = true;
        name.value = w.ssid;
        $('wf-pass').value = '';
        wfSay('');
        wfRender();
        if (w.lock) $('wf-pass').focus();
      });
      nets.append(b);
    }

    const ul = $('wf-panels');
    ul.textContent = '';
    for (const p of [...S.panels.values()].filter((q) => !isScreen(q)).sort((a, b) => a.id - b.id)) {
      const row = WF.rows.get(p.uid), at = room && p.on && p.ip;
      if (!at && !(row && row.text)) continue;
      const li = document.createElement('li'), lab = document.createElement('label'), num = document.createElement('b'), called = document.createElement('span');
      num.textContent = p.id;
      called.className = 'name';
      called.textContent = p.n || 'Panel ' + p.id;
      lab.append(num, called);
      const state = document.createElement(at ? 'a' : 'span');
      state.className = 'state ' + (at ? 'mono' : row.tone);
      state.textContent = at ? p.ip : row.text;
      if (at) { state.href = `http://${p.ip}/patterns`; state.target = '_blank'; state.rel = 'noopener noreferrer'; }
      li.append(lab, state);
      ul.append(li);
    }
  }

  function wireWifi() {
    $('wf-form').addEventListener('submit', (ev) => { ev.preventDefault(); wfGo(false); });
    $('wf-skip').addEventListener('click', () => wfGo(true));
    $('wf-own').addEventListener('click', wfOwn);
    $('wf-scan').addEventListener('click', () => {
      WF.looking = true;
      wfSay('');
      wfRender();
      send({ c: 'net', op: 'scan' });
      setTimeout(() => { if (WF.looking) wfErr('The hub did not answer'); }, 16000);
    });
    $('wf-name').addEventListener('input', () => { WF.typed = true; WF.without = []; wfRender(); });
    $('wf-pass').addEventListener('input', wfRender);
    $('wf-show').addEventListener('change', () => { $('wf-pass').type = $('wf-show').checked ? 'text' : 'password'; });
  }

  // The demo's hub goes wherever it is told.
  const fakeWifi = { at: 'own', own: 'PatternflowEnsemble', room: '', ip: '192.168.66.1', kept: '', start: 'own' };
  function fakeNet(text) {
    const say = (ms, more) => setTimeout(() => { if (S.mode === 'demo') { Object.assign(fakeWifi, more); onLine(JSON.stringify({ t: 'net', ...fakeWifi })); } }, ms);
    if (!text.startsWith('{"c":"net"')) return false;
    let m;
    try { m = JSON.parse(text); } catch (_) { return true; }
    if (m.op === 'scan') {
      setTimeout(() => onLine(JSON.stringify({ t: 'net', op: 'scan', seen: 3, list: [{ ssid: 'Workshop', rssi: -48, lock: 1 }, { ssid: 'Guests', rssi: -61, lock: 0 }, { ssid: 'eduroam', rssi: -70, lock: 2 }] })), 900);
    } else if (m.op === 'room') {
      const name = m.ssid || fakeWifi.kept;
      setTimeout(() => onLine(JSON.stringify({ t: 'net', ...fakeWifi, room: name, try: 1 })), 40);
      say(1500, { at: 'room', room: name, ip: '10.0.0.20', kept: name, start: 'room' });
    } else if (m.op === 'own') say(300, { at: 'own', room: fakeWifi.kept, ip: '192.168.66.1', start: 'own' });
    else say(40);
    return true;
  }

  // The demo has no radio: two hotspots that are not there, and a hub that says it went.
  function fakeSetup(text) {
    if (fakeNet(text)) return true;
    if (!text.startsWith('{"c":"setup"')) return false;
    let m;
    try { m = JSON.parse(text); } catch (_) { return true; }
    const later = (ms, obj) => setTimeout(() => onLine(JSON.stringify(obj)), ms);
    if (m.op === 'scan') later(900, { t: 'setup', op: 'scan', nets: [{ ssid: 'patternflow-a1b2', rssi: -48, ch: 11 }, { ssid: 'patternflow-c3d4', rssi: -63, ch: 1 }] });
    else if (m.op === 'stations') later(100, { t: 'setup', op: 'stations', list: [] });
    else if (m.op === 'net') later(50, { t: 'setup', op: 'net', ssid: 'PatternflowEnsemble', pass: '' });
    else if (m.op === 'join') {
      later(100, { t: 'setup', op: 'join', ssid: m.ssid, step: 'connecting' });
      later(700, { t: 'setup', op: 'join', ssid: m.ssid, step: 'asking' });
      later(1100, { t: 'setup', op: 'join', ssid: m.ssid, step: 'saving' });
      later(1600, { t: 'setup', op: 'join', ssid: m.ssid, step: 'done', host: m.ssid, variant: 'ensemble', ver: 'v0.2.0', fw: '3.12.0' });
    }
    return true;
  }

  function wireSetup() {
    wireWifi();
    $('page-setup').addEventListener('click', () => setPage('setup'));
    $('su-scan').addEventListener('click', () => {
      $('su-scan').classList.remove('due');
      if (SU.busy || SU.looking) return;
      SU.looking = true;
      SU.nets = [];
      suSay('');
      suRender();
      send({ c: 'setup', op: 'scan' });
      setTimeout(() => { if (SU.looking) { SU.looking = false; suSay('The hub did not answer. Is its firmware new enough for Setup?', 'bad'); suRender(); } }, 16000);
    });
    $('su-go').addEventListener('click', suBringAll);
    try { SU.lanExtra = (JSON.parse(localStorage.getItem(SU_LAN_KEY) || '[]') || []).map(suHost).filter(Boolean); } catch (_) { SU.lanExtra = []; }
    $('su-lan-add').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const host = suHost($('su-lan-name').value);
      if (!host) { toast('A panel\'s name (patternflow-1a2b, or just the four digits) or its address'); return; }
      if (!SU.lanExtra.includes(host)) SU.lanExtra.push(host);
      try { localStorage.setItem(SU_LAN_KEY, JSON.stringify(SU.lanExtra)); } catch (_) { /* no storage here */ }
      suRow('lan:' + host, true).checked = true;
      $('su-lan-name').value = '';
      suRender();
    });
    $('su-lan-go').addEventListener('click', suLanAll);
    $('su-update').addEventListener('click', suUpdateAll);
    $('su-file-pick').addEventListener('click', () => $('su-file').click());
    $('su-file').addEventListener('change', (ev) => { if (ev.target.files[0]) suTake(ev.target.files[0]); ev.target.value = ''; });
  }

  function wirePatterns() {
    loadSet();
    $('page-stage').addEventListener('click', () => setPage('stage'));
    $('page-patterns').addEventListener('click', () => setPage('patterns'));
    $('pat-open').href = COMMUNITY_PAGE;
    $('pat-add').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const text = $('pat-link').value.trim();
      if (!text) { $('pat-link').focus(); return; }
      addText(text);                   // the box keeps it until it has come
    });
    $('pat-link').addEventListener('input', () => $('pat-link').setAttribute('aria-invalid', 'false'));
    $('pat-file-pick').addEventListener('click', () => $('pat-file').click());
    $('pat-file').addEventListener('change', (ev) => { if (ev.target.files.length) addFiles(ev.target.files); ev.target.value = ''; });
    $('pat-undo').addEventListener('click', () => {
      if (!P.undo || P.running) return;
      P.set = P.undo.set;
      P.shows = P.undo.shows;
      saveSet();
      renderSet();
      compareAll();
      patSay('Brought back.', 'ok');
    });
    // A link pasted anywhere on the page, not only in the box.
    document.addEventListener('paste', (ev) => {
      if (S.page !== 'patterns' || P.running || P.adding) return;
      const el = document.activeElement;
      if (el && el !== $('pat-link') && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      const text = (ev.clipboardData && ev.clipboardData.getData('text')) || '';
      if (!linksIn(text).length) return;
      ev.preventDefault();
      addText(text);
    });
    // A pattern dragged over from the community's page, or files from a folder.
    const page = $('pat-page');
    page.addEventListener('dragover', (ev) => {
      if (dragFrom >= 0) return;
      ev.preventDefault();
      page.classList.add('over');
    });
    page.addEventListener('dragleave', (ev) => { if (ev.target === page) page.classList.remove('over'); });
    page.addEventListener('drop', (ev) => {
      page.classList.remove('over');
      if (dragFrom >= 0) return;
      ev.preventDefault();
      if (P.running) return;
      const dt = ev.dataTransfer;
      if (dt.files && dt.files.length) { addFiles(dt.files); return; }
      const text = dt.getData('text/uri-list') || dt.getData('text/plain') || '';
      if (text) addText(text);
    });
    // The order: drag a row.
    const list = $('pat-list');
    list.addEventListener('dragstart', (ev) => {
      const li = ev.target.closest('li');
      if (!li || P.running) { ev.preventDefault(); return; }
      dragFrom = +li.dataset.i;
      ev.dataTransfer.effectAllowed = 'move';
      ev.dataTransfer.setData('text/plain', '');
    });
    list.addEventListener('dragover', (ev) => {
      if (dragFrom < 0) return;
      ev.preventDefault();
      const li = ev.target.closest('li');
      for (const x of list.children) x.classList.toggle('under', x === li);
    });
    list.addEventListener('drop', (ev) => {
      if (dragFrom < 0) return;
      ev.preventDefault();
      ev.stopPropagation();
      const li = ev.target.closest('li');
      const to = li ? +li.dataset.i : P.set.length - 1;
      const [moved] = P.set.splice(dragFrom, 1);
      P.set.splice(to, 0, moved);
      dragFrom = -1;
      if (P.undo) patSay('');
      saveSet();
      renderSet();
      compareAll();
    });
    list.addEventListener('dragend', () => { dragFrom = -1; for (const x of list.children) x.classList.remove('under'); });

    $('pat-clear').addEventListener('click', () => {
      if (P.running) return;
      patKeep();
      P.set = [];
      P.shows = [];
      saveSet();
      renderSet();
      compareAll();
      patSay('The set is empty.', '', true);
    });
    $('pat-check-all').addEventListener('click', () => {
      const rows = patPanels().map((p) => panelRow(p.uid));
      const on = !rows.every((r) => r.checked);
      for (const r of rows) { r.checked = on; r.touched = true; }
      renderGo();
    });
    // Install empties panels and takes minutes: one press says what it will do, the second does it.
    $('pat-install').addEventListener('click', () => {
      P.ask = planKey(patPanels().filter((p) => panelRow(p.uid).checked));
      renderGo();
      if (P.ask) $('pat-yes').focus();
    });
    $('pat-yes').addEventListener('click', () => { P.ask = ''; installAll(); });
    $('pat-no').addEventListener('click', () => { P.ask = ''; renderGo(); $('pat-install').focus(); });
    $('pat-confirm').addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); $('pat-no').click(); } });
  }

  // ── Shows: a panel playing on its own ──────────────────────────────────
  // A show is a .pfs table kept on a panel (the Performance edition's
  // player, in the ensemble's image from v0.2.0): a timeline of patterns
  // and knob values that the panel plays, and loops, by itself. While it
  // does, the panel stands outside the ensemble - the hub's report says so
  // (flag 16) - and it is the ensemble's again when the show stops.
  const RF_SOLO = 16;
  const isSolo = (p) => !!(p && p.on && (p.fl & RF_SOLO));
  const shows = new Map();        // uid -> { loading, none, error, data }

  // The head of a .pfs table: its title and how long it runs. null: not one.
  function pfsInfo(bytes) {
    if (!bytes || bytes.length < 76 || String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== 'PFST') return null;
    const version = bytes[4];
    if (version !== 1 && version !== 2) return null;
    const u16 = (at) => bytes[at] | (bytes[at + 1] << 8);
    let end = 12;
    while (end < 44 && bytes[end]) end++;
    return { version, loop: !!(bytes[5] & 1), seconds: version === 2 ? u16(6) / 10 : u16(6), cues: u16(8),
             title: new TextDecoder().decode(bytes.subarray(12, end)) };
  }
  const showSlug = (name) => name.replace(/\.pfs$/i, '').toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 39) || 'show';

  async function loadShows(uid) {
    const st = shows.get(uid) || {};
    if (st.loading) return;
    st.loading = true;
    shows.set(uid, st);
    try {
      const res = await panelHttp(uid, 'GET', '/api/shows', { timeout: 8000 });
      st.none = res.status === 404;                 // an image without the player
      st.error = res.status === 200 || st.none ? '' : `HTTP ${res.status}`;
      st.data = res.status === 200 && res.json ? res.json : null;
    } catch (e) {
      st.error = e.message;
      st.data = null;
    }
    st.loading = false;
    st.at = performance.now();
    renderShow();
  }

  function renderShow() {
    const p = S.sel != null ? S.panels.get(S.sel) : null;
    const box = $('insp-show');
    box.hidden = !p || !p.on || isScreen(p);
    if (box.hidden) return;
    const st = shows.get(p.uid);
    if (!st) { loadShows(p.uid); }
    const data = st && st.data;
    const list = (data && data.shows) || [];
    const sel = $('p-show');
    const key = p.uid + '|' + list.map((s) => s.slug).join('|');
    if (sel.dataset.key !== key && !busy(sel)) {
      sel.dataset.key = key;
      sel.textContent = '';
      for (const s of list) {
        const o = document.createElement('option');
        o.value = s.slug;
        o.textContent = `${s.title || s.slug} · ${s.length} s`;
        sel.append(o);
      }
      if (data && data.slug && list.some((s) => s.slug === data.slug)) sel.value = data.slug;
    }
    const playing = !!(data && data.playing) || isSolo(p);
    const can = S.connected && list.length > 0;
    sel.disabled = !can;
    $('p-show-play').disabled = !can;
    $('p-show-stop').disabled = !S.connected || !data;
    $('p-show-play').setAttribute('aria-pressed', String(playing));
    $('p-show-delete').disabled = !can || REC.on || REC.busy;
    const rec = $('p-show-rec');
    rec.disabled = !S.connected || REC.busy || (!REC.on && (!st || !!st.none || !st.data));
    rec.setAttribute('aria-pressed', String(REC.on));
    rec.textContent = REC.busy ? (REC.on ? 'Getting ready …' : 'Sending to the panels …')
      : REC.on ? `■ Stop · ${((performance.now() - REC.startedAt) / 1000).toFixed(1)} s · ${nOf(REC.panels.size, 'panel')}` : '● Record';
    if (data && !busy($('p-show-loop')) && playing) $('p-show-loop').checked = !!data.loop;
    const note = $('p-show-state');
    note.style.color = '';
    if (!st || (st.loading && !data && !st.none)) note.textContent = 'Checking …';
    else if (st.none) note.textContent = 'This panel\'s firmware has no show player (it comes with ensemble v0.2.0).';
    else if (st.error) { note.textContent = st.error; note.style.color = 'var(--bad)'; }
    else if (playing && data) {
      const missing = (data.missing || []).length ? ` · ${nOf(data.missing.length, 'pattern')} missing` : '';
      note.textContent = `Playing · ${data.title || data.slug} · ${data.t}/${data.length} s${data.loop ? ' · loop' : ''}${missing}`;
    } else if (!list.length) note.textContent = 'No shows on this panel. Record one here, or put one on from Patterns or Shows.';
    else note.textContent = '';
  }

  // One order to every chosen panel's player. The answer is the player's state.
  async function showControl(fields, these) {
    const panels = (these || pickedPanels()).filter((p) => p.on && !isScreen(p));      // a show is a file on a panel: a screen keeps none
    const body = new TextEncoder().encode(new URLSearchParams(fields).toString());
    await mapLimit(panels, RELAY_SLOTS, async (p) => {
      try {
        const res = await panelHttp(p.uid, 'POST', '/api/shows/control', {
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body, timeout: 10000 });
        const st = shows.get(p.uid) || {};
        shows.set(p.uid, st);
        if (res.status === 200 && res.json) {
          st.data = { ...(st.data || {}), ...res.json };
          st.error = '';
        } else {
          const why = (res.json && res.json.error) || (res.status === 404 ? 'This firmware has no show player' : `HTTP ${res.status}`);
          toast(`Panel ${p.id}: ${why}`);
          log('err', `Panel ${p.id}, show: ${why}`);
        }
      } catch (e) {
        toast(`Panel ${p.id}: ${e.message}`);
      }
    });
    renderShow();
  }

  // ── Recording: what the chosen panels do, looped on them at once ───────
  // While it records, every report of a chosen panel is a sample: its four
  // knob positions (console/pfs.js). At the end each panel gets its own
  // table - what that panel itself did, so a wave is recorded as the wave
  // it was - and plays it in a loop.
  //
  // The pattern a panel is on, and its changes, go into the table only when
  // "With patterns" is ticked. Without it a recording is knob moves and
  // nothing else, to be put on any panel showing any pattern - which is what
  // recordings are for at this stage (2026-11-21). One made with patterns
  // can still be played without them: the Shows page's "Leave the pattern
  // alone".
  const REC = { on: false, startedAt: 0, panels: new Map(), timer: 0, busy: false, patterns: false };
  const REC_KEEP = 4;             // recordings a panel keeps; older ones are deleted when a new one arrives

  function recSample(m) {
    const r = REC.panels.get(m.uid);
    if (!REC.on || !r || !Array.isArray(m.k)) return;
    r.rec.sample((performance.now() - REC.startedAt) / 100, m.k, REC.patterns ? (r.names[m.pat] || '') : '');
  }

  // What a panel calls each of its patterns, for a player to find it by: a
  // module's slug, a built-in pattern's name.
  async function patternKeys(uid) {
    const res = await panelHttp(uid, 'GET', '/api/patterns', { timeout: 8000 });
    const names = [];
    if (res.status === 200 && res.json && Array.isArray(res.json.patterns))
      for (const p of res.json.patterns) names[p.index] = p.module || p.name || '';
    return names;
  }

  async function startRecording() {
    if (REC.on || REC.busy) return;
    const panels = pickedPanels().filter((p) => p.on && !isScreen(p));
    if (!panels.length) return;
    REC.busy = true;
    renderShow();
    try {
      // A panel in a show reports the ensemble's values, not what it shows: out of the show first.
      if (panels.some(isSolo)) {
        await showControl({ op: 'stop' });
        await sleep(700);
      }
      REC.panels.clear();
      REC.patterns = $('p-show-rec-pat').checked;       // as it stood when the recording began
      await mapLimit(panels, RELAY_SLOTS, async (p) => {
        let names = [];
        if (REC.patterns) {
          try { names = await patternKeys(p.uid); } catch (_) { /* then the table says nothing about patterns */ }
        }
        REC.panels.set(p.uid, { id: p.id, rec: PFS.recorder(), names });
      });
      REC.startedAt = performance.now();
      REC.on = true;
      for (const p of panels) {
        const now = [...S.panels.values()].find((q) => q.uid === p.uid);
        if (now) recSample(now);
      }
      REC.timer = setInterval(() => {
        if ((performance.now() - REC.startedAt) / 100 >= PFS.MAX_TICKS) stopRecording();
        else renderShow();
      }, 200);
      log('', `Recording panel ${panels.map((p) => p.id).join(', ')} (${REC.patterns ? 'knobs and patterns' : 'knobs only'})`);
    } finally {
      REC.busy = false;
      renderShow();
    }
  }

  async function stopRecording() {
    if (!REC.on || REC.busy) return;
    REC.on = false;
    clearInterval(REC.timer);
    const length = Math.round((performance.now() - REC.startedAt) / 100);
    if (length < 10) { toast('A recording under a second was discarded'); REC.panels.clear(); renderShow(); return; }
    REC.busy = true;
    renderShow();
    const d = new Date();
    const two = (n) => String(n).padStart(2, '0');
    const stamp = `${two(d.getMonth() + 1)}${two(d.getDate())}_${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
    const slug = 'rec_' + stamp;
    const title = `REC ${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
    let played = 0, cues = 0;
    const problems = [];
    const tables = new Map();
    try {
      await mapLimit([...REC.panels], RELAY_SLOTS, async ([uid, r]) => {
        try {
          const made = PFS.build({ title, id: slug, length, tracks: r.rec.tracks, patterns: r.rec.patterns });
          // Kept, whatever happens to it on the panel: the same table from several panels once.
          const key = b64(made.bytes);
          if (!tables.has(key)) tables.set(key, { bytes: made.bytes, ids: [] });
          tables.get(key).ids.push(r.id);
          await putAndPlay(uid, slug, made.bytes, true);
          played++;
          cues = Math.max(cues, made.cues);
          await tidyRecordings(uid).catch(() => {});      // older recordings make room: the newest few stay
        } catch (e) {
          problems.push(`Panel ${r.id}: ${e.message}`);
        }
        shows.delete(uid);
      });
    } finally {
      REC.busy = false;
      REC.panels.clear();
    }
    // Into the library (the show page), one entry a different table.
    let n = 0;
    for (const t of [...tables.values()].sort((a, b) => Math.min(...a.ids) - Math.min(...b.ids))) {
      const entry = libAdd(t.bytes, { title: tables.size > 1 ? `${title} · panel ${t.ids.sort((a, b) => a - b).join(', ')}` : title,
                                      slug: slug + (n ? String.fromCharCode(97 + n) : '') });
      if (entry && !n) L.sel = entry.id;
      n++;
    }
    for (const p of problems) log('err', 'Recording, ' + p);
    const secs = (length / 10).toFixed(1);
    if (played) log('', `${secs} s recorded, looping on ${nOf(played, 'panel')} (${title}, ${nOf(cues, 'cue')})`);
    toast(problems.length ? problems[0] : `${secs} s recorded and looping on ${nOf(played, 'panel')}. Kept on the Shows page`);
    renderShow();
  }

  // The show chosen in the list, off every chosen panel.
  async function deleteShow() {
    const slug = $('p-show').value;
    if (!slug) return;
    await mapLimit(pickedPanels().filter((p) => p.on && !isScreen(p)), RELAY_SLOTS, async (p) => {
      try {
        const res = await panelHttp(p.uid, 'DELETE', '/api/shows?slug=' + encodeURIComponent(slug), { timeout: 8000 });
        if (res.status !== 200 && res.status !== 404) toast(`Panel ${p.id}: ${(res.json && res.json.error) || 'HTTP ' + res.status}`);
      } catch (e) {
        toast(`Panel ${p.id}: ${e.message}`);
      }
      shows.delete(p.uid);
    });
    renderShow();
  }

  function wireShows() {
    $('p-show-play').addEventListener('click', () => {
      const slug = $('p-show').value;
      if (slug) showControl({ op: 'play', slug, loop: $('p-show-loop').checked ? '1' : '0' });
    });
    $('p-show-stop').addEventListener('click', () => showControl({ op: 'stop' }));
    $('p-show-delete').addEventListener('click', deleteShow);
    $('p-show-rec').addEventListener('click', () => (REC.on ? stopRecording() : startRecording()));
    try { $('p-show-rec-pat').checked = localStorage.getItem('pfe-rec-patterns') === '1'; } catch (_) { /* no storage here */ }
    $('p-show-rec-pat').addEventListener('change', (ev) => {
      try { localStorage.setItem('pfe-rec-patterns', ev.target.checked ? '1' : '0'); } catch (_) { /* no storage here */ }
    });
    $('p-show-loop').addEventListener('change', (ev) => {
      const p = S.sel != null ? S.panels.get(S.sel) : null;
      if (isSolo(p)) showControl({ op: 'loop', loop: ev.target.checked ? '1' : '0' });
    });
    // The playhead of the panel in the side column, while it plays.
    setInterval(() => {
      const p = S.sel != null ? S.panels.get(S.sel) : null;
      if (S.connected && S.page === 'stage' && isSolo(p) && !document.hidden) loadShows(p.uid);
    }, 2500);
  }

  // ── The show page: a library of shows, and one of them on the bench ────
  // Every recording is kept here (in this browser), as it was made. What is
  // done to it - a piece cut out, slower or faster, knobs crossed or turned
  // over, another pattern - is kept beside it and applied when it is drawn
  // and when it goes to a panel (console/pfs.js, PFS.edit), so nothing done
  // is lost and "as it was" is one button.
  const LIB_KEY = 'pfe-show-library';
  const KNOB_COLOURS = ['#E0481C', '#2B7A4B', '#2B6CB0', '#9A6A00'];
  const L = { shows: [], sel: null, targets: new Map(), touched: false, busy: false, known: [], knownAt: 0 };

  // Text cut to fit a field of `max` bytes, never inside a character.
  function utf8Cut(text, max) {
    const enc = new TextEncoder();
    let out = '';
    for (const ch of String(text)) {
      if (enc.encode(out + ch).length > max) break;
      out += ch;
    }
    return out;
  }
  const freshEdit = (show) => ({ start: 0, end: show.length, length: show.length, map: [0, 1, 2, 3],
                                 invert: [false, false, false, false], pattern: null, loop: true });

  function libLoad() {
    try {
      const saved = JSON.parse(localStorage.getItem(LIB_KEY) || '[]');
      L.shows = saved.map((e) => ({ ...e, show: PFS.read(unb64(e.src)) })).filter((e) => e.show && e.edit);
    } catch (_) { L.shows = []; }
  }
  function libSave() {
    try { localStorage.setItem(LIB_KEY, JSON.stringify(L.shows.map(({ show, ...rest }) => rest))); }
    catch (_) { toast('The browser is out of storage: the show was not saved'); }
  }
  // A table into the library (once: the same table again is the one already there).
  function libAdd(bytes, { title, slug }) {
    const src = b64(bytes);
    const have = L.shows.find((e) => e.src === src);
    if (have) return have;
    const show = PFS.read(bytes);
    if (!show) return null;
    const base = (slug || 'show').toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 36) || 'show';
    let id = base;
    for (let n = 2; L.shows.some((e) => e.id === id); n++) id = `${base}_${n}`;
    const entry = { id, title: title || show.title || id, src, created: Date.now(), edit: freshEdit(show), show };
    L.shows.unshift(entry);
    libSave();
    if (S.page === 'shows') renderLib();
    return entry;
  }
  const libSel = () => L.shows.find((e) => e.id === L.sel) || null;
  // The show as it goes out: the recording with what was done to it.
  function effective(e) {
    return PFS.edit(e.show, { ...e.edit, title: utf8Cut(e.title, 31), id: e.id });
  }

  // The patterns a show can be put on: what the panels hold, by the name a player finds them by.
  async function loadKnownPatterns() {
    const known = new Map();
    for (const e of P.set) known.set(e.slug, e.name || e.slug);
    const p = patPanels()[0];
    if (p && S.connected) {
      try {
        const res = await panelHttp(p.uid, 'GET', '/api/patterns', { timeout: 8000 });
        if (res.status === 200 && res.json && Array.isArray(res.json.patterns))
          for (const q of [...res.json.patterns].sort((a, b) => (a.index || 0) - (b.index || 0))) known.set(q.module || q.name, q.name || q.module);
      } catch (_) { /* the list from the set will do */ }
    }
    L.known = [...known].map(([key, name]) => ({ key, name }));
    L.knownAt = performance.now();
    if (S.page === 'shows') renderLib();
  }

  function drawShowGraph(show) {
    const cv = $('sh-graph');
    const dpr = window.devicePixelRatio || 1;
    const W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const padL = 34, padR = 10, padT = 18, padB = 20;
    const x = (t) => padL + (W - padL - padR) * t / show.length;
    const y = (v) => padT + (H - padT - padB) * (1 - v / 1000);
    g.font = '11px system-ui, sans-serif';
    g.textBaseline = 'middle';
    // The frame: quarters of a knob's travel, and the seconds.
    g.strokeStyle = '#E3DCCE';
    g.fillStyle = '#7D7668';
    g.lineWidth = 1;
    for (const v of [0, 250, 500, 750, 1000]) {
      g.beginPath(); g.moveTo(padL, y(v) + 0.5); g.lineTo(W - padR, y(v) + 0.5); g.stroke();
      g.textAlign = 'right';
      g.fillText(String(v), padL - 6, y(v));
    }
    const secs = show.length / 10;
    const step = [0.5, 1, 2, 5, 10, 20, 30, 60, 120].find((s) => secs / s <= 10) || 300;
    g.textAlign = 'center';
    for (let s = 0; s <= secs + 1e-6; s += step) g.fillText(`${Math.round(s * 10) / 10}s`, x(s * 10), H - padB / 2);
    // Where the pattern changes.
    g.textAlign = 'left';
    for (const e of show.events) {
      if (!e.pattern) continue;
      g.strokeStyle = '#B9B2A4';
      g.setLineDash([3, 3]);
      g.beginPath(); g.moveTo(x(e.t) + 0.5, padT); g.lineTo(x(e.t) + 0.5, H - padB); g.stroke();
      g.setLineDash([]);
      g.fillStyle = '#4E493F';
      const name = (L.known.find((k) => k.key === e.pattern) || {}).name || e.pattern;
      g.fillText(name, Math.min(x(e.t) + 4, W - padR - g.measureText(name).width), padT / 2);
    }
    // The four knobs: a line where a point eases to the next, a step where it does not.
    show.tracks.forEach((track, k) => {
      if (!track.length) return;
      g.strokeStyle = KNOB_COLOURS[k];
      g.lineWidth = 1.8;
      g.beginPath();
      g.moveTo(x(track[0].t), y(track[0].v));
      track.forEach((p, i) => {
        const next = track[i + 1];
        if (!next) { g.lineTo(x(show.length), y(p.v)); return; }
        if (!p.ease) g.lineTo(x(next.t), y(p.v));
        g.lineTo(x(next.t), y(next.v));
      });
      g.stroke();
    });
  }

  function setShStatus(text, tone) {
    const el = $('sh-status');
    el.textContent = text || '';
    el.style.color = tone === 'bad' ? 'var(--bad)' : '';
  }

  function renderLib() {
    const list = $('lib-list');
    list.textContent = '';
    for (const e of L.shows) {
      const li = document.createElement('li');
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(e.id === L.sel));
      li.tabIndex = 0;
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = e.title;
      const meta = document.createElement('span');
      meta.className = 'meta num';
      const d = new Date(e.created);
      meta.textContent = `${(e.edit.length / 10).toFixed(1)} s · ${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      li.append(name, meta);
      const choose = () => { L.sel = e.id; setShStatus(''); renderLib(); };
      li.addEventListener('click', choose);
      li.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); choose(); } });
      list.append(li);
    }
    $('lib-empty').hidden = L.shows.length > 0;
    const e = libSel();
    $('sh-none').hidden = !!e;
    $('sh-body').hidden = !e;
    if (!e) return;

    const c = e.edit;
    const set = (id, v) => { if (!busy($(id))) $(id).value = v; };
    set('sh-title', e.title);
    set('sh-start', (c.start / 10).toFixed(1));
    set('sh-end', (c.end / 10).toFixed(1));
    set('sh-length', (c.length / 10).toFixed(1));
    $('sh-end').max = (e.show.length / 10).toFixed(1);
    const speed = (c.end - c.start) / c.length;
    $('sh-speed').textContent = Math.abs(speed - 1) < 0.005 ? 'as recorded' : `×${speed.toFixed(2)}`;
    $('sh-speed-reset').disabled = Math.abs(speed - 1) < 0.005;
    for (let k = 0; k < KNOBS; k++) {
      set(`sh-map-${k}`, String(c.map[k]));
      $(`sh-inv-${k}`).checked = !!c.invert[k];
    }
    $('sh-loop').checked = c.loop !== false;

    // The pattern: as the recording says, none, or one of those the panels hold.
    const written = PFS.patternsOf(e.show);
    const sel = $('sh-pattern');
    const nameOf = (key) => (L.known.find((k) => k.key === key) || {}).name || key;
    const options = [['', written.length ? `As recorded (${written.map(nameOf).join(' → ')})` : 'No pattern in the recording'],
                     ['-', 'Leave the pattern alone (play on whatever the panel is showing)'],
                     ...L.known.map((k) => [k.key, k.name])];
    if (c.pattern && !options.some(([key]) => key === c.pattern)) options.push([c.pattern, c.pattern]);
    const key = options.map((o) => o.join('=')).join('|');
    if (sel.dataset.key !== key && !busy(sel)) {
      sel.dataset.key = key;
      sel.textContent = '';
      for (const [value, label] of options) {
        const o = document.createElement('option');
        o.value = value;
        o.textContent = label;
        sel.append(o);
      }
    }
    if (!busy(sel)) sel.value = c.pattern == null ? '' : c.pattern === '' ? '-' : c.pattern;

    let show = null, problem = '';
    try { show = effective(e); PFS.write(show); } catch (err) { problem = err.message; }
    if (show) {
      drawShowGraph(show);
      $('sh-info').textContent = `${PFS.cueCount(show)} of ${PFS.MAX_CUES} cues · ${(show.length / 10).toFixed(1)} s` +
        (problem ? ` · ${problem}` : '');
    } else {
      $('sh-info').textContent = problem;
    }
    $('sh-info').style.color = problem ? 'var(--bad)' : '';

    // The panels it goes to: the ones chosen on the map, until somebody ticks here.
    const panels = patPanels();
    const ul = $('sh-panels');
    ul.textContent = '';
    for (const p of panels) {
      if (!L.touched || !L.targets.has(p.uid)) L.targets.set(p.uid, L.touched ? true : (S.picked.size ? S.picked.has(p.i) : true));
      const li = document.createElement('li');
      const label = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = L.targets.get(p.uid);
      box.disabled = L.busy;
      box.addEventListener('change', () => { L.targets.set(p.uid, box.checked); L.touched = true; renderLib(); });
      const id = document.createElement('b');
      id.className = 'num';
      id.textContent = p.id;
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = p.n || `Panel ${p.id}`;
      label.append(box, id, name);
      const state = document.createElement('span');
      state.className = 'state' + (isSolo(p) ? ' ok' : '');
      state.textContent = isSolo(p) ? 'Playing a show' : '';
      li.append(label, state);
      ul.append(li);
    }
    const chosen = panels.filter((p) => L.targets.get(p.uid)).length;
    $('sh-send').textContent = L.busy ? 'Sending …' : chosen ? `Put on ${nOf(chosen, 'panel')} and play` : 'Put on and play';
    $('sh-send').disabled = L.busy || !chosen || !!problem || !S.connected;
    $('sh-stop').disabled = L.busy || !chosen || !S.connected;
  }

  // A table onto a panel and playing. Returns the patterns it names that the panel does not hold.
  async function putAndPlay(uid, slug, bytes, loop) {
    const put = await panelHttp(uid, 'PUT', '/api/shows', {
      headers: { 'Content-Type': 'application/octet-stream', 'X-PF-Name': slug + '.pfs' }, body: bytes, timeout: 20000 });
    if (put.status === 404) throw new Error('This firmware has no show player');
    if (put.status !== 200) throw new Error((put.json && put.json.error) || `HTTP ${put.status}`);
    const res = await panelHttp(uid, 'POST', '/api/shows/control', {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new TextEncoder().encode(new URLSearchParams({ op: 'play', slug, loop: loop ? '1' : '0' }).toString()), timeout: 10000 });
    if (res.status !== 200) throw new Error((res.json && res.json.error) || `Play: HTTP ${res.status}`);
    shows.delete(uid);
    return (res.json && res.json.missing) || [];
  }
  // A panel keeps the newest few recordings; the library here has them all.
  async function tidyRecordings(uid) {
    const list = await panelHttp(uid, 'GET', '/api/shows', { timeout: 8000 });
    const old = ((list.json && list.json.shows) || []).map((s) => s.slug).filter((s) => /^rec_\d{4}_\d{6}/.test(s)).sort().slice(0, -REC_KEEP);
    for (const s of old) await panelHttp(uid, 'DELETE', '/api/shows?slug=' + encodeURIComponent(s), { timeout: 8000 });
  }

  async function sendShow() {
    const e = libSel();
    if (!e || L.busy) return;
    let bytes;
    try { bytes = PFS.write(effective(e)); } catch (err) { setShStatus(err.message, 'bad'); return; }
    const panels = patPanels().filter((p) => L.targets.get(p.uid));
    L.busy = true;
    setShStatus('');
    renderLib();
    let ok = 0;
    const problems = [], missing = new Set();
    await mapLimit(panels, RELAY_SLOTS, async (p) => {
      try {
        for (const name of await putAndPlay(p.uid, e.id, bytes, e.edit.loop !== false)) missing.add(name);
        ok++;
        await tidyRecordings(p.uid).catch(() => {});
      } catch (err) {
        problems.push(`Panel ${p.id}: ${err.message}`);
      }
    });
    L.busy = false;
    for (const p of problems) log('err', 'Show, ' + p);
    setShStatus(problems.length ? problems[0] : `Playing on ${nOf(ok, 'panel')}` + (missing.size ? ` · patterns the panel does not hold: ${[...missing].join(', ')}` : ''),
                problems.length || missing.size ? 'bad' : '');
    renderLib();
  }

  async function stopShows() {
    const panels = patPanels().filter((p) => L.targets.get(p.uid));
    const body = new TextEncoder().encode('op=stop');
    await mapLimit(panels, RELAY_SLOTS, async (p) => {
      try {
        await panelHttp(p.uid, 'POST', '/api/shows/control', { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body, timeout: 10000 });
      } catch (_) { /* it says so itself on the map */ }
      shows.delete(p.uid);
    });
    setShStatus('');
  }

  function wireShowPage() {
    libLoad();
    $('page-shows').addEventListener('click', () => setPage('shows'));
    // The four knobs' rows.
    const knobs = $('sh-knobs');
    for (let k = 0; k < KNOBS; k++) {
      const field = document.createElement('div');
      field.className = 'field';
      const label = document.createElement('span');
      label.innerHTML = `<i style="background:${KNOB_COLOURS[k]}"></i>K${k + 1} follows`;
      const sel = document.createElement('select');
      sel.id = `sh-map-${k}`;
      sel.setAttribute('aria-label', `What K${k + 1} follows`);
      for (let from = 0; from < KNOBS; from++) {
        const o = document.createElement('option');
        o.value = String(from);
        o.textContent = `Recorded K${from + 1}`;
        sel.append(o);
      }
      const none = document.createElement('option');
      none.value = '-1';
      none.textContent = 'Nothing (the show leaves it alone)';
      sel.append(none);
      const inv = document.createElement('label');
      inv.className = 'check';
      inv.innerHTML = `<input type="checkbox" id="sh-inv-${k}"> Invert`;
      field.append(label, sel, inv);
      knobs.append(field);
      sel.addEventListener('change', () => change((c) => { c.map[k] = +sel.value; }));
      inv.querySelector('input').addEventListener('change', (ev) => change((c) => { c.invert[k] = ev.target.checked; }));
    }
    function change(fn) {
      const e = libSel();
      if (!e) return;
      fn(e.edit, e);
      libSave();
      renderLib();
    }
    const ticks = (el) => Math.round((parseFloat(el.value) || 0) * 10);
    $('sh-title').addEventListener('input', (ev) => change((c, e) => { e.title = ev.target.value.trim() || e.id; }));
    $('sh-start').addEventListener('change', (ev) => change((c, e) => {
      const speed = (c.end - c.start) / c.length;
      c.start = clamp(ticks(ev.target), 0, c.end - 1);
      c.length = Math.max(1, Math.round((c.end - c.start) / speed));        // the same speed, a shorter piece
    }));
    $('sh-end').addEventListener('change', (ev) => change((c, e) => {
      const speed = (c.end - c.start) / c.length;
      c.end = clamp(ticks(ev.target), c.start + 1, e.show.length);
      c.length = Math.max(1, Math.round((c.end - c.start) / speed));
    }));
    $('sh-length').addEventListener('change', (ev) => change((c) => { c.length = clamp(ticks(ev.target), 1, 60000); }));
    $('sh-speed-reset').addEventListener('click', () => change((c) => { c.length = c.end - c.start; }));
    $('sh-pattern').addEventListener('change', (ev) => change((c) => { c.pattern = ev.target.value === '' ? null : ev.target.value === '-' ? '' : ev.target.value; }));
    $('sh-loop').addEventListener('change', (ev) => change((c) => { c.loop = ev.target.checked; }));
    $('sh-reset').addEventListener('click', () => change((c, e) => { e.edit = freshEdit(e.show); }));
    $('sh-dup').addEventListener('click', () => {
      const e = libSel();
      if (!e) return;
      const base = e.id.replace(/_\d+$/, '');
      let id = base;
      for (let n = 2; L.shows.some((x) => x.id === id); n++) id = `${base}_${n}`;
      const copy = { ...e, id, title: e.title + ' copy', created: Date.now(), edit: JSON.parse(JSON.stringify(e.edit)) };
      L.shows.splice(L.shows.indexOf(e), 0, copy);
      L.sel = id;
      libSave();
      renderLib();
    });
    $('sh-delete').addEventListener('click', () => {
      const e = libSel();
      if (!e) return;
      L.shows.splice(L.shows.indexOf(e), 1);
      L.sel = L.shows.length ? L.shows[0].id : null;
      libSave();
      renderLib();
    });
    $('sh-export').addEventListener('click', () => {
      const e = libSel();
      if (!e) return;
      try {
        const url = URL.createObjectURL(new Blob([PFS.write(effective(e))], { type: 'application/octet-stream' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = e.id + '.pfs';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      } catch (err) { setShStatus(err.message, 'bad'); }
    });
    $('sh-send').addEventListener('click', sendShow);
    $('sh-stop').addEventListener('click', stopShows);

    // Tables from this computer: the button, or dropped anywhere on the page.
    const takeFiles = async (files) => {
      let last = null;
      for (const f of files) {
        if (!/\.pfs$/i.test(f.name)) continue;
        const entry = libAdd(new Uint8Array(await f.arrayBuffer()), { slug: showSlug(f.name) });
        if (entry) last = entry; else toast(`${f.name}: not a show file (.pfs)`);
      }
      if (last) { L.sel = last.id; renderLib(); }
    };
    $('sh-file').addEventListener('change', (ev) => { takeFiles([...ev.target.files]); ev.target.value = ''; });
    const page = $('show-page');
    page.addEventListener('dragover', (ev) => { ev.preventDefault(); });
    page.addEventListener('drop', (ev) => {
      ev.preventDefault();
      if (ev.dataTransfer.files && ev.dataTransfer.files.length) takeFiles([...ev.dataTransfer.files]);
    });
    new ResizeObserver(() => { if (S.page === 'shows' && libSel()) renderLib(); }).observe($('sh-graph'));
  }

  // ── The node page: MIDI in, arithmetic, panels out ─────────────────────
  // A graph of nodes, wired by hand (console/graph.js says what the nodes
  // are and turns the graph into the hub's program). Every change is
  // compiled and sent to the hub at once, which runs it from then on with
  // or without this page; the hub says back what comes in over MIDI and
  // what each node's value is for one panel, and that is drawn on the nodes.
  const NG_KEY = 'pfe-graph';
  const NG = {
    graph: { nodes: [], links: [] },
    view: { x: 60, y: 40, z: 1 },
    sel: new Set(),
    els: new Map(),            // node id -> its element
    drag: null,                // what the pointer is doing: { kind: 'pan' | 'node' | 'wire', ... }
    made: null,                // the last compile
    live: null,                // the registers of the watched panel, as the hub last said
    seq: 0, pending: 0,
    hub: null,                 // what the hub says it is running
    learn: null,               // the controller node waiting for a controller to move
    wiresDirty: true, liveDirty: false,
    mouse: { x: 0, y: 0, over: false },
    timer: 0, said: '',
    on: false,                 // the hub's switch for the graph, as it last said
    open: null,                // the Panel Output whose list of panels is open
    clip: null,                // nodes copied
  };
  const NG_COLOUR = { Input: '#A8452B', Converter: '#2B6CB0', Output: '#1B1813' };

  function ngLoad() {
    try {
      const saved = JSON.parse(localStorage.getItem(NG_KEY) || 'null');
      if (saved && Array.isArray(saved.nodes)) {
        NG.graph = { nodes: saved.nodes.filter((n) => PFG.TYPES[n.type] && n.p), links: Array.isArray(saved.links) ? saved.links : [] };
        if (saved.view && saved.view.z > 0) NG.view = saved.view;
      }
    } catch (_) { /* start empty */ }
  }
  function ngSave() {
    try { localStorage.setItem(NG_KEY, JSON.stringify({ nodes: NG.graph.nodes, links: NG.graph.links, view: NG.view })); } catch (_) { /* no storage */ }
  }
  const ngNode = (id) => NG.graph.nodes.find((n) => n.id === id);
  function ngNewId() {
    for (let n = NG.graph.nodes.length + 1; ; n++) if (!ngNode('n' + n)) return 'n' + n;
  }
  function ngToWorld(cx, cy) {
    const r = $('ng-stage').getBoundingClientRect();
    return [(cx - r.left - NG.view.x) / NG.view.z, (cy - r.top - NG.view.y) / NG.view.z];
  }
  function ngApplyView() {
    $('ng-world').style.transform = `translate(${NG.view.x}px, ${NG.view.y}px) scale(${NG.view.z})`;
    NG.wiresDirty = true;
  }

  // ── Compiling and sending ──────────────────────────────────────────────
  function ngStatus(text, tone) {
    const el = $('ng-status');
    el.textContent = text;
    el.style.color = tone === 'bad' ? 'var(--bad)' : tone === 'ok' ? 'var(--ok)' : '';
  }
  function ngChanged(structure) {
    undoTouch('graph');
    NG.unsent = true;
    ngSave();
    if (structure) ngRender();
    clearTimeout(NG.timer);
    NG.timer = setTimeout(ngApply, 180);
  }
  function ngApply(force) {
    NG.unsent = false;
    const made = PFG.compile(NG.graph);
    NG.made = made;
    for (const [id, el] of NG.els) {
      const err = made.errors.find((e) => e.node === id);
      el.classList.toggle('bad', !!err);
      el.title = err ? err.text : '';
    }
    $('ng-hint').hidden = NG.graph.nodes.length > 0;
    if (made.errors.length) { ngStatus(made.errors[0].text, 'bad'); return; }
    const key = made.bytes ? b64(made.bytes) : '';
    if (!S.connected) { ngStatus('Not connected to a hub. The graph is sent when one is'); return; }
    if (!force && key === NG.said) { ngSaid(made); return; }
    NG.said = key;
    const r = ++NG.seq;
    NG.pending = r;
    if (!made.bytes) send({ c: 'graph', op: 'clear', r });
    else {
      send({ c: 'graph', op: 'begin', len: made.bytes.length });
      for (let at = 0; at < made.bytes.length; at += 240) send({ c: 'graph', op: 'data', d: b64(made.bytes.subarray(at, at + 240)) });
      send({ c: 'graph', op: 'end', r });
    }
    ngStatus('Sending to the hub …');
  }
  function ngSaid(made) {
    const power = $('ng-power');
    power.setAttribute('aria-pressed', String(NG.on));
    power.textContent = NG.on ? 'Nodes: On' : 'Nodes: Off';
    if (!made.bytes) {
      // On with nothing wired is a state MIDI does nothing in, and it should say so.
      if (NG.on) ngStatus('Nodes is on and nothing is wired to a Panel Output: MIDI moves nothing. Off brings the plain MIDI map back');
      else ngStatus(NG.graph.nodes.length ? 'Nothing is wired to a Panel Output yet' : '');
    } else if (!NG.on) ngStatus(`Off: the hub reads MIDI the plain way. Turn Nodes on to run this graph (${made.size} bytes)`);
    else ngStatus(`Running on the hub · ${made.size} bytes · ${made.controllers.length} MIDI controller${made.controllers.length === 1 ? '' : 's'} · plain MIDI map off`, 'ok');
  }
  // The switch: off, the hub keeps the graph and reads MIDI the plain way; on, MIDI goes through the wires only.
  function ngPower(on) {
    if (!S.connected) { toast('Not connected to a hub'); return; }
    NG.on = on;
    send({ c: 'graph', op: on ? 'on' : 'off' });
    send({ c: 'graph', op: 'get' });
    if (NG.made) ngSaid(NG.made);
  }

  // ── Copies ─────────────────────────────────────────────────────────────
  // The chosen nodes and the wires among them, to put down again.
  function ngCopy(ids) {
    const nodes = NG.graph.nodes.filter((n) => ids.has(n.id)).map((n) => JSON.parse(JSON.stringify(n)));
    const links = NG.graph.links.filter((l) => ids.has(l.a) && ids.has(l.b)).map((l) => ({ ...l }));
    return nodes.length ? { nodes, links } : null;
  }
  // Put a copy down: with its corner at (wx, wy), or a little off where it came from.
  function ngPaste(clip, wx, wy) {
    if (!clip || !clip.nodes.length) return;
    const x0 = Math.min(...clip.nodes.map((n) => n.x)), y0 = Math.min(...clip.nodes.map((n) => n.y));
    const dx = wx == null ? 30 : Math.round(wx - x0), dy = wy == null ? 30 : Math.round(wy - y0);
    const renamed = new Map();
    for (const n of clip.nodes) {
      const copy = { ...JSON.parse(JSON.stringify(n)), id: ngNewId(), x: n.x + dx, y: n.y + dy };
      NG.graph.nodes.push(copy);
      renamed.set(n.id, copy.id);
    }
    for (const l of clip.links) NG.graph.links.push({ a: renamed.get(l.a), o: l.o, b: renamed.get(l.b), i: l.i });
    NG.sel = new Set(renamed.values());
    ngChanged(true);
  }
  // A line from the hub that is the node page's.
  function ngLine(m) {
    if (m.t === 'ack' && m.c === 'graph' && m.r === NG.pending && NG.made) { ngSaid(NG.made); return; }
    if (m.t === 'err' && m.c === 'graph') { NG.said = ''; ngStatus('The hub refused it: ' + m.m, 'bad'); return; }
    if (m.t === 'graph') {
      NG.hub = m;
      NG.on = !!m.en;
      // The hub holds something this page did not send (another browser's graph, or none): say so.
      const mine = NG.made && NG.made.bytes ? NG.made.size : 0;
      if (NG.made) ngSaid(NG.made);
      if (!NG.pending && (m.on ? m.len : 0) !== mine)
        ngStatus(m.on ? `The hub holds another graph (${m.len} bytes). "Send to hub" replaces it with this one`
                      : (mine ? 'The hub does not have this graph yet. Press "Send to hub"' : ''));
      return;
    }
    if (m.t === 'nv') { NG.live = m.v; NG.liveDirty = true; return; }
    if (m.t === 'mi') {
      const learner = NG.learn && ngNode(NG.learn);
      if (learner) {
        learner.p.ch = m.ch;
        learner.p.cc = m.cc;
        learner.p.v = m.v;
        NG.learn = null;
        toast(`Learned: channel ${m.ch}, CC ${m.cc}`);
        ngChanged(true);
        return;
      }
      // A real controller moved: its fader here follows.
      for (const n of NG.graph.nodes) {
        if (n.type !== 'cc' || +n.p.ch !== m.ch || +n.p.cc !== m.cc) continue;
        n.p.v = m.v;
        const el = NG.els.get(n.id);
        const fader = el && el.querySelector('input[type="range"]');
        if (fader && document.activeElement !== fader) fader.value = m.v;
        if (el) { el.querySelector('.gn-cc-v').textContent = m.v; el.classList.add('heard'); setTimeout(() => el.classList.remove('heard'), 250); }
        if (S.scn.mine.has(`c ${m.ch} ${m.cc}`)) throttled('scnState', renderScenes, 200);
      }
    }
  }
  // The stage, small, in the corner: where the panels are and their
  // numbers, for choosing them in a Panel Output without going back to look.
  function ngMini() {
    const cv = $('ng-mini');
    const ps = [...S.panels.values()];
    cv.hidden = !ps.length;
    $('ng-scn').style.top = cv.hidden ? '10px' : '210px';       // the scenes sit under the map, or in its place
    if (!ps.length) return;
    const w = cv.clientWidth || 320, h = cv.clientHeight || 190, r = Math.min(window.devicePixelRatio || 1, 2);
    if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
    const c = cv.getContext('2d');
    c.setTransform(r, 0, 0, r, 0, 0);
    c.clearRect(0, 0, w, h);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of ps) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    const pad = 28;
    const z = Math.min((w - pad * 2) / Math.max(x1 - x0, 0.01), (h - pad * 2) / Math.max(y1 - y0, 0.01), 90);
    const ox = w / 2 - (x0 + x1) / 2 * z, oy = h / 2 - (y0 + y1) / 2 * z;
    // Each panel as its number on a dark chip, as large as its neighbours leave room for: the numbers are what this is for.
    const at = ps.map((p) => [ox + p.x * z, oy + p.y * z]);
    let near = Infinity;
    for (let a = 0; a < at.length; a++)
      for (let b = a + 1; b < at.length; b++) near = Math.min(near, Math.hypot(at[a][0] - at[b][0], (at[a][1] - at[b][1]) * 1.6));
    const size = clamp(Math.round((Number.isFinite(near) ? near : 60) * 0.5), 12, 30);
    c.lineCap = 'round';
    c.strokeStyle = '#8F877A';
    c.lineWidth = 1.5;
    for (const [i, j] of wireList()) {
      const a = S.panels.get(i), b = S.panels.get(j);
      c.beginPath();
      c.moveTo(ox + a.x * z, oy + a.y * z);
      c.lineTo(ox + b.x * z, oy + b.y * z);
      c.stroke();
    }
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `700 ${size}px ${css('--sans') || 'sans-serif'}`;
    ps.forEach((p, n) => {
      const [cx, cy] = at[n];
      const text = String(p.id), cw = Math.max(c.measureText(text).width + size * 0.7, size * 1.5), ch = size * 1.35;
      c.fillStyle = p.on ? '#1B1813' : '#B9B3A7';
      c.beginPath();
      if (c.roundRect) c.roundRect(cx - cw / 2, cy - ch / 2, cw, ch, 4); else c.rect(cx - cw / 2, cy - ch / 2, cw, ch);
      c.fill();
      c.fillStyle = '#EDE7DB';
      c.fillText(text, cx, cy + 1);
    });
  }

  function ngWatch(on) {
    if (!S.connected) return;
    const id = +$('ng-preview').value || 0;
    send(on ? { c: 'mon', on: true, ...(id ? { panel: '#' + id } : {}) } : { c: 'mon', on: false });
  }

  // ── Drawing ────────────────────────────────────────────────────────────
  const ngWired = (id, i) => NG.graph.links.find((l) => l.b === id && l.i === i);

  function ngNodeEl(node) {
    const T = PFG.TYPES[node.type];
    const el = document.createElement('div');
    el.className = 'gn' + (NG.sel.has(node.id) ? ' sel' : '');
    el.dataset.id = node.id;
    el.style.left = node.x + 'px';
    el.style.top = node.y + 'px';
    const head = document.createElement('div');
    head.className = 'gn-head';
    head.style.background = NG_COLOUR[T.group];
    head.textContent = node.type === 'cc' && node.p.label ? node.p.label : T.title;
    el.append(head);
    const body = document.createElement('div');
    body.className = 'gn-body';
    el.append(body);

    T.outs.forEach((name, o) => {
      const row = document.createElement('div');
      row.className = 'gn-row out';
      const val = document.createElement('span');
      val.className = 'gn-val num';
      val.dataset.o = o;
      const label = document.createElement('span');
      label.textContent = name;
      const sock = document.createElement('i');
      sock.className = 'sock out';
      sock.dataset.o = o;
      row.append(val, label, sock);
      body.append(row);
    });

    for (const q of T.params) {
      const row = document.createElement('div');
      row.className = 'gn-row param';
      const set = (v) => { node.p[q.key] = v; ngChanged(false); };
      if (q.kind === 'select') {
        const sel = document.createElement('select');
        for (const [value, text] of q.options) {
          const o = document.createElement('option');
          o.value = value;
          o.textContent = text;
          sel.append(o);
        }
        sel.value = node.p[q.key];
        sel.addEventListener('change', () => { node.p[q.key] = sel.value; ngChanged(true); });      // which inputs count may change
        row.append(sel);
      } else if (q.kind === 'check') {
        const label = document.createElement('label');
        label.className = 'check';
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = node.p[q.key] !== false;
        box.addEventListener('change', () => set(box.checked));
        label.append(box, ' ' + q.label);
        row.append(label);
      } else if (q.kind === 'cc') {
        const fader = document.createElement('input');
        fader.type = 'range';
        fader.min = 0;
        fader.max = 127;
        fader.value = node.p.v || 0;
        fader.title = 'Move it here to try the graph without the controller';
        const v = document.createElement('span');
        v.className = 'gn-cc-v num';
        v.textContent = node.p.v || 0;
        fader.addEventListener('input', () => {
          node.p.v = +fader.value;
          v.textContent = fader.value;
          send({ c: 'midi', ch: +node.p.ch, cc: +node.p.cc, v: +fader.value });
          // Where a controller is is kept with a scene: moved from here, it is looked at against the one the panels are in.
          scnMine(`c ${+node.p.ch} ${+node.p.cc}`, +fader.value);
          ngSave();
        });
        const learn = document.createElement('button');
        learn.type = 'button';
        learn.className = 'btn small';
        learn.textContent = NG.learn === node.id ? 'Move it …' : 'Learn';
        learn.title = 'Press, then move a MIDI controller: its channel and number are taken';
        learn.addEventListener('click', () => { NG.learn = NG.learn === node.id ? null : node.id; ngRender(); });
        row.classList.add('cc');
        row.append(fader, v, learn);
      } else if (q.kind === 'panels') {
        // Who it is for: one line, and the list only when it is asked for.
        row.classList.add('targets');
        const to = Array.isArray(node.p.to) ? node.p.to : [];
        const pick = document.createElement('button');
        pick.type = 'button';
        pick.className = 'gn-pick';
        pick.setAttribute('aria-expanded', String(NG.open === node.id));
        pick.textContent = !to.length ? 'All panels' : to.length === 1 ? `Panel ${to[0]}` : `Panels ${to.join(', ')}`;
        pick.addEventListener('click', () => { NG.open = NG.open === node.id ? null : node.id; ngRender(); });
        row.append(pick);
        if (NG.open === node.id) {
          el.classList.add('open');
          const list = document.createElement('div');
          list.className = 'gn-pop';
          const item = (text, on, click) => {
            const label = document.createElement('label');
            label.className = 'check';
            const box = document.createElement('input');
            box.type = 'checkbox';
            box.checked = on;
            box.addEventListener('change', click);
            label.append(box, ' ' + text);
            list.append(label);
          };
          item('All panels', !to.length, () => { node.p.to = []; ngChanged(true); });
          const names = new Map(patPanels().map((p) => [p.id, p.n]));
          const ids = [...new Set([...names.keys(), ...to])].sort((a, b) => a - b);
          for (const id of ids) {
            item(`Panel ${id}${names.get(id) ? ' · ' + names.get(id) : ''}`, to.includes(id), () => {
              node.p.to = to.includes(id) ? to.filter((x) => x !== id) : [...to, id].sort((a, b) => a - b);
              ngChanged(true);
            });
          }
          row.append(list);
        }
      } else {
        if (q.label) {
          const label = document.createElement('span');
          label.textContent = q.label;
          row.append(label);
        }
        const input = document.createElement('input');
        input.type = q.kind === 'number' ? 'number' : 'text';
        if (q.kind === 'number') {
          if (q.min != null) input.min = q.min;
          if (q.max != null) input.max = q.max;
          input.step = q.step || 'any';
        }
        if (q.kind === 'formula') { input.className = 'mono'; input.spellcheck = false; input.placeholder = 'a * 0.5 + sin(t)'; }
        if (q.key === 'label') input.placeholder = 'e.g. Filter';
        input.value = node.p[q.key] == null ? '' : node.p[q.key];
        input.addEventListener('input', () => {
          set(q.kind === 'number' ? (input.value === '' ? q.def : +input.value) : input.value);
          if (q.key === 'label') head.textContent = input.value || T.title;
        });
        row.append(input);
      }
      body.append(row);
    }

    const uses = T.uses ? T.uses(node) : T.ins.length;
    T.ins.forEach((s, i) => {
      const row = document.createElement('div');
      row.className = 'gn-row in' + (i >= uses ? ' unused' : '');
      const sock = document.createElement('i');
      sock.className = 'sock in' + (ngWired(node.id, i) ? ' wired' : '');
      sock.dataset.i = i;
      const label = document.createElement('span');
      label.textContent = s.name;
      row.append(sock, label);
      if (T.sink || ngWired(node.id, i)) {
        const val = document.createElement('span');
        val.className = 'gn-val num';
        val.dataset.i = i;
        row.append(val);
      } else {
        const input = document.createElement('input');
        input.type = 'number';
        input.step = s.step || 'any';
        input.value = PFG.inputValue(node, i);
        input.addEventListener('input', () => { node.p['in' + i] = input.value === '' ? s.def : +input.value; ngChanged(false); });
        row.append(input);
      }
      body.append(row);
    });
    return el;
  }

  function ngRender() {
    const world = $('ng-world');
    world.textContent = '';
    NG.els.clear();
    for (const n of NG.graph.nodes) {
      const el = ngNodeEl(n);
      NG.els.set(n.id, el);
      world.append(el);
    }
    NG.wiresDirty = true;
    NG.liveDirty = true;
    // Which panel's values the nodes show.
    const sel = $('ng-preview');
    const panels = patPanels();
    const key = panels.map((p) => p.id).join(',');
    if (sel.dataset.key !== key) {
      const was = sel.value;
      sel.dataset.key = key;
      sel.textContent = '';
      for (const p of panels) {
        const o = document.createElement('option');
        o.value = p.id;
        o.textContent = `Values for panel ${p.id}`;
        sel.append(o);
      }
      if ([...sel.options].some((o) => o.value === was)) sel.value = was;
    }
  }

  function ngSockAt(el) {            // the centre of a socket, in the stage's own pixels
    const r = el.getBoundingClientRect(), s = $('ng-stage').getBoundingClientRect();
    return [r.left + r.width / 2 - s.left, r.top + r.height / 2 - s.top];
  }
  function ngPath(a, b) {
    const reach = Math.max(40, Math.abs(b[0] - a[0]) * 0.5);
    return `M${a[0]},${a[1]} C${a[0] + reach},${a[1]} ${b[0] - reach},${b[1]} ${b[0]},${b[1]}`;
  }
  // A wire as a run of points (the same curve ngPath draws).
  function ngCurve(a, b, steps = 24) {
    const reach = Math.max(40, Math.abs(b[0] - a[0]) * 0.5);
    const p1 = [a[0] + reach, a[1]], p2 = [b[0] - reach, b[1]];
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, u = 1 - t;
      pts.push([u * u * u * a[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * b[0],
                u * u * u * a[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * b[1]]);
    }
    return pts;
  }
  function ngCross(p, q, r, s) {      // do the segments p-q and r-s cross?
    const side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const d1 = side(r, s, p), d2 = side(r, s, q), d3 = side(p, q, r), d4 = side(p, q, s);
    // Touching counts (a stroke through the very point where two pieces of a wire meet has to cut it);
    // lying along each other does not.
    if (d1 === 0 && d2 === 0 && d3 === 0 && d4 === 0) return false;
    return d1 * d2 <= 0 && d3 * d4 <= 0;
  }
  // The wires a stroke (points in the stage's pixels) passes over.
  function ngCutBy(stroke) {
    const hit = [];
    for (const l of NG.graph.links) {
      const from = NG.els.get(l.a), to = NG.els.get(l.b);
      const o = from && from.querySelector(`.sock.out[data-o="${l.o}"]`), i = to && to.querySelector(`.sock.in[data-i="${l.i}"]`);
      if (!o || !i) continue;
      const curve = ngCurve(ngSockAt(o), ngSockAt(i));
      let crossed = false;
      for (let a = 1; a < stroke.length && !crossed; a++)
        for (let b = 1; b < curve.length && !crossed; b++) crossed = ngCross(stroke[a - 1], stroke[a], curve[b - 1], curve[b]);
      if (crossed) hit.push(l);
    }
    return hit;
  }

  function ngDrawWires() {
    const svg = $('ng-wires');
    let d = '';
    for (const l of NG.graph.links) {
      const from = NG.els.get(l.a), to = NG.els.get(l.b);
      const o = from && from.querySelector(`.sock.out[data-o="${l.o}"]`), i = to && to.querySelector(`.sock.in[data-i="${l.i}"]`);
      if (o && i) d += ngPath(ngSockAt(o), ngSockAt(i)) + ' ';
    }
    svg.querySelector('.wires').setAttribute('d', d);
    const w = NG.drag && NG.drag.kind === 'wire' ? NG.drag : null;
    let loose = '';
    if (w) {
      const s = $('ng-stage').getBoundingClientRect();
      const end = [w.x - s.left, w.y - s.top];
      const fixed = NG.els.get(w.node) && NG.els.get(w.node).querySelector(w.out ? `.sock.out[data-o="${w.n}"]` : `.sock.in[data-i="${w.n}"]`);
      if (fixed) loose = w.out ? ngPath(ngSockAt(fixed), end) : ngPath(end, ngSockAt(fixed));
    }
    svg.querySelector('.loose').setAttribute('d', loose);
    const cut = NG.drag && NG.drag.kind === 'cut' ? NG.drag.pts : null;
    svg.querySelector('.cut').setAttribute('d', cut && cut.length > 1 ? 'M' + cut.map((p) => p.join(',')).join(' L') : '');
  }
  function ngShowLive() {
    const made = NG.made, live = NG.live;
    const text = (r) => (live && r >= 0 && r < live.length ? (Math.round(live[r] * 100) / 100).toString() : '');
    for (const [id, el] of NG.els) {
      const outs = made && made.regs[id], ins = made && made.ins[id];
      for (const span of el.querySelectorAll('.gn-val')) {
        if (span.dataset.o != null) span.textContent = outs ? text(outs[+span.dataset.o]) : '';
        else span.textContent = ins ? text(ins[+span.dataset.i]) : '';
      }
    }
  }
  // Once a frame, while the page is up.
  function ngFrame() {
    if (NG.wiresDirty) { NG.wiresDirty = false; ngDrawWires(); }
    if (NG.liveDirty) { NG.liveDirty = false; ngShowLive(); }
  }

  // ── Adding, removing, wiring ───────────────────────────────────────────
  function ngAdd(type, wx, wy) {
    const node = PFG.create(type, ngNewId(), Math.round(wx), Math.round(wy));
    if (!node) return null;
    NG.graph.nodes.push(node);
    NG.sel = new Set([node.id]);
    ngChanged(true);
    return node;
  }
  function ngRemove(ids) {
    NG.graph.nodes = NG.graph.nodes.filter((n) => !ids.has(n.id));
    NG.graph.links = NG.graph.links.filter((l) => !ids.has(l.a) && !ids.has(l.b));
    NG.sel.clear();
    if (NG.learn && ids.has(NG.learn)) NG.learn = null;
    ngChanged(true);
  }
  function ngLink(a, o, b, i) {
    if (a === b) return;
    NG.graph.links = NG.graph.links.filter((l) => !(l.b === b && l.i === i));       // an input takes one wire
    NG.graph.links.push({ a, o, b, i });
    ngChanged(true);
  }
  function ngMenu(cx, cy) {
    const menu = $('ng-menu');
    const [wx, wy] = ngToWorld(cx, cy);
    menu.textContent = '';
    let group = '';
    for (const [type, T] of Object.entries(PFG.TYPES)) {
      if (T.group !== group) {
        group = T.group;
        const h = document.createElement('h3');
        h.textContent = group;
        menu.append(h);
      }
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = T.title;
      b.addEventListener('click', () => { menu.hidden = true; ngAdd(type, wx - 20, wy - 14); });
      menu.append(b);
    }
    menu.hidden = false;
    const s = $('ng-stage').getBoundingClientRect();
    menu.style.left = clamp(cx - s.left, 4, Math.max(4, s.width - menu.offsetWidth - 4)) + 'px';
    menu.style.top = clamp(cy - s.top, 4, Math.max(4, s.height - menu.offsetHeight - 4)) + 'px';
  }
  function ngFit() {
    if (!NG.graph.nodes.length) { NG.view = { x: 60, y: 40, z: 1 }; ngApplyView(); return; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of NG.graph.nodes) {
      const el = NG.els.get(n.id);
      x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y);
      x1 = Math.max(x1, n.x + (el ? el.offsetWidth : 180)); y1 = Math.max(y1, n.y + (el ? el.offsetHeight : 120));
    }
    const s = $('ng-stage').getBoundingClientRect();
    // The map and the scenes lie over the right-hand side: the nodes are framed in what is left of it.
    const wide = Math.max(260, s.width - 345);
    const z = clamp(Math.min((wide - 60) / (x1 - x0), (s.height - 60) / (y1 - y0)), 0.3, 1);
    NG.view = { z, x: (wide - (x1 - x0) * z) / 2 - x0 * z, y: (s.height - (y1 - y0) * z) / 2 - y0 * z };
    ngApplyView();
    ngSave();
  }
  // Something to start from: a controller to every panel, another shaped on its way, a wave across the room.
  function ngExample() {
    const G = { nodes: [], links: [] };
    const add = (type, x, y, p) => { const n = PFG.create(type, 'n' + (G.nodes.length + 1), x, y); Object.assign(n.p, p || {}); G.nodes.push(n); return n; };
    const wire = (a, o, b, i) => G.links.push({ a: a.id, o, b: b.id, i });
    const c1 = add('cc', 0, 0, { label: 'Controller 1', ch: 1, cc: 21 });
    const c2 = add('cc', 0, 225, { label: 'Controller 2', ch: 1, cc: 22 });
    const map = add('map', 260, 215, { in3: 0.2, in4: 0.8 });
    const smooth = add('smooth', 520, 250, { in1: 0.5 });
    const panel = add('panel', 0, 450);
    const lfo = add('lfo', 260, 480, { wave: 'sine', in0: 0.25 });
    const out = add('out', 780, 110);
    wire(c1, 0, out, 0);
    wire(c2, 0, map, 0);
    wire(map, 0, smooth, 0);
    wire(smooth, 0, out, 1);
    wire(panel, 1, lfo, 1);
    wire(lfo, 0, out, 2);
    NG.graph = G;
    NG.sel.clear();
    ngChanged(true);
    requestAnimationFrame(ngFit);
  }

  function ngOpen() {
    $('ng-hint').hidden = NG.graph.nodes.length > 0;
    ngRender();
    ngApplyView();
    NG.pending = 0;
    NG.made = PFG.compile(NG.graph);
    if (S.connected) { send({ c: 'graph', op: 'get' }); ngWatch(true); }
    if (S.connected && S.mode === 'demo') { NG.said = ''; byItself(() => ngApply(true)); }      // the demo's hub starts with none
    if (NG.made.errors.length) ngStatus(NG.made.errors[0].text, 'bad');
  }

  function wireNodes() {
    ngLoad();
    const stage = $('ng-stage');
    const ngCapture = (ev) => { try { stage.setPointerCapture(ev.pointerId); } catch (_) { /* not every pointer can be held */ } };
    $('page-nodes').addEventListener('click', () => setPage('nodes'));
    $('ng-add').addEventListener('click', (ev) => { const r = ev.target.getBoundingClientRect(); ngMenu(r.left, r.bottom + 6); });
    $('ng-fit').addEventListener('click', ngFit);
    $('ng-send').addEventListener('click', () => ngApply(true));
    $('ng-power').addEventListener('click', () => ngPower(!NG.on));
    $('ng-example').addEventListener('click', ngExample);
    $('ng-hint-example').addEventListener('click', ngExample);
    $('ng-clear').addEventListener('click', () => { NG.graph = { nodes: [], links: [] }; NG.sel.clear(); ngChanged(true); });
    $('ng-preview').addEventListener('change', () => ngWatch(true));
    $('ng-export').addEventListener('click', () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify({ nodes: NG.graph.nodes, links: NG.graph.links }, null, 1)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'patternflow-graph.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    });
    $('ng-import').addEventListener('change', async (ev) => {
      const f = ev.target.files[0];
      ev.target.value = '';
      if (!f) return;
      try {
        const g = JSON.parse(await f.text());
        if (!Array.isArray(g.nodes)) throw new Error('nodes');
        NG.graph = { nodes: g.nodes.filter((n) => PFG.TYPES[n.type] && n.p), links: Array.isArray(g.links) ? g.links : [] };
        NG.sel.clear();
        ngChanged(true);
        requestAnimationFrame(ngFit);
      } catch (_) { toast('That is not a graph file'); }
    });

    stage.addEventListener('pointerenter', () => { NG.mouse.over = true; });
    stage.addEventListener('pointerleave', () => { NG.mouse.over = false; });
    stage.addEventListener('pointerdown', (ev) => {
      NG.mouse.x = ev.clientX; NG.mouse.y = ev.clientY;
      // The scenes' card lies on the stage and is not of it: a press there is the card's (the stage took it for
      // the start of a drag and held the pointer, so no button on the card could be clicked, 2026-11-22).
      if (ev.target.closest('#ng-menu') || ev.target.closest('#ng-scn')) return;
      $('ng-menu').hidden = true;
      if (NG.open && !ev.target.closest('.gn-row.targets')) { NG.open = null; ngRender(); return; }
      if (ev.target.closest('.gn-row.targets')) return;
      // Cut Links, as in Blender: hold Ctrl and drag the right button across wires
      // (or the left button, starting on empty space).
      if (ev.ctrlKey && (ev.button === 2 || (ev.button === 0 && !ev.target.closest('.gn')))) {
        const r = stage.getBoundingClientRect();
        NG.drag = { kind: 'cut', pts: [[ev.clientX - r.left, ev.clientY - r.top]] };
        stage.classList.add('cutting');
        ngCapture(ev);
        ev.preventDefault();
        return;
      }
      const sock = ev.target.closest('.sock');
      const nodeEl = ev.target.closest('.gn');
      if (sock && nodeEl && ev.button === 0) {
        const id = nodeEl.dataset.id;
        if (sock.classList.contains('out')) NG.drag = { kind: 'wire', node: id, n: +sock.dataset.o, out: true, x: ev.clientX, y: ev.clientY };
        else {
          const was = ngWired(id, +sock.dataset.i);
          if (was) {                                 // pulled off: the wire comes along from its source
            NG.graph.links = NG.graph.links.filter((l) => l !== was);
            ngChanged(true);
            NG.drag = { kind: 'wire', node: was.a, n: was.o, out: true, x: ev.clientX, y: ev.clientY };
          } else NG.drag = { kind: 'wire', node: id, n: +sock.dataset.i, out: false, x: ev.clientX, y: ev.clientY };
        }
        ngCapture(ev);
        ev.preventDefault();
        NG.wiresDirty = true;
        stage.classList.add('dragging');           // a wire can be let go on a node that the scenes' card lies over
        return;
      }
      if (nodeEl) {
        const id = nodeEl.dataset.id;
        if (ev.shiftKey) { if (NG.sel.has(id)) NG.sel.delete(id); else NG.sel.add(id); }
        else if (!NG.sel.has(id)) NG.sel = new Set([id]);
        for (const [nid, el] of NG.els) el.classList.toggle('sel', NG.sel.has(nid));
        if (ev.target.closest('.gn-head') && ev.button === 0) {
          const [wx, wy] = ngToWorld(ev.clientX, ev.clientY);
          NG.drag = { kind: 'node', wx, wy, start: [...NG.sel].map((nid) => { const n = ngNode(nid); return [n, n.x, n.y]; }) };
          ngCapture(ev);
          ev.preventDefault();
        }
        return;
      }
      if (ev.button === 0 || ev.button === 1) {
        NG.drag = { kind: 'pan', sx: ev.clientX, sy: ev.clientY, vx: NG.view.x, vy: NG.view.y, moved: false };
        ngCapture(ev);
        if (ev.button === 1) ev.preventDefault();
      }
    });
    stage.addEventListener('pointermove', (ev) => {
      NG.mouse.x = ev.clientX; NG.mouse.y = ev.clientY;
      const d = NG.drag;
      if (!d) return;
      if (d.kind === 'pan') {
        if (Math.abs(ev.clientX - d.sx) + Math.abs(ev.clientY - d.sy) > 3) d.moved = true;
        NG.view.x = d.vx + ev.clientX - d.sx;
        NG.view.y = d.vy + ev.clientY - d.sy;
        ngApplyView();
      } else if (d.kind === 'node') {
        const [wx, wy] = ngToWorld(ev.clientX, ev.clientY);
        for (const [n, x, y] of d.start) {
          n.x = Math.round(x + wx - d.wx);
          n.y = Math.round(y + wy - d.wy);
          const el = NG.els.get(n.id);
          if (el) { el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; }
        }
        NG.wiresDirty = true;
      } else if (d.kind === 'wire') {
        d.x = ev.clientX; d.y = ev.clientY;
        NG.wiresDirty = true;
      } else if (d.kind === 'cut') {
        const r = stage.getBoundingClientRect();
        const p = [ev.clientX - r.left, ev.clientY - r.top], last = d.pts[d.pts.length - 1];
        if (Math.abs(p[0] - last[0]) + Math.abs(p[1] - last[1]) > 3) { d.pts.push(p); NG.wiresDirty = true; }
      }
    });
    const drop = (ev) => {
      const d = NG.drag;
      NG.drag = null;
      NG.wiresDirty = true;
      stage.classList.remove('dragging');
      if (!d) return;
      if (d.kind === 'cut') {
        stage.classList.remove('cutting');
        NG.cutAt = performance.now();              // the right button's menu is not wanted after this
        const gone = ev.type === 'pointerup' ? ngCutBy(d.pts) : [];
        if (gone.length) {
          NG.graph.links = NG.graph.links.filter((l) => !gone.includes(l));
          ngChanged(true);
        }
      } else if (d.kind === 'pan') {
        if (!d.moved && NG.sel.size) { NG.sel.clear(); for (const el of NG.els.values()) el.classList.remove('sel'); }
        ngSave();
      } else if (d.kind === 'node') { undoGraphMoved(); ngSave(); }
      else if (d.kind === 'wire' && ev.type === 'pointerup') {
        const hit = document.elementFromPoint(ev.clientX, ev.clientY);
        const sock = hit && hit.closest('.sock');
        const el = hit && hit.closest('.gn');
        if (sock && el) {
          if (d.out && sock.classList.contains('in')) ngLink(d.node, d.n, el.dataset.id, +sock.dataset.i);
          else if (!d.out && sock.classList.contains('out')) ngLink(el.dataset.id, +sock.dataset.o, d.node, d.n);
        } else if (el) {
          // Dropped on a node and not on a socket's dot. The socket meant is the one of the row the pointer is
          // on, or the nearest a little off it - not the node's first, which is where every near miss used to
          // go (2026-11-22). Only a drop nowhere near a socket (the node's head) takes the first free input.
          const kind = d.out ? 'in' : 'out';
          const row = hit.closest('.gn-row.' + kind);
          let sk = row && row.querySelector('.sock.' + kind);
          if (!sk) {
            let far = 18;
            for (const one of el.querySelectorAll('.sock.' + kind)) {
              const r = one.getBoundingClientRect();
              const off = Math.abs((r.top + r.bottom) / 2 - ev.clientY);
              if (off < far) { far = off; sk = one; }
            }
          }
          if (sk && d.out) ngLink(d.node, d.n, el.dataset.id, +sk.dataset.i);
          else if (sk) ngLink(el.dataset.id, +sk.dataset.o, d.node, d.n);
          else if (d.out) {
            const T = PFG.TYPES[ngNode(el.dataset.id).type];
            const free = T.ins.findIndex((_, i) => !ngWired(el.dataset.id, i));
            if (free >= 0) ngLink(d.node, d.n, el.dataset.id, free);
          }
        }
      }
    };
    stage.addEventListener('pointerup', drop);
    stage.addEventListener('pointercancel', drop);
    stage.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      if (ev.ctrlKey || (NG.drag && NG.drag.kind === 'cut') || performance.now() - (NG.cutAt || 0) < 400) return;      // that was a cut
      if (!ev.target.closest('.gn') && !ev.target.closest('#ng-scn')) ngMenu(ev.clientX, ev.clientY);
    });
    stage.addEventListener('dblclick', (ev) => { if (!ev.target.closest('.gn') && !ev.target.closest('#ng-menu') && !ev.target.closest('#ng-scn')) ngMenu(ev.clientX, ev.clientY); });
    stage.addEventListener('wheel', (ev) => {
      if (ev.target.closest('#ng-menu')) return;
      ev.preventDefault();
      const s = stage.getBoundingClientRect();
      const mx = ev.clientX - s.left, my = ev.clientY - s.top;
      const z = clamp(NG.view.z * Math.exp(-ev.deltaY * 0.0012), 0.3, 1.6);
      NG.view.x = mx - (mx - NG.view.x) * z / NG.view.z;
      NG.view.y = my - (my - NG.view.y) * z / NG.view.z;
      NG.view.z = z;
      ngApplyView();
      throttled('ngSave', ngSave, 400);
    }, { passive: false });
    document.addEventListener('keydown', (ev) => {
      if (S.page !== 'nodes' || $('help').open) return;
      const el = document.activeElement;
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) { if (ev.key === 'Escape') el.blur(); return; }
      const key = ev.key.toLowerCase();
      if (key === 'escape') { $('ng-menu').hidden = true; NG.learn = null; if (NG.open) { NG.open = null; ngRender(); } return; }
      if (!NG.mouse.over && document.activeElement !== stage) return;
      const cmdKey = ev.ctrlKey || ev.metaKey;
      const under = NG.mouse.over ? ngToWorld(NG.mouse.x, NG.mouse.y) : [null, null];
      if (key === 'a' && ev.shiftKey) { ev.preventDefault(); ngMenu(NG.mouse.x, NG.mouse.y); }
      else if (key === 'c' && cmdKey) { if (NG.sel.size) { NG.clip = ngCopy(NG.sel); toast(`Copied ${NG.clip.nodes.length} node${NG.clip.nodes.length === 1 ? '' : 's'}`); } }
      else if (key === 'x' && cmdKey) { if (NG.sel.size) { ev.preventDefault(); NG.clip = ngCopy(NG.sel); ngRemove(new Set(NG.sel)); } }
      else if (key === 'v' && cmdKey) { if (NG.clip) { ev.preventDefault(); ngPaste(NG.clip, under[0], under[1]); } }
      else if (key === 'd' && ev.shiftKey) { if (NG.sel.size) { ev.preventDefault(); ngPaste(ngCopy(NG.sel)); } }
      else if ((key === 'x' || key === 'delete' || key === 'backspace') && NG.sel.size) { ev.preventDefault(); ngRemove(new Set(NG.sel)); }
      else if (key === 'home') ngFit();
      else if (key === 'a' && !cmdKey) { NG.sel = new Set(ev.altKey ? [] : NG.graph.nodes.map((n) => n.id)); for (const [id, e2] of NG.els) e2.classList.toggle('sel', NG.sel.has(id)); }
    });
    new ResizeObserver(() => { NG.wiresDirty = true; }).observe(stage);
  }

  // ── Wiring the controls ────────────────────────────────────────────────
  function wire() {
    // Demo, pressed: this tab stays in the demo, hub on the cable or not, until USB or Wi-Fi is pressed.
    const toDemo = () => { setStayDemo(true); connect('demo'); };
    $('conn-demo').addEventListener('click', toDemo);
    $('conn-usb').addEventListener('click', () => linkUsb(false));
    $('conn-port').addEventListener('click', () => linkUsb(true));
    $('stage-lost-port').addEventListener('click', () => linkUsb(true));
    $('stage-lost-demo').addEventListener('click', toDemo);
    if ('serial' in navigator && typeof navigator.serial.addEventListener === 'function') {
      navigator.serial.addEventListener('connect', linkCable);
      navigator.serial.addEventListener('disconnect', (ev) => {
        const t = S.transport;
        if (t && t.name === 'usb' && ev.target === t.port) dropped(t, 'The USB connection dropped: the port is gone');
        usbMark();
      });
    }
    // Back at the page (the lid opened, the tab came to the front): look at once, not at the next turn of a slowed clock.
    document.addEventListener('visibilitychange', () => { if (!document.hidden && LINK.lost) linkLook(100); });
    $('conn-wifi').addEventListener('click', () => {
      let host = '192.168.66.1';
      try { host = localStorage.getItem('pfe-host') || host; } catch (_) { /* no storage here */ }
      const row = document.createElement('form');
      row.className = 'conn';
      row.innerHTML = `<input type="text" id="wifi-host" value="${host}" aria-label="Hub address" style="width:150px">` +
        `<button type="submit" class="btn small primary">Connect</button>`;
      const old = $('wifi-host');
      if (old) old.closest('form').remove();
      $('conn-status').after(row);
      row.querySelector('input').focus();
      row.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const h = row.querySelector('input').value.trim();
        row.remove();
        try { localStorage.setItem('pfe-host', h); } catch (_) { /* no storage here */ }
        setStayDemo(false);
        connect('wifi', h);
      });
    });

    $('cfg-speed').addEventListener('input', (ev) => {
      const v = +ev.target.value;
      $('cfg-speed-v').textContent = `${v} units/s`;
      throttled('speed', () => send({ c: 'cfg', speed: v }));
    });
    $('cfg-glide').addEventListener('input', (ev) => {
      const v = +ev.target.value;
      $('cfg-glide-v').textContent = v ? `${v} ms` : 'At once';
      throttled('glide', () => send({ c: 'cfg', glide: v }));
    });
    $('cfg-k4-pattern').addEventListener('click', () => send({ c: 'cfg', k4: true }));
    $('cfg-k4-knob').addEventListener('click', () => send({ c: 'cfg', k4: false }));
    for (const [id, key] of [['cfg-pmin', 'pmin'], ['cfg-pmax', 'pmax'], ['cfg-k4s', 'k4s']])
      $(id).addEventListener('change', (ev) => send({ c: 'cfg', [key]: +ev.target.value }));
    $('cfg-lock').addEventListener('change', (ev) => send({ c: 'cfg', lock: ev.target.checked }));

    $('demo-count').addEventListener('input', (ev) => { $('demo-count-v').textContent = `${ev.target.value}`; });
    $('demo-count').addEventListener('change', (ev) => {
      if (S.mode !== 'demo' || !S.transport) return;
      resetState();
      S.transport.boot(+ev.target.value);
    });
    for (const id of ['demo-lat', 'demo-loss'])
      $(id).addEventListener('input', () => {
        $('demo-lat-v').textContent = `${$('demo-lat').value} ms`;
        $('demo-loss-v').textContent = `${$('demo-loss').value} %`;
        if (S.mode === 'demo' && S.transport && S.transport.x) S.transport.applyNet();
      });
    $('demo-hub-restart').addEventListener('click', () => {
      if (S.mode !== 'demo' || !S.transport || !S.transport.x) return;
      S.transport.x.pfe_restart_hub();
      S.transport.send('{"c":"hello"}');
      log('', 'The hub was switched off and on. The layout and the rules come back from what was saved, and the panels go on showing what they showed.');
    });

    $('map-fit').addEventListener('click', () => (S.view === '3d' ? frame3() : fit()));
    $('view-2d').addEventListener('click', () => setView('2d'));
    $('view-3d').addEventListener('click', () => setView('3d'));
    $('map-arrange').addEventListener('change', (ev) => {
      if (ev.target.value) arrange(ev.target.value);
      ev.target.value = '';
    });
    // One button for all of them, on and off. What it says follows the
    // panels (any of them showing its colour = "off" is the next press), so
    // it is right after a reload, from a second console, or in the demo.
    $('map-identify').addEventListener('click', () => {
      send({ c: 'identify', uid: 'all', on: !anyIdentified() });
    });

    // Every connected panel's address, one a line, in the order of their
    // numbers: what a loop that pushes firmware to each of them reads.
    $('map-addresses').addEventListener('click', async () => {
      const list = [...S.panels.values()].filter((p) => p.on && !isScreen(p)).sort((a, b) => a.id - b.id);
      if (!list.length) { toast('No panels are connected.'); return; }
      const text = list.map((p) => p.ip).join('\n');
      for (const p of list) log('', `Panel ${p.id}  ${p.ip}  ${p.uid}  ${p.fw || '?'} ${p.var || ''}`);
      try {
        await navigator.clipboard.writeText(text + '\n');
        toast(`Copied the address of ${nOf(list.length, 'panel')}.`);
      } catch (_) {
        toast('Could not copy. The addresses are in the log below.');
      }
    });

    // The side column: where a value set in it goes - the selected panels, a wave to all, all at once, or
    // as a turn of the panel's own knob (the rules decide). Kept as it was left, in this browser. (It used
    // to begin at "Selected" on every load, and changed to a turn only when "Only along wires" was pressed
    // on: with the wires already on, nothing here said that the sliders reached one panel, and pressing
    // things until they did was how it was found out.)
    const setHow = (turn, scope) => {
      S.turn = turn;
      if (scope) S.scope = scope;
      try {
        localStorage.setItem('pfe-set-turn', S.turn ? '1' : '0');
        localStorage.setItem('pfe-set-scope', S.scope);
      } catch (_) { /* no storage here */ }
      renderSetHow();
    };
    try {
      S.turn = localStorage.getItem('pfe-set-turn') === '1';
      const sc = localStorage.getItem('pfe-set-scope');
      if (sc === 'one' || sc === 'wave' || sc === 'all') S.scope = sc;
    } catch (_) { /* no storage here */ }
    $('set-turn').addEventListener('click', () => setHow(true));
    for (const sc of ['one', 'wave', 'all']) $('scope-' + sc).addEventListener('click', () => setHow(false, sc));
    $('set-wait-stop').addEventListener('click', () => showControl({ op: 'stop' }, renderSetHow.showing || []));
    renderSetHow();
    $('p-pattern').addEventListener('change', (ev) => { stepHeld.delete('p-pattern'); setFromConsole({ pat: +ev.target.value }); });
    $('all-pattern').addEventListener('change', (ev) => { stepHeld.delete('all-pattern'); send({ c: 'set', to: 'all', pat: +ev.target.value }); });
    for (const [id, by] of [['prev', -1], ['next', 1]]) {
      $(`p-pattern-${id}`).addEventListener('click', () => stepPattern($('p-pattern'), by, (pat) => setFromConsole({ pat })));
      $(`all-pattern-${id}`).addEventListener('click', () => stepPattern($('all-pattern'), by, (pat) => send({ c: 'set', to: 'all', pat })));
    }
    $('all-bright').addEventListener('input', (ev) => {
      const v = +ev.target.value;
      $('all-bright-v').textContent = v;
      throttled('allBright', () => send({ c: 'set', to: 'all', br: v }), 120);
    });
    const edit = (what) => { const uid = selUid(); if (uid) send({ c: 'panel', uid, ...what }); };
    $('p-id').addEventListener('change', (ev) => edit({ id: clamp(Math.round(+ev.target.value) || 1, 1, 250) }));
    $('p-name').addEventListener('change', (ev) => edit({ name: ev.target.value }));
    $('p-x').addEventListener('change', (ev) => edit({ x: +ev.target.value || 0 }));
    $('p-y').addEventListener('change', (ev) => edit({ y: +ev.target.value || 0 }));
    $('p-z').addEventListener('change', (ev) => edit({ z: +ev.target.value || 0 }));
    for (const a of ['rx', 'ry', 'rz']) $('p-' + a).addEventListener('change', (ev) => edit({ [a]: +ev.target.value || 0 }));
    $('p-linked').addEventListener('change', (ev) => edit({ linked: ev.target.checked }));
    $('p-unwire').addEventListener('click', () => { const uid = selUid(); if (uid) send({ c: 'wire', clear: true, a: uid }); });
    // Number, name, place and turn: seldom looked at, so folded away, and as they were left.
    try { $('insp-more').open = localStorage.getItem('pfe-insp-more') === '1'; } catch (_) { /* no storage here */ }
    $('insp-more').addEventListener('toggle', () => {
      try { localStorage.setItem('pfe-insp-more', $('insp-more').open ? '1' : '0'); } catch (_) { /* no storage here */ }
    });
    $('map-wire').addEventListener('click', () => {
      S.wireMode = !S.wireMode;
      $('map-wire').setAttribute('aria-pressed', String(S.wireMode));
      canvas.style.cursor = S.wireMode ? 'crosshair' : '';
    });
    // What is asked of the chosen panel is asked of every chosen one; forgetting is for one at a time.
    $('p-identify').addEventListener('click', () => {
      const p = S.panels.get(S.sel);
      if (p) for (const q of pickedPanels()) send({ c: 'identify', uid: q.uid, on: !p.idf });
    });
    $('p-sleep').addEventListener('click', () => {
      const p = S.panels.get(S.sel);
      if (p) for (const q of pickedPanels()) send({ c: 'set', to: q.uid, sleep: !p.sl });
    });
    $('all-sleep').addEventListener('click', () => {
      const ps = [...S.panels.values()].filter((p) => p.on);
      send({ c: 'set', to: 'all', sleep: !(ps.length > 0 && ps.every((p) => p.sl)) });
    });
    $('p-reboot').addEventListener('click', () => { for (const q of pickedPanels()) send({ c: 'reboot', uid: q.uid }); });
    $('p-forget').addEventListener('click', () => { const uid = selUid(); if (uid) send({ c: 'forget', uid }); });
    $('p-power').addEventListener('click', () => {
      const uid = selUid();
      const t = S.transport;
      if (!uid || !t || t.name !== 'demo') return;
      const sim = t.sim(uid);
      if (sim < 0) return;
      t.x.pfe_power(sim, t.x.pfe_powered(sim) ? 0 : 1);
      renderInspector();
    });

    $('log-clear').addEventListener('click', () => { logEl.textContent = ''; logLast(null); LOG.unseen = 0; logOpenSays(); });
    $('log-line').addEventListener('click', () => logShow(!LOG.open));
    $('rules-fold').addEventListener('click', () => rulesShow(!$('rules-rest').classList.contains('open')));
    $('demo-play-btn').addEventListener('click', () => {
      demoPlay(!DEMO.auto);
      try { localStorage.setItem('pfe-demo-auto', DEMO.auto ? '1' : '0'); } catch (_) { /* no storage here */ }
    });
    // No panels on the hub yet: Setup is where new ones are brought in.
    $('stage-empty-go').addEventListener('click', () => {
      setPage('setup');
      const b = $('su-scan');
      b.classList.add('due');           // the button to press, marked until it is pressed
      b.scrollIntoView({ block: 'nearest' });
      b.focus();
    });
    $('log-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const text = $('log-input').value.trim();
      if (!text) return;
      try { JSON.parse(text); } catch (_) { toast('It has to be one line of JSON, for example {"c":"get"}'); return; }
      log('me', '→ ' + text);
      if (S.transport) S.transport.send(text);
      $('log-input').value = '';
    });

    wirePatterns();
    wireSetup();
    wireShows();
    wireShowPage();
    wireNodes();

    // Help: the steps from a box of panels to a show first (Getting started), then what is easy to
    // forget (the Stage, the MIDI numbers, the map's keys).
    const help = $('help');
    const helpTabs = ['start', 'link', 'map', 'patterns', 'nodes', 'midi'];
    const showHelp = (tab) => {
      setPressed(helpTabs.map((t) => 'help-tab-' + t), 'help-tab-' + tab);
      for (const t of helpTabs) $('help-' + t).hidden = t !== tab;
      if (tab === 'start') startNow();
      help.scrollTop = 0;
    };
    // Where things stand, beside the steps the console can tell: the link, the panels, the scenes.
    const startNow = () => {
      const t = S.transport && S.connected ? S.transport.name : '';
      $('start-now-link').textContent = t === 'demo' ? 'Now: the demo, virtual panels.' : t === 'usb' ? 'Now: connected over USB.'
        : t === 'wifi' ? 'Now: connected over Wi-Fi.' : 'Now: not connected.';
      const n = [...S.panels.values()].filter((p) => p.on).length;
      $('start-now-panels').textContent = !t ? '' : `Now: ${n} ${n === 1 ? 'panel' : 'panels'} on the hub.`;
      let kept = 0;
      for (let i = 0; i < 8; i++) if (scnUsed(i)) kept++;
      $('start-now-scenes').textContent = !t ? '' : `Now: ${kept} of 8 kept.`;
    };
    for (const t of helpTabs) $('help-tab-' + t).addEventListener('click', () => showHelp(t));
    // A step's button goes where that step is done.
    for (const b of document.querySelectorAll('#help-start [data-go]'))
      b.addEventListener('click', () => { help.close(); setPage(b.dataset.go); });
    // The hub's line in the top bar opens what it counts; a press anywhere else, or Esc, closes it.
    $('hub-sum').addEventListener('click', () => hubMore($('hub-more').hidden));
    document.addEventListener('pointerdown', (ev) => { if (!$('hub-more').hidden && !$('hub-stats').contains(ev.target)) hubMore(false); });
    document.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape' || $('hub-more').hidden) return;
      hubMore(false);
      $('hub-sum').focus();
    });
    // Colours: Auto follows the computer; Light or Dark stays so in this browser.
    for (const t of THEMES) $('theme-' + t).addEventListener('click', () => themeSet(t));
    themeShow();

    $('help-open').addEventListener('click', () => {
      showHelp(LINK.lost || LINK.deaf ? 'link'          // the hub is not there: what to do about that
        : S.page === 'nodes' ? 'nodes' : S.page === 'patterns' || S.page === 'shows' ? 'patterns' : help.dataset.last || 'start');
      help.showModal();
    });
    $('help-close').addEventListener('click', () => help.close());
    help.addEventListener('click', (ev) => { if (ev.target === help) help.close(); });      // beside the window
    help.addEventListener('close', () => { help.dataset.last = helpTabs.find((t) => !$('help-' + t).hidden) || 'start'; });

    new ResizeObserver(() => { resize(); S.cam.fitted = false; }).observe(canvas);
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', readColors);
    new MutationObserver(readColors).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  function frame(now) {
    if (S.transport && S.transport.tick) S.transport.tick();
    if (S.page === 'nodes') ngFrame();
    scrTick();
    scrFramePreviews(now);
    draw(now);
    linkWatch(now);
    requestAnimationFrame(frame);
  }

  // ── The screen: this computer as one of the panels ─────────────────────
  // A large screen on the computer the console runs on, in the ensemble as
  // one more panel. It speaks the panel link (PROTOCOL.md) as a panel does,
  // only down the console's own link: its REPORT and INFO go to the hub in
  // "dg" lines, and the hub's STATE comes back in them. So the hub numbers
  // it, places it, links it, keeps it in scenes and gives it a MIDI channel
  // like any panel, and what it shows is the hub's to say, not this page's.
  //
  // For a pattern number it draws a picture in this browser
  // (../screen/stage.js): the pattern's own JavaScript (JS), its high-res
  // shader twin (GLSL ES 3.00), or a wall shader. Pictures are kept by the
  // pattern's name (../screen/store.js), so a set of patterns given to the
  // panels in another order still finds them.
  const SCREEN_KEY = 'pfe-screen-panel';
  const PICS = window.PFScreenStore;
  // A screen is known by its uid, which begins 02 50 46 53: an address no
  // radio has. Its `ip` of 0.0.0.0 does not tell it apart, since a panel the
  // hub has not heard since it started has that too.
  const SCREEN_UID = '02504653';
  const isScreen = (p) => !!p && String(p.uid).toLowerCase().startsWith(SCREEN_UID);
  const SCR_RES_PRESETS = {
    '1920x1080': [1920, 1080],
    '1280x720': [1280, 720],
    '2560x1440': [2560, 1440],
    '3840x2160': [3840, 2160],
    '2048x1024': [2048, 1024],
    '1024x512': [1024, 512],
    '1080x1080': [1080, 1080],
    '1080x1920': [1080, 1920],
  };
  const SCR_SCALES = ['0.5', '0.75', '1', 'dpr'];
  const SCR = {
    on: false,               // this computer is a panel of the ensemble
    uid: '', uidBytes: null, v: 0,
    refused: false,          // the hub does not know "dg": its firmware is from before
    seq: 0, ack: 0, stSeq: -1, stAt: 0, boot: true, heard: false,
    pat: 0, patTouch: 0, knob: [500, 500, 500, 500], touch: [0, 0, 0, 0],
    shown: [0.5, 0.5, 0.5, 0.5], easedAt: 0, glide: 80, k4: false,
    id: 0, mark: false, bright: 0, brTold: 0, slTold: 0, asleep: false,
    said: 0, sayBy: 0, infoAt: 0, infoDue: true, born: performance.now(),
    set: {
      turn: 0, resMode: 'auto', resW: 1920, resH: 1080, scale: 'dpr',
      fit: 'contain', glslFit: 'full', upright: true, hud: true,
    },
    deck: { name: '', slots: [] },
    win: null, big: null, mini: null, dlg: null,
    pick: 0,                 // the knob the keys in its window turn
    named: false, leaving: 0, frames: 0, fpsAt: 0, fps: 60,
  };

  function scrKeep() {
    try { localStorage.setItem(SCREEN_KEY, JSON.stringify({ on: SCR.on, uid: SCR.uid, set: SCR.set })); } catch (_) { /* no storage here */ }
  }
  function scrLoad() {
    let kept = null;
    try { kept = JSON.parse(localStorage.getItem(SCREEN_KEY) || 'null'); } catch (_) { /* nothing kept */ }
    let uid = kept && /^[0-9a-f]{12}$/.test(kept.uid || '') ? kept.uid : '';
    if (!uid || !uid.startsWith(SCREEN_UID)) uid = SCREEN_UID + Array.from({ length: 4 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    SCR.uid = uid;
    SCR.uidBytes = Uint8Array.from(uid.match(/../g), (h) => parseInt(h, 16));
    SCR.v = parseInt(uid.slice(8), 16) || 1;
    SCR.on = !!(kept && kept.on);
    const set = (kept && kept.set) || {};
    if ([0, 90, 180, 270].includes(set.turn)) SCR.set.turn = set.turn;
    if (['auto', 'preset', 'custom'].includes(set.resMode)) SCR.set.resMode = set.resMode;
    if (Number.isFinite(+set.resW) && +set.resW >= 64 && +set.resW <= 4096) SCR.set.resW = Math.round(+set.resW);
    if (Number.isFinite(+set.resH) && +set.resH >= 64 && +set.resH <= 4096) SCR.set.resH = Math.round(+set.resH);
    // Migrate earlier aspect-only `shape` setting smoothly into resolution settings.
    if (!set.resMode && typeof set.shape === 'string' && set.shape) {
      const map = { '2:1': [2048, 1024], '16:9': [1920, 1080], '4:3': [1440, 1080], '1:1': [1080, 1080], '1:2': [1024, 2048] };
      if (map[set.shape]) { SCR.set.resMode = SCR_RES_PRESETS[`${map[set.shape][0]}x${map[set.shape][1]}`] ? 'preset' : 'custom'; [SCR.set.resW, SCR.set.resH] = map[set.shape]; }
      else {
        const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(set.shape);
        if (m && +m[1] > 0 && +m[2] > 0) {
          SCR.set.resMode = 'custom';
          const rw = +m[1], rh = +m[2];
          if (rw >= 64 && rh >= 64 && rw <= 4096 && rh <= 4096) { SCR.set.resW = Math.round(rw); SCR.set.resH = Math.round(rh); }
          else { const s = 1080 / Math.max(rw, rh); SCR.set.resW = clamp(Math.round(rw * s), 64, 4096); SCR.set.resH = clamp(Math.round(rh * s), 64, 4096); }
        }
      }
    }
    if (SCR_SCALES.includes(String(set.scale))) SCR.set.scale = String(set.scale);
    if (['contain', 'fit', 'cover', 'stretch'].includes(set.fit)) SCR.set.fit = set.fit;
    if (['full', 'panel'].includes(set.glslFit)) SCR.set.glslFit = set.glslFit;
    if (typeof set.upright === 'boolean') SCR.set.upright = set.upright;
    if (typeof set.hud === 'boolean') SCR.set.hud = set.hud;
  }

  function scrTargetRes() {
    if (SCR.set.resMode === 'auto') return [0, 0];
    return [clamp(Math.round(SCR.set.resW) || 1920, 64, 4096), clamp(Math.round(SCR.set.resH) || 1080, 64, 4096)];
  }
  function scrResPresetKey() {
    if (SCR.set.resMode === 'auto') return 'auto';
    if (SCR.set.resMode === 'custom') return 'custom';
    const key = `${SCR.set.resW}x${SCR.set.resH}`;
    return SCR_RES_PRESETS[key] ? key : 'custom';
  }
  function scrResLabel() {
    if (SCR.set.resMode === 'auto') {
      const s = SCR.win && !SCR.win.closed ? `${SCR.win.innerWidth}×${SCR.win.innerHeight}` : 'Window size';
      return SCR.set.scale === 'dpr' ? `Auto (${s}, HiDPI)` : `Auto (${s}, ${SCR.set.scale}×)`;
    }
    const [w, h] = scrTargetRes();
    return `${w}×${h}`;
  }

  // ── Its side of the panel link ──────────────────────────────────────────
  const scrB64 = (bytes) => btoa(String.fromCharCode(...bytes));
  function scrSay(bytes) {
    if (S.transport && S.connected) S.transport.send(JSON.stringify({ c: 'dg', v: SCR.v, d: scrB64(bytes) }));
  }
  function scrText(bytes, at, size, text) {
    let t = new TextEncoder().encode(String(text || ''));
    let n = Math.min(t.length, size - 1);
    while (n > 0 && n < t.length && (t[n] & 0xC0) === 0x80) n--;
    bytes.set(t.subarray(0, n), at);
  }
  const scrPanel = () => [...S.panels.values()].find((p) => p.uid === SCR.uid) || null;
  const scrPatternCount = () => Math.max(1, S.names.length, ...[...S.panels.values()].filter((p) => !isScreen(p)).map((p) => p.pc || 0));

  function scrFresh() {
    SCR.seq = 0; SCR.ack = 0; SCR.stSeq = -1; SCR.stAt = 0; SCR.boot = true; SCR.heard = false;
    SCR.touch = [0, 0, 0, 0]; SCR.patTouch = 0;
    SCR.born = performance.now();
    SCR.said = 0; SCR.sayBy = 0; SCR.infoAt = 0; SCR.infoDue = true;
    SCR.mark = false; SCR.asleep = false; SCR.brTold = 0; SCR.slTold = 0;
    SCR.refused = false;
  }

  function scrReport() {
    const b = new Uint8Array(37), d = new DataView(b.buffer);
    b.set([0x50, 0x46, 0x45, 1, 0x01]);
    b[5] = (SCR.boot ? 1 : 0) | (SCR.asleep ? 2 : 0);
    b.set(SCR.uidBytes, 6);
    SCR.seq = (SCR.seq + 1) & 0xFFFF;
    d.setUint16(12, SCR.seq, true);
    d.setUint16(14, SCR.ack, true);
    b[16] = SCR.pat;
    b[17] = SCR.patTouch;
    for (let k = 0; k < KNOBS; k++) { d.setUint16(18 + 2 * k, SCR.knob[k], true); b[26 + k] = SCR.touch[k]; }
    b[31] = clamp(Math.round(SCR.fps), 0, 255);
    d.setUint32(32, ((performance.now() - SCR.born) / 1000) >>> 0, true);
    b[36] = SCR.bright || 255;
    scrSay(b);
    SCR.said = performance.now();
    SCR.sayBy = Infinity;
  }

  function scrInfo() {
    const b = new Uint8Array(72);
    b.set([0x50, 0x46, 0x45, 1, 0x02]);
    b.set(SCR.uidBytes, 6);
    b[12] = SCR.pat;
    b[13] = clamp(scrPatternCount(), 0, 255);
    b[14] = 32;
    b[15] = 3;
    scrText(b, 16, 16, 'browser');
    scrText(b, 32, 16, 'screen');
    scrText(b, 48, 24, S.names[SCR.pat] || '');
    scrSay(b);
    SCR.infoAt = performance.now();
    SCR.infoDue = false;
  }

  function scrHear(b) {
    if (b.length < 8 || b[0] !== 0x50 || b[1] !== 0x46 || b[2] !== 0x45 || b[3] !== 1) return;
    if (b[4] === 0x11) {
      if (b[5] === 1 && b[6] === 0x50 && b[7] === 0x46) { scrFresh(); for (const st of [SCR.big, SCR.mini, SCR.dlg]) if (st) st.want = undefined; }
      return;
    }
    if (b[4] !== 0x10 || b.length < 32) return;
    const d = new DataView(b.buffer, b.byteOffset, b.byteLength), now = performance.now();
    const seq = d.getUint16(6, true);
    const newer = SCR.stSeq < 0 || (((seq - SCR.stSeq) << 16) >> 16) > 0 || now - SCR.stAt > 1500;
    SCR.stAt = now;
    if (!newer) return;
    if (seq !== SCR.stSeq) SCR.sayBy = Math.min(SCR.sayBy, now + 100);
    SCR.stSeq = seq;
    const flags = b[5];
    SCR.id = b[8];
    SCR.k4 = !!(flags & 1);
    SCR.mark = !!(flags & 4);
    if (flags & 8) SCR.infoDue = true;
    let patChanged = false;
    if (b[9] !== 0xFF && b[10] === SCR.patTouch && b[9] !== SCR.pat) { SCR.pat = b[9]; SCR.infoDue = true; patChanged = true; }
    for (let k = 0; k < KNOBS; k++) {
      if (b[22 + k] !== SCR.touch[k]) continue;
      const v = Math.min(1000, d.getUint16(14 + 2 * k, true));
      if (!SCR.heard) SCR.shown[k] = v / 1000;
      SCR.knob[k] = v;
    }
    SCR.glide = d.getUint16(26, true);
    const br = b.length > 32 ? b[32] : 0;
    if (br && br !== SCR.brTold) { SCR.brTold = br; SCR.bright = br; }
    const sl = b.length > 33 ? b[33] : 0;
    if (sl && sl !== SCR.slTold) {
      SCR.slTold = sl;
      if ((sl & 3) === 2) SCR.asleep = true;
      else if ((sl & 3) === 1) SCR.asleep = false;
      SCR.sayBy = Math.min(SCR.sayBy, now);
    }
    SCR.ack = seq;
    SCR.boot = false;
    SCR.heard = true;
    if (patChanged) {
      scrHudPattern();
      scrRender();
    }
  }

  // A hand at the screen itself: keys/wheel in its window.
  function scrHand(k, value) {
    SCR.knob[k] = clamp(Math.round(value), 0, 1000);
    SCR.touch[k] = (SCR.touch[k] + 1) & 255;
    SCR.asleep = false;
    SCR.sayBy = Math.min(SCR.sayBy, SCR.said + 33);
    const active = SCR.big || SCR.dlg || SCR.mini;
    const labels = active && active.stage ? active.stage.labels() : [];
    const name = labels[k] || `Knob ${k + 1}`;
    scrHud(`K${k + 1} ${name}: ${SCR.knob[k]}`);
  }
  function scrPickPattern(n) {
    const count = scrPatternCount();
    SCR.pat = ((n % count) + count) % count;
    SCR.patTouch = (SCR.patTouch + 1) & 255;
    SCR.infoDue = true;
    SCR.sayBy = Math.min(SCR.sayBy, SCR.said + 33);
    scrHudPattern();
    scrRender();
  }
  // Preview a pattern on this screen panel directly without turning/rippling other hardware panels.
  function scrPreviewPat(n) {
    const count = scrPatternCount();
    const next = ((n % count) + count) % count;
    if (SCR.on && S.connected && S.transport && scrPanel()) {
      send({ c: 'set', to: SCR.uid, pat: next });
    } else {
      SCR.pat = next;
      scrHudPattern();
      scrRedraw();
    }
  }

  function scrRefused() {
    if (SCR.refused) return;
    SCR.refused = true;
    log('err', 'This hub does not take a screen yet: its firmware is from before. Update the hub, or try the screen in the demo.');
    scrRender();
  }

  function scrTick() {
    if (!SCR.on || SCR.refused || !S.connected || !S.transport) return;
    const now = performance.now();
    if ((now >= SCR.sayBy && now - SCR.said >= 33) || now - SCR.said >= 500) scrReport();
    if (SCR.infoDue || now - SCR.infoAt >= 10000) scrInfo();
    if (!SCR.named) {
      const p = scrPanel();
      if (p && p.on) {
        SCR.named = true;
        if (!p.n) S.transport.send(JSON.stringify({ c: 'panel', uid: SCR.uid, name: 'Screen' }));
        scrRender();
        renderInspector();
      }
    }
  }

  function scrCloseWin() {
    const w = SCR.win;
    if (SCR.big && SCR.big.stage) SCR.big.stage.close();
    SCR.win = null;
    SCR.big = null;
    if (w && !w.closed) w.close();
    for (const pv of [SCR.mini, SCR.dlg]) if (pv && pv.mirror) pv.mirror.hidden = true;
    scrRedraw();
  }

  function scrJoin(on) {
    SCR.on = on;
    clearTimeout(SCR.leaving);
    if (on) {
      scrFresh();
      SCR.named = false;
    } else {
      scrCloseWin();
      const uid = SCR.uid;
      SCR.leaving = setTimeout(() => {
        const p = [...S.panels.values()].find((q) => q.uid === uid);
        if (!SCR.on && p && !p.on && S.transport) S.transport.send(JSON.stringify({ c: 'forget', uid }));
      }, 4200);
    }
    scrKeep();
    scrRender();
    renderInspector();
  }

  // ── Its pictures ────────────────────────────────────────────────────────
  const scrKeyOf = (name) => String(name || '').trim().toLowerCase();
  const scrByteLen = (s) => new TextEncoder().encode(s).length;
  // Symmetric match accounting for the panel link's 23-byte pattern name truncation.
  function scrSame(label, name) {
    const a = scrKeyOf(label), b = scrKeyOf(name);
    if (!a || !b) return false;
    if (a === b) return true;
    if (scrByteLen(b) >= 20 && a.startsWith(b)) return true;
    if (scrByteLen(a) >= 20 && b.startsWith(a)) return true;
    return false;
  }
  const scrNamed = (label) => S.names.some((n) => scrSame(label, n));
  function scrPatTitle(pat) {
    const slot = scrSlot(pat);
    // Numbered from 0, as everywhere else in the console. A slot kept under
    // the old 1-based stand-in name ("Pattern 3" for pattern 2) is unnamed.
    const label = slot && slot.label && !/^Pattern \d+$/.test(slot.label) ? slot.label : '';
    return S.names[pat] || label || `Pattern ${pat}`;
  }
  function scrSlot(pat) {
    const name = S.names[pat];
    if (!scrKeyOf(name)) return SCR.deck.slots[pat] || null;
    const named = SCR.deck.slots.find((s) => scrSame(s.label, name));
    if (named) return named;
    const placed = SCR.deck.slots[pat];
    if (placed && placed.pic && (!scrKeyOf(placed.label) || placed.label === `Pattern ${pat + 1}`)) { placed.label = name; return placed; }
    return null;
  }
  function scrEnsureSlot(pat) {
    let slot = scrSlot(pat);
    if (!slot) {
      slot = { id: PICS.newId(), label: S.names[pat] || `Pattern ${pat + 1}`, pic: null, was: null };
      const name = scrKeyOf(S.names[pat]);
      if (name) SCR.deck.slots.push(slot);
      else { while (SCR.deck.slots.length < pat) SCR.deck.slots.push({ id: PICS.newId(), label: '', pic: null, was: null }); SCR.deck.slots[pat] = slot; }
    }
    return slot;
  }
  function scrSaveDeck() {
    PICS.saveDeck(SCR.deck).catch(() => toast('This browser could not keep the pictures. They last until the page is closed.'));
    scrRender();
  }
  // Effective active mode for a picture: 'none' | 'js' | 'glsl' | 'wall'.
  function scrPicMode(pic) {
    if (!pic) return 'none';
    if (pic.kind === 'shader') return 'wall';
    if (pic.glsl && (pic.use !== 'code' || !pic.code)) return 'glsl';
    if (pic.code) return 'js';
    return 'none';
  }
  // The underlying panel picture (holding code/glsl), even if a wall shader is temporarily in its place.
  function scrOwnPanel(slot) {
    if (!slot) return null;
    if (slot.pic && slot.pic.kind !== 'shader') return slot.pic;
    if (slot.was && slot.was.kind !== 'shader') return slot.was;
    return null;
  }
  // Replace a slot's picture with a wall shader or black (saving the panel picture in `was`).
  function scrReplaceSlot(pat, pic) {
    const slot = scrEnsureSlot(pat);
    const prevOwn = scrOwnPanel(slot);
    if (pic && pic.kind === 'shader') {
      if (prevOwn) slot.was = prevOwn;
      slot.pic = PICS.tidyPic(pic);
    } else if (!pic) {
      if (slot.pic) slot.was = slot.pic;
      slot.pic = null;
    } else {
      slot.pic = PICS.tidyPic(pic);
    }
    scrSaveDeck();
  }
  // Update JS code or GLSL shader on a pattern slot without losing the other one or clobbering `was`.
  function scrPutText(pat, text, got, extra, activate) {
    const slot = scrEnsureSlot(pat);
    const clean = (got && got.cleaned != null) ? got.cleaned : text;
    if (got.what === 'wall') {
      scrReplaceSlot(pat, got.pic);
      return;
    }
    const own = scrOwnPanel(slot);
    const name = (own && own.name) || got.name || S.names[pat] || `Pattern ${pat + 1}`;
    let next;
    if (got.what === 'code') {
      next = { ...(own || {}), ...(extra || {}), kind: 'panel', name: got.name || name, code: clean };
      if (activate === 'js' || !next.glsl) next.use = 'code';
      else if (activate === 'keep' && own && own.use === 'code') next.use = 'code';
      else if (activate === 'keep' && own && own.glsl && own.use !== 'code') delete next.use;
    } else if (got.what === 'glsl') {
      next = { ...(own || {}), kind: 'panel', name, glsl: clean };
      if (activate === 'keep' && own && own.code && own.use === 'code') next.use = 'code';
      else delete next.use;
    } else {
      return;
    }
    // If a wall shader was currently replacing this slot, keep it in `was` so the user can return to it.
    if (slot.pic && slot.pic.kind === 'shader') slot.was = slot.pic;
    else if (slot.was && slot.was.kind !== 'shader') slot.was = null;
    slot.pic = PICS.tidyPic(next);
    scrSaveDeck();
  }
  function scrRemovePart(pat, part) {
    const slot = scrSlot(pat);
    const own = scrOwnPanel(slot);
    if (!slot || !own) return;
    const next = { ...own };
    if (part === 'js') delete next.code;
    else if (part === 'glsl') delete next.glsl;
    delete next.use;
    const tidied = PICS.tidyPic(next);
    if (slot.pic && slot.pic.kind !== 'shader') slot.pic = tidied;
    else if (slot.was && slot.was.kind !== 'shader') slot.was = tidied;
    scrSaveDeck();
    scrRedraw();
  }
  // Switch a pattern directly to 'js' or 'glsl'. Returns true if switched, false if missing (and opens editor).
  function scrSetMode(pat, mode, openIfMissing) {
    const slot = scrSlot(pat), pic = slot && slot.pic;
    const own = scrOwnPanel(slot);
    if (mode === 'js' && own && own.code) {
      const next = { ...own, use: 'code' };
      if (pic && pic.kind === 'shader') slot.was = pic;
      slot.pic = PICS.tidyPic(next);
      scrSaveDeck();
      scrRedraw();
      if (pat === SCR.pat) scrHudPattern();
      return true;
    }
    if (mode === 'glsl' && own && own.glsl) {
      const next = { ...own };
      delete next.use;
      if (pic && pic.kind === 'shader') slot.was = pic;
      slot.pic = PICS.tidyPic(next);
      scrSaveDeck();
      scrRedraw();
      if (pat === SCR.pat) scrHudPattern();
      return true;
    }
    if (openIfMissing) {
      // Not there yet: the pictures window, at this pattern, with the box to paste it into.
      scrSetupOpen(pat);
      $('scrs-paste').focus();
    }
    return false;
  }
  function scrAllMode(mode) {
    let changed = 0;
    const count = scrPatternCount();
    for (let i = 0; i < count; i++) {
      const slot = scrSlot(i), own = scrOwnPanel(slot);
      if (!slot || !own) continue;
      if (mode === 'js' && own.code) {
        const next = { ...own, use: 'code' };
        if (slot.pic && slot.pic.kind === 'shader') slot.was = slot.pic;
        slot.pic = PICS.tidyPic(next);
        changed++;
      } else if (mode === 'glsl' && own.glsl) {
        const next = { ...own };
        delete next.use;
        if (slot.pic && slot.pic.kind === 'shader') slot.was = slot.pic;
        slot.pic = PICS.tidyPic(next);
        changed++;
      }
    }
    if (changed) {
      scrSaveDeck();
      scrRedraw();
      scrHudPattern();
      toast(`Switched ${nOf(changed, 'pattern')} to ${mode.toUpperCase()} mode.`);
    } else {
      toast(mode === 'glsl' ? 'No patterns have a GLSL shader yet. Use AI Prompt to create one.' : 'No patterns have JS code yet.');
    }
  }
  function scrSpare() {
    const out = [];
    for (const s of SCR.deck.slots) if (s.pic && s.pic.kind === 'shader' && !scrNamed(s.label)) out.push(s.pic);
    for (const pic of PICS.builtIn()) if (pic.kind === 'shader' && !out.some((q) => q.name === pic.name)) out.push(pic);
    return out;
  }

  // Merge an imported deck: matches by symmetric name and preserves existing GLSL/JS counterparts!
  function scrTakeDeck(deck) {
    let took = 0, spare = 0;
    for (const d of deck.slots) {
      if (!d.pic || !d.label) continue;
      let slot = SCR.deck.slots.find((q) => scrSame(q.label, d.label));
      if (!slot) { slot = { id: PICS.newId(), label: d.label, pic: null, was: null }; SCR.deck.slots.push(slot); }
      const cur = slot.pic;
      if (cur && cur.kind !== 'shader' && d.pic.kind !== 'shader') {
        const merged = {
          ...cur, ...d.pic,
          code: d.pic.code || cur.code,
          glsl: d.pic.glsl || cur.glsl,
        };
        if (d.pic.use === 'code' || (!d.pic.glsl && cur.use === 'code')) merged.use = 'code';
        else if (d.pic.glsl && d.pic.use !== 'code') delete merged.use;
        slot.pic = PICS.tidyPic(merged);
      } else {
        if (cur && JSON.stringify(cur) !== JSON.stringify(d.pic)) slot.was = cur;
        slot.pic = PICS.tidyPic(d.pic);
      }
      took++;
      if (!scrNamed(d.label)) spare++;
    }
    if (took) scrSaveDeck();
    scrRedraw();
    toast(!took ? 'No pictures found in that deck.' : `Imported ${nOf(took, 'picture')}${spare ? ` (${spare} not in current panel set, kept for later)` : ''}.`);
  }
  function scrExportDeck() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([PICS.deckToFile(SCR.deck)], { type: 'application/json' }));
    a.download = `patternflow-pc-screen-${new Date().toISOString().slice(0, 10)}.deck.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('Exported screen deck (.deck.json).');
  }
  function scrRedraw() {
    for (const st of [SCR.big, SCR.mini, SCR.dlg]) if (st) st.want = undefined;
    scrRender();
  }

  // ── Drawing it: popup window + live mirrored/direct previews ────────────
  function scrEase() {
    const now = performance.now(), dt = Math.min(0.25, (now - SCR.easedAt) / 1000);
    SCR.easedAt = now;
    const f = SCR.glide > 0 ? 1 - Math.exp(-dt / (SCR.glide / 3000)) : 1;
    for (let k = 0; k < KNOBS; k++) {
      const to = SCR.knob[k] / 1000;
      SCR.shown[k] = Math.abs(to - SCR.shown[k]) < 1e-4 ? to : SCR.shown[k] + (to - SCR.shown[k]) * f;
    }
  }

  // The picture always fills the window. A quarter turn swaps its sides
  // before it is turned, so a turned picture fills the window too. The
  // chosen resolution says how many pixels a shader draws, not the
  // picture's shape: that is always the window's, as it stands turned.
  function scrPlace(st, W, H) {
    if (!W || !H) return;
    const quarter = SCR.set.turn % 180 !== 0;
    const ew = quarter ? H : W, eh = quarter ? W : H;
    Object.assign(st.host.style, {
      width: `${ew}px`, height: `${eh}px`,
      left: `${(W - ew) / 2}px`, top: `${(H - eh) / 2}px`,
      transform: SCR.set.turn ? `rotate(${SCR.set.turn}deg)` : '',
    });
    st.W = W; st.H = H; st.frame = [ew, eh]; st.placed = JSON.stringify(SCR.set);
    scrLayout(st);
  }
  // A chosen resolution, as that many pixels at the shape of the picture.
  function scrFrameRes(ew, eh) {
    const [rw, rh] = scrTargetRes();
    if (!(rw > 0 && rh > 0) || !(ew > 0 && eh > 0)) return [0, 0];
    const s = Math.sqrt((rw * rh) / (ew * eh));
    return [clamp(Math.round(ew * s), 64, 4096), clamp(Math.round(eh * s), 64, 4096)];
  }
  function scrLayout(st) {
    const [rw, rh] = st.frame ? scrFrameRes(st.frame[0], st.frame[1]) : [0, 0];
    st.stage.layout(SCR.set.fit, SCR.set.upright, {
      resW: rw,
      resH: rh,
      scale: SCR.set.scale,
      glslFit: SCR.set.glslFit,
      previewCap: st !== SCR.big,
    });
  }

  function scrMark(st) {
    const want = SCR.mark ? SCR.id : 0;
    if (st.marked === want) return;
    st.marked = want;
    if (!st.markEl) {
      st.markEl = st.host.ownerDocument.createElement('div');
      st.markEl.style.cssText = 'position:absolute;inset:0;margin:auto;height:62%;aspect-ratio:1;z-index:2';
      st.host.append(st.markEl);
    }
    st.markEl.hidden = !want;
    if (!want) return;
    const mark = idMark(want);
    st.markEl.style.background = mark.colour;
    st.markEl.style.borderRadius = mark.shape === 'circle' ? '50%' : '0';
    st.markEl.style.clipPath = mark.shape === 'triangle' ? 'polygon(50% 4%, 100% 96%, 0 96%)' : '';
  }

  function scrRest(st) {
    if (!st || st.resting) return;
    st.resting = true;
    st.stage.close();
    st.want = undefined;
    st.said = undefined;
  }

  function scrEnsureMirror(pv) {
    if (pv.mirror) return;
    const c = document.createElement('canvas');
    c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';   // no display: it would beat hidden
    c.hidden = true;
    pv.host.append(c);
    pv.mirror = c;
    pv.mctx = c.getContext('2d');
  }

  // Zero-cost live mirror from the open screen window onto visible console previews.
  function scrMirrorFromBig() {
    if (!SCR.big || !SCR.win || SCR.win.closed) return;
    const src = SCR.big.stage.canvas;
    const isPx = SCR.big.stage.way === 'code';
    const bw = SCR.big.host.clientWidth || 1, bh = SCR.big.host.clientHeight || 1;
    const targets = [];
    if ($('scr-setup').open && SCR.dlg) targets.push(SCR.dlg);
    if (S.page === 'stage' && !$('insp-screen').hidden && SCR.mini) targets.push(SCR.mini);
    for (const pv of targets) {
      scrRest(pv);
      const outer = pv.host.parentElement;
      const W = outer.clientWidth, H = outer.clientHeight;
      if (!W || !H) continue;
      if (pv.W !== W || pv.H !== H || pv.placed !== JSON.stringify(SCR.set)) scrPlace(pv, W, H);
      scrEnsureMirror(pv);
      pv.host.style.opacity = SCR.big.host.style.opacity || '1';
      scrMark(pv);
      if (pv.label) { pv.label.textContent = SCR.big.said || ''; pv.label.hidden = !SCR.big.said; }
      if (!src || !src.width || !src.height || SCR.asleep || !SCR.on) {
        pv.mirror.hidden = true;
        continue;
      }
      const cw = pv.host.clientWidth || 1;
      const sl = parseFloat(src.style.left) || 0, stp = parseFloat(src.style.top) || 0;
      const sw = src.clientWidth || bw, sh = src.clientHeight || bh;
      const mw = isPx ? src.width : Math.min(src.width, Math.max(64, Math.round(cw * 1.5)));
      const mh = isPx ? src.height : Math.max(1, Math.round(mw * src.height / src.width));
      if (pv.mirror.width !== mw || pv.mirror.height !== mh) { pv.mirror.width = mw; pv.mirror.height = mh; }
      pv.mirror.style.cssText = `position:absolute;left:${(sl / bw) * 100}%;top:${(stp / bh) * 100}%;width:${(sw / bw) * 100}%;height:${(sh / bh) * 100}%`
        + (src.style.transform ? `;transform:${src.style.transform}` : '')
        + (isPx ? ';image-rendering:pixelated' : '');
      pv.mirror.hidden = false;
      try {
        pv.mctx.imageSmoothingEnabled = !isPx;
        pv.mctx.clearRect(0, 0, mw, mh);
        pv.mctx.drawImage(src, 0, 0, mw, mh);
      } catch (_) { /* window mid-close */ }
    }
  }

  function scrDraw(st, ms) {
    if (!st) return;
    if (st.mirror) st.mirror.hidden = true;
    st.resting = false;
    const outer = st.host.parentElement;
    const W = outer.clientWidth, H = outer.clientHeight;
    if (!W || !H) return;
    const dt = st.last ? Math.min(0.1, (ms - st.last) / 1000) : 0;
    st.last = ms;
    if (st.W !== W || st.H !== H || st.placed !== JSON.stringify(SCR.set)) scrPlace(st, W, H);
    scrEase();
    const slot = scrSlot(SCR.pat);
    const pic = SCR.asleep || !SCR.on ? null : (slot && slot.pic) || null;
    if (st.want !== pic) {
      st.want = pic;
      st.err = pic ? st.stage.open(pic) : (st.stage.close(), '');
      st.began = ms;
      scrLayout(st);
      st.said = undefined;
    }
    const known = [SCR.heard, SCR.heard, SCR.heard, SCR.heard && !SCR.k4];
    const wrong = st.stage.frame(dt, (ms - (st.began || ms)) / 1000, SCR.shown, known);
    if (wrong) { st.err = wrong; st.said = undefined; }
    else if (pic && !st.err) scrThumbTake(st);
    if (st === SCR.big) scrMirrorFromBig();
    scrMark(st);
    const light = SCR.bright ? SCR.bright / 255 : 1;
    if (st.light !== light) { st.light = light; st.host.style.opacity = String(light); }
    const text = !SCR.on ? '' : SCR.asleep ? 'Asleep.' : st.err ? st.err.replace(/[.\s]*$/, '.')
      : pic ? '' : `No picture for ${scrPatTitle(SCR.pat)}.`;
    if (st.said !== text) {
      st.said = text;
      if (st.label) { st.label.textContent = text; st.label.hidden = !text; }
      if (st === SCR.big && text) {
        st.label.style.opacity = '1';
        clearTimeout(st.fade);
        st.fade = setTimeout(() => { st.label.style.opacity = '0'; }, 6000);
      }
      scrSays();
    }
  }

  // The screen's picture for its tile on the map. A WebGL picture is gone once its frame is shown, so it is
  // copied small right after a frame, from whichever of the screen's pictures this page is drawing (its
  // window, or the preview beside the map). The map shows it while the copies keep coming.
  const SCR_THUMB = { c: null, g: null, at: 0, px: false };
  function scrThumbTake(st) {
    const src = st.stage.canvas, now = performance.now();
    if (!src || !src.width || !src.height || now - SCR_THUMB.at < 60) return;     // 15 a second is plenty for a tile
    const turned = /rotate\(90deg\)/.test(src.style.transform);                    // a panel's picture laid on its side
    const sw = turned ? src.height : src.width, sh = turned ? src.width : src.height;
    const s = Math.min(1, 256 / sw, 144 / sh), w = Math.max(1, Math.round(sw * s)), h = Math.max(1, Math.round(sh * s));
    if (!SCR_THUMB.c) { SCR_THUMB.c = document.createElement('canvas'); SCR_THUMB.g = SCR_THUMB.c.getContext('2d'); }
    const c = SCR_THUMB.c, g = SCR_THUMB.g;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    SCR_THUMB.px = st.stage.way === 'code';
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = !SCR_THUMB.px;
    g.clearRect(0, 0, w, h);
    try {
      if (turned) { g.translate(w, 0); g.rotate(Math.PI / 2); g.drawImage(src, 0, 0, h, w); }
      else g.drawImage(src, 0, 0, w, h);
    } catch (_) { return; }     // its window mid-close
    SCR_THUMB.at = now;
  }
  // Draws this computer's screen picture into a box on the map (contained), if it is coming: true if drawn.
  function scrThumbOn(p, x, y, w, h) {
    const c = SCR_THUMB.c;
    if (!c || p.uid !== SCR.uid || !SCR.on || SCR.asleep || performance.now() - SCR_THUMB.at > 400) return false;
    const s = Math.min(w / c.width, h / c.height), dw = c.width * s, dh = c.height * s;
    pen.imageSmoothingEnabled = !SCR_THUMB.px;
    pen.drawImage(c, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    pen.imageSmoothingEnabled = true;
    return true;
  }

  function scrFramePreviews(now) {
    const winOpen = !!(SCR.win && !SCR.win.closed);
    if (winOpen) {
      scrRest(SCR.mini);
      scrRest(SCR.dlg);
      return;
    }
    const dlgOpen = $('scr-setup').open;
    const miniVis = S.page === 'stage' && !$('insp-screen').hidden;
    if (dlgOpen && SCR.dlg) {
      scrRest(SCR.mini);
      scrDraw(SCR.dlg, now);
    } else if (miniVis && SCR.mini) {
      scrRest(SCR.dlg);
      scrDraw(SCR.mini, now);
    } else {
      scrRest(SCR.mini);
      scrRest(SCR.dlg);
    }
  }

  // Brief unobtrusive HUD inside the popup screen window.
  let scrHudTimer = 0;
  function scrHud(text) {
    if (!SCR.set.hud || !SCR.big || !SCR.big.hudEl) return;
    SCR.big.hudEl.textContent = text;
    SCR.big.hudEl.style.opacity = '0.92';
    clearTimeout(scrHudTimer);
    scrHudTimer = setTimeout(() => { if (SCR.big && SCR.big.hudEl) SCR.big.hudEl.style.opacity = '0'; }, 1800);
  }
  function scrHudPattern() {
    const slot = scrSlot(SCR.pat), pic = slot && slot.pic;
    const mode = scrPicMode(pic);
    const tag = mode === 'glsl' ? 'GLSL' : mode === 'js' ? 'JS' : mode === 'wall' ? 'Wall' : 'Empty';
    scrHud(`${SCR.pat} · ${scrPatTitle(SCR.pat)}  [${tag}]`);
  }

  function scrOpen() {
    if (SCR.win && !SCR.win.closed) { SCR.win.focus(); return; }
    const [rw, rh] = scrTargetRes();
    let pw = 1280, ph = 720;
    if (rw > 0 && rh > 0) {
      const s = Math.min(1280 / rw, 760 / rh, 1);
      pw = Math.max(420, Math.round(rw * s));
      ph = Math.max(300, Math.round(rh * s));
    }
    const w = window.open('', 'pfe-console-screen', `popup,width=${pw},height=${ph}`);
    if (!w) { toast('Pop-up blocked by the browser. Allow pop-ups for this page and click Open screen again.'); return; }
    const doc = w.document;
    doc.open();
    doc.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Patternflow Ensemble · Screen</title><style>'
      + 'html,body{margin:0;height:100%;background:#000;overflow:hidden}'
      + '#area{position:absolute;overflow:hidden;background:#000}'
      + '#label{position:fixed;left:0;right:0;bottom:28px;text-align:center;color:#8a8478;font:15px/1.4 system-ui,sans-serif;pointer-events:none;transition:opacity .8s}'
      + '#hud{position:fixed;left:20px;bottom:16px;padding:5px 10px;border-radius:6px;background:rgba(12,11,9,.72);color:#EDE7DB;font:13px/1.35 ui-monospace,Consolas,monospace;pointer-events:none;opacity:0;transition:opacity .45s;text-shadow:0 1px 2px #000}'
      + '#hint{position:fixed;right:18px;bottom:14px;color:#8a8478;font:12px/1.3 ui-monospace,Consolas,monospace;pointer-events:none;transition:opacity .6s}'
      + 'body.idle{cursor:none}'
      + '</style></head><body><div id="area"></div><div id="label" hidden></div><div id="hud"></div><div id="hint">F fullscreen · ←→ pattern · 1-4 ↑↓ knobs · M JS/GLSL · S pictures</div></body></html>');
    doc.close();
    const area = doc.getElementById('area');
    SCR.win = w;
    SCR.big = { stage: window.PFStage(area), host: area, label: doc.getElementById('label'), hudEl: doc.getElementById('hud'), want: undefined, err: '' };
    setTimeout(() => { const hint = doc.getElementById('hint'); if (hint) hint.style.opacity = '0'; }, 6000);
    const full = () => {
      if (doc.fullscreenElement) doc.exitFullscreen();
      else doc.documentElement.requestFullscreen().catch(() => {});
    };
    w.addEventListener('dblclick', full);
    w.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (key === 'f') full();
      else if (key === 'ArrowRight') scrPickPattern(SCR.pat + 1);
      else if (key === 'ArrowLeft') scrPickPattern(SCR.pat - 1);
      else if (/^[1-4]$/.test(key)) {
        SCR.pick = +key - 1;
        const labels = SCR.big && SCR.big.stage ? SCR.big.stage.labels() : [];
        scrHud(`K${SCR.pick + 1} ${labels[SCR.pick] || `Knob ${SCR.pick + 1}`}: ${SCR.knob[SCR.pick]}`);
      } else if (key === 'ArrowUp' || key === 'ArrowDown') {
        scrHand(SCR.pick, SCR.knob[SCR.pick] + (key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 6 : 1) * 1000 / 32);
      } else if (key === 'm') {
        const slot = scrSlot(SCR.pat), own = scrOwnPanel(slot);
        if (own && own.code && own.glsl) {
          const cur = scrPicMode(slot && slot.pic);
          scrSetMode(SCR.pat, cur === 'glsl' ? 'js' : 'glsl', false);
        } else {
          scrHud('M switches between JS and GLSL once it has both. S opens its pictures');
        }
      } else if (key === 's') {
        window.focus();
        scrSetupOpen();
      } else return;
      e.preventDefault();
    });
    w.addEventListener('wheel', (e) => {
      scrHand(SCR.pick, SCR.knob[SCR.pick] + (e.deltaY < 0 ? 1 : -1) * 1000 / 32);
    }, { passive: true });
    let idle = 0;
    w.addEventListener('pointermove', () => {
      doc.body.classList.remove('idle');
      clearTimeout(idle);
      idle = setTimeout(() => doc.body.classList.add('idle'), 2500);
    });
    w.addEventListener('pagehide', () => {
      if (SCR.win === w) {
        if (SCR.big && SCR.big.stage) SCR.big.stage.close();
        SCR.win = null;
        SCR.big = null;
        for (const pv of [SCR.mini, SCR.dlg]) if (pv && pv.mirror) pv.mirror.hidden = true;
        scrRender();
      }
    });
    const loop = (ms) => {
      if (SCR.win !== w || w.closed) return;
      scrTick();
      scrDraw(SCR.big, ms);
      SCR.frames++;
      w.requestAnimationFrame(loop);
    };
    w.requestAnimationFrame(loop);
    scrHudPattern();
    scrRender();
  }

  // ── What the console says of it ─────────────────────────────────────────
  function scrActiveStage() {
    if (SCR.win && !SCR.win.closed && SCR.big) return SCR.big;
    if ($('scr-setup').open && SCR.dlg && !SCR.dlg.resting) return SCR.dlg;
    if (SCR.mini && !SCR.mini.resting) return SCR.mini;
    return SCR.big || SCR.dlg || SCR.mini;
  }

  // What draws a pattern on this screen, and in words. 'black' is a pattern
  // given nothing on purpose (Wall / black); 'none' is one never given a picture.
  function scrDrawnBy(pat) {
    const slot = scrSlot(pat), pic = slot && slot.pic, own = scrOwnPanel(slot);
    let mode = scrPicMode(pic);
    if (mode === 'none' && slot && slot.was) mode = 'black';
    return {
      mode, hasJs: !!(own && own.code), hasGlsl: !!(own && own.glsl), wall: mode === 'wall' ? pic.name : '',
      words: mode === 'glsl' ? 'Drawn by its GLSL shader' : mode === 'js' ? 'Drawn by its JS code'
        : mode === 'wall' ? `A wall shader in its place, ${pic.name}` : mode === 'black' ? 'Black on this screen' : 'Nothing to draw yet',
    };
  }
  function scrMissing() {
    const out = [];
    for (let i = 0, n = scrPatternCount(); i < n; i++) if (scrDrawnBy(i).mode === 'none') out.push(i);
    return out;
  }

  function scrMetaUpdate() {
    const winOpen = !!(SCR.win && !SCR.win.closed);
    const st = scrActiveStage();
    const by = scrDrawnBy(SCR.pat);
    const [rw, rh] = scrTargetRes();
    const sz = st && st.stage ? st.stage.size : [0, 0];
    let resText = '';
    if (by.mode === 'js') resText = sz[0] ? `${sz[0]}×${sz[1]} grid` : '128×64 grid';
    else if (by.mode === 'glsl' || by.mode === 'wall') resText = sz[0] ? `${sz[0]}×${sz[1]}` : (rw > 0 ? `${rw}×${rh}` : scrResLabel());
    const tag = { glsl: 'GLSL', js: 'JS', wall: 'Wall', black: 'Black', none: 'No picture' }[by.mode];
    const badge = resText ? `${tag} · ${resText}` : tag;
    const el = $('scr-mode-badge');
    if (el.textContent !== badge) el.textContent = badge;
    el.classList.toggle('none', by.mode === 'none');

    if ($('scr-setup').open) {
      const p = scrPanel();
      const head = [
        p && p.on ? `Panel ${p.id}` : (SCR.on ? 'Joining …' : 'Not in the ensemble yet'),
        winOpen ? `window open, ${Math.round(SCR.fps)} fps` : 'window closed',
      ].join(' · ');
      if ($('scrs-status').textContent !== head) $('scrs-status').textContent = head;
      const cur = SCRS.pat >= 0 ? SCRS.pat : SCR.pat;
      const shown = cur === SCR.pat ? by : scrDrawnBy(cur);
      const parts = [shown.words];
      if (cur === SCR.pat && resText) parts.push(shown.mode === 'js' ? resText : `drawn at ${resText}`);
      parts.push(winOpen ? `window ${SCR.win.innerWidth}×${SCR.win.innerHeight}` : 'window closed');
      const line = parts.join(' · ');
      if ($('scrs-meta').textContent !== line) $('scrs-meta').textContent = line;
      const sum = `${scrResLabel()} · ${SCR.set.turn}°`;
      if ($('scrs-display-sum').textContent !== sum) $('scrs-display-sum').textContent = sum;
    }
  }

  function scrSays() {
    const st = scrActiveStage();
    const p = scrPanel();
    const lines = [];
    if (SCR.refused) lines.push('This hub does not take a screen yet. Update the hub\'s firmware.');
    else if (!S.connected) lines.push('Not connected to a hub.');
    else if (!p || !p.on) lines.push('Joining …');
    // "No picture for …" is said once, by the line with the button under the picture.
    if (st && st.said && scrDrawnBy(SCR.pat).mode !== 'none') lines.push(st.said);
    if (SCR.win && !SCR.win.closed) lines.push('The window is open. F or a double-click there for full screen.');
    const text = lines.join(' ');
    if ($('scr-says').textContent !== text) $('scr-says').textContent = text;
  }

  function scrApplyModeButtons(jsBtn, glslBtn, pat) {
    const by = scrDrawnBy(pat);
    jsBtn.setAttribute('aria-pressed', String(by.mode === 'js'));
    glslBtn.setAttribute('aria-pressed', String(by.mode === 'glsl'));
    jsBtn.classList.toggle('missing', !by.hasJs);
    glslBtn.classList.toggle('missing', !by.hasGlsl);
    jsBtn.textContent = by.hasJs ? 'JS' : '+ JS';
    glslBtn.textContent = by.hasGlsl ? 'GLSL' : '+ GLSL';
    jsBtn.title = by.hasJs ? 'Draw it with its JavaScript, the panel\'s own grid' : 'No JS code yet: paste it';
    glslBtn.title = by.hasGlsl ? 'Draw it with its GLSL shader, at the screen\'s resolution' : 'No GLSL shader yet: paste one, or have an AI write it from the JS';
  }

  function scrRender() {
    const p = scrPanel();
    const here = !!(p && p.on);
    const winOpen = !!(SCR.win && !SCR.win.closed);
    const missing = scrMissing(), count = scrPatternCount();

    // The Setup page: the button, and once it is added, three steps that light up as they are done.
    const join = $('scr-join');
    join.textContent = SCR.on ? 'Remove this computer' : 'Add this computer';
    join.disabled = !S.connected;
    join.title = S.connected ? '' : 'Connect to a hub first: USB, Wi-Fi, or the demo';
    join.classList.toggle('primary', !SCR.on && S.connected);
    join.classList.toggle('quiet', SCR.on);
    $('scr-join-intro').hidden = SCR.on;
    $('scr-join-more').hidden = !SCR.on;
    if (SCR.on) {
      const step = (n, done, due, says) => {
        const li = $(`scr-step-${n}`);
        li.classList.toggle('done', done);
        li.classList.toggle('due', !done && due);
        const el = n === 1 ? $('scr-join-says') : $(`scr-step-${n}-says`);
        if (el.textContent !== says) el.textContent = says;
      };
      step(1, here && !SCR.refused, SCR.refused, SCR.refused ? 'This hub does not take a screen yet: its firmware is from before. Update the hub, or try it in the demo.'
        : here ? `Panel ${p.id}${p.n ? `, "${p.n}"` : ''}. It takes turns, rules, scenes and MIDI like any panel.` : 'Joining …');
      step(2, !missing.length, missing.length > 0, missing.length ? `${missing.length} of ${count} patterns have nothing to draw yet. Paste each one's code.` : `All ${count} patterns have a picture.`);
      step(3, winOpen, false, winOpen ? 'Open. Drag it to the large display and press F there.' : 'Opens a window. Drag it to the large display and press F.');
      $('scr-open2').textContent = winOpen ? 'Focus window' : 'Open screen';
      $('scr-goto-stage').hidden = !here;
    }

    // The Stage page with no panel chosen: where this computer comes in.
    const none = S.sel == null || !S.panels.get(S.sel);
    $('scr-invite').hidden = !(none && S.connected && !SCR.refused);
    if (!$('scr-invite').hidden) {
      const says = SCR.on ? (here ? `This computer is panel ${p.id} on the map.` : 'This computer is joining …')
        : 'A large display on this computer can be one more panel. It follows the knobs, the rules and the scenes like the others, and draws each pattern in this browser.';
      if ($('scr-invite-says').textContent !== says) $('scr-invite-says').textContent = says;
      $('scr-join3').hidden = SCR.on;
      $('scr-select3').hidden = !(SCR.on && here);
    }

    scrSetupRender();
    const mine = SCR.on && S.sel != null && S.panels.get(S.sel) && S.panels.get(S.sel).uid === SCR.uid;
    $('insp-screen').hidden = !mine;
    if (!mine) return;

    $('scr-win-pill').hidden = !winOpen;
    $('scr-open').textContent = winOpen ? 'Focus window' : 'Open screen';
    $('scr-close-win').hidden = !winOpen;
    const title = `${SCR.pat} · ${scrPatTitle(SCR.pat)}`;
    if ($('scr-cur-pat').textContent !== title) $('scr-cur-pat').textContent = title;
    const by = scrDrawnBy(SCR.pat);
    $('scr-mode-seg').hidden = !(by.hasJs && by.hasGlsl);
    scrApplyModeButtons($('scr-mode-js'), $('scr-mode-glsl'), SCR.pat);
    $('scr-miss').hidden = by.mode !== 'none';
    $('scr-have').textContent = missing.length && !(missing.length === 1 && missing[0] === SCR.pat)
      ? `${missing.length} of ${count} patterns have nothing to draw yet.` : missing.length ? '' : `All ${count} patterns have a picture.`;
    scrSays();
    scrMetaUpdate();
  }

  // ── The pictures window ─────────────────────────────────────────────────
  // The patterns down the left, the one on the screen on the right with its
  // picture and one box to paste into. The pattern the window works on is the
  // one the screen shows: choosing one puts it on this screen (no other
  // panel), and the screen moving on by itself moves the choice with it.
  const SCRS = {
    pat: -1,
    pickedAt: 0,
    tab: 'js',            // 'js' | 'glsl' | 'prompt' | 'wall'
    pmMode: 'convert',    // 'convert' | 'new-glsl' | 'new-js'
    busy: new Set(),
    says: new Map(),
    glslCheck: 0,
    wallCheck: 0,
    fileTarget: null,
    tookAt: 0,
  };

  function scrSetupOpen(pat) {
    const dlg = $('scr-setup');
    if (!dlg.open) { SCRS.pat = -1; dlg.showModal(); }
    scrSelect(Number.isInteger(pat) ? pat : (SCRS.pat >= 0 ? SCRS.pat : SCR.pat));
    scrMetaUpdate();
    // Nothing to draw: the box to paste into is where to start.
    if (scrDrawnBy(SCRS.pat).mode === 'none') {
      scrPasteHint();
      $('scrs-paste').focus();
    } else $('scrs-list').focus();
  }

  function scrSelect(pat) {
    const count = scrPatternCount();
    pat = ((pat % count) + count) % count;
    const changed = pat !== SCRS.pat;
    SCRS.pat = pat;
    SCRS.pickedAt = performance.now();
    if (pat !== SCR.pat) scrPreviewPat(pat);
    if (changed) {
      scrEditFill();
      if (!$('scrs-paste').value.trim()) scrPasteHint();
    }
    scrSetupRender();
    const li = $('scrs-list').children[pat];
    if (li) li.scrollIntoView({ block: 'nearest' });
  }

  function scrPasteHint() {
    const by = scrDrawnBy(SCRS.pat);
    const name = scrPatTitle(SCRS.pat);
    scrSetStatus('scrs-paste-says', by.mode === 'none' ? `${name} has nothing to draw yet. Paste its code.`
      : by.hasJs && !by.hasGlsl ? `A GLSL shader pasted here draws ${name} at the screen's full resolution.`
        : `Anything pasted here replaces that part of ${name}'s picture.`, by.mode === 'none' ? 'due' : '');
    $('scrs-paste-go').disabled = !$('scrs-paste').value.trim();
  }

  // Typed into the editor or the box and not used yet: the choice stays put.
  function scrEditDirty() {
    if (SCRS.pat < 0) return false;
    if ($('scrs-paste').value.trim()) return true;
    if (!$('scrs-source').open) return false;
    const own = scrOwnPanel(scrSlot(SCRS.pat));
    return $('scrs-code-js').value !== ((own && own.code) || '') || $('scrs-code-glsl').value !== ((own && own.glsl) || '');
  }

  function scrCommunity(pat) {
    const name = S.names[pat];
    if (!scrKeyOf(name)) return null;
    return P.set.find((e) => e.from && e.slug && scrSame(e.name || e.slug, name)) || null;
  }

  function scrSetupRender() {
    if (!$('scr-setup').open) return;
    const winOpen = !!(SCR.win && !SCR.win.closed);
    $('scrs-open').textContent = winOpen ? 'Focus window' : 'Open screen';
    $('scrs-open').disabled = !SCR.on;
    $('scrs-open').title = SCR.on ? '' : 'Add this computer first, on the Setup page';
    $('scrs-close-win').hidden = !winOpen;
    $('scrs-win-pill').hidden = !winOpen;

    if (SCRS.pat !== SCR.pat && performance.now() - SCRS.pickedAt > 1500 && !scrEditDirty()) {
      SCRS.pat = SCR.pat;
      scrEditFill();
      scrPasteHint();
    }
    const cur = SCRS.pat >= 0 ? SCRS.pat : SCR.pat;

    // The pattern in hand
    const title = $('scrs-pat-now'), tsig = `${cur}|${scrPatTitle(cur)}`;
    if (title.dataset.sig !== tsig) {
      title.dataset.sig = tsig;
      const n = document.createElement('span');
      n.className = 'num';
      n.textContent = String(cur);
      title.replaceChildren(n, document.createTextNode(scrPatTitle(cur)));
    }
    const now = scrDrawnBy(cur);
    $('scrs-cur-seg').hidden = !(now.hasJs || now.hasGlsl);
    scrApplyModeButtons($('scrs-cur-js'), $('scrs-cur-glsl'), cur);

    // Display settings — never snap custom inputs back while editing!
    const presetSel = $('scr-res-preset');
    const presetKey = scrResPresetKey();
    if (!busy(presetSel)) presetSel.value = presetKey;
    $('scr-scale-row').hidden = SCR.set.resMode !== 'auto';
    $('scr-res-custom').hidden = SCR.set.resMode !== 'custom';
    if (!busy($('scr-res-w'))) $('scr-res-w').value = String(SCR.set.resW);
    if (!busy($('scr-res-h'))) $('scr-res-h').value = String(SCR.set.resH);
    setPressed(['scr-turn-0', 'scr-turn-90', 'scr-turn-180', 'scr-turn-270'], `scr-turn-${SCR.set.turn}`);
    setPressed(SCR_SCALES.map((s) => `scr-scale-${s}`), `scr-scale-${SCR.set.scale}`);
    for (const [id, v] of [['scr-fit', SCR.set.fit], ['scr-glsl-fit', SCR.set.glslFit], ['scr-upright', SCR.set.upright ? '1' : '0']]) {
      if (!busy($(id))) $(id).value = v;
    }
    $('scr-hud').checked = !!SCR.set.hud;

    // The patterns
    const count = scrPatternCount();
    const list = $('scrs-list');
    while (list.children.length > count) list.lastElementChild.remove();
    while (list.children.length < count) list.append(scrRow());
    let jsCount = 0, glslCount = 0, anyCommunity = false;
    const missing = [];
    for (let i = 0; i < count; i++) {
      const by = scrDrawnBy(i), from = !!scrCommunity(i);
      if (by.hasJs) jsCount++;
      if (by.hasGlsl) glslCount++;
      if (from) anyCommunity = true;
      if (by.mode === 'none') missing.push(i);
      const sub = SCRS.busy.has(i) ? 'Fetching …' : (SCRS.says.get(i) || '');
      const li = list.children[i];
      const sig = [scrPatTitle(i), by.mode, by.hasJs, by.hasGlsl, by.wall, i === cur, i === SCR.pat, sub].join('|');
      if (li.dataset.sig === sig) continue;
      li.dataset.sig = sig;
      li.dataset.pat = String(i);
      li.setAttribute('aria-selected', String(i === cur));
      li.classList.toggle('live', i === SCR.pat);
      li.title = i === SCR.pat ? 'On the screen now' : '';
      li.parts.n.textContent = String(i);
      li.parts.nm.textContent = scrPatTitle(i);
      li.parts.sub.textContent = sub;
      li.parts.sub.hidden = !sub;
      const tags = [];
      const tag = (text, cls) => { const s = document.createElement('span'); s.className = 'tag' + (cls ? ' ' + cls : ''); s.textContent = text; tags.push(s); };
      if (by.mode === 'none') tag('none', 'none');
      if (by.mode === 'black') tag('black', '');
      if (by.mode === 'wall') tag('wall', 'wall');
      if (by.hasJs) tag('JS', by.mode === 'js' ? 'on' : '');
      if (by.hasGlsl) tag('GLSL', by.mode === 'glsl' ? 'on' : '');
      li.parts.by.replaceChildren(...tags);
    }
    const sum = $('scrs-summary');
    const ssig = `${count}|${missing.length}`;
    if (sum.dataset.sig !== ssig) {
      sum.dataset.sig = ssig;
      if (missing.length) {
        const b = document.createElement('b');
        b.textContent = `${missing.length} without a picture`;
        sum.replaceChildren(document.createTextNode(`${count} patterns · `), b);
      } else sum.textContent = `All ${count} patterns have a picture`;
    }
    $('scrs-next-missing').hidden = !missing.length || (missing.length === 1 && missing[0] === cur);
    $('scrs-all-js').textContent = `All → JS (${jsCount})`;
    $('scrs-all-js').disabled = jsCount === 0;
    $('scrs-all-glsl').textContent = `All → GLSL (${glslCount})`;
    $('scrs-all-glsl').disabled = glslCount === 0;
    $('scrs-fetch-all').hidden = !anyCommunity;
    $('scrs-fetch-all').disabled = !anyCommunity || SCRS.busy.size > 0;

    if (SCRS.pat >= 0 && SCRS.tab === 'prompt' && $('scrs-source').open) scrPromptRefresh();
    scrMetaUpdate();
  }

  function scrRow() {
    const li = document.createElement('li');
    li.setAttribute('role', 'option');
    const el = (cls) => { const e = document.createElement('span'); e.className = cls; return e; };
    const dot = el('dot'), n = el('n'), who = el('who'), nm = el('nm'), sub = el('sub'), by = el('by');
    who.append(nm, sub);
    li.append(dot, n, who, by);
    li.parts = { n, nm, sub, by };
    return li;
  }

  // Whatever is pasted or dropped for the pattern in hand: its JavaScript,
  // its shader from Pattern Lab, a wall shader, a deck file, a community
  // pattern's link or a file's address. It is read for what it is and used
  // at once. Code whose name is another pattern's in the set goes there:
  // pictures are found by name.
  async function scrTake(raw) {
    const box = $('scrs-paste');
    const say = (t, tone) => scrSetStatus('scrs-paste-says', t, tone);
    const text = String(raw || '').trim();
    if (!text) { say('There is nothing to use: the clipboard is empty.', 'bad'); return false; }
    const keep = () => { box.value = text; $('scrs-paste-go').disabled = false; };
    let got = PICS.readText(text);
    if (!got) {
      const link = linksIn(text)[0];
      const url = /^https?:\/\/\S+$/i.test(text) ? text : '';
      if (link && link.kind === 'd') { keep(); say('That is a deck\'s link. Decks go onto the panels on the Patterns page; here goes one pattern\'s code.', 'bad'); return false; }
      if (!link && !url) { keep(); say('This is not a pattern: it has no draw() function, no mainImage() and no main(). Paste the whole file.', 'bad'); return false; }
      say(link ? 'Getting its code from the community …' : 'Getting the file …', '');
      try {
        const body = link ? await scrCommunityCode({ kind: 'p', id: link.id }, null) : await scrFetchText(url);
        got = PICS.readText(body);
        if (!got) throw new Error('What came back is not a pattern: no draw(), mainImage() or main() in it.');
      } catch (e) { keep(); say(e.message, 'bad'); return false; }
    }
    if (got.what === 'deck') {
      scrTakeDeck(got.deck);
      box.value = '';
      say('A deck: each picture went to the pattern of its name.', 'ok');
      scrEditFill();
      scrSetupRender();
      return true;
    }
    let pat = SCRS.pat >= 0 ? SCRS.pat : SCR.pat;
    let moved = false;
    if (got.what !== 'wall' && got.name && !scrSame(got.name, S.names[pat] || '')) {
      const named = S.names.findIndex((n) => scrSame(got.name, n));
      if (named >= 0) { pat = named; moved = true; }
    }
    if (got.what === 'glsl' && scrNeedsWrapperClean(got.cleaned)) got = { ...got, cleaned: window.PFStage.cleanGlslWrapper(got.cleaned) };
    const kind = got.what === 'code' ? 'JS code' : got.what === 'glsl' ? 'a GLSL shader' : 'a wall shader';
    const wrong = got.what === 'code' ? scrCodeWrong(got.cleaned)
      : got.what === 'glsl' ? (window.PFStage.twinCheck(got.cleaned) || window.PFStage.twinCompiles(got.cleaned))
        : window.PFStage.wallCompiles(got.cleaned);
    if (wrong) { keep(); say(`This is ${kind}, but it does not run: ${String(wrong).replace(/[.\s]*$/, '')}.`, 'bad'); return false; }
    if (got.what === 'wall') scrReplaceSlot(pat, got.pic);
    else scrPutText(pat, got.cleaned, got, null, got.what === 'glsl' ? 'glsl' : 'js');
    SCRS.says.delete(pat);
    box.value = '';
    $('scrs-paste-go').disabled = true;
    const grid = got.what === 'code' ? ` (${window.PFStage.matrixOf(got.cleaned).join('×')} grid)` : '';
    if (moved) scrSelect(pat);
    say(`${moved ? `That is ${scrPatTitle(pat)}'s ${got.what === 'code' ? 'code' : 'shader'}: it went to pattern ${pat}. ` : ''}${scrPatTitle(pat)} is drawn by ${kind === 'JS code' ? 'its JS code' : kind === 'a GLSL shader' ? 'its GLSL shader' : `the wall shader "${got.pic.name}"`}${grid} now.`, 'ok');
    const zone = $('scrs-drop');
    zone.classList.add('took');
    clearTimeout(SCRS.tookAt);
    SCRS.tookAt = setTimeout(() => zone.classList.remove('took'), 1400);
    scrRedraw();
    scrEditFill();
    if (pat === SCR.pat) scrHudPattern();
    return true;
  }

  async function scrFetchText(url) {
    let res;
    try { res = await fetch(url, { cache: 'no-store' }); } catch (_) { throw new Error('That address cannot be reached from this page, or it does not let other pages read it.'); }
    if (!res.ok) throw new Error(`That address answered ${res.status}.`);
    return res.text();
  }

  // ── Inline Pattern Editor & AI Prompt Studio ────────────────────────────
  function scrCodeWrong(text) {
    const code = text.replace(/^\s*import\s+.*?;?\s*$/gm, '').replace(/\bexport\s+(async\s+)?function\b/g, '$1function').replace(/\bexport\s+(const|let|var)\b/g, '$1');
    try { new Function(`"use strict";\n${code}\nreturn typeof draw;`); } catch (e) { return `Syntax error: ${e.message}`; }
    return '';
  }

  function scrEditTab(tab) {
    SCRS.tab = tab;
    const tabs = ['js', 'glsl', 'prompt', 'wall'];
    for (const t of tabs) {
      $(`scrs-tab-btn-${t}`).setAttribute('aria-pressed', String(t === tab));
      $(`scrs-pane-${t}`).hidden = t !== tab;
    }
    if (tab === 'js') scrCheckJs();
    else if (tab === 'glsl') scrCheckGlsl();
    else if (tab === 'prompt') scrPromptRefresh();
    else if (tab === 'wall') { scrRenderWallPicks(); scrCheckWall(); }
  }

  // The editor below the box: the pattern in hand's code, shader and wall.
  function scrEditFill() {
    const pat = SCRS.pat;
    if (pat < 0) return;
    const slot = scrSlot(pat), own = scrOwnPanel(slot), pic = slot && slot.pic;
    $('scrs-code-js').value = (own && own.code) || '';
    $('scrs-code-glsl').value = (own && own.glsl) || '';
    $('scrs-code-wall').value = (pic && pic.kind === 'shader' && pic.frag) ? pic.frag : '';
    $('scrs-url-js').value = '';
    $('scrs-url-glsl').value = '';
    $('scrs-js-clear-btn').disabled = !(own && own.code);
    $('scrs-glsl-clear-btn').disabled = !(own && own.glsl);
    // Pick sensible default prompt mode: convert if JS exists, else new GLSL.
    SCRS.pmMode = (own && own.code) ? 'convert' : 'new-glsl';
    const mode = scrPicMode(pic);
    scrEditTab(SCRS.tab === 'prompt' ? 'prompt' : mode === 'glsl' ? 'glsl' : mode === 'wall' ? 'wall' : 'js');
  }

  // Open the editor on a pattern, at one of its parts.
  function scrEditOpen(pat, tab) {
    if (pat < 0 || pat >= scrPatternCount()) return;
    if (!$('scr-setup').open) scrSetupOpen(pat);
    else if (pat !== SCRS.pat) scrSelect(pat);
    $('scrs-source').open = true;
    if (tab) scrEditTab(tab);
    $('scrs-source').scrollIntoView({ block: 'nearest' });
  }

  function scrEditClose() {
    SCRS.pat = -1;
    clearTimeout(SCRS.glslCheck);
    clearTimeout(SCRS.wallCheck);
    $('scrs-paste').value = '';
  }

  function scrSetStatus(id, text, tone) {
    const el = $(id);
    el.textContent = text;
    el.className = 'scrs-status' + (tone ? ' ' + tone : '');
  }

  function scrCheckJs() {
    const pat = SCRS.pat;
    const raw = $('scrs-code-js').value;
    const slot = pat >= 0 ? scrSlot(pat) : null, own = scrOwnPanel(slot);
    const hasGlsl = !!(own && own.glsl);
    $('scrs-js-save-only').hidden = !hasGlsl;
    if (!raw.trim()) {
      scrSetStatus('scrs-js-says', 'Paste Patternflow JavaScript (export function draw...) or load a .js file.', '');
      $('scrs-js-apply').disabled = true;
      $('scrs-js-save-only').disabled = true;
      return;
    }
    const got = PICS.readText(raw);
    if (!got) {
      scrSetStatus('scrs-js-says', 'No draw(display, params, time) function found.', 'bad');
      $('scrs-js-apply').disabled = true;
      $('scrs-js-save-only').disabled = true;
      return;
    }
    if (got.what === 'deck') {
      scrSetStatus('scrs-js-says', `Detected a .deck.json (${nOf(got.deck.slots.filter((s) => s.pic).length, 'picture')}) — Apply will import the whole deck.`, 'ok');
      $('scrs-js-apply').disabled = false;
      $('scrs-js-save-only').disabled = true;
      return;
    }
    if (got.what === 'glsl') {
      scrSetStatus('scrs-js-says', 'This looks like a GLSL shader (mainImage). Paste it in the GLSL Shader tab instead.', 'bad');
      $('scrs-js-apply').disabled = true;
      $('scrs-js-save-only').disabled = true;
      return;
    }
    if (got.what === 'wall') {
      scrSetStatus('scrs-js-says', 'This looks like a standalone wall shader (gl_FragColor). Paste it in the Wall / Replace tab.', 'bad');
      $('scrs-js-apply').disabled = true;
      $('scrs-js-save-only').disabled = true;
      return;
    }
    const wrong = scrCodeWrong(got.cleaned);
    if (wrong) {
      scrSetStatus('scrs-js-says', wrong, 'bad');
      $('scrs-js-apply').disabled = true;
      $('scrs-js-save-only').disabled = true;
      return;
    }
    const [w, h] = window.PFStage.matrixOf(got.cleaned);
    const note = `Valid JS pattern${got.name ? ` ("${got.name}")` : ''} · ${w}×${h} grid${got.unwrapped ? ' · markdown fences unwrapped' : ''}.`;
    scrSetStatus('scrs-js-says', note, 'ok');
    $('scrs-js-apply').disabled = false;
    $('scrs-js-save-only').disabled = false;
  }

  function scrApplyJs(activate) {
    const pat = SCRS.pat;
    if (pat < 0) return;
    const raw = $('scrs-code-js').value;
    const got = PICS.readText(raw);
    if (!got) return;
    if (got.what === 'deck') {
      scrTakeDeck(got.deck);
      scrEditFill();
      return;
    }
    if (got.what !== 'code' || scrCodeWrong(got.cleaned)) return;
    if (got.unwrapped) $('scrs-code-js').value = got.cleaned;
    scrPutText(pat, got.cleaned, got, null, activate);
    SCRS.says.set(pat, activate === 'js' ? 'JS active.' : 'JS saved.');
    $('scrs-js-clear-btn').disabled = false;
    scrRedraw();
    scrCheckJs();
    if (pat === SCR.pat) scrHudPattern();
  }

  function scrNeedsWrapperClean(s) {
    return /^[ \t]*#version/m.test(s)
      || /\bout\s+vec4\s+\w+\s*;/.test(s)
      || /^[ \t]*uniform\s+(?:vec2|float|int|vec4|sampler2D)\s+(?:uResolution|uTime|uFrame|uKnob|uKnobNorm|uBtnPressed|uBtnHeld|uState|uRamp)\s*;/m.test(s);
  }

  function scrCheckGlsl() {
    clearTimeout(SCRS.glslCheck);
    const pat = SCRS.pat;
    const raw = $('scrs-code-glsl').value;
    const slot = pat >= 0 ? scrSlot(pat) : null, own = scrOwnPanel(slot);
    const hasJs = !!(own && own.code);
    $('scrs-glsl-save-only').hidden = !hasJs;
    const setOk = (ok) => { $('scrs-glsl-apply').disabled = !ok; $('scrs-glsl-save-only').disabled = !ok; };

    if (!raw.trim()) {
      $('scrs-glsl-clean-btn').hidden = true;
      scrSetStatus('scrs-glsl-says', hasJs
        ? 'No GLSL shader yet — paste one below, or click AI Prompt → to convert this pattern\'s JS.'
        : 'Paste a GLSL ES 3.00 shader (void mainImage), or click AI Prompt → to create one.', '');
      setOk(false);
      return;
    }
    const { text: cleaned, unwrapped } = PICS.unwrapText(raw);
    const hasWrapper = scrNeedsWrapperClean(cleaned);
    $('scrs-glsl-clean-btn').hidden = !hasWrapper;

    const got = PICS.readText(raw);
    if (got && got.what === 'wall') {
      scrSetStatus('scrs-glsl-says', 'This is a standalone wall shader (void main / gl_FragColor). Paste it in the Wall / Replace tab.', 'bad');
      setOk(false);
      return;
    }
    if (got && got.what === 'code') {
      scrSetStatus('scrs-glsl-says', 'This looks like JavaScript pattern code. Paste it in the JS Code tab instead.', 'bad');
      setOk(false);
      return;
    }
    if (!got || got.what !== 'glsl') {
      scrSetStatus('scrs-glsl-says', 'Missing `void mainImage(out vec4 fragColor, in vec2 fragCoord)` entry point.', 'bad');
      setOk(false);
      return;
    }
    const pre = window.PFStage.twinCheck(cleaned);
    if (pre) {
      scrSetStatus('scrs-glsl-says', pre + (hasWrapper ? ' (Click "Clean wrapper" to fix automatically.)' : ''), 'bad');
      setOk(false);
      return;
    }
    scrSetStatus('scrs-glsl-says', 'Checking WebGL2 compilation…', '');
    setOk(false);
    SCRS.glslCheck = setTimeout(() => {
      if ($('scrs-code-glsl').value !== raw) return;
      const wrong = window.PFStage.twinCompiles(cleaned);
      if (wrong) {
        scrSetStatus('scrs-glsl-says', `Compile error — ${wrong}` + (hasWrapper ? ' (Try "Clean wrapper".)' : ''), 'bad');
        setOk(false);
      } else {
        const stateful = /\bvoid\s+mainState\s*\(/.test(cleaned);
        scrSetStatus('scrs-glsl-says', `Compiles OK (GLSL ES 3.00${stateful ? ', with mainState feedback' : ''}${unwrapped ? ', markdown fences unwrapped' : ''}).`, 'ok');
        setOk(true);
      }
    }, 200);
  }

  function scrApplyGlsl(activate) {
    const pat = SCRS.pat;
    if (pat < 0) return;
    const raw = $('scrs-code-glsl').value;
    const got = PICS.readText(raw);
    if (!got || got.what !== 'glsl') return;
    if (window.PFStage.twinCompiles(got.cleaned)) return;
    if (got.unwrapped) $('scrs-code-glsl').value = got.cleaned;
    scrPutText(pat, got.cleaned, got, null, activate);
    SCRS.says.set(pat, activate === 'glsl' ? 'GLSL active.' : 'GLSL saved.');
    $('scrs-glsl-clear-btn').disabled = false;
    scrRedraw();
    scrCheckGlsl();
    if (pat === SCR.pat) scrHudPattern();
  }

  function scrRenderWallPicks() {
    const box = $('scrs-wall-picks');
    box.textContent = '';
    const pat = SCRS.pat;
    if (pat < 0) return;
    const slot = scrSlot(pat), pic = slot && slot.pic;
    if (slot && slot.was) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn small';
      b.textContent = `Back to ${slot.was.name}`;
      b.addEventListener('click', () => {
        const back = slot.was;
        slot.was = slot.pic;
        slot.pic = back;
        scrSaveDeck();
        scrRedraw();
        scrEditFill();
      });
      box.append(b);
    }
    for (const q of scrSpare()) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn small' + (pic && pic.kind === 'shader' && pic.name === q.name ? ' primary' : '');
      b.textContent = `Use: ${q.name}`;
      b.addEventListener('click', () => {
        scrReplaceSlot(pat, PICS.clone(q));
        SCRS.says.set(pat, `Wall: ${q.name}`);
        scrRedraw();
        scrEditFill();
      });
      box.append(b);
    }
  }

  function scrCheckWall() {
    clearTimeout(SCRS.wallCheck);
    const raw = $('scrs-code-wall').value;
    if (!raw.trim()) {
      scrSetStatus('scrs-wall-says', 'Paste a standalone wall shader (void main() + gl_FragColor), or pick one above.', '');
      $('scrs-wall-apply').disabled = true;
      return;
    }
    const { text: cleaned, unwrapped } = PICS.unwrapText(raw);
    const got = PICS.readText(raw);
    if (got && got.what === 'glsl') {
      scrSetStatus('scrs-wall-says', 'This is a Pattern Lab shader (mainImage). Paste it in the GLSL Shader tab instead.', 'bad');
      $('scrs-wall-apply').disabled = true;
      return;
    }
    if (!got || got.what !== 'wall') {
      scrSetStatus('scrs-wall-says', 'Needs void main() and gl_FragColor.', 'bad');
      $('scrs-wall-apply').disabled = true;
      return;
    }
    scrSetStatus('scrs-wall-says', 'Checking WebGL compilation…', '');
    $('scrs-wall-apply').disabled = true;
    SCRS.wallCheck = setTimeout(() => {
      if ($('scrs-code-wall').value !== raw) return;
      const wrong = window.PFStage.wallCompiles(cleaned);
      if (wrong) {
        scrSetStatus('scrs-wall-says', `Compile error — ${wrong}`, 'bad');
        $('scrs-wall-apply').disabled = true;
      } else {
        scrSetStatus('scrs-wall-says', `Compiles OK ("${got.pic.name}"${unwrapped ? ', markdown fences unwrapped' : ''}).`, 'ok');
        $('scrs-wall-apply').disabled = false;
      }
    }, 200);
  }

  function scrApplyWall() {
    const pat = SCRS.pat;
    if (pat < 0) return;
    const raw = $('scrs-code-wall').value;
    const got = PICS.readText(raw);
    if (!got || got.what !== 'wall') return;
    if (window.PFStage.wallCompiles(got.cleaned)) return;
    if (got.unwrapped) $('scrs-code-wall').value = got.cleaned;
    scrReplaceSlot(pat, got.pic);
    SCRS.says.set(pat, `Wall: ${got.pic.name}`);
    scrRedraw();
    scrRenderWallPicks();
    scrCheckWall();
    if (pat === SCR.pat) scrHudPattern();
  }

  // ── AI Prompt Builder ───────────────────────────────────────────────────
  function scrPromptRefresh() {
    if (SCRS.pat < 0) return;
    const pat = SCRS.pat;
    const slot = scrSlot(pat), own = scrOwnPanel(slot);
    const hasJs = !!(own && own.code);
    $('scrs-pm-convert').disabled = !hasJs;
    if (SCRS.pmMode === 'convert' && !hasJs) SCRS.pmMode = 'new-glsl';
    setPressed(['scrs-pm-convert', 'scrs-pm-new-glsl', 'scrs-pm-new-js'], `scrs-pm-${SCRS.pmMode}`);
    $('scrs-pm-convert-fields').hidden = SCRS.pmMode !== 'convert';
    $('scrs-pm-new-fields').hidden = SCRS.pmMode === 'convert';
    $('scrs-pm-paste-reply').textContent = SCRS.pmMode === 'new-js' ? 'Paste reply into JS →' : 'Paste reply into GLSL →';

    const title = scrPatTitle(pat);
    const resLabel = scrResLabel();
    let promptText = '', metaText = '';
    if (SCRS.pmMode === 'convert' && hasJs) {
      const [mw, mh] = window.PFStage.matrixOf(own.code);
      const ranges = window.PFStage.rangesOf(own);
      const ramp = window.PFStage.rampOf(own);
      const usesVal = window.PFStage.codeUsesValueField(own.code);
      const colourKind = usesVal ? 'setValue() + ramp()' : (ramp && ramp.recolor) ? 'setPixel() + Recolor ramp()' : 'direct RGB';
      metaText = `Source: ${title} (${mw}×${mh}) · Knobs: ${ranges.map((r) => `${r.name}(${r.lo}..${r.hi})`).join(', ')} · Colour: ${colourKind} · Screen: ${resLabel}`;
      promptText = window.PFStage.buildJsToGlslPrompt(own, { resLabel, notes: $('scrs-pm-notes').value });
    } else if (SCRS.pmMode === 'new-glsl') {
      const knobHint = $('scrs-pm-knobs').value.trim() || (own && own.labels ? own.labels.map((l) => `${l}=0..1`).join(', ') : '');
      metaText = `Target: GLSL ES 3.00 (mainImage + optional mainState) · Screen: ${resLabel} · Paste AI reply into the GLSL Shader tab`;
      promptText = window.PFStage.buildNewGlslPrompt({ name: title, idea: $('scrs-pm-idea').value, knobs: knobHint, resLabel });
    } else {
      const knobHint = $('scrs-pm-knobs').value.trim() || (own && own.labels ? own.labels.map((l) => `${l}=0..1`).join(', ') : '');
      metaText = `Target: Patternflow JS (setup / update / draw · 128×64) · Paste AI reply into the JS Code tab`;
      promptText = window.PFStage.buildNewJsPrompt({ name: title, idea: $('scrs-pm-idea').value, knobs: knobHint, matrix: '128x64' });
    }
    if ($('scrs-pm-meta').textContent !== metaText) $('scrs-pm-meta').textContent = metaText;
    if ($('scrs-pm-out').value !== promptText) $('scrs-pm-out').value = promptText;
  }

  async function scrCopyText(text, btn, label) {
    if (!text) return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px';
      document.body.append(ta);
      ta.select();
      try { ok = document.execCommand('copy'); } catch (__) { ok = false; }
      ta.remove();
    }
    if (ok) {
      if (btn) {
        const orig = btn.dataset.orig || btn.textContent;
        btn.dataset.orig = orig;
        btn.textContent = 'Copied!';
        clearTimeout(btn._t);
        btn._t = setTimeout(() => { btn.textContent = orig; }, 1500);
      }
      if (label) toast(label);
    } else {
      toast('Clipboard access blocked — select the text box and press Ctrl+C.');
    }
  }

  async function scrPasteFromClipboard(textarea, checkFn) {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) { toast('Clipboard is empty.'); return; }
      textarea.value = text;
      checkFn();
    } catch (_) {
      textarea.focus();
      toast('Browser blocked direct clipboard read — press Ctrl+V in the box.');
    }
  }

  // ── Community & URL / File fetching ─────────────────────────────────────
  async function scrCommunityCode(from, slug) {
    if (!slug) {
      const { status, data } = await communityJson(from, 'list=1');
      if (status === 404) throw new Error('The community has no such pattern.');
      const pfm = Array.isArray(data.files) ? data.files.find((f) => f.endsWith('.pfm')) : null;
      if (!pfm) throw new Error(data.error || 'The community has no files for this pattern yet. Try again in a moment.');
      slug = pfm.slice(0, -4);
    }
    let res;
    try { res = await fetch(communityUrl(from, 'file=' + encodeURIComponent(`${slug}.js`)), { cache: 'no-store' }); }
    catch (_) { throw new Error('Cannot reach the community (check internet connection).'); }
    if (res.status === 404) throw new Error('Community does not serve .js for this pattern yet.');
    if (res.status === 503) throw new Error('Community is still building this pattern.');
    if (!res.ok) throw new Error(`Community answered ${res.status}.`);
    return res.text();
  }
  async function scrFetch(pat) {
    const e = scrCommunity(pat);
    if (!e || SCRS.busy.has(pat)) return;
    SCRS.busy.add(pat);
    SCRS.says.set(pat, 'Fetching…');
    scrSetupRender();
    try {
      const text = await scrCommunityCode(e.from, e.slug);
      const got = PICS.readText(text);
      if (!got || got.what !== 'code') throw new Error('Not valid pattern JS.');
      scrPutText(pat, got.cleaned, got, e.author ? { author: e.author } : null, 'keep');
      SCRS.says.set(pat, 'JS loaded.');
    } catch (err) {
      SCRS.says.set(pat, err.message);
    }
    SCRS.busy.delete(pat);
    scrRedraw();
    if (SCRS.pat === pat) scrEditFill();
  }
  async function scrFetchAll() {
    for (let i = 0; i < scrPatternCount(); i++) if (scrCommunity(i)) await scrFetch(i);
  }

  async function scrFromAddress(urlText, targetTab) {
    const sayId = targetTab === 'glsl' ? 'scrs-glsl-says' : 'scrs-js-says';
    const text = urlText.trim();
    if (!text) return;
    try {
      const link = linksIn(text)[0];
      let body;
      if (link && link.kind === 'd') throw new Error('That is a deck link — paste a single pattern link.');
      if (link) {
        scrSetStatus(sayId, 'Fetching from community…', '');
        body = await scrCommunityCode({ kind: 'p', id: link.id }, null);
      } else if (/^https?:\/\//i.test(text)) {
        scrSetStatus(sayId, 'Fetching URL…', '');
        let res;
        try { res = await fetch(text, { cache: 'no-store' }); } catch (_) { throw new Error('URL unreachable or blocked by CORS.'); }
        if (!res.ok) throw new Error(`URL answered HTTP ${res.status}.`);
        body = await res.text();
      } else throw new Error('Enter a valid https:// URL or community pattern link.');
      if (targetTab === 'glsl') { $('scrs-code-glsl').value = body; scrCheckGlsl(); }
      else { $('scrs-code-js').value = body; scrCheckJs(); }
    } catch (e) {
      scrSetStatus(sayId, e.message, 'bad');
    }
  }

  async function scrTakeFiles(files, targetPat) {
    let applied = 0, decks = 0;
    const strange = [];
    for (const file of files) {
      let text = '';
      try { text = await file.text(); } catch (_) { strange.push(file.name); continue; }
      const got = PICS.readText(text);
      if (!got) { strange.push(file.name); continue; }
      if (got.what === 'deck') {
        scrTakeDeck(got.deck);
        decks++;
        continue;
      }
      let pat = targetPat;
      if (pat == null || pat < 0) {
        const stem = file.name.replace(/\.[^.]+$/, '').replace(/^patternflow_/, '').replace(/[_-]+/g, ' ').trim();
        const hint = got.name || stem;
        const idx = S.names.findIndex((n) => scrSame(hint, n));
        pat = idx >= 0 ? idx : SCR.pat;
      }
      if (got.what === 'code') {
        const wrong = scrCodeWrong(got.cleaned);
        if (wrong) { strange.push(`${file.name} (${wrong})`); continue; }
        scrPutText(pat, got.cleaned, got, null, 'keep');
        SCRS.says.set(pat, `Loaded ${file.name}`);
        applied++;
      } else if (got.what === 'glsl') {
        const wrong = window.PFStage.twinCompiles(got.cleaned);
        if (wrong) { strange.push(`${file.name} (${wrong})`); continue; }
        scrPutText(pat, got.cleaned, got, null, 'glsl');
        SCRS.says.set(pat, `GLSL: ${file.name}`);
        applied++;
      } else if (got.what === 'wall') {
        const wrong = window.PFStage.wallCompiles(got.cleaned);
        if (wrong) { strange.push(`${file.name} (${wrong})`); continue; }
        scrReplaceSlot(pat, got.pic);
        SCRS.says.set(pat, `Wall: ${file.name}`);
        applied++;
      }
    }
    if (applied) {
      scrRedraw();
      if (SCRS.pat >= 0) scrEditFill();
      toast(`Loaded ${nOf(applied, 'file')}.`);
    }
    if (strange.length && !decks) toast(`Could not load: ${strange.join(', ')}`);
  }

  function scrWire() {
    scrLoad();
    PICS.loadDeck().then((deck) => {
      SCR.deck = deck;
      // Upgrade built-in Origin slot if it came from an older saved starter deck without the built-in GLSL twin.
      const builtOrigin = PICS.builtIn().find((p) => p.name === 'Origin' && p.glsl);
      if (builtOrigin) {
        const origSlot = SCR.deck.slots.find((s) => s.pic && s.pic.kind === 'panel' && scrSame(s.label, 'Origin') && !s.pic.glsl);
        if (origSlot) {
          origSlot.pic = PICS.tidyPic({ ...origSlot.pic, glsl: builtOrigin.glsl, use: 'code' });
        }
      }
      for (const st of [SCR.big, SCR.mini, SCR.dlg]) if (st) st.want = undefined;
      scrRender();
    });

    const mini = $('scr-mini');
    SCR.mini = { stage: window.PFStage(mini.querySelector('.scr-area')), host: mini.querySelector('.scr-area'), label: mini.querySelector('.scr-label'), want: undefined, err: '' };
    const dlgPv = $('scrs-preview');
    SCR.dlg = { stage: window.PFStage(dlgPv.querySelector('.scr-area')), host: dlgPv.querySelector('.scr-area'), label: dlgPv.querySelector('.scr-label'), want: undefined, err: '' };

    // Joining, opening, closing, navigating
    const selectScreen = () => {
      const p = scrPanel();
      setPage('stage');
      if (p) { S.sel = p.i; S.picked.clear(); S.picked.add(p.i); renderInspector(); }
    };
    $('scr-join').addEventListener('click', () => scrJoin(!SCR.on));
    $('scr-join3').addEventListener('click', () => {
      scrJoin(true);
      // Chosen on the map as soon as the hub has given it a number.
      const t0 = performance.now();
      const look = () => { const p = scrPanel(); if (p && p.on) selectScreen(); else if (SCR.on && performance.now() - t0 < 6000) setTimeout(look, 150); };
      look();
    });
    $('scr-select3').addEventListener('click', selectScreen);
    $('scr-open').addEventListener('click', scrOpen);
    $('scr-open2').addEventListener('click', scrOpen);
    $('scrs-open').addEventListener('click', scrOpen);
    $('scr-close-win').addEventListener('click', scrCloseWin);
    $('scrs-close-win').addEventListener('click', scrCloseWin);
    $('scr-setup-open').addEventListener('click', () => scrSetupOpen(SCR.pat));
    $('scr-setup-open2').addEventListener('click', () => scrSetupOpen(scrMissing()[0] ?? SCR.pat));
    $('scr-miss-go').addEventListener('click', () => scrSetupOpen(SCR.pat));
    $('scr-goto-stage').addEventListener('click', selectScreen);

    // What draws it: JS or GLSL, in the inspector and in the window
    $('scr-mode-js').addEventListener('click', () => scrSetMode(SCR.pat, 'js', true));
    $('scr-mode-glsl').addEventListener('click', () => scrSetMode(SCR.pat, 'glsl', true));
    $('scrs-cur-js').addEventListener('click', () => scrSetMode(SCRS.pat, 'js', true));
    $('scrs-cur-glsl').addEventListener('click', () => scrSetMode(SCRS.pat, 'glsl', true));
    $('scrs-prev').addEventListener('click', () => scrSelect(SCRS.pat - 1));
    $('scrs-next').addEventListener('click', () => scrSelect(SCRS.pat + 1));
    $('scrs-next-missing').addEventListener('click', () => {
      const missing = scrMissing();
      if (!missing.length) return;
      scrSelect(missing.find((i) => i > SCRS.pat) ?? missing[0]);
      $('scrs-paste').focus();
    });

    // Dialog open/close (safe backdrop click: dragging out of textareas won't close it!)
    const dlg = $('scr-setup');
    $('scrs-close').addEventListener('click', () => dlg.close());
    let dlgDownBackdrop = false;
    dlg.addEventListener('pointerdown', (e) => { dlgDownBackdrop = e.target === dlg; });
    dlg.addEventListener('click', (e) => { if (dlgDownBackdrop && e.target === dlg) dlg.close(); dlgDownBackdrop = false; });
    dlg.addEventListener('close', () => { scrRest(SCR.dlg); scrEditClose(); });

    // Display settings
    const setOpt = (patch) => { Object.assign(SCR.set, patch); scrKeep(); scrRender(); };
    $('scr-res-preset').addEventListener('change', (e) => {
      const v = e.target.value;
      if (v === 'auto') setOpt({ resMode: 'auto' });
      else if (v === 'custom') {
        const w = clamp(Math.round(+$('scr-res-w').value) || SCR.set.resW || 1920, 64, 4096);
        const h = clamp(Math.round(+$('scr-res-h').value) || SCR.set.resH || 1080, 64, 4096);
        setOpt({ resMode: 'custom', resW: w, resH: h });
        $('scr-res-w').focus();
      } else if (SCR_RES_PRESETS[v]) {
        const [w, h] = SCR_RES_PRESETS[v];
        setOpt({ resMode: 'preset', resW: w, resH: h });
      }
    });
    const onCustomRes = () => {
      const w = Math.round(+$('scr-res-w').value), h = Math.round(+$('scr-res-h').value);
      if (w >= 64 && w <= 4096 && h >= 64 && h <= 4096) setOpt({ resMode: 'custom', resW: w, resH: h });
    };
    $('scr-res-w').addEventListener('input', onCustomRes);
    $('scr-res-h').addEventListener('input', onCustomRes);
    $('scr-res-w').addEventListener('change', () => {
      const w = clamp(Math.round(+$('scr-res-w').value) || 1920, 64, 4096);
      $('scr-res-w').value = String(w);
      onCustomRes();
    });
    $('scr-res-h').addEventListener('change', () => {
      const h = clamp(Math.round(+$('scr-res-h').value) || 1080, 64, 4096);
      $('scr-res-h').value = String(h);
      onCustomRes();
    });
    $('scr-res-swap').addEventListener('click', () => {
      const w = SCR.set.resH, h = SCR.set.resW;
      $('scr-res-w').value = String(w);
      $('scr-res-h').value = String(h);
      setOpt({ resMode: 'custom', resW: w, resH: h });
    });
    for (const deg of [0, 90, 180, 270]) {
      $(`scr-turn-${deg}`).addEventListener('click', () => setOpt({ turn: deg }));
    }
    for (const sc of SCR_SCALES) {
      $(`scr-scale-${sc}`).addEventListener('click', () => setOpt({ scale: sc }));
    }
    $('scr-fit').addEventListener('change', (e) => setOpt({ fit: e.target.value }));
    $('scr-glsl-fit').addEventListener('change', (e) => setOpt({ glslFit: e.target.value }));
    $('scr-upright').addEventListener('change', (e) => setOpt({ upright: e.target.value === '1' }));
    $('scr-hud').addEventListener('change', (e) => setOpt({ hud: e.target.checked }));

    // Batch mode & deck actions
    $('scrs-all-js').addEventListener('click', () => scrAllMode('js'));
    $('scrs-all-glsl').addEventListener('click', () => scrAllMode('glsl'));
    $('scrs-import').addEventListener('click', () => { SCRS.fileTarget = null; $('scrs-file-multi').click(); });
    $('scrs-export').addEventListener('click', scrExportDeck);
    $('scrs-fetch-all').addEventListener('click', scrFetchAll);
    $('scrs-file-multi').addEventListener('change', async (e) => {
      const files = e.target.files ? [...e.target.files] : [];
      e.target.value = '';
      const one = SCRS.fileTarget === 'any' && files.length === 1;
      SCRS.fileTarget = null;
      if (one) {
        try { scrTake(await files[0].text()); } catch (_) { scrSetStatus('scrs-paste-says', `${files[0].name} could not be read.`, 'bad'); }
      } else if (files.length) scrTakeFiles(files, null);
    });
    $('scrs-file-one').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        if (SCRS.fileTarget === 'any') scrTake(text);
        else if (SCRS.fileTarget === 'glsl') { $('scrs-code-glsl').value = text; scrCheckGlsl(); }
        else { $('scrs-code-js').value = text; scrCheckJs(); }
      } catch (_) { toast(`Could not read ${file.name}.`); }
    });

    // The list: a click or the arrow keys choose; files dropped on a row are that pattern's
    const list = $('scrs-list');
    list.addEventListener('click', (e) => {
      const li = e.target instanceof Element ? e.target.closest('li[data-pat]') : null;
      if (li) scrSelect(+li.dataset.pat);
    });
    $('scr-setup').addEventListener('keydown', (e) => {
      const el = document.activeElement;
      const typing = el && (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && !/^(range|checkbox|radio|button|file)$/.test(el.type)));
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      const step = { ArrowUp: -1, ArrowDown: 1, PageUp: -8, PageDown: 8 }[e.key];
      if (step) scrSelect(clamp(SCRS.pat + step, 0, scrPatternCount() - 1));
      else if (e.key === 'Home') scrSelect(0);
      else if (e.key === 'End') scrSelect(scrPatternCount() - 1);
      else return;
      e.preventDefault();
      if (el !== list) list.focus();
    });

    const wrap = $('scrs-list-wrap');
    const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    const clearDrop = () => { wrap.classList.remove('over'); for (const li of list.children) li.classList.remove('over'); };
    wrap.addEventListener('dragover', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      clearDrop();
      const li = e.target instanceof Element ? e.target.closest('li[data-pat]') : null;
      (li || wrap).classList.add('over');
    });
    wrap.addEventListener('dragleave', (e) => { if (!wrap.contains(e.relatedTarget)) clearDrop(); });
    wrap.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      const li = e.target instanceof Element ? e.target.closest('li[data-pat]') : null;
      clearDrop();
      scrTakeFiles([...e.dataTransfer.files], li ? +li.dataset.pat : null);
    });

    // The box: whatever is pasted, dropped or picked is read and used at once
    const box = $('scrs-paste'), zone = $('scrs-drop');
    box.addEventListener('paste', (e) => {
      const text = (e.clipboardData && e.clipboardData.getData('text')) || '';
      if (!text.trim() || box.value.trim()) return;      // pasting into text already there is editing it
      e.preventDefault();
      scrTake(text);
    });
    box.addEventListener('input', () => { $('scrs-paste-go').disabled = !box.value.trim(); });
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); scrTake(box.value); }
    });
    $('scrs-paste-go').addEventListener('click', () => scrTake(box.value));
    $('scrs-paste-btn').addEventListener('click', async () => {
      let text = '';
      try { text = await navigator.clipboard.readText(); }
      catch (_) { box.focus(); scrSetStatus('scrs-paste-says', 'This browser does not let the page read the clipboard: press Ctrl+V in the box.', 'due'); return; }
      scrTake(text);
    });
    $('scrs-paste-file').addEventListener('click', () => {
      SCRS.fileTarget = 'any';
      $('scrs-file-multi').click();
    });
    // Anywhere in the window but a field: Ctrl+V is for the pattern in hand
    $('scr-setup').addEventListener('paste', (e) => {
      const el = e.target;
      if (el === box || (el instanceof Element && el.closest('input, textarea, select'))) return;
      const text = (e.clipboardData && e.clipboardData.getData('text')) || '';
      if (!text.trim()) return;
      e.preventDefault();
      scrTake(text);
    });
    zone.addEventListener('dragover', (e) => {
      const t = e.dataTransfer ? [...e.dataTransfer.types] : [];
      if (!t.includes('Files') && !t.includes('text/plain') && !t.includes('text/uri-list')) return;
      e.preventDefault();
      zone.classList.add('over');
    });
    zone.addEventListener('dragleave', (e) => { if (!zone.contains(e.relatedTarget)) zone.classList.remove('over'); });
    zone.addEventListener('drop', async (e) => {
      zone.classList.remove('over');
      if (!e.dataTransfer) return;
      e.preventDefault();
      const files = [...e.dataTransfer.files];
      if (files.length === 1) {
        try { scrTake(await files[0].text()); } catch (_) { scrSetStatus('scrs-paste-says', `${files[0].name} could not be read.`, 'bad'); }
      } else if (files.length) scrTakeFiles(files, null);
      else scrTake(e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain'));
    });

    // Inline editor tabs & controls
    for (const t of ['js', 'glsl', 'prompt', 'wall']) {
      $(`scrs-tab-btn-${t}`).addEventListener('click', () => scrEditTab(t));
    }

    // JS tab
    $('scrs-code-js').addEventListener('input', scrCheckJs);
    $('scrs-js-paste-btn').addEventListener('click', () => scrPasteFromClipboard($('scrs-code-js'), scrCheckJs));
    $('scrs-js-file-btn').addEventListener('click', () => { SCRS.fileTarget = 'js'; $('scrs-file-one').click(); });
    $('scrs-js-copy-btn').addEventListener('click', () => scrCopyText($('scrs-code-js').value, $('scrs-js-copy-btn'), 'JS code copied.'));
    $('scrs-js-clear-btn').addEventListener('click', () => {
      if (SCRS.pat < 0) return;
      scrRemovePart(SCRS.pat, 'js');
      $('scrs-code-js').value = '';
      $('scrs-js-clear-btn').disabled = true;
      scrCheckJs();
    });
    $('scrs-from-js').addEventListener('submit', (e) => { e.preventDefault(); scrFromAddress($('scrs-url-js').value, 'js'); });
    $('scrs-js-apply').addEventListener('click', () => scrApplyJs('js'));
    $('scrs-js-save-only').addEventListener('click', () => scrApplyJs('keep'));

    // GLSL tab
    $('scrs-code-glsl').addEventListener('input', scrCheckGlsl);
    $('scrs-glsl-paste-btn').addEventListener('click', () => scrPasteFromClipboard($('scrs-code-glsl'), scrCheckGlsl));
    $('scrs-glsl-file-btn').addEventListener('click', () => { SCRS.fileTarget = 'glsl'; $('scrs-file-one').click(); });
    $('scrs-glsl-copy-btn').addEventListener('click', () => scrCopyText($('scrs-code-glsl').value, $('scrs-glsl-copy-btn'), 'GLSL shader copied.'));
    $('scrs-glsl-clean-btn').addEventListener('click', () => {
      const { text } = PICS.unwrapText($('scrs-code-glsl').value);
      $('scrs-code-glsl').value = window.PFStage.cleanGlslWrapper(text);
      scrCheckGlsl();
    });
    $('scrs-glsl-to-prompt').addEventListener('click', () => scrEditTab('prompt'));
    $('scrs-glsl-clear-btn').addEventListener('click', () => {
      if (SCRS.pat < 0) return;
      scrRemovePart(SCRS.pat, 'glsl');
      $('scrs-code-glsl').value = '';
      $('scrs-glsl-clear-btn').disabled = true;
      scrCheckGlsl();
    });
    $('scrs-from-glsl').addEventListener('submit', (e) => { e.preventDefault(); scrFromAddress($('scrs-url-glsl').value, 'glsl'); });
    $('scrs-glsl-apply').addEventListener('click', () => scrApplyGlsl('glsl'));
    $('scrs-glsl-save-only').addEventListener('click', () => scrApplyGlsl('keep'));

    // AI Prompt tab
    $('scrs-pm-convert').addEventListener('click', () => { SCRS.pmMode = 'convert'; scrPromptRefresh(); });
    $('scrs-pm-new-glsl').addEventListener('click', () => { SCRS.pmMode = 'new-glsl'; scrPromptRefresh(); });
    $('scrs-pm-new-js').addEventListener('click', () => { SCRS.pmMode = 'new-js'; scrPromptRefresh(); });
    $('scrs-pm-notes').addEventListener('input', scrPromptRefresh);
    $('scrs-pm-idea').addEventListener('input', scrPromptRefresh);
    $('scrs-pm-knobs').addEventListener('input', scrPromptRefresh);
    $('scrs-pm-copy').addEventListener('click', () => scrCopyText($('scrs-pm-out').value, $('scrs-pm-copy'), 'AI prompt copied — paste it into Claude, ChatGPT, or Gemini.'));
    $('scrs-pm-paste-reply').addEventListener('click', () => {
      const dest = SCRS.pmMode === 'new-js' ? 'js' : 'glsl';
      scrEditTab(dest);
      $(dest === 'js' ? 'scrs-code-js' : 'scrs-code-glsl').focus();
    });

    // Wall / Replace tab
    $('scrs-code-wall').addEventListener('input', scrCheckWall);
    $('scrs-wall-apply').addEventListener('click', scrApplyWall);
    $('scrs-wall-black').addEventListener('click', () => {
      if (SCRS.pat < 0) return;
      scrReplaceSlot(SCRS.pat, null);
      SCRS.says.set(SCRS.pat, 'Black');
      scrRedraw();
      scrRenderWallPicks();
    });

    // Background heartbeat + popup close watchdog + FPS readout
    setInterval(() => {
      if (SCR.win && SCR.win.closed) {
        if (SCR.big && SCR.big.stage) SCR.big.stage.close();
        SCR.win = null; SCR.big = null;
        for (const pv of [SCR.mini, SCR.dlg]) if (pv && pv.mirror) pv.mirror.hidden = true;
        scrRender();
      }
      scrTick();
      const now = performance.now();
      if (now - SCR.fpsAt >= 1000) {
        SCR.fps = SCR.win && !SCR.win.closed ? SCR.frames * 1000 / (now - SCR.fpsAt) : 60;
        SCR.frames = 0; SCR.fpsAt = now;
        scrMetaUpdate();
      }
    }, 250);
    window.addEventListener('pagehide', () => { if (SCR.win && !SCR.win.closed) SCR.win.close(); });

    const paste = (text, pat) => {
      const got = PICS.readText(text);
      if (!got) return '';
      if (got.what === 'deck') scrTakeDeck(got.deck);
      else { scrPutText(pat == null ? SCR.pat : pat, got.cleaned, got, null, got.what === 'glsl' ? 'glsl' : 'js'); scrRedraw(); }
      return got.what;
    };
    window.pfScreenPanel = {
      paste, setup: scrSetupOpen, open: scrOpen, setMode: scrSetMode,
      state: () => ({ on: SCR.on, uid: SCR.uid, id: SCR.id, pat: SCR.pat, knob: SCR.knob.slice(), heard: SCR.heard, refused: SCR.refused, set: { ...SCR.set } }),
    };
    scrRender();
  }

  // ── Start ──────────────────────────────────────────────────────────────
  buildScenes();
  wireUndo();
  buildRules();
  buildInspector();
  wire();
  scrWire();
  resize();
  let lastView = '2d';
  try { lastView = localStorage.getItem('pfe-view') || '2d'; } catch (_) { /* no storage here */ }
  setView(lastView);
  demoPlayStart();
  try { if (localStorage.getItem('pfe-log-open') === '1') logShow(true); } catch (_) { /* no storage here */ }
  try { if (localStorage.getItem('pfe-rules-open') === '1') rulesShow(true); } catch (_) { /* no storage here */ }
  // Served by the hub itself: talk to it. Opened from a file or anywhere
  // else: start in the demo.
  const fromHub = location.protocol === 'http:' && location.hostname && !/^(localhost|127\.|\[::1\])/.test(location.hostname) &&
                  document.querySelector('meta[name="pfe-hub"]');
  // And opened from a file with the hub on the cable, on a port this browser was given before: go to the hub.
  // With none there and the hub last on Wi-Fi: the demo, and that address is tried.
  (async () => {
    if (fromHub) { connect('wifi', location.host, { auto: true, orWait: true }); return; }
    await usbMark();
    const port = stayDemo() ? null : usbPick(await usbKnown());
    if (port && await connect('usb', port, { auto: true })) return;
    if (!S.transport && !LINK.going) await connect('demo', undefined, { auto: true });
    // And the hub was last on Wi-Fi: try its address, with the demo up meanwhile.
    const host = wifiLast();
    if (host && S.mode === 'demo' && S.connected && !stayDemo() && !LINK.going) wifiAgain(host);
  })();
  requestAnimationFrame(frame);
})();

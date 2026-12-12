// Patternflow Ensemble - the screen's control page.
//
// The deck the screen shows and its settings, on the computer's own display
// while the screen (index.html) is on the large one. It keeps the deck in
// the browser (store.js), tells the screen when something changed, and shows
// in a small stage what the screen is showing.
//
// The screen hears the panels, this page does not: it is told the knobs and
// the pattern by the screen. With no screen open it still edits the deck and
// plays it in the small stage, from the sliders here.
//
// License: MIT
(() => {
  'use strict';

  // The screen's C key opens a window of this name: it lands here, not on a second copy.
  window.name = 'pfe-screen-control';

  const S = window.PFScreenStore;
  const KNOBS = S.KNOBS;
  const DETENTS = window.PFStage.DETENTS;
  const $ = (id) => document.getElementById(id);
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  // ── What this page holds ────────────────────────────────────────────────
  const before0 = S.kept();
  let set = S.settings(before0);
  const knob = Array.from({ length: KNOBS }, () => ({ target: 0.5, shown: 0.5, known: false, touched: 0 }));
  let pat = before0 && Number.isInteger(before0.pat) ? before0.pat : 0;
  if (before0 && Array.isArray(before0.k)) {
    before0.k.forEach((v, i) => {
      if (i < KNOBS && typeof v === 'number') { knob[i].target = knob[i].shown = clamp01(v); knob[i].known = true; }
    });
  }
  let deck = { name: '', slots: [] };
  let undo = null;
  let pick = 0;
  const screen = { at: -1e9, state: null };      // the last word from a screen
  const alive = () => performance.now() - screen.at < 2500;

  const stage = window.PFStage($('preview'));
  let shown = null;
  let err = '';

  const slotOf = (n) => (deck.slots.length ? deck.slots[n % deck.slots.length] : null);

  function show(slot) {
    shown = slot;
    err = slot && slot.pic ? stage.open(slot.pic) : (stage.close(), '');
    drawNow();
  }

  // ── Knobs and the pattern: here, and told to the screen ─────────────────
  function setKnob(i, n, fromScreen) {
    const x = knob[i];
    n = clamp01(n);
    if (!x.known) x.shown = n;
    x.target = n;
    x.known = true;
    if (!fromScreen) {
      x.touched = performance.now();
      S.say({ t: 'knob', i, v: n });
      if (!alive()) S.keep({ k: knob.map((k) => (k.known ? k.target : null)) });
    }
  }

  // A step by hand goes round the deck, not round the 128 numbers MIDI has.
  function step(d) {
    const n = deck.slots.length || 1;
    setPattern((((pat % n) + d) % n + n) % n);
  }

  let patTouched = 0;
  function setPattern(n, fromScreen) {
    pat = ((n % 128) + 128) % 128;
    if (slotOf(pat) !== shown) show(slotOf(pat));
    if (!fromScreen) {
      patTouched = performance.now();
      S.say({ t: 'pat', n: pat });
      if (!alive()) S.keep({ pat });
    }
    drawNow();
    markNow();
  }

  function setSetting(key, value) {
    set = S.settings({ ...set, [key]: value });
    S.keep(set);
    S.say({ t: 'set', set });
    stage.layout(set.fit, set.upright);
  }

  // ── The deck ────────────────────────────────────────────────────────────
  let toastTimer = 0;
  function toast(text) {
    $('toast').textContent = text;
    $('toast').hidden = !text;
    clearTimeout(toastTimer);
    if (text) toastTimer = setTimeout(() => { $('toast').hidden = true; }, 7000);
  }

  // Every change to the deck goes through here: the last one can be undone,
  // the browser keeps the new one, and the screen is told to read it.
  async function change(edit) {
    const was = S.clone(deck);
    edit();
    undo = was;
    await commit();
  }
  async function commit() {
    try {
      await S.saveDeck(deck);
    } catch (e) {
      toast(`The browser could not keep the deck: ${e && e.message ? e.message : 'no storage'}. It is on this page only.`);
    }
    S.say({ t: 'deck' });
    shown = null;
    show(slotOf(pat));
    drawDeck();
  }

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // Another picture in a slot. The one it had stays within reach, unless it
  // is the same picture again.
  function putPic(slot, pic) {
    const keepWas = slot.was || slot.pic;
    slot.pic = pic;
    slot.was = keepWas && !same(keepWas, pic) ? keepWas : null;
  }

  function ask(text, choices) {
    $('ask-text').textContent = text;
    $('ask-buttons').replaceChildren(...choices.map(([label, run, go]) => {
      const b = el('button', go ? 'go' : '', label);
      b.addEventListener('click', () => { $('ask').hidden = true; if (run) run(); });
      return b;
    }));
    $('ask').hidden = false;
  }

  function offerDeck(next) {
    const n = next.slots.length, has = deck.slots.length;
    const name = next.name ? `"${next.name}"` : 'This deck';
    if (!n) { toast('That deck file has no slots.'); return; }
    const replace = () => change(() => { deck = next; });
    if (!has) { replace(); return; }
    ask(`${name} has ${n} slot${n === 1 ? '' : 's'}. The deck here has ${has}.`, [
      ['Replace the deck', replace, true],
      ['Add after it', () => change(() => { deck.slots.push(...next.slots); })],
      ['Cancel', null],
    ]);
  }

  // Files, from a drop or a picker. `onto` is a slot's id when they were
  // dropped on one.
  async function takeFiles(files, onto) {
    const pics = [], strange = [];
    let nextDeck = null;
    for (const file of files) {
      let text = '';
      try { text = await file.text(); } catch (e) { strange.push(file.name); continue; }
      if (/\.json$/i.test(file.name)) {
        const d = S.deckFromFile(text);
        if (d) nextDeck = d; else strange.push(file.name);
        continue;
      }
      const pic = S.picFromFile(file.name, text);
      if (pic) pics.push(pic); else strange.push(file.name);
    }
    toast(strange.length ? `Not a pattern (.js), a shader (.glsl) or a deck file: ${strange.join(', ')}` : '');
    if (nextDeck) { offerDeck(nextDeck); return; }
    if (!pics.length) return;
    const target = onto && deck.slots.find((s) => s.id === onto);
    if (target && pics.length === 1) await change(() => putPic(target, pics[0]));
    else await change(() => { for (const pic of pics) deck.slots.push({ id: S.newId(), label: pic.name, pic, was: null }); });
  }

  function noteOf(slot) {
    const pic = slot.pic;
    if (!pic) return slot.was ? 'Black. Its picture is kept.' : 'No picture. Drop a .js or a .glsl here.';
    const parts = [];
    if (pic.kind === 'shader') parts.push('shader, at the screen\'s own resolution');
    else { const [w, h] = window.PFStage.matrixOf(pic.code); parts.push(`pattern, ${w}×${h}`); }
    if (pic.author) parts.push(pic.author);
    if (slot.label && slot.label !== pic.name) parts.push(`the panels call it ${slot.label}`);
    return parts.join(' · ');
  }

  let fileFor = null;
  function drawDeck() {
    const list = $('slots');
    $('deck-name').textContent = deck.slots.length ? `${deck.name ? `${deck.name} · ` : ''}${deck.slots.length} slot${deck.slots.length === 1 ? '' : 's'}` : '';
    $('undo').disabled = !undo;
    $('savefile').disabled = !deck.slots.length;
    if (!deck.slots.length) {
      list.replaceChildren(el('li', 'none', 'The deck is empty. Drop pictures here, or put the starter deck back.'));
      return;
    }
    const builtIn = S.builtIn();
    list.replaceChildren(...deck.slots.map((slot, i) => {
      const row = el('li', `slot${slot.pic ? '' : ' empty'}`);
      row.dataset.id = slot.id;
      const num = el('button', 'num', String(i + 1));
      num.title = 'Show this slot on the screen';
      num.addEventListener('click', () => setPattern(i));
      const what = el('div', 'what');
      what.append(el('b', '', slot.pic ? slot.pic.name : (slot.label || 'Empty')), el('small', '', noteOf(slot)));

      const pickPic = el('select');
      pickPic.setAttribute('aria-label', `Picture of slot ${i + 1}`);
      pickPic.add(new Option(slot.pic ? slot.pic.name : 'Nothing', 'pic'));
      if (slot.was) pickPic.add(new Option(`Back to ${slot.was.name}`, 'was'));
      builtIn.forEach((pic, b) => { if (!same(pic, slot.pic) && !same(pic, slot.was)) pickPic.add(new Option(`Built in: ${pic.name}`, `b${b}`)); });
      pickPic.add(new Option('A file…', 'file'));
      if (slot.pic) pickPic.add(new Option('Nothing, black', 'none'));
      pickPic.addEventListener('change', () => {
        const v = pickPic.value;
        pickPic.value = 'pic';
        if (v === 'was') change(() => { const back = slot.was; slot.was = null; slot.pic = back; });
        else if (v === 'none') change(() => putPic(slot, null));
        else if (v === 'file') { fileFor = slot.id; $('one').click(); }
        else if (v[0] === 'b') change(() => putPic(slot, builtIn[+v.slice(1)]));
      });

      const acts = el('div', 'acts');
      const act = (text, label, off, run) => {
        const b = el('button', '', text);
        b.setAttribute('aria-label', `${label} slot ${i + 1}`);
        b.title = label;
        b.disabled = off;
        b.addEventListener('click', run);
        acts.append(b);
      };
      const move = (to) => change(() => {
        const at = slotOf(pat);
        deck.slots.splice(to, 0, deck.slots.splice(i, 1)[0]);
        // The screen stays on the picture it was on, wherever that went.
        if (at) pat = deck.slots.indexOf(at);
      }).then(() => setPattern(pat));
      act('↑', 'Move up', i === 0, () => move(i - 1));
      act('↓', 'Move down', i === deck.slots.length - 1, () => move(i + 1));
      act('✕', 'Remove', false, () => change(() => { deck.slots.splice(i, 1); }));
      row.append(num, what, pickPic, acts);
      return row;
    }));
    markNow();
  }

  function markNow() {
    const now = slotOf(pat);
    for (const row of $('slots').children) row.classList.toggle('now', !!now && row.dataset.id === now.id);
  }

  // ── The side: what is on, the knobs, the settings ───────────────────────
  const rows = knob.map((x, i) => {
    const row = el('div', 'knob');
    row.innerHTML = `<b>K${i + 1}</b><input type="range" min="0" max="1000" step="1" aria-label="Knob ${i + 1}"><output></output><small></small>`;
    const slider = row.querySelector('input');
    slider.addEventListener('input', () => { pick = i; setKnob(i, slider.value / 1000); drawNow(); });
    $('knobs').appendChild(row);
    return { row, slider, out: row.querySelector('output'), label: row.querySelector('small') };
  });

  function drawNow() {
    const slot = slotOf(pat);
    $('pat-n').textContent = String(pat + 1);
    $('pat-name').textContent = !slot ? '' : slot.pic ? slot.pic.name : `${slot.label || 'Empty'} · no picture`;
    const names = stage.labels();
    rows.forEach((r, i) => { r.row.classList.toggle('pick', i === pick); r.label.textContent = names[i]; });
    const screenErr = alive() && screen.state && screen.state.err ? screen.state.err : '';
    const text = err || (screenErr ? `On the screen: ${screenErr}` : '');
    $('err').textContent = text;
    $('err').hidden = !text;
  }

  function drawKnobs() {
    const pic = shown && shown.pic;
    rows.forEach((r, i) => {
      // A knob no panel has spoken of sits where the picture starts it.
      const at = String(Math.round((knob[i].known ? knob[i].target : stage.place(pic, i, [], null)) * 1000));
      if (r.slider.value !== at && document.activeElement !== r.slider) r.slider.value = at;
      const text = knob[i].known ? at : '–';
      if (r.out.textContent !== text) r.out.textContent = text;
    });
  }

  let out = null;                  // the screen's window, when this page opened it
  const mine = () => !!out && !out.closed;

  let beat = 0, lastHeard = '';
  function drawLink() {
    const st = screen.state, on = alive() && !!st;
    $('link').textContent = !on ? 'The screen is not open.'
      : `The screen is open${st.full ? ', full screen' : ' in a window'} · ${st.size[0]}×${st.size[1]}`;
    $('open').textContent = on ? 'Show the screen' : 'Open the screen';
    $('open').classList.toggle('go', !on);
    $('open').hidden = on && !mine();   // a screen this page did not open cannot be brought forward from here
    $('led').classList.toggle('on', on && st.midi.ok);
    $('midi-state').textContent = on ? st.midi.text : 'Open the screen to hear the panels.';
    const inputs = on ? st.midi.inputs : [];
    const want = JSON.stringify([inputs, set.input]);
    const sel = $('in');
    if (sel.dataset.have !== want) {
      sel.dataset.have = want;
      sel.replaceChildren(new Option('The hub, whenever it is there', 'auto'), ...inputs.map((i) => new Option(i.name, i.id)));
      if (set.input !== 'auto' && !inputs.some((i) => i.id === set.input)) sel.add(new Option('(not plugged in)', set.input));
      sel.value = set.input;
    }
    $('heard').textContent = (on && st.heard) || 'Nothing heard yet.';
    if (on && st.heard && st.heard !== lastHeard) {
      $('led').classList.add('beat');
      clearTimeout(beat);
      beat = setTimeout(() => $('led').classList.remove('beat'), 120);
    }
    lastHeard = on ? st.heard : '';
  }

  S.hear((m) => {
    if (m.t !== 'state') return;
    screen.at = performance.now();
    screen.state = m;
    // A word sent before the screen had this page's own change is not taken back.
    if (Number.isInteger(m.pat) && m.pat !== pat && performance.now() - patTouched > 400) setPattern(m.pat, true);
    if (Array.isArray(m.k)) {
      m.k.forEach((v, i) => {
        // A slider in the hand here is not pulled back by its own echo.
        if (i < KNOBS && typeof v === 'number' && performance.now() - knob[i].touched > 400 && (!knob[i].known || knob[i].target !== v)) setKnob(i, v, true);
      });
    }
    drawLink();
    drawNow();
    drawKnobs();                   // frames stop while this page is behind another: the numbers still follow
  });

  function nudge(i, detents) {
    const from = knob[i].known ? knob[i].target : stage.place(shown && shown.pic, i, [], null);
    setKnob(i, from + detents / DETENTS);
    drawNow();
  }

  // ── Wiring ──────────────────────────────────────────────────────────────
  const listen = $('listen');
  listen.add(new Option('Any panel', 'any'));
  for (let n = 1; n <= 15; n++) listen.add(new Option(`Panel ${n}`, String(n)));
  listen.add(new Option('Channel 16, the hand that moved', '16'));
  listen.value = set.listen;
  listen.addEventListener('change', () => setSetting('listen', listen.value));
  $('in').addEventListener('change', () => setSetting('input', $('in').value));
  $('fit').value = set.fit;
  $('fit').addEventListener('change', () => setSetting('fit', $('fit').value));
  $('upright').value = set.upright ? '1' : '0';
  $('upright').addEventListener('change', () => setSetting('upright', $('upright').value === '1'));
  $('names').checked = set.names;
  $('names').addEventListener('change', () => setSetting('names', $('names').checked));
  $('smooth').value = String(set.smooth);
  const sayEasing = () => { $('smooth-v').textContent = set.smooth ? `${set.smooth} ms` : 'off'; };
  $('smooth').addEventListener('input', () => { setSetting('smooth', +$('smooth').value); sayEasing(); });
  sayEasing();

  $('prev').addEventListener('click', () => step(-1));
  $('next').addEventListener('click', () => step(1));
  // A window of its own, so it can be dragged onto the wall's display and made
  // full screen there. A screen that is already up is brought forward, never
  // opened again: opening it again would start its picture over.
  $('open').addEventListener('click', () => {
    if (!mine()) out = window.open('index.html', 'pfe-screen-out', 'popup,width=1280,height=720');
    if (out) out.focus();
  });

  $('add').addEventListener('click', () => $('files').click());
  $('load').addEventListener('click', () => $('deckfile').click());
  $('files').addEventListener('change', (e) => { takeFiles([...e.target.files], null); e.target.value = ''; });
  $('deckfile').addEventListener('change', (e) => { takeFiles([...e.target.files], null); e.target.value = ''; });
  $('one').addEventListener('change', (e) => { takeFiles([...e.target.files], fileFor); e.target.value = ''; });
  $('savefile').addEventListener('click', () => {
    const a = el('a');
    const stem = (deck.name || 'deck').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'deck';
    a.href = URL.createObjectURL(new Blob([S.deckToFile(deck)], { type: 'application/json' }));
    a.download = `patternflow-screen-${stem}.deck.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('starter').addEventListener('click', () => {
    const put = () => change(() => { deck = S.starter(); });
    if (!deck.slots.length) put();
    else ask(`Put the starter deck back? The ${deck.slots.length} slot${deck.slots.length === 1 ? '' : 's'} here go.`, [['Put it back', put, true], ['Cancel', null]]);
  });
  $('undo').addEventListener('click', async () => {
    if (!undo) return;
    const back = undo;
    undo = S.clone(deck);
    deck = back;
    await commit();
  });

  // Files dropped on the list, or on one slot of it.
  const list = $('slots');
  const rowAt = (e) => (e.target instanceof Element ? e.target.closest('.slot') : null);
  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  const clearOver = () => { list.classList.remove('over'); for (const row of list.children) row.classList.remove('over'); };
  list.addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    clearOver();
    (rowAt(e) || list).classList.add('over');
  });
  list.addEventListener('dragleave', (e) => { if (!list.contains(e.relatedTarget)) clearOver(); });
  list.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    const row = rowAt(e);
    clearOver();
    takeFiles([...e.dataTransfer.files], row ? row.dataset.id : null);
  });
  // A file let go beside the list opens in the tab and takes the page away.
  window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener('drop', (e) => { if (hasFiles(e)) e.preventDefault(); });

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const key = e.key;
    if (key === 'ArrowRight') step(1);
    else if (key === 'ArrowLeft') step(-1);
    else if (/^[1-4]$/.test(key)) { pick = +key - 1; drawNow(); }
    else if (key === 'ArrowUp' || key === 'ArrowDown') nudge(pick, (key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 6 : 1));
    else return;
    e.preventDefault();
  });
  window.addEventListener('resize', () => stage.layout());

  // ── Every frame of the small stage ──────────────────────────────────────
  let before = 0, began = 0;
  function frame(ms) {
    requestAnimationFrame(frame);
    if (!began) began = before = ms;
    const dt = Math.min(0.1, (ms - before) / 1000);
    before = ms;
    const f = set.smooth > 0 ? 1 - Math.exp(-dt / (set.smooth / 1000)) : 1;
    for (const x of knob) x.shown = Math.abs(x.target - x.shown) < 1e-5 ? x.target : x.shown + (x.target - x.shown) * f;
    const wrong = stage.frame(dt, (ms - began) / 1000, knob.map((x) => x.shown), knob.map((x) => x.known));
    if (wrong) { err = wrong; drawNow(); }
    drawKnobs();
  }

  stage.layout(set.fit, set.upright);
  drawDeck();
  drawLink();
  setInterval(() => { drawLink(); drawNow(); }, 500);
  S.loadDeck().then((d) => { deck = d; show(slotOf(pat)); drawDeck(); });
  S.say({ t: 'hello' });
  requestAnimationFrame(frame);

  // For a test: files as a drop would bring them.
  window.pfControl = { takeFiles, deck: () => deck };
})();

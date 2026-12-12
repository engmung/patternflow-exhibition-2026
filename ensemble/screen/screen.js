// Patternflow Ensemble - the screen.
//
// A large screen that follows the panels. The hub tells the computer every
// knob and pattern change as MIDI (core/pfe_midi.h): CC 24-27 on channel n
// are the four knobs of panel n, a Program Change is its pattern. This page
// hears that through Web MIDI and draws the slot of the deck the pattern
// number names, with the knobs as the picture's four values.
//
// This page is the picture and nothing else. The deck and the settings are
// edited on control.html, another page of the same browser, and reach this
// one through store.js. It runs without the control page open: what it needs
// is kept by the browser.
//
// It sends nothing to the hub. The panels and the hub do not know the screen
// is there, so nothing done here can reach them.
//
// License: MIT
(() => {
  'use strict';

  const S = window.PFScreenStore;
  const KNOBS = S.KNOBS;
  const CC_KNOB = 24;              // knobs 1-4 leave the hub as CC 24-27
  const DETENTS = window.PFStage.DETENTS;
  const HUB = /patternflow/i;      // the hub's name among the MIDI inputs
  const $ = (id) => document.getElementById(id);
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const me = S.newId();

  // ── What the page remembers ─────────────────────────────────────────────
  const before0 = S.kept();
  let set = S.settings(before0);
  const knob = Array.from({ length: KNOBS }, () => ({ target: 0.5, shown: 0.5, known: false }));
  let pat = 0;
  if (before0) {
    if (Array.isArray(before0.k)) {
      before0.k.forEach((v, i) => {
        if (i < KNOBS && typeof v === 'number') { knob[i].target = knob[i].shown = clamp01(v); knob[i].known = true; }
      });
    }
    if (Number.isInteger(before0.pat)) pat = before0.pat;
  }

  let saving = 0;
  function save() {
    clearTimeout(saving);
    saving = setTimeout(() => S.keep({ ...set, pat, k: knob.map((x) => (x.known ? x.target : null)) }), 400);
  }

  // ── The picture ─────────────────────────────────────────────────────────
  const stage = window.PFStage($('stage'));
  let deck = { name: '', slots: [] };
  let shown = null;                // the slot on the screen
  let err = '';

  function fail(text) {
    err = text || '';
    $('err').textContent = err;
    $('err').hidden = !err;
  }

  const slotOf = (n) => (deck.slots.length ? deck.slots[n % deck.slots.length] : null);

  let nameTimer = 0;
  function show(slot, quiet) {
    shown = slot;
    fail(slot && slot.pic ? stage.open(slot.pic) : (stage.close(), ''));
    if (!quiet && set.names && slot) {
      $('name').textContent = slot.pic ? slot.pic.name : `${slot.label || 'This slot'} has no picture`;
      $('name').classList.add('on');
      clearTimeout(nameTimer);
      nameTimer = setTimeout(() => $('name').classList.remove('on'), 1800);
    }
  }

  // A step by hand goes round the deck, not round the 128 numbers MIDI has.
  function step(d) {
    const n = deck.slots.length || 1;
    setPattern((((pat % n) + d) % n + n) % n);
  }

  function setPattern(n, quiet) {
    pat = ((n % 128) + 128) % 128;
    const slot = slotOf(pat);
    if (slot !== shown) show(slot, quiet);
    save();
    tell();
  }

  function setKnob(i, n) {
    const x = knob[i];
    n = clamp01(n);
    if (!x.known) x.shown = n;       // the first word about a knob is where it is: nothing to ease from
    x.target = n;
    x.known = true;
    save();
    tell();
  }

  async function loadDeck() {
    deck = await S.loadDeck();
    shown = null;
    show(slotOf(pat), true);
    tell();
  }

  // ── MIDI from the hub ───────────────────────────────────────────────────
  let access = null;
  const midi = { ok: false, text: 'Looking for the hub.', allow: false, inputs: [] };
  let lastHeard = '';

  function heard(e) {
    const d = e.data;
    if (!d || d.length < 2) return;
    const type = d[0] & 0xF0, channel = (d[0] & 0x0F) + 1;
    const mine = set.listen === 'any' || +set.listen === channel;
    let what = `0x${d[0].toString(16)} ${d[1]}${d.length > 2 ? ` ${d[2]}` : ''}`;
    if (type === 0xB0 && d.length >= 3 && d[1] >= CC_KNOB && d[1] < CC_KNOB + KNOBS) {
      what = `knob ${d[1] - CC_KNOB + 1} = ${d[2]}`;
      if (mine) setKnob(d[1] - CC_KNOB, d[2] / 127);
    } else if (type === 0xC0) {
      what = `pattern ${d[1] + 1}`;
      if (mine) setPattern(d[1]);
    }
    lastHeard = `Channel ${channel} · ${what}${mine ? '' : ' (not followed)'}`;
    tell();
  }

  function bind() {
    const inputs = [...access.inputs.values()];
    const taken = [];
    for (const input of inputs) {
      const want = set.input === 'auto' ? HUB.test(input.name || '') : input.id === set.input;
      if (want) taken.push(input.name || 'an input with no name');
      if (want && input.onmidimessage !== heard) input.onmidimessage = heard;
      if (!want && input.onmidimessage) input.onmidimessage = null;
    }
    midi.inputs = inputs.map((i) => ({ id: i.id, name: i.name || i.id }));
    midi.ok = taken.length > 0;
    midi.text = taken.length ? `Listening to ${taken.join(', ')}.`
      : set.input === 'auto' ? 'The hub is not among this computer\'s MIDI inputs. Plug it in by its USB jack.'
        : 'That input is not plugged in.';
    tell();
  }

  async function openMidi() {
    $('gate').hidden = true;
    midi.allow = false;
    if (!navigator.requestMIDIAccess) {
      midi.text = 'This browser has no Web MIDI. Open the screen in Chrome or Edge.';
      tell();
      return;
    }
    try {
      access = await navigator.requestMIDIAccess();
    } catch (e) {
      // The browser wants a click in this window before it asks.
      midi.text = 'The browser has not let the screen use MIDI. Press Allow MIDI on the screen itself.';
      midi.allow = true;
      $('gate').hidden = false;
      tell();
      return;
    }
    access.onstatechange = bind;
    bind();
  }

  // ── The control page ────────────────────────────────────────────────────
  let telling = 0;
  function tellNow() {
    telling = 0;
    S.say({
      t: 'state', from: me, pat, slot: shown ? shown.id : null, err,
      k: knob.map((x) => (x.known ? x.target : null)),
      midi, heard: lastHeard, full: !!document.fullscreenElement,
      size: [window.innerWidth, window.innerHeight],
    });
  }
  function tell() { if (!telling) telling = setTimeout(tellNow, 50); }
  setInterval(tellNow, 1000);

  S.hear((m) => {
    if (m.t === 'hello') tell();
    else if (m.t === 'knob' && m.i >= 0 && m.i < KNOBS && Number.isFinite(m.v)) setKnob(m.i, m.v);
    else if (m.t === 'pat' && Number.isInteger(m.n)) setPattern(m.n);
    else if (m.t === 'deck') loadDeck();
    else if (m.t === 'set' && m.set) {
      const input = set.input;
      set = S.settings({ ...set, ...m.set });
      stage.layout(set.fit, set.upright);
      if (access && set.input !== input) bind();
      save();
      tell();
    }
  });

  // ── A hand at the screen itself ─────────────────────────────────────────
  let pick = 0;
  function nudge(i, detents) {
    const from = knob[i].known ? knob[i].target : stage.place(shown && shown.pic, i, [], null);
    setKnob(i, from + detents / DETENTS);
  }
  function fullScreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => {});
  }
  const control = () => window.open('control.html', 'pfe-screen-control');

  $('allow').addEventListener('click', openMidi);
  $('stage').addEventListener('dblclick', fullScreen);
  document.addEventListener('fullscreenchange', tell);
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (key === 'f') fullScreen();
    else if (key === 'c') control();
    else if (key === 'ArrowRight') step(1);
    else if (key === 'ArrowLeft') step(-1);
    else if (/^[1-4]$/.test(key)) pick = +key - 1;
    else if (key === 'ArrowUp' || key === 'ArrowDown') nudge(pick, (key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 6 : 1));
    else return;
    e.preventDefault();
  });
  window.addEventListener('wheel', (e) => nudge(pick, e.deltaY < 0 ? 1 : -1), { passive: true });
  window.addEventListener('resize', () => { stage.layout(); tell(); });

  let idle = 0;
  window.addEventListener('mousemove', () => {
    document.body.classList.remove('idle');
    clearTimeout(idle);
    idle = setTimeout(() => document.body.classList.add('idle'), 2500);
  });

  // ── Every frame ─────────────────────────────────────────────────────────
  let before = 0, began = 0;
  function frame(ms) {
    requestAnimationFrame(frame);
    if (!began) began = before = ms;
    const dt = Math.min(0.1, (ms - before) / 1000);
    before = ms;
    const f = set.smooth > 0 ? 1 - Math.exp(-dt / (set.smooth / 1000)) : 1;
    for (const x of knob) x.shown = Math.abs(x.target - x.shown) < 1e-5 ? x.target : x.shown + (x.target - x.shown) * f;
    const wrong = stage.frame(dt, (ms - began) / 1000, knob.map((x) => x.shown), knob.map((x) => x.known));
    if (wrong) { fail(wrong); tell(); }
  }

  stage.layout(set.fit, set.upright);
  loadDeck();
  $('hint').classList.add('on');
  setTimeout(() => $('hint').classList.remove('on'), 6000);
  openMidi();
  requestAnimationFrame(frame);

  // For trying a message by hand from the browser's console:
  //   pfScreen.hear([0xB0, 24, 64])   knob 1 of panel 1 at its middle
  //   pfScreen.hear([0xC1, 1])        panel 2 on its second pattern
  window.pfScreen = { hear: (bytes) => heard({ data: Uint8Array.from(bytes) }) };
})();

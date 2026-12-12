// Patternflow Ensemble - the screen: what both of its pages keep and say.
//
// The screen (index.html) and its control page (control.html) are two pages
// of one browser. They share three things, and this file is all three:
//
//   the deck      one slot for each pattern number a panel can be on. Kept in
//                 IndexedDB, since a deck of thirty patterns is past what
//                 localStorage holds comfortably.
//   the settings  and where the knobs were last. Kept in localStorage.
//   a channel     a BroadcastChannel, so a change on the control page is on
//                 the screen at once.
//
// All three work between pages opened as files, in Chrome and Edge (tried
// 2026-12-11). Nothing here leaves the computer.
//
// A slot is { id, label, pic, was }:
//   label  what the panels call the pattern of that number
//   pic    the picture the screen shows for it, or null for black
//   was    the picture the slot had before another was put in its place, so
//          the control page can offer the way back
// A picture is what deck.js describes: kind "panel" with `code`, its
// shader from Pattern Lab in `glsl`, or both (`use` "code" draws with the
// code where it has both), or kind "shader" with `frag`.
//
// License: MIT
(() => {
  'use strict';

  const KEY = 'pfe-screen';
  const DB = 'pfe-screen', TABLE = 'kv';
  const FILE_MARK = 'patternflowScreenDeck';
  const KNOBS = 4;

  const clone = (x) => (x == null ? null : JSON.parse(JSON.stringify(x)));
  let ids = 0;
  const newId = () => `s${Date.now().toString(36)}${(ids++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

  // ── Settings and the knobs' last places ─────────────────────────────────
  const DEFAULTS = { input: 'auto', listen: 'any', smooth: 90, fit: 'contain', names: true, upright: true };

  function kept() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
  }
  function keep(obj) {
    try { localStorage.setItem(KEY, JSON.stringify({ ...(kept() || {}), ...obj })); } catch (e) { /* nothing to keep it in */ }
  }
  function settings(from) {
    const out = { ...DEFAULTS };
    if (from) for (const key of Object.keys(out)) if (typeof from[key] === typeof out[key]) out[key] = from[key];
    return out;
  }

  // ── Pictures ────────────────────────────────────────────────────────────
  const four = (list, test) => Array.isArray(list) && list.length >= KNOBS && list.slice(0, KNOBS).every(test);

  // A picture as this page will run it, or null when it is not one. Fields
  // it does not know are dropped, so a file from elsewhere cannot carry more
  // than a picture into the deck.
  function tidyPic(p) {
    if (!p || typeof p !== 'object') return null;
    const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
    const out = { kind: p.kind === 'shader' ? 'shader' : 'panel', name: text(p.name, 80) || 'Untitled' };
    for (const key of ['author', 'url', 'license']) if (text(p[key], 200)) out[key] = text(p[key], 200);
    if (out.kind === 'shader') {
      if (typeof p.frag !== 'string' || !p.frag.trim()) return null;
      out.frag = p.frag;
      if (p.speed && Number.isFinite(+p.speed.max) && +p.speed.knob >= 1 && +p.speed.knob <= KNOBS) out.speed = { knob: Math.floor(+p.speed.knob), max: +p.speed.max };
    } else {
      const code = typeof p.code === 'string' && p.code.trim() ? p.code : '';
      const glsl = typeof p.glsl === 'string' && p.glsl.trim() ? p.glsl : '';
      if (!code && !glsl) return null;
      if (code) out.code = code;
      if (glsl) out.glsl = glsl;
      if (code && glsl && p.use === 'code') out.use = 'code';
      if (four(p.knobs, (r) => Array.isArray(r) && Number.isFinite(+r[0]) && Number.isFinite(+r[1]))) out.knobs = p.knobs.slice(0, KNOBS).map((r) => [+r[0], +r[1]]);
    }
    if (four(p.labels, (s) => typeof s === 'string')) out.labels = p.labels.slice(0, KNOBS).map((s) => s.slice(0, 24));
    if (four(p.start, (n) => Number.isFinite(+n))) out.start = p.start.slice(0, KNOBS).map((n) => Math.max(0, Math.min(1, +n)));
    return out;
  }

  const builtIn = () => (Array.isArray(window.SCREEN_DECK) ? window.SCREEN_DECK : []).map(tidyPic).filter(Boolean);

  function tidyDeck(raw) {
    const slots = [];
    for (const s of (raw && Array.isArray(raw.slots) ? raw.slots : [])) {
      if (!s || typeof s !== 'object') continue;
      const pic = tidyPic(s.pic), was = tidyPic(s.was);
      slots.push({ id: typeof s.id === 'string' && s.id ? s.id : newId(), label: typeof s.label === 'string' && s.label ? s.label.slice(0, 80) : (pic ? pic.name : ''), pic, was });
    }
    return { name: raw && typeof raw.name === 'string' ? raw.name.slice(0, 80) : '', slots };
  }

  function starter() {
    return { name: 'Starter', slots: builtIn().map((pic) => ({ id: newId(), label: pic.name, pic, was: null })) };
  }

  // ── The deck in IndexedDB ───────────────────────────────────────────────
  function open() {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(TABLE);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  // The deck that was kept, or the starter when none was (or none can be).
  async function loadDeck() {
    try {
      const db = await open();
      const raw = await new Promise((resolve, reject) => {
        const g = db.transaction(TABLE).objectStore(TABLE).get('deck');
        g.onsuccess = () => resolve(g.result);
        g.onerror = () => reject(g.error);
      });
      db.close();
      if (raw && Array.isArray(raw.slots)) return tidyDeck(raw);
    } catch (e) { /* a browser that keeps nothing */ }
    return starter();
  }
  async function saveDeck(deck) {
    const db = await open();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(TABLE, 'readwrite');
      tx.objectStore(TABLE).put(clone(deck), 'deck');
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    db.close();
  }

  // ── Files ───────────────────────────────────────────────────────────────
  // What a line such as "// Title:   Rainy city window" says, in a pattern as
  // the community hands it out, or "// @name ..." in a shader written for this.
  const said = (text, word) => {
    const m = new RegExp(`^[ \\t]*//[ \\t]*@?${word}[ \\t]*:?[ \\t]+(.+?)[ \\t]*$`, 'mi').exec(text);
    return m ? m[1].trim() : '';
  };
  const numbers = (line) => line.split(/[,\s]+/).map(Number).filter((n) => Number.isFinite(n));

  // Unwrap markdown code fences (```glsl ... ``` / ```js ... ```) when someone
  // pastes an AI reply straight into the editor. Leaves plain code untouched.
  function unwrapText(raw) {
    const text = String(raw || '');
    const trimmed = text.trim();
    if (!trimmed) return { text, unwrapped: false };
    const whole = /^```[a-zA-Z0-9_+-]*[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```$/.exec(trimmed);
    if (whole) return { text: whole[1], unwrapped: true };
    // Only extract an embedded fenced block when the text does not already look
    // like bare code/JSON on its first line and contains a single fenced block.
    if (!/^[ \t]*(\/\/|\/\*|\{|export\b|function\b|const\b|let\b|var\b|void\b|vec\d\b|float\b|int\b|uniform\b|precision\b|#version\b)/m.test(trimmed.split('\n')[0])) {
      const blocks = [];
      const re = /^[ \t]*```[a-zA-Z0-9_+-]*[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```[ \t]*$/gm;
      let m;
      while ((m = re.exec(text))) blocks.push(m[1]);
      if (blocks.length === 1) return { text: blocks[0], unwrapped: true };
    }
    return { text, unwrapped: false };
  }

  // What a piece of text is, pasted or fetched:
  //   { what: 'code', name, cleaned, unwrapped }   a pattern's JavaScript (it has a draw function)
  //   { what: 'glsl', name, cleaned, unwrapped }   a pattern's shader from Pattern Lab (mainImage)
  //   { what: 'wall', pic, cleaned, unwrapped }    a shader made for the wall (deck.js)
  //   { what: 'deck', deck, cleaned, unwrapped }   a deck file
  // or null for none of them.
  const plain = (text) => text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
  function readText(raw) {
    const { text, unwrapped } = unwrapText(raw);
    if (!text.trim()) return null;
    if (/^\s*\{/.test(text)) {
      const deck = deckFromFile(text);
      return deck ? { what: 'deck', deck, cleaned: text, unwrapped } : null;
    }
    const bare = plain(text);
    if (/\bvoid\s+mainImage\s*\(/.test(bare)) {
      return { what: 'glsl', name: said(text, 'title') || said(text, 'pattern') || said(text, 'name'), cleaned: text, unwrapped };
    }
    if (/\bgl_FragColor\b/.test(bare) && /\bvoid\s+main\s*\(/.test(bare)) {
      const pic = picFromFile('shader.glsl', text);
      return pic ? { what: 'wall', pic, cleaned: text, unwrapped } : null;
    }
    if (/\bfunction\s+draw\s*\(|\bdraw\s*[:=]\s*(async\s+)?(function\b|\()/.test(bare)) {
      return { what: 'code', name: said(text, 'title') || said(text, 'pattern') || said(text, 'name'), cleaned: text, unwrapped };
    }
    return null;
  }

  // One picture from one file: a pattern's .js, or a shader's .glsl / .frag.
  function picFromFile(fileName, text) {
    const stem = fileName.replace(/\.[^.]+$/, '').replace(/^patternflow_/, '').replace(/[_-]+/g, ' ').trim();
    if (/\.(glsl|frag|fs)$/i.test(fileName) && /\bvoid\s+mainImage\s*\(/.test(plain(text))) {
      return tidyPic({ kind: 'panel', name: said(text, 'title') || said(text, 'pattern') || said(text, 'name') || stem, glsl: text });
    }
    if (/\.(glsl|frag|fs)$/i.test(fileName)) {
      const pic = { kind: 'shader', name: said(text, 'name') || stem, author: said(text, 'author'), frag: text };
      const labels = said(text, 'labels'), start = said(text, 'start'), speed = said(text, 'speed');
      if (labels) pic.labels = labels.split(',').map((s) => s.trim());
      if (start) pic.start = numbers(start);
      if (speed && numbers(speed).length >= 2) pic.speed = { knob: numbers(speed)[0], max: numbers(speed)[1] };
      return tidyPic(pic);
    }
    if (/\.(js|mjs|txt)$/i.test(fileName)) {
      return tidyPic({
        kind: 'panel', name: said(text, 'title') || said(text, 'pattern') || stem,
        author: said(text, 'author'), license: said(text, 'SPDX-License-Identifier'), code: text,
      });
    }
    return null;
  }

  // A deck file: what "Save the deck" writes, and what tools/screen_deck.py
  // writes from a panel. A slot there may name a pattern built into the
  // panels' firmware (`preset`) for a picture of the same name here.
  function deckFromFile(text) {
    let raw;
    try { raw = JSON.parse(text); } catch (e) { return null; }
    if (!raw || !raw[FILE_MARK] || !Array.isArray(raw.slots)) return null;
    const own = builtIn();
    const slots = raw.slots.map((s) => {
      const preset = s && typeof s.preset === 'string' ? own.find((p) => p.kind === 'panel' && p.name.toLowerCase() === s.preset.toLowerCase()) : null;
      return { label: s && s.label, pic: (s && s.pic) || preset || null, was: s && s.was };
    });
    return tidyDeck({ name: raw.name, slots });
  }
  function deckToFile(deck) {
    return JSON.stringify({
      [FILE_MARK]: 1, name: deck.name || '', made: new Date().toISOString().slice(0, 10),
      slots: deck.slots.map((s) => ({ label: s.label, pic: s.pic, ...(s.was ? { was: s.was } : {}) })),
    }, null, 1);
  }

  // ── The channel ─────────────────────────────────────────────────────────
  let channel = null;
  try { channel = new BroadcastChannel(KEY); } catch (e) { /* the pages then meet only through what is kept */ }
  const say = (msg) => { if (channel) channel.postMessage(msg); };
  const hear = (fn) => { if (channel) channel.addEventListener('message', (e) => { if (e.data && typeof e.data === 'object') fn(e.data); }); };

  window.PFScreenStore = {
    KNOBS, DEFAULTS, kept, keep, settings, clone, newId,
    tidyPic, tidyDeck, builtIn, starter, loadDeck, saveDeck,
    unwrapText, picFromFile, readText, deckFromFile, deckToFile, say, hear,
  };
})();

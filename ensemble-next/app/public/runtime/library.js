/* Offline Ensemble sound library, classic script. No imports or remote assets.
 *
 * A .pfsound is UTF-8 JSON, without a local id. Each clip embeds its own base64
 * audio, including rendered 16-step voices. Maximum 256 MiB per portable file
 * and 128 MiB per raw clip. 1..16 tracks, 1..32 scenes, 1..128 bars, 45..220 BPM.
 * Gain/master use dB (-60..12), EQ uses dB (-12..12), cutoff uses Hz.
 * Trim endpoints, probabilities, sends and macros are normalized to 0..1.
 * Names are plain text, 1..128 characters. Always use textContent to show them.
 * The header check identifies a container. Playback still needs a working codec.
 *
 * IndexedDB belongs to the browser profile. file: storage can be unavailable
 * or cleared. Import/export are independent of storage, and import never saves.
 * list/load/save/remove are asynchronous. last/remember are best-effort, with
 * the empty string denoting the built-in show. Record IDs are local UUIDs.
 */
(function () {
  'use strict';

  const MAX_CLIP = 128 * 1024 * 1024;
  const MAX_PACK = 256 * 1024 * 1024;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const formats = {
    wav: 'wav', mp3: 'mpeg', ogg: 'ogg', flac: 'flac',
    m4a: 'mp4', aac: 'aac', webm: 'webm'
  };
  const aliases = {
    wav: 'wav', wave: 'wav', 'x-wav': 'wav', 'vnd.wave': 'wav',
    mp3: 'mp3', mpeg: 'mp3', ogg: 'ogg', flac: 'flac', 'x-flac': 'flac',
    mp4: 'm4a', m4a: 'm4a', 'x-m4a': 'm4a', aac: 'aac', 'x-aac': 'aac', webm: 'webm'
  };
  const voices = ['bell', 'felt', 'pluck', 'bass', 'kick', 'snare', 'hat'];
  const roles = ['neutral', 'vibes', 'silk', 'rhodes', 'stars', 'felt', 'kit', 'bass', 'sleigh', 'steps', 'harp', 'reed'];
  const follows = ['cycle', 'shuffle', 'hold', 'wander'];
  const missing = 'This saved sound is no longer available.';
  const tooLarge = 'Sound packs must be 256 MiB or smaller, including audio.';
  const storageError = 'Browser storage is unavailable. Export a file to keep your work.';
  const own = (o, key) => Object.prototype.hasOwnProperty.call(o, key);
  function check(ok, message) {
    if (!ok) throw new Error(message);
  }
  function object(value, path) {
    check(value && typeof value === 'object' && !Array.isArray(value), 'Invalid format for ' + path + '.');
    return value;
  }
  function array(value, path, min, max = min) {
    check(Array.isArray(value) && value.length >= min && value.length <= max,
          'Expected ' + min + (max === min ? '' : '–' + max) + (max === 1 ? ' entry' : ' entries') + ' in ' + path + '.');
    return value;
  }
  function label(value, path) {
    check(typeof value === 'string' && value.trim() && value.length <= 128 &&
          !/[\x00-\x1f\x7f<>\u202a-\u202e\u2066-\u2069]/.test(value), 'Use a plain text name of 1–128 characters for ' + path + '.');
    return value.trim();
  }
  function number(value, path, min = 0, max = 1, integer = false) {
    check(Number.isFinite(value) && value >= min && value <= max && (!integer || Number.isInteger(value)),
          path + ' must be ' + (integer ? 'a whole number ' : '') + 'between ' + min + ' and ' + max + '.');
    return value;
  }
  const gain = (v, path) => number(v, path + ' gain (dB)', -60, 12);
  const bars = (v, path) => number(v, path + ' length in bars', 1, 128, true);
  const knobs = (v, path) => Array.from(array(v, path, 4), (n, i) => number(n, path + ' · K' + (i + 1)));
  function bool(value, path) {
    check(typeof value === 'boolean', path + ' must be on or off.');
    return value;
  }
  function option(value, options, path) {
    check(options.includes(value), 'Invalid setting for ' + path + '.');
    return value;
  }

  function headerOK(kind, bytes) {
    const frame = bytes.charCodeAt(0) === 255;
    const flags = bytes.charCodeAt(1);
    switch (kind) {
      case 'wav': return /^(RIFF|RIFX|RF64|BW64)/.test(bytes) && bytes.startsWith('WAVE', 8);
      case 'mp3': return bytes.startsWith('ID3') || (frame && (flags & 224) === 224 && (flags & 6) !== 0);
      case 'ogg': return bytes.startsWith('OggS\x00');
      case 'flac': return bytes.startsWith('fLaC') || bytes.startsWith('ID3');
      case 'm4a': return bytes.startsWith('ftyp', 4);
      case 'aac': return bytes.startsWith('ADIF') || bytes.startsWith('ID3') || (frame && (flags & 246) === 240);
      case 'webm': return bytes.startsWith('\x1a\x45\xdf\xa3');
      default: return false;
    }
  }

  // Only a finite set of literal MIME subtypes is accepted. Scan the alphabet
  // linearly, then decode just the signature and the padded quartet, even for
  // long clips. No URL fetches, HTML parsing, data navigation or eval.
  function validateAudio(src, path) {
    const error = 'Invalid audio data in ' + path + '.';
    check(typeof src === 'string', error);
    const match = /^data:audio\/([a-z0-9.-]+);base64,/.exec(src.slice(0, 64));
    check(match && own(aliases, match[1]), error);
    const start = match[0].length;
    const length = src.length - start;
    const padding = src.endsWith('==') ? 2 : src.endsWith('=') ? 1 : 0;
    check(length >= 16 && length % 4 === 0 && length * .75 - padding <= MAX_CLIP, error);
    check(!/[^A-Za-z0-9+/]/.test(src.slice(start, src.length - padding)), error);
    const end = src.slice(-4);
    check(btoa(atob(end)) === end && headerOK(aliases[match[1]], atob(src.slice(start, start + 16))), error);
    return src;
  }

  async function audio(file) {
    check(file instanceof Blob && typeof file.name === 'string', 'Choose an audio file.');
    const ext = /\.([a-z0-9]+)$/i.exec(file.name)?.[1].toLowerCase();
    check(own(formats, ext), 'Choose a WAV, MP3, OGG, FLAC, M4A, AAC or WebM file.');
    check(file.size > 0 && file.size <= MAX_CLIP, 'Choose a nonempty audio clip of up to 128 MiB.');
    // The extension and signature must agree. Do not trust file.type.
    const prefix = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    check(headerOK(ext, String.fromCharCode(...prefix)), 'The file extension does not match the audio format.');
    const src = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reader.onabort = () => reject(new Error('Could not read the audio file.'));
      reader.readAsDataURL(file.slice(0, file.size, 'audio/' + formats[ext]));
    });
    return validateAudio(src, file.name);
  }

  // Reconstruct the complete schema. In particular, never deserialize a local
  // pack id or an arbitrary object property. Track ids are portable and
  // stay attached to their MIDI bindings if the channels are reordered.
  function clean(input) {
    const pack = object(input, 'the sound pack');
    const name = label(pack.name, 'the sound pack');
    const bpm = number(pack.bpm, 'BPM', 45, 220, true);
    const trackList = array(pack.tracks, 'the track list', 1, 16);
    const used = new Set();
    for (const t of trackList) if (t?.id !== undefined) {
      check(typeof t.id === 'string' && /^[a-zA-Z0-9_-]{1,96}$/.test(t.id) && !used.has(t.id),
        'Each track needs a unique ID with letters, digits, underscores or dashes.');
      used.add(t.id);
    }
    let serial = 1;
    const tracks = Array.from(trackList, (raw, i) => {
      const path = 'Track ' + (i + 1);
      const track = object(raw, path);
      check(typeof track.color === 'string' && /^#[0-9a-f]{6}$/i.test(track.color), 'Use a #RRGGBB color for ' + path + '.');
      let id = track.id;
      if (id === undefined) {
        while (used.has('track-' + serial)) serial++;
        id = 'track-' + serial++;
        used.add(id);
      }
      return { id, role: option(track.role ?? 'neutral', roles, path + ' role'),
        macro: number(track.macro ?? 0, path + ' macro', 0, 4, true),
        name: label(track.name, path), gain: gain(track.gain, path), color: track.color };
    });
    let size = 0;
    const scenes = Array.from(array(pack.scenes, 'the scene list', 1, 32), (raw, s) => {
      const path = 'Scene ' + (s + 1);
      const scene = object(raw, path);
      const clips = Array.from(array(scene.clips, path + ' clips', tracks.length), (item, i) => {
        if (item === null) return null;
        const where = path + ' · Track ' + (i + 1);
        const clip = object(item, where);
        const src = validateAudio(clip.src, where);
        size += src.length;
        check(size <= MAX_PACK, tooLarge);
        const trimStart = number(clip.trimStart ?? 0, where + ' trim start');
        const trimEnd = number(clip.trimEnd ?? 1, where + ' trim end');
        check(trimEnd > trimStart, 'Trim end must follow trim start in ' + where + '.');
        const result = { bars: bars(clip.bars, where), src, trimStart, trimEnd,
          chance: number(clip.chance ?? 1, where + ' chance') };
        if (clip.seq !== undefined && clip.seq !== null) {
          const seq = object(clip.seq, where);
          result.seq = {
            voice: option(seq.voice, voices, where + ' voice'),
            swing: number(seq.swing ?? 0, where + ' swing'),
            steps: Array.from(array(seq.steps, where + ' sequence', 16), n => number(n, where + ' note', 0, 108, true))
          };
        }
        return result;
      });
      return { name: label(scene.name, path), bars: bars(scene.bars, path), clips,
        repeats: number(scene.repeats ?? 1, path + ' repeats', 1, 16, true),
        probability: number(scene.probability ?? 1, path + ' probability'),
        follow: option(scene.follow ?? 'inherit', ['inherit', ...follows], path + ' follow') };
    });
    const source = pack.mix === undefined ? {} : object(pack.mix, 'the mixer');
    const levels = source.tracks === undefined ? tracks : array(source.tracks, 'the mixer', tracks.length);
    const mix = {
      profile: option(source.profile ?? 'classic', ['classic','carol','orbit','neon'], 'mixer profile'),
      tracks: Array.from(levels, (raw, i) => {
        const path = 'Mixer track ' + (i + 1);
        const { gain: db = tracks[i].gain, mute = false, solo = false, send = .35 } = object(raw, path);
        const eq = key => number(raw[key] ?? 0, path + ' ' + key, -12, 12);
        return { gain: gain(db, path), mute: bool(mute, path + ' mute'), solo: bool(solo, path + ' solo'),
          send: number(send, path + ' send'), low: eq('low'), mid: eq('mid'), high: eq('high'),
          cutoff: number(raw.cutoff ?? 20000, path + ' filter cutoff', 120, 20000) };
      }),
      master: gain(source.master === undefined ? -3 : source.master, 'Master'),
      mono: bool(source.mono === undefined ? true : source.mono, 'Mono'),
      room: number(source.room === undefined ? .35 : source.room, 'Room'),
      echo: number(source.echo === undefined ? .25 : source.echo, 'Echo'),
      tone: number(source.tone === undefined ? .5 : source.tone, 'Tone'),
      drive: number(source.drive === undefined ? .2 : source.drive, 'Drive')
    };
    const looks = pack.looks === undefined ? scenes.map(() => null) :
      Array.from(array(pack.looks, 'the scene snapshots', scenes.length), v => v === null ? null : knobs(v, 'Scene snapshot'));
    return {
      name, bpm, tracks, scenes, mix, looks,
      knobs: knobs(pack.knobs === undefined ? [.5, .15, .5, .6] : pack.knobs, 'Macro positions'),
      follow: option(pack.follow === undefined ? 'cycle' : pack.follow, follows, 'scene playback order'),
      visual: option(pack.visual === undefined ? 'aurora' : pack.visual, ['aurora', 'deck'], 'visual mode')
    };
  }

  // Build a single Blob from separate pieces so one Korean label cannot cause
  // a second full-sized UTF-16 copy of all base64 data. This function only
  // accepts clean() output. Audio has already passed the strict ASCII grammar.
  function portable({ scenes, ...header }) {
    const parts = [JSON.stringify(header).slice(0, -1), ',"scenes":['];
    scenes.forEach(({ clips, ...scene }, s) => {
      if (s) parts.push(',');
      parts.push(JSON.stringify(scene).slice(0, -1), ',"clips":[');
      clips.forEach((clip, i) => {
        if (i) parts.push(',');
        if (!clip) { parts.push('null'); return; }
        const { src, ...meta } = clip;
        parts.push(JSON.stringify(meta).slice(0, -1), ',"src":"', src, '"}');
      });
      parts.push(']}');
    });
    parts.push(']}');
    const blob = new Blob(parts, { type: 'application/json;charset=utf-8' });
    check(blob.size <= MAX_PACK, tooLarge);
    return blob;
  }
  async function importPack(file) {
    check(file instanceof Blob && file.size > 0, 'The sound pack is empty.');
    check(file.size <= MAX_PACK, tooLarge);
    const text = await file.text();
    let parsed;
    try { parsed = JSON.parse(text); }
    catch (_) { throw new Error('Choose a .pfsound file with valid JSON.'); }
    return clean(parsed);
  }
  async function exportPack(input) {
    const pack = clean(input);
    const file = portable(pack);
    const link = document.createElement('a');
    link.download = (pack.name.replace(/[\\/:*?"|]/g, '_').replace(/^[. ]+|[. ]+$/g, '') || 'Patternflow') + '.pfsound';
    link.href = URL.createObjectURL(file);
    link.hidden = true;
    try {
      document.body.appendChild(link);
      link.click();
    } finally {
      link.remove();
      const url = link.href;
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  }

  // A small index lets the chooser list a large library without reading a
  // single audio byte. Store each body as a Blob outside the IDB clone payload.
  let opening;
  function database() {
    if (opening) return opening;
    opening = new Promise((resolve, reject) => {
      const request = indexedDB.open('patternflow.ensemble.sounds', 1);
      let blocked = false;
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore('catalog', { keyPath: 'id' });
        db.createObjectStore('bodies');
        db.createObjectStore('settings');
      };
      request.onblocked = () => {
        blocked = true;
        reject(new Error('Close other Ensemble windows and try again.'));
      };
      request.onerror = () => reject(new Error(storageError));
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) { db.close(); return; }
        db.onversionchange = db.onclose = () => { db.close(); opening = null; };
        resolve(db);
      };
    }).catch(error => {
      opening = null;
      throw error.name === 'Error' ? error : new Error(storageError);
    });
    return opening;
  }
  function result(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async function transaction(stores, mode, operation) {
    const db = await database();
    const tx = db.transaction(stores, mode);
    const done = new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || new Error(storageError));
    });
    try {
      const value = await operation(...stores.map(name => tx.objectStore(name)));
      await done;
      return value;
    } catch (error) {
      try { tx.abort(); } catch (_) { /* A failed request may already have aborted. */ }
      await done.catch(() => {});
      if (error.name === 'QuotaExceededError' || tx.error?.name === 'QuotaExceededError')
        throw new Error('Browser storage is full. Export a file or free up space and try again.');
      throw error;
    }
  }
  function isId(id) {
    return typeof id === 'string' && UUID.test(id);
  }
  async function list() {
    const items = await transaction(['catalog'], 'readonly', store => result(store.getAll()));
    return items.sort((a, b) => b.updated - a.updated);
  }
  async function save(input) {
    const pack = clean(input);
    const body = portable(pack);
    const requested = input.id;
    return transaction(['catalog', 'bodies'], 'readwrite', async (catalog, bodies) => {
      // Only a previously saved custom record may be replaced.
      const replace = isId(requested) && await result(catalog.getKey(requested));
      const id = replace || crypto.randomUUID();
      const entry = {
        id, name: pack.name, updated: Date.now(), scenes: pack.scenes.length,
        tracks: pack.tracks.length, bpm: pack.bpm
      };
      await Promise.all([result(catalog.put(entry)), result(bodies.put(body, id))]);
      return id;
    });
  }
  async function load(id) {
    check(isId(id), missing);
    const body = await transaction(['bodies'], 'readonly', store => result(store.get(id)));
    check(body, missing);
    const pack = await importPack(body);
    return { ...pack, id };
  }
  async function remove(id) {
    check(isId(id), missing);
    return transaction(['catalog', 'bodies', 'settings'], 'readwrite', async (catalog, bodies, settings) => {
      if (await result(settings.get('last')) === id) await result(settings.delete('last'));
      await Promise.all([result(catalog.delete(id)), result(bodies.delete(id))]);
    });
  }
  async function remember(id) {
    if (id !== '' && !isId(id)) return false;
    try {
      return await transaction(['catalog', 'settings'], 'readwrite', async (catalog, settings) => {
        if (id && !await result(catalog.getKey(id))) return false;
        await result(settings.put(id, 'last'));
        return true;
      });
    } catch (_) { return false; }
  }
  async function last() {
    try {
      const id = await transaction(['settings'], 'readonly', store => result(store.get('last')));
      return isId(id) ? id : '';
    } catch (_) { return ''; }
  }
  window.PFLibrary = Object.freeze({ clean, roles: Object.freeze(roles), list, save, load, remove, exportPack, importPack, audio, last, remember });
})();

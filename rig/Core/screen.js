window.PFRigScreen = function PFRigScreen(io, warning) {
  'use strict';
  // A screen only represents the current parent window on the current link.
  // Joining never changes the hub's layout or the properties of other devices.
  const prefix = '02504653';
  const validUID = uid => typeof uid === 'string' && /^02504653[0-9a-f]{4}$/i.test(uid);
  const channel = uid => parseInt(uid.slice(8),16) || 1;
  const panels = () => Array.from(io.state().panels.values());
  const clamp = (v, max, fallback = 0) =>
    Number.isFinite(v) ? Math.min(max, Math.max(0, Math.round(v))) : fallback;
  let current = null;

  function stop() { current = null; }

  function live(now) {
    if (current && (!io.connected() || current.transport !== io.state().transport ||
        now - current.frameAt >= 4000)) stop();
    return current;
  }

  function newUID() {
    const used = new Set(panels().filter(p => validUID(p.uid)).map(p => channel(p.uid)));
    let number = crypto.getRandomValues(new Uint16Array(1))[0] || 1;
    while (used.has(number)) number = number === 65535 ? 1 : number + 1;
    return prefix + number.toString(16).padStart(4, '0');
  }

  function fresh(s, now) {
    Object.assign(s, {
      seq:0, ack:0, boot:true, heard:false, stateSeq:-1, stateAt:0, sleepCode:0,
      born:now, said:-Infinity, sayBy:now, infoAt:-Infinity, infoDue:true
    });
  }

  function join(uid, fps) {
    const now = performance.now();
    if (live(now)) return warning('Disconnect the current screen before attaching another.');
    const state = io.state();
    if (!io.connected() || !state.transport) return warning('Connect a hub or start Demo first.');
    const p = uid === '' ? null : panels().find(p => p.uid === uid);
    if (uid !== '' && (!validUID(uid) || !p || p.on || !io.isScreen(p))) {
      return warning('Choose an offline screen or add a new screen. Online devices cannot be attached.');
    }
    if (!uid) uid = newUID();
    const s = {
      uid, bytes:Uint8Array.from(uid.match(/../g), h => parseInt(h,16)), v:channel(uid),
      transport:state.transport, frameAt:now, fps:clamp(fps,255),
      id:p?.id || 0, pat:clamp(p?.pat,254), mark:false, k4:!!state.cfg?.k4,
      asleep:!!p?.sl, bright:clamp(p?.br,255) || 255,
      knobs:Array.from({length:4}, (_, k) => clamp(p?.k?.[k],1000,500))
    };
    fresh(s, now);
    current = s;
    tick(now);
  }

  function frame(fps) {
    const now = performance.now();
    const s = live(now);
    if (!s) return;
    s.frameAt = now;
    s.fps = clamp(fps,255);
  }

  // Ensemble v1 datagrams, little endian. Touch counters are always zero.
  // This participant follows the hub and never claims a local hand turn.
  function packet(s, kind, length) {
    const b = new Uint8Array(length);
    b.set([0x50,0x46,0x45,1,kind]);
    b.set(s.bytes,6);
    return b;
  }
  function transmit(s,b) {
    s.transport.send(JSON.stringify({c:'dg', v:s.v, d:btoa(String.fromCharCode(...b))}));
  }
  function report(s,now) {
    const b = packet(s,1,37), d = new DataView(b.buffer);
    b[5] = (s.boot ? 1 : 0) | (s.asleep ? 2 : 0);
    s.seq = (s.seq + 1) & 0xffff;
    d.setUint16(12,s.seq,true);
    d.setUint16(14,s.ack,true);
    b[16] = s.pat;
    s.knobs.forEach((value,k) => d.setUint16(18 + 2*k,value,true));
    b[31] = s.fps;
    d.setUint32(32,Math.floor((now-s.born)/1000),true);
    b[36] = s.bright;
    s.said = now;
    s.sayBy = Infinity;
    transmit(s,b);
  }
  function info(s,now) {
    const b = packet(s,2,72);
    const names = io.state().names;
    b[12] = s.pat;
    b[13] = Math.min(255, Math.max(1,names.length,
      ...panels().filter(p => !io.isScreen(p)).map(p => p.pc || 0)));
    b[14] = 32;
    b[15] = 3;
    const enc = new TextEncoder();
    enc.encodeInto('browser',b.subarray(16,31));
    enc.encodeInto('screen',b.subarray(32,47));
    enc.encodeInto(names[s.pat] || '',b.subarray(48,71));
    s.infoAt = now;
    s.infoDue = false;
    transmit(s,b);
  }
  function line(m) {
    const now = performance.now();
    const s = live(now);
    if (!s) return;
    if (m.t === 'err' && m.c === 'dg') {
      stop();
      warning('This hub rejected the screen link. Check hub firmware support or try Demo.');
      return;
    }
    if (m.t !== 'dg' || m.v !== s.v || typeof m.d !== 'string') return;
    let b;
    try { b = Uint8Array.from(atob(m.d),c => c.charCodeAt(0)); } catch { return; }
    if (b.length < 8 || b[0] !== 0x50 || b[1] !== 0x46 || b[2] !== 0x45 || b[3] !== 1) return;
    if (b[4] === 0x11 && b[5] === 1 && b[6] === 0x50 && b[7] === 0x46) {
      fresh(s,now);
      return;
    }
    if (b[4] !== 0x10 || b.length < 32) return;
    const d = new DataView(b.buffer);
    const seq = d.getUint16(6,true);
    // Compare wrapped uint16 sequence numbers as a signed difference.
    const newer = s.stateSeq < 0 || ((seq - s.stateSeq) << 16 >> 16) > 0 || now - s.stateAt > 1500;
    s.stateAt = now;
    if (!newer) return;
    if (seq !== s.stateSeq) s.sayBy = Math.min(s.sayBy,now+100);
    s.stateSeq = seq;
    s.id = b[8];
    s.k4 = !!(b[5] & 1);
    s.mark = !!(b[5] & 4);
    if (b[5] & 8) s.infoDue = true;
    if (b[9] !== 255 && !b[10] && s.pat !== b[9]) {
      s.pat = b[9];
      s.infoDue = true;
    }
    for (let k = 0; k < 4; k++) {
      if (!b[22+k]) s.knobs[k] = Math.min(1000,d.getUint16(14+2*k,true));
    }
    if (b[32]) s.bright = b[32];
    const sleep = b[33];
    if (sleep && sleep !== s.sleepCode) {
      s.sleepCode = sleep;
      if ((sleep & 3) === 2) s.asleep = true;
      if ((sleep & 3) === 1) s.asleep = false;
      s.sayBy = now;
    }
    s.ack = seq;
    s.boot = false;
    s.heard = true;
  }
  function tick(now) {
    const s = live(now);
    if (!s) return;
    if (!s.heard && now - s.born >= 4000) {
      stop();
      warning('No screen response. Check the hub connection, available device slots and firmware support.');
      return;
    }
    if ((now >= s.sayBy && now - s.said >= 33) || now - s.said >= 500) report(s,now);
    if (s === current && (s.infoDue || now - s.infoAt >= 10000)) info(s,now);
  }
  function display() {
    const s = live(performance.now());
    if (!s) return null;
    const {uid,id,heard,asleep,bright,mark,knobs,pat,k4} = s;
    return {uid,id,heard,asleep,bright,mark,knobs:knobs.slice(),pat,k4};
  }
  return {join, stop, frame, line, tick, display, drop:uid => { if (current?.uid === uid) stop(); }};
};

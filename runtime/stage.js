// Patternflow Ensemble - the screen: drawing one picture.
//
// A stage fills an element with the picture it is given, frame by frame. The
// screen has one over the whole window and the control page a small one, so
// what is tried there looks as it will on the wall.
//
//   const stage = PFStage(element);
//   stage.open(picture)                  -> '' or what is wrong with it
//   stage.frame(dt, seconds, k, known)   -> '' or what went wrong this frame
//   stage.layout(fit, upright)
//
// `k` is the four knobs, 0..1. `known[i]` is false for a knob no panel has
// spoken of: it then sits where the picture starts it.
//
// A picture of kind "panel" is drawn one of two ways:
//   its `code`   the pattern's JavaScript, run on its own grid as a panel runs
//                it, and shown enlarged
//   its `glsl`   the shader Pattern Lab's Graphic Export runs for the same
//                pattern (its "shader twin"), run at the screen's own pixels.
//                Used when the picture has one, unless `use` is "code".
// A picture of kind "shader" is one made for the wall alone (deck.js).
//
// License: MIT
(() => {
  'use strict';

  const KNOBS = 4;
  const PANEL_W = 128, PANEL_H = 64;
  const DETENTS = 48;                 // across a knob's whole range: 24 a turn, two turns
  const NO_BUTTONS = [false, false, false, false];   // the hub's MIDI carries no presses
  const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.0,1.0);}';
  const MAX_PIXELS = 3840 * 2160;     // a shader runs at the screen's pixels, up to a 4K screen's
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const byte = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(255, Math.round(v))) : 0);

  // The range each knob crosses and its name: the code's own `// @knobs`
  // line first, as Pattern Lab reads it, then what the picture carries.
  function rangesOf(pic) {
    const line = /^[ \t]*\/\/[ \t]*@knobs[ \t]+(.+)$/m.exec(pic.code || '') || /^[ \t]*\/\/[ \t]*@knobs[ \t]+(.+)$/m.exec(pic.glsl || '');
    const parts = line ? line[1].split(',') : [];
    const out = [];
    for (let i = 0; i < KNOBS; i++) {
      const m = /^(.+?)\s*=\s*(-?\d*\.?\d+)\s*\.\.\s*(-?\d*\.?\d+)$/.exec((parts[i] || '').trim());
      const given = pic.knobs && pic.knobs[i];
      const label = pic.labels && pic.labels[i];
      if (m && +m[3] > +m[2]) out.push({ name: m[1].trim(), lo: +m[2], hi: +m[3] });
      else out.push({ name: label || `Knob ${i + 1}`, lo: given ? given[0] : 0, hi: given ? given[1] : 1 });
    }
    return out;
  }

  // The grid a pattern is written for: its `// @matrix 64x128` line, or a panel's.
  function matrixOf(code) {
    const m = /^[ \t]*\/\/[ \t]*@matrix[ \t]+(\d+)[ \t]*[x×][ \t]*(\d+)/mi.exec(code || '');
    if (m && +m[1] >= 1 && +m[1] <= 512 && +m[2] >= 1 && +m[2] <= 512) return [+m[1], +m[2]];
    return [PANEL_W, PANEL_H];
  }

  // ── Colour ramps ────────────────────────────────────────────────────────
  // A pattern that writes values with setValue() has no colours of its own:
  // its `// @ramp` line has them, as Pattern Lab writes it
  //   // @ramp linear wrap recolor 0:#081840 0.55:#ff4d00 1:#ffe89a
  // and as Pattern Lab reads it (patternflow web/src/lib/pattern/ramp.ts,
  // harness.ts). Without one it is grey, as Pattern Lab's own default.
  // `recolor` puts the ramp's colour on every pixel a setPixel() pattern
  // draws, at that pixel's lightness.
  const RAMP_MODES = ['linear', 'smooth', 'step', 'hsvShort', 'hsvLong', 'oklab', 'oklchShort', 'oklchLong'];

  function rampOf(pic) {
    for (const text of [pic.code, pic.glsl]) {
      const m = /^[ \t]*\/\/[ \t]*@ramp[ \t]+(.+)$/m.exec(text || '');
      if (!m) continue;
      const tokens = m[1].trim().split(/\s+/);
      if (!RAMP_MODES.includes(tokens[0])) continue;
      let wrap = false, recolor = false;
      const stops = [];
      for (const t of tokens.slice(1)) {
        if (t === 'wrap') { wrap = true; continue; }
        if (t === 'recolor') { recolor = true; continue; }
        const s = /^(\d*\.?\d+):#([0-9a-fA-F]{6})$/.exec(t);
        if (!s || stops.length >= 64 || !Number.isFinite(+s[1])) continue;
        const hex = parseInt(s[2], 16);
        stops.push({ position: clamp01(+s[1]), color: [hex >> 16, (hex >> 8) & 255, hex & 255] });
      }
      if (stops.length) return { stops: stops.sort((a, b) => a.position - b.position), mode: tokens[0], wrap, recolor };
    }
    return null;
  }

  function rgbToHsv(r, g, b) {
    const rf = r / 255, gf = g / 255, bf = b / 255;
    const max = Math.max(rf, gf, bf), min = Math.min(rf, gf, bf), delta = max - min;
    let h = 0;
    if (delta > 0) {
      if (max === rf) h = ((gf - bf) / delta) % 6;
      else if (max === gf) h = (bf - rf) / delta + 2;
      else h = (rf - gf) / delta + 4;
      h /= 6;
      if (h < 0) h += 1;
    }
    return [h, max === 0 ? 0 : delta / max, max];
  }
  function hsvToRgb(h, s, v) {
    h -= Math.floor(h);
    const i = Math.floor(h * 6), f = h * 6 - i;
    const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
    const rgb = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
    return rgb.map((c) => Math.round(c * 255));
  }
  const toLinear = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const fromLinear = (c) => Math.max(0, Math.min(1, c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)) * 255;
  function toOklab(r, g, b) {
    const lr = toLinear(r), lg = toLinear(g), lb = toLinear(b);
    const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
    const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
    const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  }
  function oklabLinear(L, A, B) {
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  }
  // Out of gamut: less chroma at the same lightness and hue until it fits.
  function fromOklab(L, A, B) {
    const fits = (c) => c.every((x) => x >= -1e-4 && x <= 1 + 1e-4);
    let rgb = oklabLinear(L, A, B);
    if (!fits(rgb)) {
      let lo = 0, hi = 1;
      for (let i = 0; i < 16; i++) { const mid = (lo + hi) / 2; if (fits(oklabLinear(L, A * mid, B * mid))) lo = mid; else hi = mid; }
      rgb = oklabLinear(L, A * lo, B * lo);
    }
    return rgb.map(fromLinear);
  }
  // Hue the short or the long way round, in turns; a grey end borrows the other's hue.
  function hueStep(h1, h2, short) {
    let dh = h2 - h1;
    if (short) { if (dh > 0.5) dh -= 1; if (dh < -0.5) dh += 1; } else if (dh > 0 && dh < 0.5) dh -= 1; else if (dh <= 0 && dh > -0.5) dh += 1;
    return dh;
  }
  function mix(a, b, t, mode) {
    if (mode === 'smooth') t = t * t * (3 - 2 * t);
    if (mode === 'oklab' || mode === 'oklchShort' || mode === 'oklchLong') {
      const [La, Aa, Ba] = toOklab(...a), [Lb, Ab, Bb] = toOklab(...b);
      const L = La + (Lb - La) * t;
      if (mode === 'oklab') return fromOklab(L, Aa + (Ab - Aa) * t, Ba + (Bb - Ba) * t);
      const Ca = Math.hypot(Aa, Ba), Cb = Math.hypot(Ab, Bb), turn = (y, x) => { const h = Math.atan2(y, x) / (2 * Math.PI); return h < 0 ? h + 1 : h; };
      const h1 = Ca < 1e-4 ? (Cb < 1e-4 ? 0 : turn(Bb, Ab)) : turn(Ba, Aa);
      const h2 = Cb < 1e-4 ? h1 : turn(Bb, Ab);
      const C = Ca + (Cb - Ca) * t, H = (h1 + hueStep(h1, h2, mode === 'oklchShort') * t) * 2 * Math.PI;
      return fromOklab(L, Math.cos(H) * C, Math.sin(H) * C);
    }
    if (mode === 'hsvShort' || mode === 'hsvLong') {
      const ha = rgbToHsv(...a), hb = rgbToHsv(...b);
      const h1 = ha[1] === 0 ? hb[0] : ha[0], h2 = hb[1] === 0 ? h1 : hb[0];
      return hsvToRgb(h1 + hueStep(h1, h2, mode === 'hsvShort') * t, ha[1] + (hb[1] - ha[1]) * t, ha[2] + (hb[2] - ha[2]) * t);
    }
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }
  function sample(ramp, t) {
    const { stops, mode, wrap } = ramp;
    if (stops.length === 1) return stops[0].color;
    t = clamp01(t);
    const first = stops[0], last = stops[stops.length - 1];
    if (t <= first.position || t >= last.position) {
      if (!wrap) return (t <= first.position ? first : last).color;
      const span = 1 - last.position + first.position;
      const local = span <= 0 ? 0 : (t >= last.position ? t - last.position : t + 1 - last.position) / span;
      return mode === 'step' ? last.color : mix(last.color, first.color, local, mode);
    }
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i], b = stops[i + 1];
      if (t > b.position) continue;
      if (mode === 'step') return a.color;
      const span = b.position - a.position;
      return mix(a.color, b.color, span <= 0 ? 0 : (t - a.position) / span, mode);
    }
    return last.color;
  }
  // `size` entries of RGBA, from 0 to 1. No ramp: black to white.
  function rampTable(ramp, size) {
    const out = new Uint8Array(size * 4);
    for (let i = 0; i < size; i++) {
      const c = ramp ? sample(ramp, i / (size - 1)) : [255 * i / (size - 1), 255 * i / (size - 1), 255 * i / (size - 1)];
      out[i * 4] = byte(c[0]); out[i * 4 + 1] = byte(c[1]); out[i * 4 + 2] = byte(c[2]); out[i * 4 + 3] = 255;
    }
    return out;
  }

  // ── Pattern Lab's shader contract ───────────────────────────────────────
  // As Pattern Lab's Graphic Export gives a shader to the code it runs
  // (patternflow web/src/lib/lab/capture/shaderSource.ts), so a shader made
  // there runs here unchanged: GLSL ES 3.00, the user's functions only, an
  // optional mainState pass whose output is the next frame's uState, the
  // knobs in their real ranges, and ramp() for the pattern's colour ramp.
  const RAMP_SIZE = 1024;
  const TWIN_VERT = '#version 300 es\nin vec2 a;\nvoid main(){gl_Position=vec4(a,0.0,1.0);}\n';
  const TWIN_HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform vec2 uResolution;
uniform float uTime;
uniform int uFrame;
uniform vec4 uKnob;
uniform vec4 uKnobNorm;
uniform vec4 uBtnPressed;
uniform vec4 uBtnHeld;
uniform sampler2D uState;
uniform sampler2D uRamp;
out vec4 pfFragColor;
vec4 stateAt(vec2 fragCoord) {
  return texture(uState, fragCoord / uResolution);
}
vec4 stateOffset(vec2 fragCoord, vec2 delta) {
  return texture(uState, (fragCoord + delta) / uResolution);
}
vec4 ramp(float v) {
  float u = (clamp(v, 0.0, 1.0) * ${RAMP_SIZE - 1}.0 + 0.5) / ${RAMP_SIZE}.0;
  return texture(uRamp, vec2(u, 0.5));
}
#line 1
`;
  const withoutComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
  const declares = (s, entry) => new RegExp(`\\bvoid\\s+${entry}\\s*\\(`).test(withoutComments(s));
  const twinSource = (s, entry) => `${TWIN_HEAD}${s}\n#line 100000\nvoid main() {\n  vec4 pfOut = vec4(0.0, 0.0, 0.0, 1.0);\n  ${entry}(pfOut, gl_FragCoord.xy);\n${entry === 'mainImage' ? '  pfFragColor = vec4(pfOut.rgb * clamp(pfOut.a, 0.0, 1.0), 1.0);' : '  pfFragColor = pfOut;'}\n}\n`;

  // Strip comments and string literals (keeping newlines) to detect setValue()
  // calls accurately, matching Pattern Lab's ramp.ts detector.
  function blankCommentsAndStrings(code) {
    const s = String(code || '');
    const out = s.split('');
    let mode = 'code';
    for (let i = 0; i < s.length; i++) {
      const ch = s[i], next = s[i + 1];
      if (mode === 'code') {
        if (ch === '/' && next === '/') mode = 'line';
        else if (ch === '/' && next === '*') mode = 'block';
        else if (ch === "'") mode = 'single';
        else if (ch === '"') mode = 'double';
        else if (ch === '`') mode = 'template';
        continue;
      }
      if (mode === 'line') { if (ch === '\n') mode = 'code'; else out[i] = ' '; continue; }
      if (mode === 'block') {
        if (ch === '*' && next === '/') { out[i] = ' '; out[i + 1] = ' '; i++; mode = 'code'; }
        else if (ch !== '\n') out[i] = ' ';
        continue;
      }
      if (ch === '\\' && i + 1 < s.length) { out[i] = ' '; if (s[i + 1] !== '\n') out[i + 1] = ' '; i++; continue; }
      if ((mode === 'single' && ch === "'") || (mode === 'double' && ch === '"') || (mode === 'template' && ch === '`')) {
        out[i] = ' '; mode = 'code'; continue;
      }
      if (ch !== '\n') out[i] = ' ';
    }
    return out.join('');
  }
  const codeUsesValueField = (code) => /\.\s*setValue\s*\(/.test(blankCommentsAndStrings(code));

  // Remove wrapper lines an AI sometimes emits despite instructions (#version,
  // precision, top-level out vec4, and duplicate built-in uniforms).
  function cleanGlslWrapper(source) {
    return String(source || '')
      .replace(/^[ \t]*#version[^\n]*\r?\n?/gm, '')
      .replace(/^[ \t]*precision\s+(?:lowp|mediump|highp)\s+(?:float|int|sampler2D)\s*;\s*\r?\n?/gm, '')
      .replace(/^[ \t]*out\s+vec4\s+\w+\s*;\s*\r?\n?/gm, '')
      .replace(/^[ \t]*uniform\s+(?:vec2|float|int|vec4|sampler2D)\s+(?:uResolution|uTime|uFrame|uKnob|uKnobNorm|uBtnPressed|uBtnHeld|uState|uRamp)\s*;[^\n]*\r?\n?/gm, '')
      .replace(/^\s+/, '');
  }

  // What can be said of a shader before a GPU sees it: '' when nothing.
  function twinCheck(s) {
    if (!String(s || '').trim()) return 'The shader is empty.';
    if (/^\s*#version/m.test(s)) return 'Remove the #version line: the screen adds it, and the uniforms.';
    if (!declares(s, 'mainImage')) return 'No `void mainImage(out vec4 fragColor, in vec2 fragCoord)`: that is what the screen calls.';
    if (/\bout\s+vec4\s+\w+\s*;/.test(withoutComments(s))) return 'Remove the `out vec4` line: write the colour into mainImage\'s own out parameter.';
    return '';
  }
  // The driver says "ERROR: 0:37: ...", counted in the text it was given:
  // after `#line 1` that is the line of the shader as it was pasted.
  const remapLog = (log) => String(log || '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').split('\n').map((l) => l.trim()).filter(Boolean)
    .map((l) => l.replace(/\b0:(\d+):/g, (_, d) => (+d >= 100000 ? 'wrapper:' : `line ${d}:`))).slice(0, 4).join(' ');

  // Whether WebGL2 here compiles a shader: '' or what the compiler said.
  // For the console's field, so a paste is answered before the screen runs it.
  let checker = null, checker1 = null;
  function twinCompiles(s) {
    const first = twinCheck(s);
    if (first) return first;
    if (!checker) {
      const c = document.createElement('canvas');
      checker = c.getContext('webgl2');
      if (!checker) return '';               // nothing to try it on: the screen will say
    }
    const g = checker;
    for (const entry of declares(s, 'mainState') ? ['mainImage', 'mainState'] : ['mainImage']) {
      const sh = g.createShader(g.FRAGMENT_SHADER);
      g.shaderSource(sh, twinSource(s, entry));
      g.compileShader(sh);
      const ok = g.getShaderParameter(sh, g.COMPILE_STATUS);
      const log = ok ? '' : remapLog(g.getShaderInfoLog(sh));
      g.deleteShader(sh);
      if (!ok) return `${entry === 'mainState' ? 'mainState' : 'mainImage'}: ${log || 'it did not compile.'}`;
    }
    return '';
  }
  function wallCompiles(s) {
    if (!String(s || '').trim()) return 'The shader is empty.';
    if (!checker1) {
      const c = document.createElement('canvas');
      checker1 = c.getContext('webgl2') || c.getContext('webgl');
      if (!checker1) return '';
    }
    const g = checker1;
    const sh = g.createShader(g.FRAGMENT_SHADER);
    g.shaderSource(sh, String(s));
    g.compileShader(sh);
    const ok = g.getShaderParameter(sh, g.COMPILE_STATUS);
    const log = ok ? '' : remapLog(g.getShaderInfoLog(sh));
    g.deleteShader(sh);
    return ok ? '' : (log || 'The shader did not compile.');
  }

  // ── AI prompt builders (Pattern Lab contract + PC screen extensions) ────
  const RAMP_MODE_NOTES = {
    linear: 'straight RGB interpolation between stops',
    smooth: 'RGB interpolation with a smoothstep ease between stops',
    step: 'no interpolation — each stop holds until the next one',
    hsvShort: 'HSV interpolation, hue takes the short way round',
    hsvLong: 'HSV interpolation, hue takes the long way round',
    oklab: 'OKLab interpolation (perceptually even, no hue drift)',
    oklchShort: 'OKLCh interpolation, hue the short way (even chroma)',
    oklchLong: 'OKLCh interpolation, hue the long way (even chroma)',
  };
  const rgbHex = (c) => '#' + c.map((v) => byte(v).toString(16).padStart(2, '0')).join('');
  function describeRampForPrompt(ramp) {
    if (!ramp || !ramp.stops.length) return '0.000 → #000000, 1.000 → #ffffff\nInterpolation: straight RGB (grayscale default).';
    const stops = ramp.stops.map((s) => `${s.position.toFixed(3)} → ${rgbHex(s.color)}`).join(', ');
    const mode = RAMP_MODE_NOTES[ramp.mode] || ramp.mode;
    return `${stops}\nInterpolation: ${mode}${ramp.wrap ? '; the ramp WRAPS (value 1 meets value 0 again)' : ''}.`;
  }
  function describeKnobsForPrompt(pic) {
    const ranges = rangesOf(pic || {});
    return ranges.map((r, i) => `  uKnob.${['x', 'y', 'z', 'w'][i]} — ${r.name}: ${r.lo} … ${r.hi}`).join('\n');
  }
  const GLSL_ORIENTATION = `ORIENTATION
fragCoord is gl_FragCoord.xy, the pixel centre measured from the BOTTOM-left corner, so fragCoord.y grows upward. Screen/JS y grows downward from the top-left corner. Row y corresponds to uResolution.y - fragCoord.y. Flip once, first thing in each entry point:
  vec2 p = vec2(fragCoord.x, uResolution.y - fragCoord.y);
Take every picture coordinate from p. stateAt() and stateOffset() are the exception and keep the raw fragCoord the entry point was handed.`;

  function buildJsToGlslPrompt(pic, opts) {
    const code = String((pic && pic.code) || '');
    const [width, height] = matrixOf(code);
    const ramp = rampOf({ code });
    const usesVal = codeUsesValueField(code);
    const recolor = !!(ramp && ramp.recolor);
    const resNote = opts && opts.resLabel ? ` (current PC screen target: ${opts.resLabel})` : '';
    const extraNotes = opts && opts.notes && opts.notes.trim() ? `\nADDITIONAL REQUEST\n${opts.notes.trim()}\n` : '';
    const rampInfo = `DO NOT bake the colours in and do not write your own gradient — call ramp(v). For reference, the pattern's colour ramp currently holds:\n${describeRampForPrompt(ramp)}\nramp() clamps its input to 0..1 and returns straight RGBA.`;
    let colourSection;
    if (usesVal) {
      colourSection = `The JS draws with display.setValue(x, y, v) — a 0..1 value field coloured through the ramp. Write \`fragColor = ramp(v);\` wherever the JS calls setValue(x, y, v). ${rampInfo}`;
    } else if (recolor) {
      colourSection = `The JS draws with display.setPixel(x, y, r, g, b) in 0..255 sRGB, and Recolor is ON: replace every drawn pixel's colour with ramp(luma):
  vec3 c = clamp(vec3(r, g, b) / 255.0, 0.0, 1.0);
  fragColor = ramp(dot(c, vec3(0.2126, 0.7152, 0.0722)));
Leave undrawn pixels unlit as fragColor = vec4(0.0). ${rampInfo}`;
    } else {
      colourSection = 'The JS draws with display.setPixel(x, y, r, g, b) in 0..255 sRGB. Divide by 255 and keep the same colours. (A ramp(float v) helper exists, but this pattern outputs direct RGB.)';
    }
    return `You are porting ONE Patternflow JavaScript LED pattern to a GLSL fragment shader for the Patternflow Ensemble PC Screen (same shader contract as Pattern Lab Graphic Export). The JS pattern keeps running on the hardware LED panels; this GLSL shader runs on a high-resolution PC screen or LED wall${resNote} in real time at 60 fps.

TARGET RUNTIME
GLSL ES 3.00, one fragment shader, rendered full-frame. Write ONLY function definitions (and optional leading // @title / // @knobs / // @matrix / // @ramp comments) — the host prepends \`#version 300 es\`, precision, the uniform block and its own \`main()\`. Do NOT write \`#version\`, do NOT declare an \`out\` variable, do NOT redeclare the built-in uniforms, and do NOT write \`main()\`.

Entry points:
  void mainImage(out vec4 fragColor, in vec2 fragCoord)   REQUIRED — the picture. fragColor is straight RGBA, 0..1.
  void mainState(out vec4 stateOut, in vec2 fragCoord)    OPTIONAL — one frame of simulation state; see FEEDBACK.

Uniforms and helpers, always available:
  uniform vec2 uResolution;   // render size in pixels (anything from 640×360 up to 4K, any aspect ratio)
  uniform float uTime;        // seconds running
  uniform int uFrame;         // frames elapsed, 0 on the first
  uniform vec4 uKnob;         // the four knobs in their real ranges (below)
  uniform vec4 uKnobNorm;     // the same four, 0..1 across their range
  uniform vec4 uBtnPressed;   // 1.0 on the frame a knob button goes down
  uniform vec4 uBtnHeld;      // 1.0 while it is held
  uniform sampler2D uState;   // last frame's mainState output; wraps, NEAREST
  vec4 stateAt(vec2 fragCoord);                    // this pixel's previous state
  vec4 stateOffset(vec2 fragCoord, vec2 delta);    // a neighbour, delta in pixels
  vec4 ramp(float v);                              // the pattern's colour ramp, 0..1 in

${GLSL_ORIENTATION}

KNOBS — same names, same real ranges the JS pattern reads from input.knobValues:
${describeKnobsForPrompt(pic)}
Use uKnob (real value) where the JS uses knobValues[i], or uKnobNorm (0..1) where convenient.

COLOUR
${colourSection}

RESOLUTION & ASPECT RATIO
The composition must look faithfully like the ${width}×${height} original and gain REAL high-resolution detail as uResolution grows — never coarse giant blocks, never broken cropping, never stretched circles.
- Derive every coordinate from uResolution, preserving aspect cleanly across 16:9, 2:1, 1:1, and 9:16 screens.
- Replace every literal frame dimension (${width}, ${height}, ${width / 2}, ${height / 2}) with uResolution-relative math.
- Scale strokes, dots, scanlines, and cell sizes smoothly in frame units with anti-aliased edges (smoothstep / fwidth).
- Keep it fast enough for real-time 60 fps at 1920×1080 (avoid excessive nested loops).

FEEDBACK — only if the JS integrates per-pixel state between frames
If the pattern runs a simulation (reaction-diffusion, cellular automata, fluid, phosphor decay), also write \`mainState(out vec4 stateOut, in vec2 fragCoord)\`:
- Pack state into RGBA channels and document them in a comment.
- Seed on \`if (uFrame == 0)\` (and on button press if the JS does).
- Scale neighbour spacing with \`float h = max(1.0, floor(min(uResolution.x / ${width}.0, uResolution.y / ${height}.0)));\` and use a 9-tap Laplacian so structures stay frame-proportional.
- Remember \`stateOffset(fragCoord, vec2(0.0, -h))\` moves ONE ROW DOWN in screen space because fragCoord.y grows upward.
- Guard divisions and non-finite values so the feedback buffer never produces NaN.
${extraNotes}
ALSO
- Use inline coordinate hashes for noise/randomness (no external textures).
- Keep the pattern's structure, palette, and all four knob behaviours faithful to the hardware panel.
- Preserve any // @matrix, // @knobs, and // @ramp comment lines at the top of the shader.

Reply with the complete GLSL shader in ONE fenced code block and nothing else.

PATTERN SOURCE (JavaScript)
${code}`;
  }

  function buildNewGlslPrompt(opts) {
    const name = (opts && opts.name) || 'Custom Screen Pattern';
    const idea = (opts && opts.idea && opts.idea.trim()) || 'An expressive, minimalist generative geometric visual with crisp motion and strong musical/live-performance responsiveness across all four knobs.';
    const resNote = (opts && opts.resLabel) || '1920×1080 (16:9), adaptable to any aspect ratio';
    const knobs = (opts && opts.knobs && opts.knobs.trim()) || 'Hue=0..1, Speed=0..3, Density=1..12, Intensity=0..1';
    return `Create ONE real-time GLSL ES 3.00 fragment shader for the Patternflow Ensemble PC Screen (Pattern Lab Graphic Export shader contract).

PATTERN CONCEPT
- Title: ${name}
- Visual idea: ${idea}
- Target screen: ${resNote} (must adapt cleanly to any uResolution aspect ratio without stretching)
- Suggested knobs (adjust names/ranges if better suited): // @knobs ${knobs}

TARGET RUNTIME (STRICT)
Write ONLY comments and GLSL ES 3.00 function definitions — the host prepends \`#version 300 es\`, precision, all uniforms, helpers, and \`main()\`.
- Do NOT write \`#version\`, do NOT write \`precision ...\`, do NOT declare \`out vec4 ...\`, do NOT redeclare the built-in uniforms, and do NOT write \`void main()\`.
- Put metadata comments at the very top:
  // Title: ${name}
  // @knobs Name1=min..max, Name2=min..max, Name3=min..max, Name4=min..max
  // @ramp linear 0:#000000 0.5:#ff5c2e 1:#fff5e6   (optional — include if you use ramp(v))

Entry points:
  void mainImage(out vec4 fragColor, in vec2 fragCoord)   REQUIRED — straight RGBA output, 0..1.
  void mainState(out vec4 stateOut, in vec2 fragCoord)    OPTIONAL — only if you want ping-pong frame feedback.

Built-in uniforms & helpers (already declared by host):
  uniform vec2 uResolution;   // render size in pixels
  uniform float uTime;        // seconds running
  uniform int uFrame;         // frame index (0 on first frame)
  uniform vec4 uKnob;         // the 4 knobs mapped to your // @knobs min..max ranges
  uniform vec4 uKnobNorm;     // the 4 knobs normalized 0..1
  uniform vec4 uBtnPressed;   // 1.0 on button press frame
  uniform vec4 uBtnHeld;      // 1.0 while held
  uniform sampler2D uState;   // previous mainState texture (wraps, NEAREST)
  vec4 stateAt(vec2 fragCoord);
  vec4 stateOffset(vec2 fragCoord, vec2 delta);
  vec4 ramp(float v);         // samples your // @ramp comment (0..1 -> RGBA)

${GLSL_ORIENTATION}

DESIGN GUIDELINES
- Make all 4 knobs (uKnob.x, uKnob.y, uKnob.z, uKnob.w) have immediate, dramatic, tactile visual impact suitable for live performance / MIDI control.
- Use anti-aliased high-resolution math (smoothstep, SDFs, procedural fields) that looks razor-sharp at 1080p and 4K at 60 fps.
- Ensure every variable is initialized and guarded against division-by-zero / NaN.

Reply with the complete GLSL shader in ONE fenced code block and nothing else.`;
  }

  function buildNewJsPrompt(opts) {
    const name = (opts && opts.name) || 'Custom Pattern';
    const idea = (opts && opts.idea && opts.idea.trim()) || 'A bold, rhythmic LED matrix pattern with crisp pixel geometry and clear musical response across all four knobs.';
    const matrix = (opts && opts.matrix) || '128x64';
    const knobs = (opts && opts.knobs && opts.knobs.trim()) || 'Hue=0..1, Speed=0..3, Density=1..10, Glow=0..1';
    return `Create ONE Patternflow JavaScript pattern compatible with both LED panels (128×64 / 64×128) and the Patternflow Ensemble PC Screen.

PATTERN CONCEPT
- Title: ${name}
- Visual idea: ${idea}
- Matrix: // @matrix ${matrix}
- Suggested knobs: // @knobs ${knobs}

RUNTIME API (PLAIN JAVASCRIPT, NO IMPORTS)
Include metadata comment lines at the top:
  // Title: ${name}
  // @matrix ${matrix}
  // @knobs Name1=min..max, Name2=min..max, Name3=min..max, Name4=min..max
  // @ramp linear 0:#000000 0.5:#ff5c2e 1:#ffffff   (optional — include if using display.setValue)

Export these functions:
  export function setup(params) { ... }
  export function update(dt, input, params) { ... }
  export function draw(display, params, time) { ... }

Available objects:
- \`input.knobValues\`: array of 4 numbers in your \`// @knobs\` real ranges
- \`input.knobNormalized\`: array of 4 numbers in 0..1
- \`input.btnPressed\`, \`input.btnHeld\`: 4 booleans
- \`display.width\`, \`display.height\`: pixel grid dimensions
- \`display.setPixel(x, y, r, g, b)\`: integer RGB 0..255 (use for direct RGB)
- \`display.setValue(x, y, v)\`: float 0..1 coloured by \`// @ramp\` (use for value-field patterns)

GUIDELINES
- Make all 4 knobs have clear, responsive visual control.
- Keep draw() fast (smooth 60 fps, no per-frame memory allocations inside the pixel loop).
- Plain JavaScript only (no external imports, no TypeScript).

Reply with the complete JavaScript pattern in ONE fenced code block and nothing else.`;
  }

  window.PFStage = function PFStage(host) {
    // The element may be in another window (the console draws into the
    // screen's window from its own page): its document makes the canvases.
    const doc = host.ownerDocument, view = doc.defaultView || window;
    const glc = doc.createElement('canvas'), px = doc.createElement('canvas');
    // No display in these styles: an absolutely placed canvas is a block
    // anyway, and a display here would beat the hidden attribute, leaving a
    // canvas that is meant to be hidden on top of the one that draws.
    const FILL = 'position:absolute;inset:0;width:100%;height:100%';
    glc.style.cssText = FILL;
    px.style.cssText = 'position:absolute;image-rendering:pixelated';
    glc.hidden = px.hidden = true;
    host.append(glc, px);
    const ctx = px.getContext('2d');
    let gl = null, gl2 = false, floatState = false;
    const programs = new Map();       // by the shader's text
    let active = null;
    let fit = 'contain', upright = true;
    let resW = 0, resH = 0, resScale = 'dpr', glslFit = 'panel', previewCap = false;
    let lastSize = [0, 0];

    const place = (pic, i, k, known) => (known && known[i] ? k[i] : pic && pic.start && typeof pic.start[i] === 'number' ? pic.start[i] : 0.5);

    // ── A pattern written for the panels ──────────────────────────────────
    function openPanel(pic) {
      // As Pattern Lab reads a pattern: imports dropped, exports made plain functions.
      const code = String(pic.code || '')
        .replace(/^\s*import\s+.*?;?\s*$/gm, '')
        .replace(/\bexport\s+(async\s+)?function\b/g, '$1function')
        .replace(/\bexport\s+(const|let|var)\b/g, '$1');
      const made = new Function(`"use strict";\n${code}\nreturn {
        setup: typeof setup === "function" ? setup : undefined,
        update: typeof update === "function" ? update : undefined,
        draw: typeof draw === "function" ? draw : undefined };`)();
      if (typeof made.draw !== 'function') throw new Error('The pattern has no draw(display, params, time).');
      const [w, h] = matrixOf(pic.code);
      px.width = w; px.height = h;
      const image = ctx.createImageData(w, h);
      const data = image.data;
      const ramp = rampOf(pic);
      const lut = ramp ? rampTable(ramp, 256) : null;
      const recolor = !!(ramp && ramp.recolor);
      const put = (xi, yi, r, g, b) => {
        const at = (yi * w + xi) * 4;
        data[at] = r; data[at + 1] = g; data[at + 2] = b; data[at + 3] = 255;
      };
      const setPixel = (x, y, r, g, b) => {
        const xi = Math.floor(x), yi = Math.floor(y);
        if (xi < 0 || xi >= w || yi < 0 || yi >= h) return;
        if (Array.isArray(r)) { b = r[2]; g = r[1]; r = r[0]; }
        if (!recolor) { put(xi, yi, r, g, b); return; }
        const i = byte((0.2126 * byte(r) + 0.7152 * byte(g) + 0.0722 * byte(b))) * 4;
        put(xi, yi, lut[i], lut[i + 1], lut[i + 2]);
      };
      const setValue = (x, y, v) => {
        const xi = Math.floor(x), yi = Math.floor(y);
        if (xi < 0 || xi >= w || yi < 0 || yi >= h) return;
        const n = byte((Number.isFinite(v) ? clamp01(v) : 0) * 255);
        if (lut) put(xi, yi, lut[n * 4], lut[n * 4 + 1], lut[n * 4 + 2]); else put(xi, yi, n, n, n);
      };
      const params = {};
      if (made.setup) made.setup(params);
      return { kind: 'panel', made, params, image, w, h, display: { width: w, height: h, setPixel, setValue }, ranges: rangesOf(pic), frames: 0, last: null };
    }

    function knobsOf(a, k, known) {
      const values = [], norm = [], deltas = [], ranges = [];
      for (let i = 0; i < KNOBS; i++) {
        const r = a.ranges[i];
        let n = place(a.pic, i, k, known);
        // A pattern may take a knob only while it moves (Origin does, so that a
        // press on the encoder holds). The first frame is given a hair beside
        // each value a panel has told, the second the value itself: it has
        // moved, and the pattern takes it.
        if (a.frames === 0 && known && known[i]) n += n > 0.5 ? -1e-4 : 1e-4;
        const v = r.lo + (r.hi - r.lo) * n;
        values.push(v);
        norm.push(n);
        ranges.push([r.lo, r.hi]);
        deltas.push(a.last ? (v - a.last[i]) / ((r.hi - r.lo) / DETENTS) : 0);
      }
      a.last = values;
      a.frames++;
      return { values, norm, deltas, ranges };
    }

    function framePanel(a, dt, time, k, known) {
      const { values, norm, deltas, ranges } = knobsOf(a, k, known);
      const now = new Date();
      const input = {
        knobDeltas: deltas, knobValues: values, knobNormalized: norm, knobRanges: ranges,
        btnPressed: NO_BUTTONS, btnHeld: NO_BUTTONS,
        timeValid: true, hour: now.getHours(), minute: now.getMinutes(), second: now.getSeconds(),
      };
      const p = a.params;
      p.knobValues = values; p.knobNormalized = norm; p.knobDeltas = deltas; p.knobRanges = ranges;
      p.btnPressed = NO_BUTTONS; p.btnHeld = NO_BUTTONS;
      if (a.made.update) a.made.update(dt, input, p);
      a.image.data.fill(0);
      a.made.draw(a.display, p, time);
      ctx.putImageData(a.image, 0, 0);
    }

    // A pattern written 64 wide and 128 tall is for a panel stood on its end:
    // the firmware turns it a quarter to fill the panel (core_canvas.h,
    // setFrame). The screen stands it up, as someone in front of that panel
    // sees it, or lays it on its side the same way to fill a wide screen.
    // A pattern's shader fills the whole output frame when glslFit === 'full'
    // (default in the console) or keeps the panel's aspect when 'panel'.
    function layout(nextFit, nextUpright, opts) {
      if (nextFit) fit = nextFit;
      if (typeof nextUpright === 'boolean') upright = nextUpright;
      if (opts && typeof opts === 'object') {
        if ('resW' in opts) resW = Math.max(0, Math.min(4096, Math.round(+opts.resW || 0)));
        if ('resH' in opts) resH = Math.max(0, Math.min(4096, Math.round(+opts.resH || 0)));
        if ('scale' in opts) resScale = opts.scale;
        if ('glslFit' in opts && (opts.glslFit === 'full' || opts.glslFit === 'panel')) glslFit = opts.glslFit;
        if ('previewCap' in opts) previewCap = !!opts.previewCap;
      }
      if (!active) return;
      if (active.kind === 'shader' || (active.kind === 'twin' && glslFit === 'full')) {
        glc.style.cssText = FILL;
        return;
      }
      const el = active.kind === 'twin' ? glc : px;
      const cw = host.clientWidth, ch = host.clientHeight;
      if (!cw || !ch) return;
      const turned = !upright && active.w === PANEL_H && active.h === PANEL_W;
      const vw = turned ? active.h : active.w, vh = turned ? active.w : active.h;   // as it is seen
      let sx = cw / vw, sy = ch / vh;
      if (fit !== 'stretch') {
        let s = fit === 'cover' ? Math.max(sx, sy) : Math.min(sx, sy);
        if (fit === 'contain' && s >= 2 && active.kind === 'panel') s = Math.floor(s);   // every pixel of the pattern the same size
        sx = sy = s;
      }
      const w = turned ? active.w * sy : active.w * sx, h = turned ? active.h * sx : active.h * sy;
      el.style.cssText = `position:absolute;width:${w}px;height:${h}px;left:${(cw - w) / 2}px;top:${(ch - h) / 2}px`
        + (turned ? ';transform:rotate(90deg)' : '') + (el === px ? ';image-rendering:pixelated' : '');
    }

    // ── WebGL, for both kinds of shader ───────────────────────────────────
    function glReady() {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);   // one triangle over the whole canvas
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    }
    function glGet() {
      if (gl) return gl;
      const opts = { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false };
      gl = glc.getContext('webgl2', opts);
      gl2 = !!gl;
      if (!gl) gl = glc.getContext('webgl', opts);
      if (!gl) throw new Error('This browser gives the page no WebGL.');
      floatState = gl2 && !!gl.getExtension('EXT_color_buffer_float');
      glReady();
      return gl;
    }
    function program(vert, frag, key, uniforms) {
      let prog = programs.get(key);
      if (prog) return prog;
      const make = (type, source) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, source);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = remapLog(gl.getShaderInfoLog(s)); gl.deleteShader(s); throw new Error(log || 'The shader did not compile.'); }
        return s;
      };
      const vs = make(gl.VERTEX_SHADER, vert), fs = make(gl.FRAGMENT_SHADER, frag);
      const p = gl.createProgram();
      gl.attachShader(p, vs);
      gl.attachShader(p, fs);
      gl.bindAttribLocation(p, 0, 'a');
      gl.linkProgram(p);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { const log = remapLog(gl.getProgramInfoLog(p)); gl.deleteProgram(p); throw new Error(log || 'The shader did not link.'); }
      prog = { p };
      for (const name of uniforms) prog[name] = gl.getUniformLocation(p, name);
      programs.set(key, prog);
      return prog;
    }
    function canvasSize() {
      const dpr = Math.min(view.devicePixelRatio || 1, 2);
      const cw = Math.max(1, glc.clientWidth || host.clientWidth || 1);
      const ch = Math.max(1, glc.clientHeight || host.clientHeight || 1);
      let w, h;
      if (resW > 0 && resH > 0) {
        w = resW; h = resH;
        // If a twin is framed to the panel's aspect inside the target resolution, keep its rendered aspect accurate.
        if (active && active.kind === 'twin' && glslFit === 'panel' && fit !== 'stretch') {
          const turned = !upright && active.w === PANEL_H && active.h === PANEL_W;
          const ar = (turned ? active.h : active.w) / (turned ? active.w : active.h);
          if (fit === 'cover') { if (w / h > ar) h = Math.round(w / ar); else w = Math.round(h * ar); }
          else { if (w / h > ar) w = Math.round(h * ar); else h = Math.round(w / ar); }
          if (turned) [w, h] = [h, w];
        }
        if (previewCap) {
          const maxW = Math.max(64, Math.round(cw * dpr)), maxH = Math.max(64, Math.round(ch * dpr));
          const down = Math.min(1, maxW / w, maxH / h);
          w = Math.max(1, Math.round(w * down));
          h = Math.max(1, Math.round(h * down));
        }
      } else {
        const mul = resScale === 'dpr' ? dpr : (Number.isFinite(+resScale) && +resScale > 0 ? +resScale : dpr);
        w = Math.max(1, Math.round(cw * mul));
        h = Math.max(1, Math.round(ch * mul));
      }
      if (w * h > MAX_PIXELS) { const s = Math.sqrt(MAX_PIXELS / (w * h)); w = Math.max(1, Math.floor(w * s)); h = Math.max(1, Math.floor(h * s)); }
      if (glc.width !== w || glc.height !== h) { glc.width = w; glc.height = h; }
      lastSize = [w, h];
      return [w, h];
    }

    // ── A picture made for the screen ─────────────────────────────────────
    function openShader(pic) {
      glGet();
      const text = String(pic.frag || '');
      const prog = program(VERT, text, 'wall:' + text, ['u_res', 'u_k', 'u_phase', 'u_time']);
      return { kind: 'shader', prog, phase: 0 };
    }

    function frameShader(a, dt, time, k, known) {
      const [w, h] = canvasSize();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      const at = [0, 1, 2, 3].map((i) => place(a.pic, i, k, known));
      // Summed here and not in the shader, so a change of speed bends the
      // motion and does not jump it. It wraps where every wave using it has
      // made whole turns, or a wall left on for days would lose its precision.
      const speed = a.pic.speed ? at[a.pic.speed.knob - 1] * a.pic.speed.max : 1;
      a.phase = (a.phase + dt * speed) % (4 * Math.PI);
      gl.useProgram(a.prog.p);
      gl.uniform2f(a.prog.u_res, w, h);
      gl.uniform4f(a.prog.u_k, at[0], at[1], at[2], at[3]);
      gl.uniform1f(a.prog.u_phase, a.phase);
      gl.uniform1f(a.prog.u_time, time);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // ── A pattern's shader from Pattern Lab ───────────────────────────────
    const TWIN_UNIFORMS = ['uResolution', 'uTime', 'uFrame', 'uKnob', 'uKnobNorm', 'uBtnPressed', 'uBtnHeld', 'uState', 'uRamp'];
    function openTwin(pic) {
      const source = String(pic.glsl || '');
      const wrong = twinCheck(source);
      if (wrong) throw new Error(wrong);
      glGet();
      if (!gl2) throw new Error('A Pattern Lab shader needs WebGL2, and this browser gives the page only WebGL1.');
      const image = program(TWIN_VERT, twinSource(source, 'mainImage'), 'image:' + source, TWIN_UNIFORMS);
      const state = declares(source, 'mainState') ? program(TWIN_VERT, twinSource(source, 'mainState'), 'state:' + source, TWIN_UNIFORMS) : null;
      const ramp = rampOf(pic);
      const rampTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, rampTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, RAMP_SIZE, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, rampTable(ramp, RAMP_SIZE));
      // Between entries where the ramp itself blends; a step ramp keeps its edges.
      const filter = ramp && ramp.mode === 'step' ? gl.NEAREST : gl.LINEAR;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      const [w, h] = matrixOf(pic.code || pic.glsl);
      return { kind: 'twin', image, state, rampTex, tex: [null, null], fb: null, sw: 0, sh: 0, read: 0, frame: 0, w, h, ranges: rangesOf(pic), frames: 0, last: null };
    }

    function stateTexture(a, w, h) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      if (floatState) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      // The edges meet, as a panel's do; a state texel is a cell, not a blend of four.
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      if (!a.fb) a.fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, a.fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return t;
    }

    function drawTwin(a, prog, w, h, k) {
      gl.viewport(0, 0, w, h);
      gl.useProgram(prog.p);
      gl.uniform2f(prog.uResolution, w, h);
      gl.uniform1f(prog.uTime, a.time);
      gl.uniform1i(prog.uFrame, a.frame);
      gl.uniform4fv(prog.uKnob, k.values);
      gl.uniform4fv(prog.uKnobNorm, k.norm);
      gl.uniform4f(prog.uBtnPressed, 0, 0, 0, 0);
      if(a.livePulse)gl.uniform4fv(prog.uBtnHeld,a.livePulse);else gl.uniform4f(prog.uBtnHeld, 0, 0, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, a.tex[a.read]);
      gl.uniform1i(prog.uState, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, a.rampTex);
      gl.uniform1i(prog.uRamp, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function frameTwin(a, dt, time, k, known, pulse) {
      a.livePulse = pulse;
      const [w, h] = canvasSize();
      const knobs = knobsOf(a, k, known);
      a.time = time;
      if (a.state) {
        // The state is bound to its grid: a new size starts it over.
        if (a.sw !== w || a.sh !== h || !a.tex[0]) {
          for (const t of a.tex) if (t) gl.deleteTexture(t);
          a.tex = [stateTexture(a, w, h), stateTexture(a, w, h)];
          a.sw = w; a.sh = h; a.read = 0; a.frame = 0;
        }
        const write = 1 - a.read;
        gl.bindFramebuffer(gl.FRAMEBUFFER, a.fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, a.tex[write], 0);
        drawTwin(a, a.state, w, h, knobs);
        a.read = write;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      drawTwin(a, a.image, w, h, knobs);
      a.frame++;
    }

    function dropTwin(a) {
      if (!gl || !a || a.kind !== 'twin') return;
      for (const t of a.tex) if (t) gl.deleteTexture(t);
      if (a.rampTex) gl.deleteTexture(a.rampTex);
      if (a.fb) gl.deleteFramebuffer(a.fb);
      a.tex = [null, null]; a.rampTex = null; a.fb = null;
    }

    glc.addEventListener('webglcontextlost', (e) => { e.preventDefault(); programs.clear(); if (active && active.kind !== 'panel') active.lost = true; });
    glc.addEventListener('webglcontextrestored', () => {
      glReady();
      if (active && active.kind !== 'panel') { const pic = active.pic; active = null; open(pic); }
    });

    // ── One picture at a time ─────────────────────────────────────────────
    const twinOf = (pic) => pic.kind !== 'shader' && !!pic.glsl && (pic.use !== 'code' || !pic.code);
    function close() {
      if (active && !active.lost) dropTwin(active);
      active = null;
      px.hidden = glc.hidden = true;
    }

    function open(pic) {
      close();
      if (!pic) return '';
      // Programs are kept by their text, for a picture shown again; a few dozen at most.
      if (gl && programs.size >= 24) { for (const q of programs.values()) gl.deleteProgram(q.p); programs.clear(); }
      try {
        active = Object.assign(pic.kind === 'shader' ? openShader(pic) : twinOf(pic) ? openTwin(pic) : openPanel(pic), { pic });
      } catch (e) {
        active = null;
        return `${pic.name || 'This picture'}: ${e.message}`;
      }
      px.hidden = active.kind !== 'panel';
      glc.hidden = active.kind === 'panel';
      layout();
      return '';
    }

    function frame(dt, time, k, known, pulse) {
      if (!active || active.lost) return '';
      try {
        (active.kind === 'shader' ? frameShader : active.kind === 'twin' ? frameTwin : framePanel)(active, dt, time, k, known, pulse);
      } catch (e) {
        const name = active.pic.name || 'This picture';
        close();
        return `${name}: ${e.message}`;
      }
      return '';
    }

    return {
      open, close, frame, layout, place,
      get pic() { return active ? active.pic : null; },
      // How the open picture is drawn: "code", "shader" (a pattern's, from Pattern Lab), "wall", or "".
      get way() { return !active ? '' : active.kind === 'panel' ? 'code' : active.kind === 'twin' ? 'shader' : 'wall'; },
      get size() { return !active ? [0, 0] : active.kind === 'panel' ? [active.w, active.h] : lastSize.slice(); },
      get canvas() { return !active ? null : active.kind === 'panel' ? px : glc; },
      // What the four knobs are called on the picture that is open.
      labels() {
        if (!active) return ['', '', '', ''];
        if (active.ranges) return active.ranges.map((r) => r.name);
        return [0, 1, 2, 3].map((i) => (active.pic.labels && active.pic.labels[i]) || `Knob ${i + 1}`);
      },
      canvases: [glc, px],
    };
  };

  window.PFStage.DETENTS = DETENTS;
  window.PFStage.matrixOf = matrixOf;
  window.PFStage.rangesOf = rangesOf;
  window.PFStage.rampOf = rampOf;
  window.PFStage.codeUsesValueField = codeUsesValueField;
  window.PFStage.cleanGlslWrapper = cleanGlslWrapper;
  window.PFStage.twinCheck = twinCheck;
  window.PFStage.twinCompiles = twinCompiles;
  window.PFStage.wallCompiles = wallCompiles;
  window.PFStage.isTwin = (text) => declares(String(text || ''), 'mainImage');
  window.PFStage.buildJsToGlslPrompt = buildJsToGlslPrompt;
  window.PFStage.buildNewGlslPrompt = buildNewGlslPrompt;
  window.PFStage.buildNewJsPrompt = buildNewJsPrompt;
})();

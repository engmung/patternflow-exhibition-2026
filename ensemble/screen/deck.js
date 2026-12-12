// Patternflow Ensemble - the screen's own pictures.
//
// What the screen can show before anything has been added to it, and what the
// control page offers under "Built in". The deck itself, slot by slot, is
// kept by the browser (store.js) and edited on the control page.
//
//   kind "panel"   a Patternflow pattern as it is written for the panels
//                  (setup / update / draw onto its matrix), shown enlarged.
//                  `code` is the JavaScript from Pattern Lab. `knobs` is the
//                  range each knob crosses, as the pattern has it on a panel;
//                  a `// @knobs` line in the code is read before it.
//                  `glsl` is its shader from Pattern Lab's Graphic Export,
//                  drawn at the screen's own resolution in its place (see
//                  stage.js). A picture may have `glsl` and no `code`.
//   kind "shader"  a fragment shader at the screen's own resolution, for a
//                  picture too fine or too heavy for a panel. It is given
//                    u_res    the canvas, in pixels
//                    u_k      the four knobs, 0..1, eased
//                    u_phase  seconds times a speed, summed, wrapping at 4 pi
//                    u_time   seconds since the page opened
//                  `speed` names that speed: knob `knob` (1 to 4) times `max`.
//                  Without it the phase runs at one a second.
//
// `labels` name the knobs on the control page. `start` is where the knobs sit
// (0..1) until a panel has said where they are.
//
// License: MIT. A pattern's own licence is in its code.
window.SCREEN_DECK = [
  {
    name: 'Origin',
    kind: 'panel',
    use: 'code',
    labels: ['Hue', 'Speed', 'Tiling', 'Frequency'],
    knobs: [[0, 1], [0, 5], [0, 5], [0, 1]],
    start: [0, 0.4, 0, 0.06],
    glsl: `// Title: Origin
// @matrix 128x64
// @knobs Hue=0..1, Speed=0..5, Tiling=0..5, Frequency=0..1
// Origin (GLSL) — concentric sine waves sampled on an emergent tile grid,
// rendered sharply at the screen's own resolution.

vec3 pfHsv(float h, float s, float v) {
  vec3 k = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return v * mix(vec3(1.0), k, s);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 p = vec2(fragCoord.x, uResolution.y - fragCoord.y);
  float mode = floor(clamp(uKnob.z, 0.0, 4.0));

  float rows, cols, gap, tileSize, gridCells;
  if (mode < 0.5)      { rows = 1.0; cols = 2.0; gap = 4.0; tileSize = 56.0; gridCells = 8.0; }
  else if (mode < 1.5) { rows = 2.0; cols = 4.0; gap = 3.0; tileSize = 27.0; gridCells = 9.0; }
  else if (mode < 2.5) { rows = 3.0; cols = 6.0; gap = 2.0; tileSize = 18.0; gridCells = 6.0; }
  else if (mode < 3.5) { rows = 3.0; cols = 6.0; gap = 2.0; tileSize = 18.0; gridCells = 9.0; }
  else                 { rows = 6.0; cols = 12.0; gap = 0.0; tileSize = 10.0; gridCells = 5.0; }

  // Fit the 2:1 panel coordinate space cleanly inside any output resolution.
  float scale = min(uResolution.x / 128.0, uResolution.y / 64.0);
  vec2 panelOrigin = 0.5 * (uResolution - vec2(128.0, 64.0) * scale);
  vec2 lp = (p - panelOrigin) / scale;

  float totalW = cols * tileSize + (cols + 1.0) * gap;
  float totalH = rows * tileSize + (rows + 1.0) * gap;
  vec2 off = 0.5 * (vec2(128.0, 64.0) - vec2(totalW, totalH));
  vec2 q = lp - off - vec2(gap);
  float cell = tileSize + gap;
  vec2 tile = floor(q / cell);

  vec3 col = vec3(0.0);
  if (tile.x >= 0.0 && tile.x < cols && tile.y >= 0.0 && tile.y < rows) {
    vec2 local = q - tile * cell;
    if (local.x >= 0.0 && local.x < tileSize && local.y >= 0.0 && local.y < tileSize) {
      float sub = gridCells * 3.0;
      vec2 g = (local / tileSize) * sub;
      vec2 center = (floor(g) + 0.5) / sub - 0.5;
      float dist = length(center) * tileSize;
      float freq = 50.0 + uKnob.w * 950.0 + (tile.y * cols + tile.x) * uKnob.w * 150.0;
      float wave = sin(dist * freq * 0.5 + uTime * uKnob.y * 2.0);
      float tt = clamp((wave * 0.8 + 1.0) * 0.5, 0.0, 1.0);

      float e = 0.035;
      float base = smoothstep(0.154 - e, 0.154 + e, tt);
      float lit = smoothstep(0.556 - e, 0.556 + e, tt);
      float core = smoothstep(0.816 - e, 0.816 + e, tt);
      vec3 hc = min(pfHsv(uKnob.x, 1.0, 1.0) * 1.5, 1.0);
      vec3 c = mix(vec3(10.0 / 255.0) * base, hc, lit);
      c = mix(c, vec3(1.0), core);

      float pxPerDot = (tileSize / sub) * scale;
      float d = length(fract(g) - 0.5);
      float rad = mix(0.28, 0.46, lit);
      float aa = max(0.02, 1.25 / max(pxPerDot, 1.0));
      float dotMask = 1.0 - smoothstep(rad - aa, rad, d);
      col = c * dotMask + hc * lit * 0.18 * exp(-d * d * 8.0) * (1.0 - dotMask);
    }
  }
  fragColor = vec4(col, 1.0);
}`,
    code: `// Pattern: Origin
// Author: Seunghun LEE
// SPDX-License-Identifier: CC-BY-SA-4.0
// Date: 2026
// Lineage: Created in Blender3D, converted to JS via AI
//
// Origin — concentric sine waves sampled by an emergent tile grid.
// Knob 1: Hue (0..1) · Knob 2: Speed · Knob 3: Mode/tiling (0..4) · Knob 4: Frequency
// Encoder button (short press): resets that knob to its origin value.
function hsvToRgb(h, s, v) {
    let r, g, b;
    let i = Math.floor(h * 6);
    let f = h * 6 - i;
    let p = v * (1 - s);
    let q = v * (1 - f * s);
    let t = v * (1 - (1 - f) * s);
    switch (((i % 6) + 6) % 6) {
        case 0: r = v; g = t; b = p; break;
        case 1: r = q; g = v; b = p; break;
        case 2: r = p; g = v; b = t; break;
        case 3: r = p; g = q; b = v; break;
        case 4: r = t; g = p; b = v; break;
        case 5: r = v; g = p; b = q; break;
    }
    return [Math.floor(r * 255), Math.floor(g * 255), Math.floor(b * 255)];
}

function clamp(val, min, max) { return Math.max(min, Math.min(max, val)); }

export function setup(params) {
    params.hue = 0.0;
    params.speed = 2.0;
    params.mode = 0.0;
    params.freq = 0.06;
    params.timeAcc = 0.0;
}

export function update(dt, input, params) {
    // Knobs set absolute values, but only follow a slider while it is
    // actually moving — that way a button reset persists until the knob
    // is touched again, just like the hardware encoders.
    if (input && input.knobValues) {
        let v = input.knobValues;
        if (!params.lastKnob) params.lastKnob = [v[0], v[1], v[2], v[3]];
        if (Math.abs(v[0] - params.lastKnob[0]) > 1e-6) params.hue = v[0];
        if (Math.abs(v[1] - params.lastKnob[1]) > 1e-6) params.speed = v[1];
        if (Math.abs(v[2] - params.lastKnob[2]) > 1e-6) params.mode = v[2];
        if (Math.abs(v[3] - params.lastKnob[3]) > 1e-6) params.freq = v[3];
        params.lastKnob = [v[0], v[1], v[2], v[3]];
    }

    // Encoder button (short press): reset that knob to its origin value.
    if (input && input.btnPressed) {
        if (input.btnPressed[0]) params.hue = 0.0;
        if (input.btnPressed[1]) params.speed = 0.0;
        if (input.btnPressed[2]) params.mode = 0.0;
        if (input.btnPressed[3]) params.freq = 0.0;
    }

    params.timeAcc += dt * params.speed;
}

export function draw(display, params, time) {
    let w = display.width;
    let h = display.height;
    let t = params.timeAcc;

    let mode = Math.floor(clamp(params.mode, 0.0, 4.0));
    let rows, cols, gap, tileSize, gridStep, gridCells;
    if (mode === 0) { rows = 1; cols = 2; gap = 4; tileSize = 56; gridStep = 7; gridCells = 8; }
    else if (mode === 1) { rows = 2; cols = 4; gap = 3; tileSize = 27; gridStep = 3; gridCells = 9; }
    else if (mode === 2) { rows = 3; cols = 6; gap = 2; tileSize = 18; gridStep = 3; gridCells = 6; }
    else if (mode === 3) { rows = 3; cols = 6; gap = 2; tileSize = 18; gridStep = 2; gridCells = 9; }
    else { rows = 6; cols = 12; gap = 0; tileSize = 10; gridStep = 2; gridCells = 5; }

    let totalW = cols * tileSize + (cols + 1) * gap;
    let totalH = rows * tileSize + (rows + 1) * gap;
    let offsetX = Math.floor((w - totalW) / 2);
    let offsetY = Math.floor((h - totalH) / 2);

    let cellW = tileSize + gap;
    let cellH = tileSize + gap;
    let cx = tileSize / 2;

    let knobFreqBase = 50.0 + params.freq * 950.0;
    let knobFreqVar = params.freq * 1000.0;

    let hc = hsvToRgb(params.hue, 1.0, 1.0);

    for (let y = 0; y < h; y++) {
        let py = y - offsetY;
        for (let x = 0; x < w; x++) {
            let px = x - offsetX;
            let r = 0, g = 0, b = 0;

            let ti = Math.floor((px - gap) / cellW);
            let tj = Math.floor((py - gap) / cellH);

            if (ti >= 0 && ti < cols && tj >= 0 && tj < rows) {
                let localX = px - (gap + ti * cellW);
                let localY = py - (gap + tj * cellH);

                if (localX >= 0 && localX < tileSize && localY >= 0 && localY < tileSize) {
                    let gx = Math.min(Math.floor(localX / gridStep), gridCells - 1);
                    let gy = Math.min(Math.floor(localY / gridStep), gridCells - 1);

                    let sx = gx * gridStep + gridStep / 2;
                    let sy = gy * gridStep + gridStep / 2;
                    let dx = sx - cx;
                    let dy = sy - cx;
                    let dist = Math.sqrt(dx * dx + dy * dy);

                    let tileFreq = knobFreqBase + (tj * cols + ti) * knobFreqVar * 0.15;
                    let wave = Math.sin(dist * tileFreq * 0.5 + t * 2.0);

                    let tt = clamp((wave * 0.8 + 1.0) * 0.5, 0.0, 1.0);

                    // 3-step ramp: dim base -> hue glow -> white core
                    if (tt >= 0.154) { r = 10; g = 10; b = 10; }
                    if (tt >= 0.556) {
                        r = clamp(Math.floor(hc[0] * 1.5), 0, 255);
                        g = clamp(Math.floor(hc[1] * 1.5), 0, 255);
                        b = clamp(Math.floor(hc[2] * 1.5), 0, 255);
                    }
                    if (tt >= 0.816) { r = 255; g = 255; b = 255; }
                }
            }

            display.setPixel(x, y, r, g, b);
        }
    }
}`,
  },

  {
    // Origin again, made for a wall: the same four knobs and the same waves,
    // read on a grid three times as fine, every sample a round light.
    name: 'Origin, for the wall',
    kind: 'shader',
    labels: ['Hue', 'Speed', 'Tiling', 'Frequency'],
    start: [0, 0.4, 0, 0.06],
    speed: { knob: 2, max: 5 },
    frag: `precision highp float;
uniform vec2 u_res;
uniform vec4 u_k;
uniform float u_phase;
uniform float u_time;

vec3 hue(float h) {
  return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, u_res.y - gl_FragCoord.y);
  float mode = min(floor(u_k.z * 5.0), 4.0);

  // The tilings of Origin. panelTile is a tile's width on a panel, in its
  // pixels: distances are counted in those, so Frequency means what it
  // means on a panel.
  float rows; float cells; float panelTile; float gap;
  if (mode < 0.5)      { rows = 1.0; cells = 24.0; panelTile = 56.0; gap = 0.07; }
  else if (mode < 1.5) { rows = 2.0; cells = 27.0; panelTile = 27.0; gap = 0.10; }
  else if (mode < 2.5) { rows = 3.0; cells = 18.0; panelTile = 18.0; gap = 0.10; }
  else if (mode < 3.5) { rows = 3.0; cells = 27.0; panelTile = 18.0; gap = 0.10; }
  else                 { rows = 6.0; cells = 15.0; panelTile = 10.0; gap = 0.0; }

  float pitch = u_res.y / rows;
  float cols = max(1.0, floor(u_res.x / pitch));
  vec2 q = (p - vec2((u_res.x - cols * pitch) * 0.5, 0.0)) / pitch;
  vec2 tile = floor(q);
  vec3 col = vec3(0.0);

  if (tile.x >= 0.0 && tile.x < cols && tile.y >= 0.0 && tile.y < rows) {
    vec2 t = (fract(q) - 0.5) / (1.0 - gap);
    if (abs(t.x) < 0.5 && abs(t.y) < 0.5) {
      vec2 g = (t + 0.5) * cells;
      vec2 centre = (floor(g) + 0.5) / cells - 0.5;
      float dist = length(centre) * panelTile;
      float freq = 50.0 + u_k.w * 950.0 + (tile.y * cols + tile.x) * u_k.w * 150.0;
      float wave = sin(dist * freq * 0.5 + u_phase * 2.0);
      float tt = clamp((wave * 0.8 + 1.0) * 0.5, 0.0, 1.0);

      // Origin's three steps, with soft edges: dim, the hue, a white core.
      float e = 0.035;
      float base = smoothstep(0.154 - e, 0.154 + e, tt);
      float lit = smoothstep(0.556 - e, 0.556 + e, tt);
      float core = smoothstep(0.816 - e, 0.816 + e, tt);
      vec3 hc = min(hue(u_k.x) * 1.5, 1.0);
      vec3 c = mix(vec3(0.04) * base, hc, lit);
      c = mix(c, vec3(1.0), core);

      // Every sample is a round light. A lit one is larger and leaves a haze.
      float d = length(fract(g) - 0.5);
      float cellPx = pitch * (1.0 - gap) / cells;
      float r = mix(0.26, 0.47, lit);
      float light = 1.0 - smoothstep(r - 1.5 / cellPx, r, d);
      col = c * light + hc * lit * 0.22 * exp(-d * d * 9.0) * (1.0 - light);
    }
  }

  // A slow swell across the whole wall.
  col *= 0.86 + 0.14 * sin(length(p - 0.5 * u_res) / u_res.y * 7.0 - u_phase * 0.5);
  gl_FragColor = vec4(col, 1.0);
}`,
  },
];

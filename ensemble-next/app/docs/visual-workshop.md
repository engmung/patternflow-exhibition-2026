# Visual studio

Start with a project, then open Visual studio. The starting point list includes the current visual, saved alternatives in this project, After Rain and Lumen Weave. Christmas Eve includes the two-pass Aurora shader.

1. Choose a starting point or open a local GLSL file. Edit the code, visual name and four control labels.
2. Press **Ctrl + Enter** or **Run preview**. A compile error leaves the last working image on screen. Only the editor preview changes.
3. Drag V1–V4 to audition visual values. **Follow inputs** switches back to the live controls. **Learn** changes a controller mapping in the project.
4. Use **Test beat** for a local accent. **8 bars** tests cue progress at the current tempo. If the project includes a motion curve, the preview also follows that curve.
5. Choose **Apply visual** to replace the project visual. Save the project to keep the shader, labels and mappings together. **Export GLSL** saves just the shader source.

## Shader format

Use GLSL ES 3.00 functions with no version, uniform declarations, includes or main entry point. Single pass requires `mainImage`. Pattern Lab can also define `mainState` with the same parameters. Each pass gets pixel coordinates starting at the bottom left. The audience window renders at 1920 × 1080 and keeps the image centered at 16:9. The editor adapts its backing resolution to the preview size.

```glsl
void mainImage(out vec4 color, in vec2 pixel) {
    vec2 p = (pixel - 0.5 * uResolution) / uResolution.y;
    vec4 k = uKnobNorm;
    float a = atan(p.y, p.x + 0.00001) + uTime * 0.13 + 6.28318 * k.x;
    float r = length(p) - 0.21 - 0.06 * k.y - 0.029 * cos(4.0 * a);
    vec3 silk = mix(vec3(0.09,0.67,0.55),vec3(0.83,0.48,0.23),k.z);
    float light = exp(-abs(r) * 65.0) * (0.4 + 0.42 * k.w + 0.15 * uBtnHeld.x);
    color = vec4(vec3(0.026,0.035,0.043) + light * silk, 1.0);
}
```

| Input | Meaning |
| --- | --- |
| uResolution | Pixel width and height |
| uTime, uFrame | Seconds and integer frame count |
| uKnobNorm | Four normalized visual parameters |
| uBtnHeld.xy | Beat and downbeat intensity |
| uBtnHeld.zw | Cue progress and synchronization flag |
| uState | Previous state in the state pass, current state in the image pass |

Use short loops with literal integer bounds and positive increments. Test at the target resolution before a performance. GPU workloads vary between shaders.

## AI workshop

The workshop communicates with an external assistant through text that you choose to copy. It never sends the request automatically. **Review request and schema** shows the exact text, including any source code you opted to share. The generated request includes track and scene names and routing information. Audio samples stay local.

1. Start with **Try Lantern Ferry** for three connected scenes and a moonlit lake, or **Try Lumen Weave** for a visual-only change.
2. To create your own draft, choose a scope, describe the piece, and copy the request to your assistant.
3. Paste the returned JSON or open a local JSON file. **Validate & preview** checks the response and renders any new step sequences to WAV clips.
4. Stop the main transport before using **Audition**. The preview uses a separate, quieter player. Its four sliders test the proposed K1–K4 connections locally.
5. **Request changes** puts the validated draft in a new request. Add your revision notes and repeat the preview. Choose **Apply to project** only when ready. Each returned section replaces its counterpart. Omitted sections remain in place.

Save JSON for a compact, editable rehearsal. Export the full project when sharing the complete set with its audio and device assets.

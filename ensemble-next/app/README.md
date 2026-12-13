# Patternflow Ensemble

[Launch](https://engmung.github.io/patternflow-exhibition-2026/) · [Christmas Eve](https://engmung.github.io/patternflow-exhibition-2026/#christmas) · [Saturn Eclipse](https://engmung.github.io/patternflow-exhibition-2026/#saturn) · [Neon Shift](https://engmung.github.io/patternflow-exhibition-2026/#neon) · [Origin](https://engmung.github.io/patternflow-exhibition-2026/#origin) · [Operator guide](public/START%20HERE.txt)

Ensemble is a browser-based performance workspace for connected LED panels, MIDI, generative visuals and live loops. Chrome or Edge on a desktop is the primary target. The separate device console starts in simulation. Each project can run without a serial device or an external DAW.

### Working locally

Install Node 22.12+ or 24. From this directory run `npm ci`, `npm test`, then `npm run build`. For the served production build, run `npm run preview`. The production build creates the offline web cache, icons, audio test helpers and the self-contained launcher. `npm run dev` starts the editor without the production service worker or Soundcheck bundle. Rebuild Christmas Eve with `node scripts/examples.mjs` using the adjacent frozen concert kit.

The portable distribution is the entire dist folder, including the runtime and all example files. Open **Open Ensemble.html** in the extracted folder. For web hosting, publish dist under HTTPS. Only the portable edition needs kits.js, portable.js and Open Ensemble.html. Serve all files with their original names. Keep the trailing slash in the site URL. A new service worker activates after windows using the previous version close.

### Switching sets in Perform

Click a cover or press its number in Perform or the audience window. The keyboard numbers stay the same even when the installed pattern numbers differ across panels.

| Key | Set | K1 → K4 on screen | Sound controls | Default panel pattern |
| --- | --- | --- | --- | --- |
| 1 | Christmas Eve | Spin, Bloom, Palette, Spark | Groove, Room, Keys, Bells | `noel_portrait` (right knobs) or `noel_flip` (left) |
| 2 | Saturn Eclipse | Tilt, Phase, Density, Roll | Strings, Light, Pulse, Space | `saturn_eclipse` |
| 3 | Neon Shift | Speed, Spectrum, Traffic, Boost | Bass, Tone, Drums, Lift | `neon_shift` |
| 0 | Origin | hue, speed, mode, freq | Silent | Built-in Origin |

For music, choose **Internal → Play**. **Origin** contains no audio clips, so switching to it fades the music out. To keep every set silent, select **Visuals only**. If stopped, click **Run visuals** for timed transitions. Return to **Internal** to hear the active score. **Live MIDI** leaves playback to the external DAW and disables set switching.

Choose **Fade** for 1, 2 or 4 bars of the outgoing set. Once the incoming set is ready, the transition begins on a bar line. Each deck keeps its own tempo and pitch. Both displays follow the same clock. The knob input, levels and mono setting carry over. Press **Esc** during loading to cancel or **X** to stop both decks. A stopped set opens without starting playback.

### Linking installed panel patterns

Panel sync starts off. It sends only the chosen pattern number to each linked target. Select the knob input and optionally send knob changes back in **Perform input**.

1. Connect the hub in **Panels** using USB or Wi-Fi. In **Perform → Panel sync**, select a numbered physical panel and choose **Read patterns**. Demo lists simulated devices.
2. Check the four assignments against that panel's inventory. The Christmas match prefers `noel_portrait` and falls back to `noel_flip`. Choose another installed item or **Keep pattern** to skip a key. Click **Link panel** and repeat for each target.
3. To include the audience PC, use **Screen options** to connect its saved screen or add one to the hub. Wait for **Online**, return to **Panel sync** and choose **Link screen** under **PC · Screen #…**. The lowest-numbered linked panel supplies the screen's slot assignments. With the dialog closed in Perform, a new hub selection addressed to that screen can also select a PC set if exactly one key matches. Incoming selections do not echo back to the panels.
4. Use **Sync current** to test. **Sent** acknowledges dispatch. **Confirmed** means the target reported the requested pattern. When you switch sets in Perform, linked targets receive the cue halfway through the fade, or on opening the set while stopped.

**If a pattern is missing**, choose **Review 3 in Patterns** to stage the right-hand tree, Saturn and Neon file pairs for review. Origin is built in. Staging clears the current links. **Installing replaces the selected panels' existing custom modules.** Check every target and include all custom modules you want to retain before installing. Read and link again after installation.

Assignments and recall permissions stay in the current connection and are excluded from projects. Read and link an affected panel again after a dropout, pattern count change or reconnect. **Rescan** also clears the panel link, so check the new list and click **Link panel** again. Re-link the screen if it goes offline or its reference panel changes.

With **Pattern → Sync**, stepping through several slots quickly lands on the last one. A new panel selection replaces a pending set before the downbeat. If a fade is already starting or playing, **Up next** shows the final destination until the fade completes.

The [show guide](public/show-guide.html) is available in English and Korean. Its offline copy sits beside Open Ensemble.html and Ensemble-Panel-Trio.zip in the portable edition.

### Project sources

[Origin](public/art/Origin.glsl) adapts the firmware's 128 × 64 pattern. K1 selects hue, K2 sets motion speed, K3 picks one of five grid layouts and K4 changes spatial frequency. Rebuild the visual-only project with `node scripts/origin.mjs`.

Neon Shift runs at 108 BPM with eight loop scenes and nine tracks. Speed moves the bass between low notes and syncopated octaves. Spectrum brightens the synths, Traffic layers breakbeats and Boost opens the arpeggios and delay. Press **V** during playback to cue Express for eight bars. Move a knob to take over.

The [Neon Shift screen shader](public/art/Neon-Shift.glsl) and score are original. To rebuild the score, install NumPy, SciPy and FFmpeg with libvorbis. From this directory run the commands below. The second command reuses the embedded [portrait panel pair](scripts/neon_panel/README.md). To include a new pair, pass the folder containing both files as the last argument.

```sh
python scripts/neon_score.py ../neon-audio
node scripts/neon.mjs ../neon-audio
```

Saturn Eclipse pairs the [original panel pattern](https://community.patternflow.work/community/p/cfa1b10a603e4284?k=0,2,0,0) with a widescreen shader and a live score. The Orbit mixer maps Tilt to strings, Phase to harmonic brightness, Density to rhythmic layers and Roll to brass and space. Play a scene and press **V** to cue Transit. The bundled panel files are available for review in Create → Assets. Opening a project never installs them.

The [screen shader](public/art/Saturn-Eclipse.glsl) is adapted from Saturn Eclipse by @engmung under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The screen version changes the framing, camera motion, lighting and ring filtering. The accompanying score uses original synthesized sounds. To rebuild the project from the app directory, install NumPy and SciPy and put FFmpeg with libvorbis on your PATH. The second command reads the original panel pair from the existing example before replacing it. You can pass another directory containing the two panel files as a second argument.

```sh
python scripts/saturn_score.py ../saturn-audio
node scripts/saturn.mjs ../saturn-audio
```

Christmas Eve uses the Winter live mixer profile. Its four knobs control groove, room depth, keyboard tone and bells. Projects without a mixer profile use the original processing. Open Soundcheck.html for a silent A/B comparison or Soundcheck.html#full for the full length of each Christmas scene. The performance clock starts the modulation on the first downbeat. The room and delay paths in Winter live have finite tails.

### App boundaries

Production builds give the embedded device console its own versioned folder. Keep its path intact when deploying. This prevents an older offline cache from supplying an incompatible console to a new performance window.

- Project state is validated independently of the active rig. The archive format and browser persistence are described in [Project format](docs/project-format.md).
- Physical commands use the existing hub protocol. The console runs in an embedded document. Its parent communicates through a dedicated MessageChannel. Presets, imports and external links cannot grant a device permission or install a firmware image.
- Hub graphs compile to existing device instructions. Computer mappings use the same data as Learn. The source clock is Web Audio or the existing Live beat CC. The mixer, sequencer and graphics do not require network services.
- The public [AI interchange schema](public/authoring/ai.schema.json), [example](public/authoring/example.json) and [workshop guide](docs/visual-workshop.md) support external generators. The app does not send a prompt to a model.
- Share creates a link to a public direct HTTPS asset you host. The host must allow cross-origin reads. Keep a downloaded file as the fallback. Browser storage, installation and offline caches are per origin, profile and device.

### Release checks

Run the Node suite and TypeScript build. Run [Soundcheck](https://engmung.github.io/patternflow-exhibition-2026/Soundcheck.html) in the target browser, then test a local export and reopen. Test the intended physical USB device, network, screen and speakers before a show. Automated 8-hour transport and 24-panel checks use simulated time and hardware. They do not measure device latency or thermal behavior.

Code MIT. Documentation and original media CC BY-SA 4.0. Preserve the original project credit and asset-specific terms when sharing remixes.

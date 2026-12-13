# Patternflow Ensemble · performance kit

[Show setup in English](https://engmung.github.io/patternflow-exhibition-2026/show-guide.html#en) · [한국어 공연 준비](https://engmung.github.io/patternflow-exhibition-2026/show-guide.html#ko)

The portable ZIP includes both the one-page guide (`show-guide.html`) and the three-pattern panel ZIP. Extract the full kit before opening it. If the four patterns are already on the device, connect and link it directly.

## Switching live in Ensemble

[Launch Ensemble](https://engmung.github.io/patternflow-exhibition-2026/) or download [Ensemble-Portable.zip](Ensemble-Portable.zip), extract the whole folder and open **Ensemble/Open Ensemble.html** in desktop Chrome or Edge.

In Perform, choose **Internal** and press **Play** for music. Choose **Visuals only** and press **Run visuals** to keep every set silent. Click a cover or press its number in Perform or the audience window.

| Key | Set | Knobs from K1 to K4 | Panel module |
| --- | --- | --- | --- |
| **1** | [Christmas Eve](https://engmung.github.io/patternflow-exhibition-2026/#christmas) | Spin / Groove, Bloom / Room, Palette / Keys, Spark / Bells | `noel_portrait` or `noel_flip` |
| **2** | [Saturn Eclipse](https://engmung.github.io/patternflow-exhibition-2026/#saturn) | Tilt / Strings, Phase / Light, Density / Pulse, Roll / Space | `saturn_eclipse` |
| **3** | [Neon Shift](https://engmung.github.io/patternflow-exhibition-2026/#neon) | Speed / Bass, Spectrum / Tone, Traffic / Drums, Boost / Lift | `neon_shift` |
| **0** | [Origin](https://engmung.github.io/patternflow-exhibition-2026/#origin) | Hue, speed, grid mode, spatial frequency | Built in |

Choose a **Fade** of 1, 2 or 4 bars. Once the next set is ready, the fade starts on a bar line. Origin has no audio clips. In Internal mode, **0** fades to silence and **1–3** bring the music back. Switch to Visuals only to stay silent across sets. **F** toggles full screen in the audience window. **X** stops playback. Live MIDI leaves the music to your DAW and disables set switching.

## Sync installed LED patterns

[Ensemble-Panel-Trio.zip](Ensemble-Panel-Trio.zip) contains the three panel modules, their metadata and the running order for a portrait panel with knobs on the right. On a panel with only the built-in Origin preset, the keys and slots match exactly. Back up your library before replacing any modules. If the three patterns are already on the device, skip installation.

1. Connect the hub with **USB** or **Wi-Fi** in **Panels**. Open **Perform → Panel sync**, pick a physical panel and click **Read patterns**.
2. Check the assignments for that panel. Pattern numbers can differ between devices. Pick an installed alternative or **Keep pattern** for each key. Choose **Link panel** and repeat for the other targets.
3. To include the audience PC, use **Screen options** to reconnect a saved screen or add one to the hub. Wait for **Online**, reopen **Panel sync** and choose **Link screen**. The screen uses the lowest-numbered linked panel's assignments.
4. Select **Sync current**. **Sent** means Ensemble issued the command. **Confirmed** means the target reported the requested pattern. Click **Done** and change sets. Linked panels switch halfway through the fade, or when a set opens while stopped.

With Perform open and the dialog closed, sending a new slot number from the hub to the linked screen also selects the matching PC set if exactly one key matches. Knob input and return controls are independent of these pattern links.

Keep the Pattern rule on **Sync** for direct control. Quickly stepping through several patterns selects the last one. If a fade is already starting or in progress, **Up next** shows the final destination. The current fade completes first. Choose **Fade → 1 bar** for a faster response.

**If you need the modules**, choose **Review 3 in Patterns** to prepare the tree with right-hand knobs, Saturn and Neon. Origin needs no installation. **Installing replaces existing custom modules on the selected panels.** Verify targets and include everything you want to keep. Reading and switching sets never install files.

Pattern links last for the current connection only. Read and link again after staging files, disconnecting or changing the panel's pattern count. After **Rescan**, check the new list and choose **Link panel** again. Re-link the screen if it disconnects or its reference panel changes.

## Project editor

[Play Saturn Eclipse](https://engmung.github.io/patternflow-exhibition-2026/#saturn) · [26-second preview](Saturn-Transit.mp4) · [Download the project](app/public/examples/Saturn%20Eclipse.pfensemble) · [Screen GLSL](app/public/art/Saturn-Eclipse.glsl)

The screen version of [Saturn Eclipse by @engmung](https://community.patternflow.work/community/p/cfa1b10a603e4284?k=0,2,0,0) adds an original 80 BPM score and an eight-bar Transit cue. Use Play to rehearse without hardware. The controls start at 50%. Press V while playing to hear and see the transit. Move a control to take over.

[Play Neon Shift](https://engmung.github.io/patternflow-exhibition-2026/#neon) · [20-second preview](Neon-Express.mp4) · [Download the project](app/public/examples/Neon%20Shift.pfensemble) · [Screen GLSL](app/public/art/Neon-Shift.glsl)

Ride through a city at 108 BPM. Press Play and then V to cue an eight-bar Express run. Turn a control to take over. The four controls pair speed with bass, the skyline palette with synth tone, traffic with drums and the boost effect with rising arpeggios and echoes. The project includes an optional portrait panel module with the knobs on the right.

[Open Origin](https://engmung.github.io/patternflow-exhibition-2026/#origin) · [Download the visual-only project](app/public/examples/Origin.pfensemble) · [Screen GLSL](app/public/art/Origin.glsl)

Origin brings the panel's built-in tile pattern to the PC. Turn K2 to zero to pause the motion. K3 selects one of five layouts.

The files in [examples](app/public/examples) are portable and editable. Choose **Share → Export** to carry your own work to another computer. The browser library stays on the current device.

For a first rehearsal, start in Demo. Select Christmas Eve and press Play. The footer begins on Local only. To use the actual panel, connect its hub in Panels and choose the panel in that footer menu. Visit **Nodes → Connections** to learn inputs and **Create → Create with AI** to test a generated response privately. Save to keep the results. See the [operator guide](app/public/START%20HERE.txt), [development notes](app/README.md), [AI workshop](app/docs/visual-workshop.md) and [interchange example](app/public/authoring/example.json).

## Frozen Christmas performance kit

**For the Christmas performance, download [Christmas-Live.zip](Christmas-Live.zip).** Use the download button on the file page. Extract the entire archive to a local folder. Open **Ensemble Studio/index.html** in desktop Chrome. Keep the Audio, Studio, Sound and Core folders together. No account, development tools, Ableton or internet connection are needed to play the music.

1. Keep the room output low for your sound check. Close other consoles using the same serial port. Choose **USB** and select your existing Ensemble hub. For a rehearsal without hardware choose **Demo**.
2. Check the panel count, the pattern name and signal in **Panels**. Select the portrait panel and choose **Use for sound**. Choose **Local only** for a computer-only rehearsal. The performance panel is 64 × 128 with the knobs on the right. The package contains both orientation patterns. Installing a pattern is a separate hardware action.
3. Open **Perform**, choose **Internal**, **Mono**, **Wander** and press **Play**. The show uses eight looping scenes at 120 BPM. Bring up the level slowly. A hardware turn takes over from automatic moves.
4. Choose **Screen** to open the 1920 × 1080 audience view. Move the window to the display and press **F**. Use **V** for an eight-bar Star Voyage, **T** for scene-linked changes and **X** to stop internal audio. Stop a separate DAW in the DAW.
5. **Soundcheck.html** runs an offline test. For audio trouble, stop playback first. Do not open two playing copies. Keep the laptop awake and connected to power.

Use **Settings** on a selected physical panel to inspect sensitivity. Avoid changing firmware or replacing existing pattern sets during a performance. Hub hardware, device permissions and panel calibration stay on the equipment. Test the actual USB cable and sound output on the show computer before doors open.

This frozen build and the project editor are separate. In the performance kit MIDI has its own tab. In the new editor it lives under Nodes.

Code follows the repository MIT license. Original show artwork, documentation, sound and patterns follow CC BY-SA 4.0. Credits to Patternflow / engmung and the original Ensemble contributors. No private network settings, Ableton installation or firmware image is included.


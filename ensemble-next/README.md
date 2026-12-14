# Patternflow Ensemble

[Open Ensemble](https://engmung.github.io/patternflow-exhibition-2026/) · [Setup guide](https://engmung.github.io/patternflow-exhibition-2026/show-guide.html#en) · [한국어 사용법](https://engmung.github.io/patternflow-exhibition-2026/show-guide.html#ko) · [Download the laptop ZIP](https://raw.githubusercontent.com/engmung/patternflow-exhibition-2026/refs/heads/studio/ensemble-projects/ensemble-next/Ensemble-Portable.zip)

Use a laptop to play a set, send the picture to a second screen, or connect a hub to control Patternflow panels and route MIDI. The four sets below run without a panel or Ableton Live.

## Try it on a laptop

Open **[Christmas Eve](https://engmung.github.io/patternflow-exhibition-2026/#christmas)** in desktop Chrome or Edge. Leave **Demo** and **Local only** selected. Start at low volume and press **Play**. Drag **K4 · Spark** up to add sleigh bells, then move **K2 · Bloom** to open out the tree. **X** stops playback.

For a TV or projector, extend the laptop display. Click **Screen**, move the new window over and press **F** in that window. **Start show** is for a USB hub. [Watch the setup at Seoul Design Startup Center](https://www.instagram.com/p/Dg68BQmyeos/).

| Key | Set | What to try | Editable project |
| --- | --- | --- | --- |
| **1** | [Christmas Eve](https://engmung.github.io/patternflow-exhibition-2026/#christmas) | K4 adds sparkle and sleigh bells. | [120 BPM](https://raw.githubusercontent.com/engmung/patternflow-exhibition-2026/refs/heads/studio/ensemble-projects/ensemble-next/app/public/examples/Christmas%20Eve.pfensemble) |
| **2** | [Saturn Eclipse](https://engmung.github.io/patternflow-exhibition-2026/#saturn) | K1 tilts Saturn and brings in strings. | [80 BPM](https://raw.githubusercontent.com/engmung/patternflow-exhibition-2026/refs/heads/studio/ensemble-projects/ensemble-next/app/public/examples/Saturn%20Eclipse.pfensemble) |
| **3** | [Neon Shift](https://engmung.github.io/patternflow-exhibition-2026/#neon) | K3 adds traffic and drums. | [108 BPM](https://raw.githubusercontent.com/engmung/patternflow-exhibition-2026/refs/heads/studio/ensemble-projects/ensemble-next/app/public/examples/Neon%20Shift.pfensemble) |
| **0** | [Origin](https://engmung.github.io/patternflow-exhibition-2026/#origin) | K2 at zero pauses motion. K3 changes the layout. | [Visual only](https://raw.githubusercontent.com/engmung/patternflow-exhibition-2026/refs/heads/studio/ensemble-projects/ensemble-next/app/public/examples/Origin.pfensemble) |

Press a number on Home to open a set. While playing in Perform or the audience window, the next set fades in on a bar line. Choose **Fade** for 1, 2 or 4 bars. In **Internal**, **0** fades to silence and **1–3** bring the music back. Choose **Visuals only → Run visuals** to keep every set silent. **Live MIDI** leaves playback to the DAW and disables set switching.

**V** starts the programmed move on a scored set. Turn a knob to take over. Watch [Saturn’s Transit](Saturn-Transit.mp4) or [Neon’s Express](Neon-Express.mp4). The Saturn set adapts [the original panel pattern](https://community.patternflow.work/community/p/cfa1b10a603e4284?k=0,2,0,0).

## Save, share or run offline

- **Save** keeps checkpoints in this browser. Use **Remix** to make a separate project.
- **Share → Export .pfensemble** saves your edits in a file. On the next computer, use **Home → Open file**. A link to a bundled set always opens the original.
- For offline playback, extract the entire [Ensemble-Portable.zip](https://raw.githubusercontent.com/engmung/patternflow-exhibition-2026/refs/heads/studio/ensemble-projects/ensemble-next/Ensemble-Portable.zip) and open **Ensemble/Open Ensemble.html**. Keep the folder together. It includes the [operator notes](app/public/START%20HERE.txt) and a bilingual setup guide.

## Connect a hub

To play with physical knobs, use a compatible Ensemble hub and panel. In **Panels**, choose **USB** or **Wi-Fi**. A single physical panel normally becomes the input automatically. If the footer shows **Local only**, click it and choose the panel. **Nodes → Hub graph** routes hardware and MIDI. **Nodes → Connections** maps inputs to this project.

To start from a connected USB hub and open an audience window, use **Perform → Start show**. Allow the new window and choose the hub when prompted. The footer shows the selected input. See the [hardware guide](https://engmung.github.io/patternflow-exhibition-2026/show-guide.html#en) for setup.

## Sync installed LED patterns

[Ensemble-Panel-Trio.zip](https://engmung.github.io/patternflow-exhibition-2026/Ensemble-Panel-Trio.zip) contains the three panel modules, their metadata and the running order for a portrait panel with knobs on the right. On a panel with only the built-in Origin preset, the keys and slots match exactly. Back up your library before replacing any modules. If the three patterns are already on the device, skip installation.

The right-hand tree is `noel_portrait`. The left-hand version is `noel_flip`. Saturn and Neon use `saturn_eclipse` and `neon_shift`.

1. Connect the hub with **USB** or **Wi-Fi** in **Panels**. Open **Perform → Panel sync**, pick a physical panel and click **Read patterns**.
2. Check the assignments for that panel. Pattern numbers can differ between devices. Pick an installed alternative or **Keep pattern** for each key. Choose **Link panel** and repeat for the other targets.
3. To include the audience PC, use **Screen options** to reconnect a saved screen or add one to the hub. Wait for **Online**, reopen **Panel sync** and choose **Link screen**. The screen uses the lowest-numbered linked panel's assignments.
4. Select **Sync current**. **Sent** means Ensemble issued the command. **Confirmed** means the target reported the requested pattern. Click **Done** and change sets. Linked panels switch halfway through the fade, or when a set opens while stopped.

With Perform open and the dialog closed, sending a new slot number from the hub to the linked screen also selects the matching PC set if exactly one key matches. Knob input and return controls are independent of these pattern links.

Keep the Pattern rule on **Sync** for direct control. Quickly stepping through several patterns selects the last one. If a fade is already starting or in progress, **Up next** shows the final destination. The current fade completes first. Choose **Fade → 1 bar** for a faster response.

**If you need the modules**, choose **Review 3 in Patterns** to prepare the tree with right-hand knobs, Saturn and Neon. Origin needs no installation. **Installing replaces existing custom modules on the selected panels.** Verify targets and include everything you want to keep. Reading and switching sets never install files.

Pattern links last for the current connection only. Read and link again after staging files, disconnecting or changing the panel's pattern count. After **Rescan**, check the new list and choose **Link panel** again. Re-link the screen if it disconnects or its reference panel changes.

## Make a set

Edit **Create → Visual** and **Create → Sound** or use [Create with AI](app/docs/visual-workshop.md). Copy a prompt into an AI tool, paste its JSON response, then select **Validate & preview**. Review the changes before applying them. [Example JSON](app/public/authoring/example.json) · [Project format](app/docs/project-format.md) · [Developer notes](app/README.md)

[Christmas screen shader](christmas-tree/Noel-IV-Aurora.glsl) · [Saturn shader](app/public/art/Saturn-Eclipse.glsl) · [Neon shader](app/public/art/Neon-Shift.glsl) · [Origin shader](app/public/art/Origin.glsl)

<details>
<summary>Archive · Original standalone Christmas build</summary>

Use the following instructions only to reproduce the older Studio setup. The current app and all four sets are in Ensemble-Portable.zip above.

Download [Christmas-Live.zip](Christmas-Live.zip). Use the download button on the file page. Extract the entire archive to a local folder. Open **Ensemble Studio/index.html** in desktop Chrome. Keep the Audio, Studio, Sound and Core folders together. No account, development tools, Ableton or internet connection are needed to play the music.

1. Keep the room output low for your sound check. Close other consoles using the same serial port. Choose **USB** and select your existing Ensemble hub. For a rehearsal without hardware choose **Demo**.
2. Check the panel count, the pattern name and signal in **Panels**. Select the portrait panel and choose **Use for sound**. Choose **Local only** for a computer-only rehearsal. The performance panel is 64 × 128 with the knobs on the right. The package contains both orientation patterns. Installing a pattern is a separate hardware action.
3. Open **Perform**, choose **Internal**, **Mono**, **Wander** and press **Play**. The show uses eight looping scenes at 120 BPM. Bring up the level slowly. A hardware turn takes over from automatic moves.
4. Choose **Screen** to open the 1920 × 1080 audience view. Move the window to the display and press **F**. Use **V** for an eight-bar Star Voyage, **T** for scene-linked changes and **X** to stop internal audio. Stop a separate DAW in the DAW.
5. **Soundcheck.html** runs an offline test. For audio trouble, stop playback first. Do not open two playing copies. Keep the laptop awake and connected to power.

Use **Settings** on a selected physical panel to inspect sensitivity. Avoid changing firmware or replacing existing pattern sets during a performance. Hub hardware, device permissions and panel calibration stay on the equipment. Test the actual USB cable and sound output on the show computer before doors open.

This frozen build and the project editor are separate. In the performance kit MIDI has its own tab. In the new editor it lives under Nodes.

</details>

Code follows the repository MIT license. Original show artwork, documentation, sound and patterns follow CC BY-SA 4.0. Credits to Patternflow / engmung and the original Ensemble contributors. No private network settings, Ableton installation or firmware image is included.

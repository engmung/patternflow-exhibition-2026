# Patternflow Ensemble

Many [Patternflow](https://github.com/engmung/Patternflow) panels played as one. A hub, which is one ESP32-S3 board, keeps the panels on its Wi-Fi. A page in the browser lays the room out, puts the same patterns on every panel and saves scenes. The hub is also a USB MIDI device, so a DAW can call a scene or move a knob on every panel.

[한국어 (the longer notes, with everything that was measured)](README.ko.md) · [The protocol](PROTOCOL.md) · [The example Live set and decks](examples/)

## From the maker

I built Patternflow Ensemble to coordinate several Patternflow panels from one device, and to tie them to sound through a DAW. It was put together in a hurry in November 2026, to get ready for Seoul Design Festival. This is how it went in use.

I own Ableton Live Suite, so I used it with Live. I made several scenes, and on one track I put the clips that send the MIDI for changing scenes. In Ensemble I saved patterns into scenes by purpose and by genre. A MiniLab 3 sent signals to Live, and Live sent them on to Ensemble to change the scene. Turning a knob and clicking was all it took to move through many patterns. Later, a separate Patternflow could be kept as the controller.

I also mapped the MiniLab's sliders and knobs to basic things like overall brightness, which is how I looked after the battery: brighter when someone was taking a photo, and so on. For sending MIDI to Ensemble I used Live's Envelope MIDI and CC Control, and Expression Control where it was needed.

There is more it could do. I did not get to it. Partly it was a bother, and I was busy explaining the work to visitors. For an exhibition it seemed to be enough. A lot about how it is used could be better, and I mean to get to that slowly. The files and my saved set are here, so try it yourself.

## In use

![A laptop with the console open and a MiniLab 3 on the floor of the booth, with the panels on the wall above](media/sdf-first-person.jpg)

Seoul Design Festival, November 2026, seen from where it was played. The console is open on the laptop and the hub is the small board at the bottom left. The MiniLab 3 sends to Live, and Live sends on to the hub. The panels are on the wall above.

A video of the wall on 28 November is [on Instagram](https://www.instagram.com/p/DgTXBUSSGrv/).

## Try it without any hardware

Open [`console/index.html`](console/index.html) in Chrome or Edge. Dragging the file onto a browser window is enough.

Ten virtual panels appear. They run the same code the hub and the panels run, compiled for the browser, so what you see is what the boards do. Click a panel on the map, then use **Turn by hand** on the right to be the person standing at it. Change a knob's rule on the left between Solo, Sync and Ripple and turn again.

## What it does

| | |
|---|---|
| **A turn travels** | A knob turned on one panel reaches the others at once (Sync), as a wave that takes as long as the panels are apart on the map (Ripple), or not at all (Solo). Each of the four knobs and the pattern has its own rule. |
| **Wires** | Join panels on the map, switch on **Only along wires**, and a turn reaches only the panels its wires lead to. |
| **The room** | The map is 2D or 3D. Where a panel sits decides when a ripple gets to it. |
| **Patterns** | Paste the link of a deck from the [community](https://patternflow.work/community) and the console puts that deck on every panel, in the same order. |
| **Scenes** | Eight of them, kept by the hub: every panel's pattern and knobs under a name. Called from the console, or by a MIDI note. |
| **Nodes** | A node graph wires MIDI controllers to the panels' knobs, pattern and brightness. The hub runs it by itself. |
| **Shows** | Record what the panels do and have each panel loop its own part. |
| **MIDI out** | Every knob and pattern change goes to the computer as MIDI, for sound. |

## How it fits together

```
 panel 1 ─┐
 panel 2 ─┤  Wi-Fi, UDP 7400                ┌─ USB jack: one cable for the console, MIDI and flashing ─ computer
    …     ├──────────────────────── hub ────┤
 panel N ─┘  ESP32-S3-DevKitC-1             ├─ COM jack: the boot log. It can stay unplugged
                                            └─ Wi-Fi: the same console at http://192.168.66.1/ (for a phone)
```

A panel is a Patternflow running the `ensemble` image: the public Patternflow firmware with one feature added and nothing in its core changed. It tells the hub where its knobs are twice a second and whenever a hand moves one, and it goes to whatever the hub says. A hand always wins over the hub.

The hub holds what every panel should be showing. What travels is always the whole state, so a lost packet costs nothing and a panel that was switched off catches up in one message. The layout, the rules, the wires and the scenes are in the hub's flash: unplug the computer and the hub and the panels carry on.

The code in [`core/`](core/) uses neither Arduino nor libc. The hub firmware, the panel firmware, the PC tests and the browser demo all compile the same files.

## What you need

- Patternflow panels. Two is enough to see it work.
- One ESP32-S3-DevKitC-1 for the hub, with nothing soldered to it, and a USB cable.
- A computer with Chrome or Edge. The console talks to the hub over Web Serial, which other browsers do not have.
- [PlatformIO](https://platformio.org/) and Python 3, to build the two firmwares.
- For the sound side: a DAW. The example here is Ableton Live 12 Suite with an Arturia MiniLab 3.

## Set it up

### 1. Flash the hub

```bash
cd ensemble/hub
cp hub_secrets.example.h hub_secrets.h     # the hotspot's name and password. Not committed
python -m platformio run -e hub
python -m platformio run -e hub -t upload --upload-port COMx
```

A board that has never run this firmware is flashed once through its COM jack. After that the USB jack does everything: PlatformIO opens the port at 1200 bps, the hub restarts into download mode, and no button is pressed.

If the path to the repository has non-ASCII characters in it the linker fails. Set `PLATFORMIO_BUILD_DIR` to a plain path.

The hotspot comes up 12 seconds after power. Settings are in [`hub/hub_config.h`](hub/hub_config.h).

### 2. Build the panel image

```bash
git clone https://github.com/engmung/Patternflow patternflow     # inside this repository .gitignore hides it
python ensemble/panel/install.py patternflow
cd patternflow
PF_BUILD_DIR=$HOME/pf-build ./firmware/bundles/build.sh ensemble
```

`install.py` adds two folders to the Patternflow tree and edits two lines of its show feature. `install.py patternflow --remove` takes them out again. The image is `$PF_BUILD_DIR/firmware/firmware.bin`.

The image this builds has less room for large patterns than the one used at the festival. [The first item under Limits](#limits-and-known-problems) has the numbers.

### 3. Open the console

Open [`console/index.html`](console/index.html) in Chrome or Edge, press **USB** at the top and pick the port named `Patternflow Ensemble`.

### 4. Bring the panels in

The **Setup** page does this from the console.

1. Switch a new panel on. A panel that knows no Wi-Fi opens a hotspot of its own, `patternflow-` and four characters, about half a minute later.
2. Press **Look for new panels**. The hub lists the hotspots it can hear.
3. Tick them and press **Bring them in**. The hub visits each one and gives it the hub's Wi-Fi. A visit takes about ten seconds, and the panels already attached lose the hub for those seconds, so do this before a performance and not during one.
4. A panel still on the stock Patternflow firmware does not report to the hub. Press **Choose firmware.bin** once and pick the image from step 2: a panel that arrives with another firmware is sent the image through the hub, about twenty seconds a panel.

A panel that already knows another Wi-Fi goes there and opens no hotspot. If this computer is on that Wi-Fi, **Panels on this computer's Wi-Fi** and **Send them to the hub** do the same job from the computer.

[`tools/panels.py`](tools/panels.py) does all of this from a command line, for many panels at once. The Korean notes have its commands.

### 5. Put the same patterns on every panel

The hub sends a pattern as a number, so every panel has to hold the same patterns in the same order.

On the **Patterns** page, paste the link of a deck or of single patterns from the community. Drag the rows into the order you want, tick the panels on the right and press **Install**. Each ticked panel is emptied and filled with the set. The computer needs the internet for this, because the browser fetches the files and passes them through the hub.

### 6. Lay out the stage and choose the rules

On the **Stage** page:

1. **Show all marks** puts a coloured shape on every panel and on its tile on the map. Drag each tile to where its panel hangs.
2. Under **When a knob turns**, pick Solo, Sync or Ripple for all four knobs at once in the top row, or for each knob and for the pattern. **Ripple** below sets how fast a wave travels and how softly a value arrives.
3. **K4** is either a fourth knob or the knob that steps through patterns, three clicks a pattern.
4. To join panels, drag from one to another with the right button, or select some and press F. **Only along wires** then keeps a turn to the panels its wires reach.

The map works like Blender in 3D: middle button to orbit, G to move, R to rotate, numpad 1, 3 and 7 for the views. **Help** at the top right lists every key.

## Play it

### From the console

Select a panel and the right-hand column sets its pattern, its four knobs and its brightness. **Set from the console** says who else takes the value. **As a turn** sends it the way a turn of that panel's own knob would go, so the rules on the left decide. **Direct** sends it to the selected panels, as a ripple from them, or to every panel, whatever the rules say. The line under the buttons says who will take it as things stand.

**All panels**, at the top left, changes the pattern or the brightness everywhere and puts the panels to sleep.

**Ctrl+Z** undoes and **Ctrl+Shift+Z** redoes what was done from the console, on any page: panels moved, wires, rules, values, the node graph, scenes saved or called. What a hand at a panel or MIDI did is left alone.

### Scenes

Open **Scenes** on the Stage page. **Save** keeps what every panel shows now, its pattern and four knobs, under that number. **Go** brings it back. Type a name beside the number.

- The scene called or saved last is the current one. When the panels no longer show what it keeps, a **Save to scene N** button appears. One press saves, and Ctrl+Z takes it back.
- A called scene shows what it was saved with, knobs that the node graph drives included. The graph says nothing until a controller moves, and the controllers are put back where they were when the scene was saved.
- With **Save the nodes too** off, one node graph serves every scene. With it on, a scene also keeps the graph and whether Nodes was on, and such a scene has an **N** beside it.
- A panel that has not been on since the hub started is not part of what there is to save. The scene keeps what it had for that panel.
- From a DAW, a note on MIDI channel 16 calls a scene: C1 is the first, G1 the eighth.

### Nodes

The **Nodes** page wires MIDI to the panels, in the manner of Blender's geometry nodes. Add a **MIDI CC** node, press **Learn** and move a controller: the node takes its channel and number. Wire it to a **Panel Output**, which has sockets for K1 to K4, the pattern and the brightness, for every panel or for the ones you pick.

- The nodes: MIDI CC, Value, Time, LFO, Noise, Panel Info, Panel Knobs, Math, Map Range, Clamp, Mix, Smooth, Snap, Switch, Expression, Panel Output.
- The hub works the graph out once for each panel, 25 times a second. **Panel Info** gives that panel's number, its place on the map and a random value of its own, so one controller can reach every panel a little differently.
- **Nodes: On / Off** is a switch. Off, the hub reads MIDI by the table below. On, MIDI moves only what is wired, and the table's computer-to-panel half is off. It is one or the other.
- The hub keeps the graph as a small program and runs it without the console. The drawing, where the nodes sit and their names, stays in this browser. **Export** and **Import** carry it to another computer.

### Shows

Select panels, press **● Record**, play, and stop. Each selected panel gets what it did as a show of its own and loops it. A panel playing a show stands outside the ensemble until the show is stopped. The **Shows** page keeps recordings and edits them: cut a stretch, change its length, swap or invert knobs.

### This computer as a screen

A large screen on the console's computer can be one of the panels. On the **Setup** page, press **Add this computer**. The hub gives it a number and a place on the map, and from then on it is a panel like the others: it follows a knob turned on any panel by the same rules, it is in scenes, the node graph reaches it, and it has a MIDI channel of its own. Select it on the Stage page and press **Open the screen** for its window, then drag that window to the large display and press F.

It draws the pattern of its number in the browser and finds what to draw by the pattern's name. **Set it up** opens the screen's own window in the console, which also opens with the screen's window. There each pattern has a row:

- **Paste** takes the pattern's JavaScript, which the screen runs as a panel runs it and shows enlarged, or the shader that Pattern Lab's Graphic Export runs for the pattern. A shader is drawn at the screen's own resolution: it is written to the same contract as in Pattern Lab (GLSL ES 3.00, `mainImage`, an optional `mainState`, the knobs as `uKnob`, the colour ramp as `ramp()`), so one made there runs here unchanged. A pattern can have both, and its row says which one is drawn. The field also takes a community pattern's link or the address of a file on the web, and a deck file from [`tools/screen_deck.py`](tools/screen_deck.py) pasted whole.
- **From the community** gets the code of a pattern that came from the community into the console's set. It needs the community site to give out a pattern's JavaScript, which it does not yet: until then it says so.
- **Drawn with** chooses between the pattern's shader and its code, or puts another picture in its place on this screen only, a shader made for a wall for instance, and offers the way back.

Above the rows, how the picture sits on the display. The picture always fills the window, turned or not:

- **Rotation** turns the whole picture by 90, 180 or 270 degrees, for a display that is mounted on its side. A quarter turn swaps the picture's sides first, so it still fills the display.
- **Shader resolution** is how many pixels a shader draws: the window's own (Auto, with a render scale) or a chosen count such as Full HD's. The shape is always the display's.
- **JS pattern fit** shows a pattern's code in whole pixels, as large as fits, cropped to fill, or stretched to fill. A pattern of 2 : 1 turned a quarter on a wide display fills its height only, unless it is cropped or stretched.
- **GLSL framing** lets a shader fill the whole picture or keep the panel's shape.

A pattern that writes values with `setValue()` is coloured by its `// @ramp` line, as in Pattern Lab, and grey without one. A value from another panel is eased into over the Glide time, as on a panel; **Easing** on the Setup page switches that off for every panel and the screen.

In its window, ← → step the pattern and 1 to 4 then ↑ ↓ turn a knob, as a hand on a panel would. This was tried in the demo on 12 December 2026 and not yet on a hub or an LED wall. The hub needs firmware built on or after that day. The two pages in [`screen/`](screen/) are the earlier way, which hears the hub's MIDI and needs no change to the hub.

## With Ableton Live

Plugged in over USB, the hub is a MIDI device named `Patternflow Ensemble`, with an input and an output. In Live's settings, under Link, Tempo & MIDI, switch **Track** on for its output, and for its input if the panels' knobs are to play sound.

To have a scene of Live's call a scene of the ensemble's:

1. Make a MIDI track. Set **MIDI To** to `Patternflow Ensemble` and the channel under it to **Ch. 16**.
2. In each scene's row of that track, make a clip with one note at its start: C1 for the first scene, C#1 for the second, up to G1.
3. Switch each clip's **Loop** off. A looping clip calls the scene again every time round, and what was changed by hand in between goes back.
4. Launch the row. The music starts and the panels change with it, on the beat Live's quantization picks.

To try a scene call without Live, type this into the console's log line: `{"c":"midi","ch":16,"note":36,"v":100}`.

To move knobs from Live, send controllers on a track whose **MIDI To** is the hub and wire them on the Nodes page. Live's CC Control device sends controllers, and its knobs can be mapped to a hardware controller. Envelope MIDI and Expression Control can be pointed at those knobs too, so that a drum hit or a held key moves a knob on every panel.

[`examples/`](examples/) has the Live set from the festival and the decks that were on the panels.

## MIDI

A panel's number is its MIDI channel. [`core/pfe_midi.h`](core/pfe_midi.h) is the code.

| Direction | Message | |
|---|---|---|
| ensemble to computer | CC 24 to 27 on channel n | Knobs 1 to 4 of panel n, whenever what it shows changes: a hand, a value arriving from another panel, a scene, the console |
| | Program Change on channel n | The pattern of panel n |
| | channel 16 | The value that just left a hand, once, as it starts to travel |
| computer to ensemble | Note On, channel 16, C1 (36) to G1 (43) | Calls scene 1 to 8. Read first, with Nodes on or off |
| computer to ensemble, Nodes off | channel n (1 to 15) is panel n, channel 16 is every panel | |
| | CC 20 to 23 | Knobs 1 to 4, absolute |
| | CC 24 to 27 | Knobs 1 to 4, relative: 64 is no motion, 65 one click up |
| | CC 28 | Brightness |
| | Program Change | Pattern |
| computer to ensemble, Nodes on | any controller a MIDI CC node names | Whatever the graph wires it to |

## Limits and known problems

- **Keep pattern modules under about 40 KB.** A module has to fit in one free block of a panel's memory, and the image this tree builds, `ensemble v0.2.1` on Patternflow's `main` at commit `cd44a909` or later, leaves a block of 43 to 47 KB. When a set's largest module does not fit, **Install** stops with "Still not enough memory after a restart". Leaving the largest patterns out is the simple way round it. At the festival the panels ran `v0.2.0`, built from this repository at commit `386b8f9` against Patternflow `v3.12.0`, where the block is 54 to 57 KB.
- **A scene saved in the last second and a half is not in flash yet.** The hub writes a change to its flash 1.5 seconds after it is made. Switch the hub off sooner than that and the change is gone.
- **The hub has little memory to spare.** With eight panels attached about 60 KB is free. At an estimated 18 KB it still heard the panels and could no longer open a connection to one, and every pattern install failed with "The panel does not answer". The console shows **Hub memory** at the top and turns it red when it is low.
- **The hub's flash for settings is 20 KB.** The layout, the scenes and the node graph share it. The graphs that scenes keep share 4 KB between them. A graph of a dozen nodes is about 150 bytes.
- **Eight panels on the hub's own hotspot.** The hotspot takes ten devices and its address server remembers eight. For more, the hub and the panels can all join an ordinary router (`HUB_STA_SSID` in `hub_secrets.h`), up to 24 panels. That mode has not been run on hardware.
- **A node graph's drawing lives in one browser.** Another browser can run the hub's graph and cannot show it. Export the drawing to move it.
- **Installing patterns is slow.** Each file is one request, sent in pieces over USB serial and on over Wi-Fi. It gets there, and it takes a while.
- **Only Chrome and Edge.** The USB console needs Web Serial.
- **A screen shows only the patterns it has pictures for.** Until the community site gives out a pattern's JavaScript, a pattern's code is pasted in, or fetched into a deck file by `tools/screen_deck.py`. Without a picture the screen is black for that pattern.
- **One console is the screen.** Two tabs on one hub, both with this computer added, would speak as the same panel.
- **Windows is what it was run on.** The USB jack on macOS has not been tried, and `tools/panels.py --hub-wifi` moves the computer's Wi-Fi with Windows commands.
- **A computer that goes to sleep can lose the hub's USB port.** Plug the cable in again or restart the hub. Keep the exhibition computer awake.

The Korean notes list, by date, what was checked on hardware and what was only checked in the PC tests.

## Files

| Path | |
|---|---|
| [`core/`](core/) | The protocol, the panel's side, the hub's side, the console's commands, the node graph, MIDI, and the simulated installation |
| [`hub/`](hub/) | The hub firmware. `src/main.cpp` joins Wi-Fi, UDP, serial, the web page and flash to `core/` |
| [`panel/`](panel/) | The panel feature, its bundle, and `install.py` |
| [`console/`](console/) | The console. `pfe_sim.wasm.js` is the demo, built from `core/` |
| [`screen/`](screen/) | What draws a pattern on a large screen (`stage.js`, `store.js`, `deck.js`, which the console uses for this computer as a screen), and two pages that do it from the hub's MIDI alone. Not yet on an LED wall |
| [`examples/`](examples/) | The Live set from Seoul Design Festival, and the decks |
| [`media/`](media/) | The photo from the festival |
| [`tests/`](tests/) | The PC tests |
| [`tools/`](tools/) | `panels.py` for many panels over Wi-Fi, `screen_deck.py` for the screen's deck, `build_wasm.py`, `build_console.py` |
| [`PROTOCOL.md`](PROTOCOL.md) | The bytes between panel and hub, the lines between hub and console |

## Tests

```bash
python ensemble/tests/run_tests.py
python ensemble/tests/run_tests.py --patternflow patternflow     # also checks the hooks against a Patternflow checkout
```

A C++17 compiler is needed: g++, clang++, or `python -m pip install ziglang`. The tests run the hub and the panels as a whole simulated installation, with lost and reordered packets, panels losing power and the hub restarting.

After a change in `core/`, `python ensemble/tools/build_wasm.py` rebuilds the demo. After a change in `console/`, `python ensemble/tools/build_console.py` rebuilds the page the hub serves.

## Licence

The code is MIT. The documents and the example Live set are CC BY-SA 4.0. The panel image is built from Patternflow's source, under Patternflow's licences.

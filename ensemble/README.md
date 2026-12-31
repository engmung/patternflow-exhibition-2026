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

Ten virtual panels appear. They run the same code the hub and the panels run, compiled for the browser, so what you see is what the boards do. Until you set something the demo turns knobs by itself, as a visitor would; the line at the bottom left of the map says which panel and knob, and **Stop** there stops it. Click a panel on the map, then use **Turn by hand** on the right to be the person standing at it. Change the rule on the left between Solo, Sync and Ripple and turn again.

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

That is done once. The browser remembers the port for this page, and from then on the console opens on the hub by itself: nothing to press, no port to pick. Opened before the hub is plugged in, it starts in the demo and leaves it for the hub when the cable goes in. A dot on **USB** says the hub is on the cable and the console is not on it; one press connects. **USB** pressed while connected asks for another port.

Over Wi-Fi instead (the laptop on the hub's hotspot, or on the room's Wi-Fi with the hub), press **Wi-Fi** and send the hub's address once: `192.168.66.1` on its hotspot, `pf-ensemble.local` on the room's Wi-Fi. From then on the console, opened with no hub on the cable, starts the demo and tries that address for about ten seconds. The top says **Demo · trying Wi-Fi** meanwhile. When the hub answers the console goes to it; when it does not, the demo goes on and the log line says so. A hub on the cable comes first, and **Demo** pressed by hand calls the try off.

When the hub is lost (the cable out, the computer asleep, the hub restarted) the top says **Looking for the hub**, the page keeps what it last showed, greyed, and the console connects again when the port is back. Over Wi-Fi a dropped connection is opened again the same way. **Demo**, pressed by hand, keeps that tab in the demo until **USB** or **Wi-Fi** is pressed. **Help → Connecting** has the same in a table.

Once connected, the top bar says the hub in one line: **Panels 10/10 · Hub OK** while every panel answers and nothing is wrong. Otherwise it says what is: which panels are not answering, **Hub memory** when it runs low, **No room for another panel**, **MIDI out waiting**, and, while they keep growing over the last minute, **Ripples cut short**, **Packets it cannot read** or **Wi-Fi is busy**. Hold the pointer on one for what to do. Press the line for what the hub counts (reports, packets, values on their way, uptime, memory, MIDI out), each with how much it grew in the last minute.

This was tried on 12 December 2026 against stand-ins with the hub's own code behind them, one for the browser's serial ports and one for the hub's socket on Wi-Fi, and not yet on a hub. A laptop that joins the hub's Wi-Fi more than ten seconds after the console opens misses the try: press **Wi-Fi** then.

The line at the bottom of the Stage is the log: the last thing that happened. What was done from the console (a scene called or saved, a pattern for all panels, the rules, Undo) is in the ink's colour, what the hub tells (a panel joined, lost, back) is quieter, and a problem is red. Press the line for the lines before it; while it is closed it counts the problems it has not shown.

Connected to a hub with no panels yet, the map says so and **Bring panels in** opens Setup, the next step.

### 4. Bring the panels in

The **Setup** page does this from the console.

1. Switch a new panel on. A panel that knows no Wi-Fi opens a hotspot of its own, `patternflow-` and four characters, about half a minute later.
2. Press **Look for new panels**. The hub lists the hotspots it can hear.
3. Tick them and press **Bring them in**. The hub visits each one and gives it the hub's Wi-Fi. A visit takes about ten seconds, and the panels already attached lose the hub for those seconds, so do this before a performance and not during one.
4. A panel still on the stock Patternflow firmware does not report to the hub. Press **Choose firmware.bin** once and pick the image from step 2: a panel that arrives with another firmware is sent the image through the hub, about twenty seconds a panel.

A panel that already knows another Wi-Fi goes there and opens no hotspot. If this computer is on that Wi-Fi, **Panels on this computer's Wi-Fi** and **Send them to the hub** do the same job from the computer.

A panel with a new ESP32-S3 module in it is a new panel to the hub. Bring it in like one and give it the old number and place. The two swap numbers. No scene knows the new module, so save the scenes again.

[`tools/panels.py`](tools/panels.py) does all of this from a command line, for many panels at once. The Korean notes have its commands.

#### On the room's Wi-Fi

The hub's own hotspot needs nothing from the place you are in, and it has no internet. **Setup → Wi-Fi** moves the hub and its panels to a Wi-Fi that is there already. A phone on that Wi-Fi can then open a panel's page and send it a pattern from the community while the ensemble plays.

1. Press **Look around** and pick the network, or type its name. The list is what the hub hears. The hub and the panels have 2.4 GHz only, so neither can join a network that is missing from it.
2. Type the password and press **Move to the room's Wi-Fi**. The console gives the network to every panel, the hub goes there, and the panels follow.
3. The address beside a panel opens its page.

A pattern sent to a panel's page goes onto that panel only, and it can move the numbers of the patterns after it. Before the panels play together again, give them all one set ([step 5](#5-put-the-same-patterns-on-every-panel)).

The hub keeps the network and starts on it from then on. It is back on its own hotspot without anybody doing anything, and the panels come after it, when that Wi-Fi

- does not let it on (a wrong password),
- has been gone for fifteen seconds, or
- lets nobody hear a panel for a minute and a half. A guest network that keeps its devices apart looks like this.

It stays there until you press the button again or the hub restarts. **Back to the hub's hotspot** is the way home by hand. A panel keeps the hub's hotspot as the network it starts from, and tries the room's when it does not find that.

Only a console on the USB cable can move the hub. Everybody on the room's Wi-Fi can open the hub's console at `http://pf-ensemble.local/`, as they can open a panel's page, so use a Wi-Fi whose password you give to people you trust with that.

### 5. Put the same patterns on every panel

The hub sends a pattern as a number, so every panel has to hold the same patterns in the same order.

On the **Patterns** page, paste the link of a deck or of single patterns from the community and press **Add**. What came is said under the box. A link that did not come stays in the box with the reason, so **Add** can try it again. **Files …** takes `.pfm` files from this computer instead.

Put the rows in the order you want with ↑ and ↓, or drag them. ✕ takes a row out, and **Undo** under the box brings it back. The set's numbers follow the patterns built into the panels, which the page lists above the set.

On the right each panel says which patterns it holds now. Tick the panels and press **Install …**. Nothing is sent yet: the console first says how many panels it will empty, about how long that takes, and which pattern numbers will mean other patterns, with the scenes that call those numbers. **Empty and fill** then does it, and each ticked panel is emptied and filled with the set. The computer needs the internet for this, because the browser fetches the files and passes them through the hub.

A scene keeps a pattern number for each panel, and so does a Program Change in a DAW's clip. After a set in another order, call each scene the console named, choose its patterns again and save it.

A panel straight from the web flasher can refuse every pattern: its storage has never been formatted. Open the panel's `/patterns` page and press **Format** once, or use `patterns-push` of [`tools/panels.py`](tools/panels.py), which does it by itself. There is nothing on it to lose.

The time is an estimate. Until one install has been timed in your browser it is a guess; after that the console goes by how long the last one took.

### 6. Lay out the stage and choose the rules

On the **Stage** page:

1. **Show all marks** puts a coloured shape on every panel and on its tile on the map. Drag each tile to where its panel hangs.
2. Under **When a knob turns**, pick Solo, Sync or Ripple: one row for every knob and the pattern, and the line under it says what that does. **Knob by knob · Speed · Glide** opens a row for each knob and the pattern, how fast a wave travels and how softly a value arrives (Glide 0: at once).
3. **K4** is either a fourth knob or the knob that steps through patterns, three clicks a pattern. The line under it opens which patterns it steps through and how many clicks each.
4. On the **Setup** page, **For the show** locks the panels' long-press menus, so visitors turn the knobs and nothing else.
5. To join panels, drag from one to another with the right button, or select some and press F. **Only along wires** then keeps a turn to the panels its wires reach.

The map works like Blender in 3D: middle button to orbit, G to move, R to rotate, numpad 1, 3 and 7 for the views. **Help** at the top right opens on **Getting started**: the steps of this section in the order they are done, from connecting to the doors opening, each with a button to the page where it is done. Its other tabs (Connecting, Stage, Patterns & shows, Nodes, MIDI) list every key.

## Play it

### From the console

Select a panel and the right-hand column sets its pattern, its four knobs and its brightness. **Set from the console** chooses where the value goes: **This panel** (the selected ones), **Wave to all** (every panel, in a wave out from this one), **All at once**, or **By the rules**, the way a turn of that panel's own knob would go, so the rules on the left decide. The first three go whatever the rules say. The line under the buttons says who will take it as things stand.

**All panels**, at the top left, changes the pattern or the brightness everywhere and puts the panels to sleep.

**On a phone** (the hub's Wi-Fi, `http://192.168.66.1/`) or in any window narrower than 1040 pixels, the Stage is one column laid out as a remote. **All panels** and the eight scene buttons come first, then the map with the log line, then the panel chosen on the map. The rules come last, folded into one line that says what they are, such as **Ripple · K4 steps patterns**; press it for **When a knob turns** and **K4**. A tile too small for **Pattern 3** says **Pat 3** or **P3**.

**Auto | Light | Dark**, at the top right, sets the colours. Auto follows the computer; Light or Dark is kept in this browser. In a dark room choose Dark: the map turns dark with the rest, and the panels on it stay the dark tiles they are in Light.

**Ctrl+Z** undoes and **Ctrl+Shift+Z** redoes what was done from the console, on any page: panels moved, wires, rules, values, the node graph, scenes saved or called. What a hand at a panel or MIDI did is left alone. A reload or a new connection starts the steps afresh, from the first thing done after it.

### Scenes

The eight big buttons under **Scenes** on the Stage page call the scenes. One press and every panel goes back to what that scene keeps. An empty one says so.

- **Edit** turns the buttons into eight rows. **Save** keeps what every panel shows now, its pattern and four knobs, under that number. Type a name beside the number, and ✕ empties a scene. **Done** brings the buttons back. Pressing an empty button opens Edit at its row. Saving is kept away from the buttons on purpose, so that a slip during a show calls a scene and never saves over one.
- The scene called or saved last is the current one, and its button is dark. When the panels no longer show what it keeps, it says **changed** and a **Save changes to scene N** button appears. One press saves, and Ctrl+Z takes it back. Set a pattern, a knob or a controller back to where the scene has it and **changed** goes away. Knobs turned by hand or by MIDI are playing, not a change, and do not count.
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

A large screen on the console's computer can be one of the panels. Press **Add this computer**: it is in the right-hand column of the Stage page while no panel is selected, and on the **Setup** page. The hub gives it a number and a place on the map, and from then on it is a panel like the others: it follows a knob turned on any panel by the same rules, it is in scenes, the node graph reaches it, and it has a MIDI channel of its own.

On the Setup page three steps follow the button, each with a lamp that lights when it is done: the screen **on the map**, its **pictures**, and its **window**. Press **Open screen** for the window, drag it to the large display and press F.

On the map a screen is drawn as a screen, so it is not taken for a panel: a 16:9 tile, a frame round dark glass that says **Screen**, its number and pattern on top as on a panel, and its four knobs as a thin row under the glass. While this computer draws its picture (its window is open, or it is selected and its preview runs on the right) the glass shows that picture.

It draws the pattern of its number in the browser and finds what to draw by the pattern's name. **Pictures …** opens a window with every pattern down the left. A pattern with nothing to draw is marked **none**, and **Next without one** goes to the next such pattern. Choosing a pattern there, with a click or ↑ ↓, puts it on this screen, and on no other panel, so the picture above is the one you are working on.

- **Paste** the pattern's code into the box under the picture, or press Ctrl+V anywhere in that window, or drop the file on it. What is pasted is read for what it is and used at once: the pattern's JavaScript, which the screen runs as a panel runs it and shows enlarged, or the shader that Pattern Lab's Graphic Export runs for the pattern. A shader is drawn at the screen's own resolution: it is written to the same contract as in Pattern Lab (GLSL ES 3.00, `mainImage`, an optional `mainState`, the knobs as `uKnob`, the colour ramp as `ramp()`), so one made there runs here unchanged, and a `#version` line or uniforms it declares itself are taken off. The box also takes a community pattern's link, the address of a file on the web, and a deck file from [`tools/screen_deck.py`](tools/screen_deck.py). Code that names a pattern of the set, by `// @title` or `// Pattern:`, goes to that pattern. Code that does not run is not used, and the line under the box says why.
- A pattern can have both, code and shader. **JS** and **GLSL** beside its name choose which one draws it.
- **Edit its code or shader …**, under the box, opens the code and the shader to edit by hand, writes a prompt for an AI to make a shader from the code or a new pattern, and puts another picture in the pattern's place on this screen only (a shader made for a wall, or black), with the way back.
- **Fetch from the community**, under the list, gets the code of patterns that came from the community into the console's set. It needs the community site to give out a pattern's JavaScript, which it does not yet: until then it says so.

**How the picture sits on the display**, at the bottom, is set once. The picture always fills the window, turned or not:

- **Rotation** turns the whole picture by 90, 180 or 270 degrees, for a display that is mounted on its side. A quarter turn swaps the picture's sides first, so it still fills the display.
- **Shader resolution** is how many pixels a shader draws: the window's own (Auto, with a render scale) or a chosen count such as Full HD's. The shape is always the display's.
- **JS pattern fit** shows a pattern's code in whole pixels, as large as fits, cropped to fill, or stretched to fill. A pattern of 2 : 1 turned a quarter on a wide display fills its height only, unless it is cropped or stretched.
- **GLSL framing** lets a shader fill the whole picture or keep the panel's shape.

A pattern that writes values with `setValue()` is coloured by its `// @ramp` line, as in Pattern Lab, and grey without one. A value from another panel is eased into over the Glide time, as on a panel; Glide 0 (on the Stage, under **Knob by knob · Speed · Glide**) makes every panel and the screen take it at once.

In its window, ← → step the pattern and 1 to 4 then ↑ ↓ turn a knob, as a hand on a panel would; M switches between code and shader, and S opens the pictures. This was tried in the demo on 12 December 2026 and not yet on a hub or an LED wall. The hub needs firmware built on or after that day. The two pages in [`screen/`](screen/) are the earlier way, which hears the hub's MIDI and needs no change to the hub.

## With Ableton Live

Plugged in over USB, the hub is a MIDI device named `Patternflow Ensemble`, with an input and an output. In Live's settings, under Link, Tempo & MIDI, switch **Track** on for its output, and for its input if the panels' knobs are to play sound.

To have a scene of Live's call a scene of the ensemble's:

1. Make a MIDI track. Set **MIDI To** to `Patternflow Ensemble` and the channel under it to **Ch. 16**.
2. In each scene's row of that track, make a clip with one note at its start: C1 for the first scene, C#1 for the second, up to G1.
3. Switch each clip's **Loop** off. A looping clip calls the scene again every time round, and what was changed by hand in between goes back.
4. Launch the row. The music starts and the panels change with it, on the beat Live's quantization picks.

To try a scene call without Live, open the log at the bottom of the Stage, then **For developers**, and send this line: `{"c":"midi","ch":16,"note":36,"v":100}`.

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

- **Keep pattern modules under about 40 KB.** A module has to fit in one free block of a panel's memory, and the image this tree builds, on Patternflow's `main` at commit `cd44a909` or later, leaves a block of 43 to 47 KB (measured with `ensemble v0.2.1`). When a set's largest module does not fit, **Install** stops with "Still not enough memory after a restart". Leaving the largest patterns out is the simple way round it. At the festival the panels ran `v0.2.0`, built from this repository at commit `386b8f9` against Patternflow `v3.12.0`, where the block is 54 to 57 KB.
- **`JOINED` and an address stayed on the panels for a minute.** Patternflow writes that on the LEDs after a panel was handed a Wi-Fi, and up to `v0.2.1` a panel did it each time it found its way back to the hub by itself. `v0.2.2` is `v0.2.0` without it, and eight panels run it since 31 December 2026. The tree has the same change as `v0.2.3`, and that image has not been on a panel yet.
- **A strong signal does not prove a good link.** One panel heard the hub at -38 dBm and answered 2 requests of 11, where three others answered all of theirs. An image that took the others 20 to 46 seconds had not gone through after five minutes. It was the same on two Wi-Fis and after a restart. With a new ESP32-S3 module the panel answered 12 of 12. If one panel is much slower than the rest, stop waiting and look at that panel.
- **A scene saved in the last second and a half is not in flash yet.** The hub writes a change to its flash 1.5 seconds after it is made. Switch the hub off sooner than that and the change is gone.
- **The hub has little memory to spare.** With eight panels attached about 60 KB is free. At an estimated 18 KB it still heard the panels and could no longer open a connection to one, and every pattern install failed with "The panel does not answer". When it is low the console's top bar says **Hub memory** in red; the figure is always among the hub's numbers, a press on that line away.
- **Four browsers at a time on the hub's own page.** Each one takes some of that memory. With eight panels on, three of them and a few uploads used it all up and the hub restarted, and six that opened the page at the same moment left it deaf until it was restarted (28 December 2026). Now the page goes out to two browsers at a time and the next ones try again by themselves. While memory is short the consoles go without some lines. Since then the hub has come through six browsers opening the page at once, sixteen times in a row. A console on the USB cable is not one of the four.
- **The hub's flash for settings is 20 KB.** The layout, the scenes and the node graph share it. The graphs that scenes keep share 4 KB between them. A graph of a dozen nodes is about 150 bytes.
- **Eight panels on the hub's own hotspot.** The hotspot takes ten devices and its address server remembers eight. For more, move the hub and the panels to an ordinary router ([On the room's Wi-Fi](#on-the-rooms-wi-fi)), up to 24 panels. This was tried with eight panels on 28 December 2026. Everything was together again about a minute after the button. A laptop sent four of the panels a pattern at the same moment while the hub kept moving a knob on all eight and two more consoles were open. Each pattern was there in about a second, and every move arrived. A restarted hub had the eight back in 12 seconds. With two panels, a test build that could no longer find that Wi-Fi had everything on the hotspot again in 23 seconds. A phone and a router that really loses its power are still to be tried.
- **A node graph's drawing lives in one browser.** Another browser can run the hub's graph and cannot show it. Export the drawing to move it.
- **Installing patterns is slow.** Each file is one request, sent in pieces over USB serial and on over Wi-Fi. It gets there, and it takes a while.
- **Only Chrome and Edge.** The USB console needs Web Serial.
- **A screen shows only the patterns it has pictures for.** Until the community site gives out a pattern's JavaScript, a pattern's code is pasted in, or fetched into a deck file by `tools/screen_deck.py`. Without a picture the screen is black for that pattern.
- **One console is the screen.** Two tabs on one hub, both with this computer added, would speak as the same panel.
- **Windows is what it was run on.** The USB jack on macOS has not been tried, and `tools/panels.py --hub-wifi` moves the computer's Wi-Fi with Windows commands.
- **A computer that goes to sleep can lose the hub's USB port.** The console looks for the hub and connects again by itself when the port is back. If the port does not come back, plug the cable in again or restart the hub. Keep the exhibition computer awake.
- **The console opens only a port a hub has answered on.** A port the browser knows that was never a hub is left alone, and so is a hub that goes quiet with its port still open: opening a port again can restart a board on its COM jack.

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

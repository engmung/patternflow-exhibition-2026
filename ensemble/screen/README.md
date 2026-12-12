# A screen that follows the panels

Two pages for a large screen. Turn a knob on a panel and the picture on the screen turns with it. Change the panel's pattern and the screen changes its own. The panel is the remote.

The console can now do this itself: on its Setup page, **Add this computer** makes the computer one of the panels, with a number, links and a MIDI channel of its own ([the guide](../README.md#this-computer-as-a-screen)). That is the fuller way, and it uses `stage.js`, `store.js` and `deck.js` from this folder. The two pages here hear the hub's MIDI and nothing else, so they work with a hub of any age and with no console open.

They were a first try, written on 11 December 2026. That day it followed one panel through the hub, in Edge: a knob, and a change of pattern through that panel's own 29 patterns. It has not been on an LED wall yet.

## How it works

The hub is a USB MIDI device, and it tells the computer every knob and pattern change ([the table](../README.md#midi)). The screen hears that with Web MIDI: controllers 24 to 27 on channel n are the four knobs of panel n, and a Program Change is its pattern. The screen sends nothing, so nothing done here can reach the panels.

There are two pages, open in the same browser on the same computer.

- [`index.html`](index.html) is the screen. It shows the picture and nothing else, and it goes on the large display.
- [`control.html`](control.html) is the control page, for the computer's own display. It holds the deck and the settings, and a small stage shows what the screen is showing.

The control page keeps the deck in the browser and tells the screen when something changed. A change there is on the screen at once.

## The deck

The deck is a list of slots. A panel on its first pattern puts slot 1 on the screen, its second pattern slot 2, and past the end the count starts again. A slot holds one of two kinds of picture, or nothing, which is black.

- A Patternflow pattern as it is written for the panels: the JavaScript from Pattern Lab, drawn on its own grid and enlarged in whole pixels.
- A fragment shader at the screen's own resolution, for a picture too fine or too heavy for a panel.

Both are given the same four knobs. A new deck starts with two slots: Origin as a panel shows it, and Origin made for a wall, the same waves read on a grid three times as fine with every sample a round light.

## Use it

1. Plug the hub into the computer by its USB jack, with the panels on it.
2. Open [`control.html`](control.html) in Chrome or Edge, and press **Open the screen**. The screen comes up as a window of its own.
3. Allow MIDI when the browser asks. If it did not ask, press **Allow MIDI** on the screen.
4. Drag the screen's window to the large display and press F for the full screen.

The control page says whether the screen is open and what it last heard. Under **Remote** it picks the MIDI input and the panel to follow. Under **Picture** it sets the easing, how a pattern fills the screen, and which way a tall pattern lies.

## The same patterns as a panel

A panel runs a pattern as a compiled module. The screen runs its JavaScript, so it has to be given the JavaScript of each pattern the panel holds, in the panel's order. [`tools/screen_deck.py`](../tools/screen_deck.py) writes that as one file:

```
python ensemble/tools/screen_deck.py --panel 10
```

It asks the panel through the hub's console port which patterns it holds and which community pattern each came from, then fetches the JavaScript from the community's public list. Close the console in the browser first, since one program has that port at a time. Load the file with **Load a deck** on the control page. A module that did not come from the community has no JavaScript to fetch, and its slot is left empty for a file.

`--deck <link>` does the same for a community deck, without a panel.

The file holds other people's patterns, each with its author and licence at the top of its code. It is not for the repository, and `.gitignore` names `*.deck.json`.

## Add pictures

Drop files on the list, or press **Add pictures**. A file dropped on a slot goes in that slot, and the list offers the picture it had before. The arrows move a slot, the cross removes it, and **Undo** takes back the last change. **Save the deck** writes the whole deck to a file for another computer.

| File | |
|---|---|
| `.js` | A pattern as Pattern Lab saves it, or as the community hands it out. Its name comes from the `// Title:` line, its knob ranges from `// @knobs`, its grid from `// @matrix` |
| `.glsl`, `.frag` | A fragment shader. It is given `u_res`, the four knobs as `u_k` from 0 to 1, `u_time` in seconds, and `u_phase`, a clock one knob can speed up |
| `.deck.json` | A whole deck, to replace the one here or to go after it |

A shader says what it is in comments at its top:

```glsl
// @name Glow
// @labels Red, Rate, Width, Depth
// @start 0.2, 0.5, 0.5, 0.5
// @speed 2 3
```

`@speed 2 3` runs `u_phase` at up to three times the clock, by knob 2. The two pictures a new deck starts with are in [`deck.js`](deck.js), and the control page offers them for any slot as **Built in**.

## Keys

On the screen, and on the control page where they apply:

| Key | |
|---|---|
| F, or a double click | Full screen |
| C | The control page |
| ← → | The pattern, round the deck |
| 1 to 4, then ↑ ↓ or the wheel | A knob, one detent at a time. Shift takes six |

## Limits

- MIDI carries a knob in 128 steps, where a panel has 1001. The screen eases from one to the next (**Easing**). On a knob that picks among a few things, as Origin's tiling does, the screen can sit one step from the panel at the edge between two.
- The screen runs a pattern on its own clock. It shows the same pattern with the same knobs as the panel, but not the same frame.
- The hub says a value when it changes. A screen opened later shows what it last heard, which the browser keeps, until a knob moves.
- A press on an encoder does not reach the screen. The hub's MIDI has no message for it.
- **Any panel** follows whichever panel spoke last. With the knobs on Solo, name the one panel that is the remote.
- The deck lives in the browser that made it. Another browser, or another computer, starts with the two built in until a deck file is loaded.

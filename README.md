# Patternflow Ensemble

[한국어](README.ko.md) · [Current app and performance kit](ensemble-next/README.md) · [Show setup guide](https://engmung.github.io/patternflow-exhibition-2026/show-guide.html#en)

Ensemble connects [Patternflow](https://github.com/engmung/Patternflow) panels and routes MIDI. It can also play music and visuals together in a browser.

## Christmas on the big screen

At the Seoul Design Startup Center networking party in December 2026, the four knobs on one panel controlled the music and the visuals on the big screen. [Watch it at the party](https://www.instagram.com/p/Dg68BQmyeos/).

**[Open Christmas Eve](https://engmung.github.io/patternflow-exhibition-2026/#christmas)** in desktop Chrome or Edge. Press **Play**, then turn the fourth knob on screen. The tree sparkles and the sleigh bells come in. You can try this without a panel or Ableton Live.

For a second display, click **Screen**, move the audience window to the display and press **F** in that window. To play offline, [download Ensemble-Portable.zip](https://raw.githubusercontent.com/engmung/patternflow-exhibition-2026/refs/heads/studio/ensemble-projects/ensemble-next/Ensemble-Portable.zip), extract the whole ZIP and open `Ensemble/Open Ensemble.html`.

## Field archive

These folders preserve the original setups. Each includes its own instructions and code. For the current browser app, use [`ensemble-next/`](ensemble-next/README.md).

| Case | When | What it is | Folder |
|---|---|---|---|
| **Anbu** — patterns after six artists' works, played as light and sound | October 2026, Seoul | One panel at a group show by six visually impaired artists. Visitors turn the knobs; each pattern has its own sound in Ableton Live. With the patterns, the panel firmware, a second board (FlowLocal) and the Live set. | [`exhibition_2026/`](exhibition_2026/) · [한국어](exhibition_2026/README.ko.md) |
| **Ensemble** — many panels played as one | November 2026, Seoul Design Festival | A hub and eight or more panels on its Wi-Fi. Turn a knob on one and the others follow, at once or as a wave across the room. A browser console lays the room out in 2D and 3D, puts community patterns on every panel, keeps scenes that a note from Ableton Live calls, records shows, and wires MIDI to the panels with nodes. With the Live set and the decks from the festival. | [`ensemble/`](ensemble/) · [한국어](ensemble/README.ko.md) |

<p align="center">
  <img src="exhibition_2026/media/demo.gif" width="300" alt="A hand turns the knobs of a Patternflow LED panel; the pattern on the LEDs changes as the knobs move">
</p>

### How the festival setup grew out of Anbu

At Anbu, a second board called FlowLocal ran the Wi-Fi and passed one panel's MIDI to a laptop. At Seoul Design Festival that board became the hub for a room of panels. Each archived setup builds and runs on its own.

## Adding a case

A new folder at the top (`<name>_<year>` for an event, a plain name for something that keeps growing), with a README that says what it was, what is in the folder and how to run it; then a row in the table above, and what the folder keeps out of git under its own heading in `.gitignore`.

## Licences

Code is MIT. Documents, media, patterns and the Live set are CC BY-SA 4.0. For patterns based on the six artists' work, credit [the artist](exhibition_2026/CREDITS.md) as well. See [`LICENSE.md`](LICENSE.md) for details.

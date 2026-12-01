# What ran at Seoul Design Festival

The Live set and the decks from November 2026. Use them as they are or as a place to start. A video of the wall on 28 November is [on Instagram](https://www.instagram.com/p/DgTXBUSSGrv/).

## The Live set

[`ableton/sdf.als`](ableton/sdf.als), saved with Ableton Live 12.4 Suite. It uses Live's Core Library and devices that come with Suite, and nothing else has to be installed.

| Track | MIDI To | What is on it |
|---|---|---|
| **Scene** | Patternflow Ensemble, Ch. 16 | Eight clips, one in each scene's row. Each is one bar with a single note at its start, C1 in the first row up to G1 in the eighth, with Loop off. Launching a row calls that scene on the hub. With the track armed, a note played on a controller's pads goes the same way. |
| **2-MIDI** | Patternflow Ensemble, Ch. 1 | Live's CC Control device. Three of its controls are mapped to controllers 14, 15 and 30 of the MiniLab 3 that was used. What it sends is read on the hub by MIDI CC nodes. |
| **1-Akustichord Kit** | none | A Drum Rack from the Core Library, with Envelope MIDI and Expression Control on some of its pads. |
| A-Reverb, B-Delay | | Return tracks. |

To use it:

1. Plug the hub in before opening the set. If the two tracks show another port under **MIDI To**, pick `Patternflow Ensemble` again.
2. Map your own controller. In Live, press Ctrl+M, click a control on the CC Control device and move a knob or a slider.
3. On the console's **Nodes** page, add a MIDI CC node for each controller the set sends, press **Learn** on it and move the control. The graph that ran at the festival listened to controllers 21 to 25 on channel 1.

The node graph and the scenes are not in this folder. The hub keeps them in its flash and the drawing of the graph lives in the browser. **Export** on the Nodes page writes the drawing to a file.

## The decks

Public on the Patternflow community, named by date. Paste a link into the console's **Patterns** page to put the deck on every panel.

| Deck | Patterns | Link |
|---|---|---|
| `1126.` | 19 | https://community.patternflow.work/community/d/7cd074ee6daf48c9 |
| `sdf_1127` | 20 | https://community.patternflow.work/community/d/c8f06759fa064811 |
| `sdf_1128` | 20 | https://community.patternflow.work/community/d/a68d3039623949e4 |

Any deck works. The scenes on a hub name patterns by their number in the deck, so scenes made with one deck show other patterns with another.

## Licence

The Live set is CC BY-SA 4.0. Each pattern in a deck carries its author's name on the community.

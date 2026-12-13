# Noël · Patternflow

Turn **Bloom** slowly. Watch the branches loosen, the lights gather into a spiral, and the star drift out into a galaxy. Turn it back to bring the tree home.

## Pattern Lab

Open [Pattern Lab](https://community.patternflow.work/pattern-lab) and paste **[Noel-Spire-R.js](Noel-Spire-R.js)** into a new JavaScript pattern. This is a port of the 64 × 128 portrait LED artwork, with the knobs on the right. Keep the first two comment lines for the matrix and control ranges.

For a hardware-ready post, choose **To hardware** and paste [Noel-Spire-R.h](Noel-Spire-R.h). The [community ZIP](Noel-Spire-R-Community.zip) contains both the JS and the header.

| Control | Start | Gesture |
| --- | --- | --- |
| Spin | 0.50 | Turn the garland |
| Bloom | 0.15 | Open the tree into a galaxy |
| Palette | 0.50 | Sweep from ice blue through evergreen and gold to rose |
| Spark | 0.56 | Bring up the lights |

## Screen

[Try Aurora](https://engmung.github.io/patternflow-exhibition-2026/christmas-tree/) or open **index.html** offline in a WebGL 2 browser. Press **V** for a 16-second Star Voyage. Move a slider to take over, press **H** to toggle controls, or click **Reset** to return home. The demo is silent.

- **[Noel-IV-Aurora.glsl](Noel-IV-Aurora.glsl)** is the original two-pass screen artwork from Christmas Eve. Use the Pattern Lab GLSL editor or the Ensemble screen editor with both mainState and mainImage.
- **[Noel-IV-Aurora.js](Noel-IV-Aurora.js)** includes this shader and a standalone browser player. Add the following line to an empty page, with the JS file beside it.

```html
<script src="Noel-IV-Aurora.js" defer></script>
```

For the full music and visuals, open [Christmas Eve in Ensemble](https://engmung.github.io/patternflow-exhibition-2026/#christmas).

By Patternflow / engmung. See [credits and licenses](LICENSE.txt).

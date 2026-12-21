# Seoul Night

A test picture for the big screen, drawn in December 2026. It is not one of the bundled sets, has no number key and no panel pattern, and nothing in the app refers to it.

Open [Seoul-Night.pfensemble](Seoul-Night.pfensemble) from **Home → Open file**, then **Screen** for the audience window. It has no sound. The [shader](Seoul-Night.glsl) alone goes into **Create → Visual**.

The view is from Banpo, across the Han River. Banpo Bridge runs to Namsan and N Seoul Tower, 63 Building and the floating islands are on the left, Lotte World Tower on the right. The landmarks stand closer together here than they do in the city.

| Knob | | |
| --- | --- | --- |
| K1 | Hour | Dusk, ten at night, three in the morning. The windows go out |
| K2 | Air | Fine dust. The tower turns blue, green, yellow, then red, as the real one does, and the city sinks into haze |
| K3 | Traffic | The bridge and the riverside expressway |
| K4 | Show | The rainbow fountain. In the last quarter, fireworks |

The beat lifts the fountain and the islands, the downbeat the tower. **Run visuals**, then **V**, plays eight bars from dusk to the fireworks and back.

It costs about as much to draw as Neon Shift, a third more with every firework in the air, measured in a software renderer at 1920 × 1080. It has not been timed on a show laptop or seen on an LED wall.

To pack it again after an edit, run `npm ci` once in `../app`, then `node ../seoul-night/build.mjs` there.

Shader, picture and text CC BY-SA 4.0, Patternflow / Seunghun Lee.

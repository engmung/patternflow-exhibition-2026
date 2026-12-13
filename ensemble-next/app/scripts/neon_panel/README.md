# Neon Shift · portrait panel

This is the LED artwork that travels with the Neon Shift project. Stand the usual 128 × 64 display upright with its knobs on the right. The scene uses a logical 64 × 128 canvas. Turn Speed to set the pace, Spectrum to move between cold and warm light, Traffic to bring other trains into view, and Boost to brighten the rails and stretch the reflections. All four start at 50%.

To rebuild, use Python 3, the Patternflow source tree and the ESP32-S3 toolchain. Run the following from this directory.

```sh
python build.py /path/to/Patternflow /path/to/output
```

The SDK produces `neon_shift.pfm` and `neon_shift.json` together. This targets module ABI 2 and supports absolute controls, audio lanes and local encoder deltas. Building the files does not contact or change a panel.

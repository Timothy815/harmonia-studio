# Compatibility matrix

[IDs and line references](APPLICATION_INVENTORY.md) · [Audit](INTEROPERABILITY_AUDIT.md). A Tonnetz, C Cube Dance, F Fifths, I Intervals, E Euclidean, T Tablature, N Notation, S Signal Forge.

## File surfaces observed in source

B = produces and consumes, W = writes, R = reads, D = diagnostic decoder only, — = no corresponding path located. Native means each tool's own dialect. None is a suite project loader. File support is independent of device access.

Format | A | C | F | I | E | T | N | S
---|---|---|---|---|---|---|---|---
Native JSON | B | B | B | — | B | B | B | B
MSE JSON | B | B | B | — | B | B | B | B
Standard MIDI | B | W+D | B | — | B | B | B | B
MusicXML | B | — | B | — | B | B | B | B
Compressed MXL | B | — | — | — | — | — | B | B
Live MIDI input | R | — | — | — | — | R | R | R
Transferable native modular graph | — | — | — | — | — | — | — | B

T also has Fifths and Euclidean JSON readers. N accepts legacy Aurelia. Avoid chaining these as generic native readers.

## Musical content by owner

Source-level capability, **not a round-trip guarantee**. M = produces, consumes and modifies a local representation, B = read/write representation, P = preservation path (possibly opaque), R = consumes, W = produces, ~ = partial, derived, scope-dependent or quantized, ? = insufficient evidence. A local edit may regenerate information. P does not imply playback. I is excluded from composition transfer. It locally edits root, interval, inversion, guitar and keyboard choices and auditions pitches only.

Content | A | C | F | E | T | N | S
---|---|---|---|---|---|---|---
Symbols and harmonic identity | M | M~ | M | P~ | M~ | M~ | B
Resolved pitches and octave | M | M | M | P~ | M~ | M | B
Bass, inversion, voicing locks | M | M~ | M | P~ | M~ | B~ | B~
Start and duration | M | M | M~ | M | M~ | M~ | B
PPQ conversion to 960 | B | B | B | B | B~ | B~ | B
Tempo map | B | P~ | R~ | P~ | B~ | M | B
Meter map | B | P~ | B~ | B~ | B~ | M~ | B
Key signature map | B | P~ | B~ | P~ | B~ | M~ | B
Tracks and channels | M | B~ | B~ | M~ | M | M | B
Instrument label or program | B~ | B~ | B~ | B~ | M~ | M | M~
Drum mapping | M | P~ | ? | M | M | M | M~
Strings, frets, tuning and capo | M | P~ | M~ | P~ | M | M~ | P~
Articulations and dynamics | B~ | ? | W~ | M~ | M~ | M~ | P~
Velocity | B | B | B | M | M | M | B
Pitch bend | R~ | P~ | P~ | P~ | ? | M | B~
CC64 sustain and other CC | R~ | P~ | P~ | P~ | ? | M | B~
Pressure and expressive automation | P~ | P~ | P~ | P~ | ? | M | B~
Sections and arrangement | M | M | M | M | M~ | M | B~
Custom DSP and sample graph | — | — | — | — | — | — | M native
App metadata and extensions | B~ | B~ | B~ | B~ | B~ | B~ | B~

For C/F/E, P~ on controllers refers only to copying compatible automation containers (C:4337, F:10742, E:6298), not interpreting individual controllers. S modifies routing and instruments in its patch. N's native score and effects exceed its exchange projection. See [field risks](INTEROPERABILITY_AUDIT.md).

## Executed MSE evidence

Origin | A | C | F | E | T | N | S
---|---|---|---|---|---|---|---
C reference | parsed | fixture | valid | valid | valid, warning | valid | parsed and re-exported
A example | fixture | untested | valid, tempo limitation | valid | valid, warning | valid | parsed

Other direct MSE directions are untested. Valid means only that the named validator accepted that fixture. Separately, S exported both fixtures to type 0 and 1 MIDI at 480 PPQ. C decoded the expected note counts and A recovered the original timing, pitch, velocity and channel tuples. No cell certifies interactive editing, audible output or return transfer. [Probe details](TESTING_STRATEGY.md).

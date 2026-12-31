# Shared composition document · proposed

Notation and Tablature will read one composition revision. Keep sounding, written, performed and physical representations distinguishable. Canonical fields are owned by the composition service. Both editors submit scoped edits. Neither may replace tracks absent from its view.

| Entity | Required information |
| --- | --- |
| Composition | Stable ID, schema, head, ordered track IDs, measure IDs and boundaries, tempo/meter/key changes at exact positions, pickup and repeats |
| Track | ID, name, instrument and effects references, mixer, MIDI channel and program, percussion map, transposition, staves, voices and optional string setup changes |
| Note | ID, track, staff, voice, sounding MIDI, written letter/alteration/octave and transposition basis, ties, articulations, dynamics, notation glyphs and extension references |
| Score position | Measure ID, rational offset and notated duration, tuplet, quantization policy and rest information |
| Performance | Event IDs linked to note IDs, recorded onset and release, original PPQ or timestamps, 960 PPQ projection, velocity, per-note expression and mapping to quantized notes |
| Automation | Stable IDs, tick, scope, controller and units, raw values, bends with range, sustain transitions, pressure and program changes |
| String realization | Tuning per string, capo, fret range, string, fret, technique, bend curve, lock, authored or inferred origin, basis revision and unresolved reason |

## Editing rules

1. Preserve exact recorded timing through layout and notation quantization. Applying quantization to playback is a separate transaction. Sustain changes sounding release without erasing the physical key release.
2. Validate a fret against the effective tuning, capo and technique. A deliberate fret edit recomputes sounding and written pitch together. A spelling change affects written information only. Preserve an intentional fingering unless explicitly changed. If a pitch edit conflicts with a locked position, offer a resolution or retain it as an unresolved annotation.
3. For new notation notes propose positions respecting simultaneous string use, range and hand movement. Mark proposals inferred. Report impossible voicings per ID, leave audio unchanged and allow manual repair. Keep non-string tracks in the track list with a read-only summary or suitable percussion view.
4. Retain a shared cursor with track, staff, selected IDs, measure and transport tick. Restore exact targets where possible, otherwise use the containing measure and keep hidden selections. Stop playback on handoff. Zoom, scroll and palettes remain local.

## Why adapters need loss accounting

Notation Composer 2.0.0 has recording and quantization paths around 6654–6815, PlaybackScheduler at 7415 and applyImport at 8396. Import scales tick resolution and may impose minimum durations. Tablature 3.3.0 uses TICKS_PER_QUARTER = 48 at 3106, serializes native state at 3298 and rounds imported gaps with an eight-tick minimum at 12457. Its getUnresolvedNotes at 21217 offers a useful reporting seam. One tab tick spans 20 canonical ticks. A 21-tick offset must survive a display rounded to one tab tick. Preserve originals and residuals, never write a rounded view back on navigation.

Keep editor extensions keyed by stable object ID with native version and snapshots. Include unknown fields on save. Test tied notes across meter changes, transposing instruments, repeated unisons, bent strings, impossible chords, pedal releases and hidden tracks before authorizing synchronized writes.

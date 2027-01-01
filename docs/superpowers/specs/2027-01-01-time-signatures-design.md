# Time Signatures (starting with 3/4) — Design

## Intent

Harmonia is for learning music and theory, and eventually for writing expressively without the tools getting in the way. Meter is a core part of that: hearing a progression as a 3/4 waltz, then as a 4/4 or 2/4 march, teaches what a written explanation can't. The long-term goal is the full range of meters across every Harmonia app (the future Euclidean Rhythm and composition apps included). This project builds time signatures as a general idea and turns on **3/4** first, alongside the existing 4/4.

## Goals

- A piece can be in 4/4 or 3/4, chosen once for the whole piece, shared by Cube Dance, Tonnetz, Circle of Fifths (CoF) and the pattern drawer.
- 3/4 must really play, look and export as 3/4. Chord changes land on beat 1, patterns span three beats, and files carry 3/4.
- Switching back and forth is safe and reversible while nothing has been edited.
- An optional click and an optional beat counter help the user feel the measure.
- Fold in the parked fix: the CoF tab and sheet previews round rhythms to 16ths. Only the MusicXML export is exact today.

## Non-goals (this project)

- Meters other than 4/4 and 3/4 in the UI. The model must accept them; the control offers only these two.
- Meter changes partway through a piece. The data must allow them later (see Constraints), but the UI has one meter per piece.
- New editors or changes to `standalone/`.

## Anti-goals (failure even if it "works")

- 3/4 that looks right on screen but plays, clicks or exports like 4/4 underneath, for example chord changes drifting off beat 1, a bar of four beats, or a file still saying 4/4.
- Any change to how existing 4/4 work sounds, saves or exports. 4/4 output must stay identical (the parity and browser gates prove it).
- A cluttered drawer: 4/4 and 3/4 presets mixed in one list.

## Constraints

- Never modify `standalone/`, `SHA256SUMS` or the baseline tag. Editor changes go only through `scripts/runtime.mjs` patches or hosted helpers (`scripts/*.js`, `site/shell/*.js`). `site/editors/*.html` is generated.
- Plain IIFE JS, no build step, no new dependencies. PPQ 960. Every emitted tick stays even. No emojis in the UI.
- The meter is stored in the shape a mid-piece change would need. The shared exchange format already has a tick-based `timeSignatureMap` (`[{tick, numerator, denominator}]`); use it, with one entry for now. The pattern model already has `meter: [4, 4]`; make the code honor it rather than assuming 4.
- Pattern step counts, bar lengths and the Quarter, 8th and 16th grids must derive from the meter, not from a literal 4 (today `stepCount` and `resize` in `site/shell/patterns.js` hard-code 4 beats per bar).

## What exists today (from recon)

- All three editors already store a time signature in their saved state and exchange files, always 4/4, with no UI to change it.
  - Cube: `state.timeSignature`.
  - CoF: `state.timeSignature`, and its bar math already goes through `measureTicks(timeSig)`.
  - Tonnetz: the exchange-level time signature, plus a separate tablature-only `tabTimeSigSelect` (`state.tabSettings.timeSignature`).
- Chord lengths:
  - CoF sets lengths in measures (½, 1, 2), so a 1-measure chord becomes 3 beats automatically in 3/4.
  - Cube and Tonnetz set lengths in beats (default 2). This is where 3/4 could quietly stay 4/4-shaped.
- Tonnetz has a click (`clickEnabled`, `playMetronomeClick(accent)`) that accents the start of each chord, not beat 1 of the measure.
- Harmony sync (`site/shell/harmony-sync.js`) compares sections, chords and notes, not the meter.

## The design, as decided with the user

### Choosing the meter
- A small **4/4 / 3/4 control in the pattern drawer's header bar**, next to the 8th / 16th / Quarter choice.
- It applies to the whole piece in all three editors.
- Other meters join this same control later.
- The editors' native time signatures, the Tonnetz tablature Time menu and harmony sync all follow it, so no two places can disagree. *(Builder's call on exactly how the Tonnetz menu is tied in: driven by the control, or hidden in hosted mode.)*

### Switching a piece's meter: patterns
- **4/4 to 3/4 cuts each pattern to three beats per measure.** Steps keep their speed and beat 4's steps are dropped. It is not a squeeze.
- **3/4 back to 4/4 restores the original pattern** if it wasn't edited while in 3/4.
- If it was edited, the edits are kept and the last sounding stroke rings through the returned 4th beat (the new steps are holds, `-`). *(My call.)*
- A chord still on a cut 4/4 preset keeps playing and is marked as a cut version. Picking any 3/4 preset replaces it.

### Switching a piece's meter: chord lengths (Cube and Tonnetz)
- Chord changes stay lined up with measures, in whole beats:
  - Whole-measure chords stay whole measures (4 beats to 3, 8 to 6).
  - Chords that share a measure split it into whole beats (2 + 2 becomes 2 + 1).
  - A chord change that fell on a bar line stays on a bar line.
  - No 1½-beat lengths are ever produced.
- Switching back restores the original lengths if they weren't changed.
- In 3/4, Cube's and Tonnetz's length choices offer **1, 2, 3 and 6 beats**.
- CoF needs no conversion beyond its existing measure-based lengths.
- *(Builder's call: the exact rounding rule for lengths that don't fall on beat or bar lines, such as 3 beats in 4/4, provided the rules above hold.)*

### Presets
- The drawer lists **only presets written for the piece's meter**.
- New 3/4 presets (8th-note grid unless noted):
  - **Waltz:** bass note, chord, chord (oom-pah-pah), on quarters.
  - **Quarter strums:** down, down, down.
  - **Folk strum:** down, down-up, down-up.
  - **Broken chord:** low, middle, high, middle, high, middle.
  - **Jazz waltz:** bass note on 1, chord on the "and" of 2.
  - **Accented 1:** strong strum on 1, lighter on 2 and 3.
  - **Rising arpeggio:** low to high across the chord, six 8ths.
  - **Up and back:** low, middle, high, top, high, middle.
  - **Waltz arpeggio:** bass on 1, upper notes rolling through beats 2 and 3.
- *(Builder's call: the exact step and accent strings, in the existing preset vocabulary `D U B H 1-4 T N X - .`.)*

### Hearing and seeing the beat
- An optional **click** during playback, with beat 1 of each measure louder.
- An optional **beat counter** in the drawer that lights up 1-2-3 (or 1-2-3-4) as the piece plays.
- Each has its own on/off toggle, off by default. *(Default is my call.)*
- The click works the same in all three editors. It should reuse or replace Tonnetz's existing click so there is one click, not two.

### Files and export
- Saved projects, the exchange format, MIDI export (the time-signature meta event) and MusicXML all record the piece's meter.
- Opening an old file with no meter means 4/4.

### Folded-in fix: CoF previews
- The CoF tab and sheet previews currently snap note times to a 16th grid (`hostedXmlEvents`, `Math.round(e.startTick/240)`), and the native preview has only 16th durations (no triplets).
- They must draw 3/4 measures correctly and show triplet and swung patterns at their real timing, matching the exact MusicXML export (`hostXmlMeasure`).
- *(Builder's call on approach. This may mean a hosted preview path rather than the native one.)*

## Calls settled after the builder review (mine; the user can overrule)

1. **"Unedited" is per chord.**
   - Each chord keeps a snapshot of its 4/4 pattern and length, saved in the project so it survives a reload. Old files without one have nothing to restore, which is fine.
   - Editing a chord's pattern or length while in 3/4 drops that chord's snapshot only.
   - 3/4 to 4/4 to 3/4 re-cuts from the restored 4/4, so it gives the same result as the first cut.
2. **The file you open sets the meter.** Opening a 3/4 file switches the drawer control and all three editors to 3/4. If synced editors disagree (only possible with old or imported files), the editor whose content is being sent wins, the same as its chords.
3. **Measure count is preserved, not total beats.** Chords that share a measure split its 3 beats in whole beats, each chord at least 1 beat, roughly in proportion and in order.
   - Chord changes that were on no bar line land on the nearest whole beat inside their measure.
   - If a measure holds more chords than 3 beats allow (e.g. four 1-beat chords), that measure becomes two 3/4 measures rather than splitting a beat, and later bar lines move by one measure.
4. **The cut marker.**
   - A cut pattern keeps its preset id plus a `cut` flag, and its chip reads "<Preset name> (cut)".
   - Any edit clears the flag and makes it Custom, as edits do today.
   - The 3/4 preset list doesn't list it, but the chord keeps showing its chip.
5. **The click and counter follow each editor's real playback position.** There is one click implementation for all three editors. In hosted mode Tonnetz's own click is replaced or driven by it, never both. How it hooks each transport is the builder's call.
6. **The CoF preview fix ships as the last phase of this project,** after 3/4 works everywhere. It covers both the tab and sheet previews.
7. **Every grid honors the meter:** Quarter (3 steps per 3/4 measure), 8th (6), 16th (12) and the triplet grid (9), with swing working as today.

## Left to the builder

Where the piece-level meter lives in the shell's state, and how it travels to each editor. The module and function breakdown. Exact UI styling of the control, toggles and counter (match the compact drawer). Test design, provided the existing gates stay green and new tests cover: a 3/4 render, the cut and restore in both directions, chord-length conversion and restore, meter agreement across all three editors after a sync, exports carrying 3/4, and 4/4 output unchanged.

## Later (not this project)

Per-section meter changes; 2/4, 6/8, 5/4 and beyond. 6/8 needs a beat unit other than the quarter note, which the model should not rule out.

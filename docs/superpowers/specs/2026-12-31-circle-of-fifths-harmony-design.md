# Circle of Fifths joins Harmony: design

Date: 2026-12-31. Branch: `feature/circle-of-fifths-harmony`.

## Intent

Harmony is a three-editor workflow:

- Tonnetz and Cube Dance are for discovery. They find chords that relate to each other in interesting ways.
- Circle of Fifths is for refinement, and some discovery too. The user picks the exact chord they will play there. They find the voice leading, and they strip a big cowboy chord down to the fingers and strings they actually want, using the fretboard and keyboard.

The user did most of their editing in Circle of Fifths. Hosting it completes the Harmony leg of the suite.

## Goals

1. Circle of Fifths opens as a third hosted editor in the workspace, next to Cube Dance and Tonnetz, with its native controls kept. It follows the same native-first pattern as the other two, described in `docs/NATIVE_SYNC.md`.
2. One shared progression: an edit in any of the three editors appears in the other two. This includes chord changes, order, durations and sections.
3. Consistency: Circle of Fifths uses the same shared pattern drawer and `Harmonia.patterns` data as the other editors, including per-chord patterns, Lock and Apply All. Its own strum and rhythm presets (`rhythmPresetId` and `rhythm` per slot, Apply Preset, custom rhythms) are hidden when it is hosted, and the drawer replaces them.
4. A fingered chord is hand-tuned and is never rewritten automatically.
   - Fingering a chord in Circle of Fifths, through its fretboard, keyboard or voicing controls (`slot.customVoicing`, `frets`, `midis`), produces an exact voicing that travels with the chord.
   - Tonnetz and Cube Dance play that voicing exactly, with the same MIDI notes. They show it in their normal views, mark the chord with a plain text tag "Fingered" (no emoji), and cannot reshape it.
   - Patterns, whether strum or arpeggio, play over the fingered notes themselves, not a generic voicing.
5. Sound parity: the same chord, fingering and pattern produce identical notes in all three editors and in every export, including MIDI, MusicXML and the workspace export. This must hold in GarageBand and MuseScore 4.

## Rules for changing a fingered chord

- **Deliberate change to a different chord:** a Tonnetz transform, a Cube move, a Circle of Fifths reharmonize, or picking a new chord. The new chord gets the normal voicing of the editor that made it, and the fingering is dropped. It stays that way until the user fingers it again in Circle of Fifths.
- **Undo:** undo in any editor restores the previous chord together with its fingering.
- **Transpose:** the fingering moves with it, keeping the same shape higher or lower on the neck. If the shape would fall below the nut, it moves 12 frets higher than that impossible position instead. It stays on the same strings and sounds one octave above a literal shift. *Builder's call, recorded as the designer's call: open strings move as fretted notes, the way a capo would.* The user re-fingers in Circle of Fifths if the result means too much hand movement. Today, standalone transpose re-maps custom voicings through `mapMidisToFretsGlobal`, which can change the shape. When hosted, it must keep the shape instead.
- **Automatic processes never touch a fingered chord.** This covers sync import, pattern changes, Apply All, slash voicing and voice-leading passes. It extends the existing as-played protection.

## Circle of Fifths keeps

Everything else stays native: the circle itself, relative and parallel keys, the modal tools (compare modes, adapt to mode), reharmonization, analysis, Roman numerals and hints. Seeing possibilities several ways is intended. Its fretboard and keyboard chord editing stay unique to Circle of Fifths and are not added to the other editors.

## Also in this project

- Raise the shared pattern drawer overlay so it stops above the editors' transport and play-button rows. Today, when open, it covers Cube's play row and some Tonnetz controls.

## Non-goals

- Fingering editors in Tonnetz or Cube Dance.
- 3/4 and other meters. That is the next project and is still 4/4 only here.
- Sending to Notation and Tablature, or the other suite apps.
- Changing the standalone files. `standalone/`, `SHA256SUMS` and the baseline tag stay immutable. All changes go through `scripts/runtime.mjs` patches and hosted helper scripts, as with the other editors.

## Anti-goals (failure even if it "works")

- A chord sounding different in one editor or export than in another.
- A fingering silently lost or reshaped by anything the user did not do on purpose.
- Emojis in the UI.
- Circle of Fifths losing the controls that make it the refinement tool.

## Constraints

- Plain browser JavaScript in the existing IIFE style, with no build step and no new dependencies.
- PPQ 960 with even ticks. The user is conserving weekly usage, so reports stay short.
- After every task: commit, push and confirm the Pages deploy. Use the existing gates: the jsdom suite, the Chromium probes, parity and checksums.

## Designer's calls (settled from the builder check; the user can overrule)

1. **Fingered and as-played are different things.**
   - *Fingered* means a chosen voicing. It gets a new `fingered` flag on the chord, carrying exact `midis`, plus `frets` when set on the fretboard. A fingered chord takes patterns.
   - *As-played* stays what it is today: an imported literal performance, not patternable.
   - Apply All, Lock and automatic passes treat fingered voicings as untouchable notes, while still allowing a pattern to be applied to them.
2. **The fingered notes are the pattern's voicing.**
   - A pattern decides timing, order and which notes sound on each hit: strum direction, arpeggio order, subsets.
   - It never adds octaves or moves the register of a fingered chord.
   - The rendered notes are then identical everywhere, because all editors render through `Harmonia.patterns.renderChord` with the fingered `midis` as the full union.
3. **Same chord or different chord.**
   - The chord is the same when the pitch-class set and the bass are unchanged. Enharmonic respelling or a new symbol for the same notes keeps the fingering.
   - Any other change is a different chord. Sync import and re-render never change chords, so they never drop a fingering.
4. **Stripped voicings keep their chord symbol.** A C chord reduced to two strings is still labeled C. Tonnetz and Cube show and analyze the symbol, not the reduced note set, and play the fingered notes.
5. **Transpose details.**
   - The shape moves as a whole. If any note would fall below the nut, the whole shape moves +12 frets.
   - If that pushes the shape past fret 15, transpose the fingered `midis` by the plain interval instead, re-mapped to the fretboard.
   - Keyboard-only fingerings, which have `midis` but no `frets`, shift by the interval in semitones.
6. **Sections.** Circle of Fifths' section labels map onto the shared sections and round-trip. The shared model is not capped at Circle of Fifths' four sections. Sections beyond its limit stay in the shared progression and are kept untouched when Circle of Fifths writes back.
7. **Key travels with the progression.** Circle of Fifths' view controls, such as relative, parallel and modal comparison, stay local to that editor.
8. **Native slot rhythms.** When hosted, they are hidden and round-tripped untouched, not converted. The drawer's pattern is what sounds. Chord durations still come from the shared progression, in whole beats of 4/4.
9. **Exports carry notes only.** No MusicXML fingering or technical elements. Parity is checked by the probes, plus the user's manual GarageBand and MuseScore 4 check, which is still pending.
10. **Drawer offset is measured at runtime.** It uses the active editor's transport row, so the drawer stops above it in all three editors and at narrow widths.

## Left to the builder

- The exact fingering representation in the shared progression revision. It must round-trip `frets` and exact `midis`, and carry a flag marking the chord as fingered.
- How each editor's importer holds an exact voicing. Tonnetz and Cube already carry as-played notes; reuse that path.
- Where the "Fingered" tag renders in each editor's progression list.
- Mapping Circle of Fifths' section model (Chorus, Bridge, Outro) onto the shared sections.
- Test design, which must include a cross-editor deep-equal of the notes for a fingered, patterned progression, extending `tests/patterns-browser.mjs`.

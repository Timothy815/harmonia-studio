# Unified Patterns: Design

Status: draft for approval · 2026-12-31 · Branch `feature/phase-3e-harmonic-editing`

## Intent

Cube Dance and Tonnetz each have a small, different set of rhythm options. Cube has `#selArp` with Block, Arp Up and Arp Down. Tonnetz has `#grooveSelect` with Block, Ballad, Arp, Waltz, Syncopated and Drive 8ths. Circle of Fifths has far more: 28 presets that can be customized, strum direction, picking single strings, 8th or 16th notes, a length in bars, and named custom presets. The user wants every editor to offer at least that much, and to offer the same thing everywhere.

The user's words:

> "Both should have the same number of options as should circle of 5ths later. I would like more options than less."

Why it matters: the user often switches patterns from chord to chord: "This gives a much more meaningful expressive possibilities." A pattern is therefore part of the chord, and it must survive every move between editors and every export.

## Goals

1. **Patterns are per chord.** Each chord carries its own pattern, and the pattern travels with the chord when you switch editors (theirs). Applying one pattern to every chord is a convenience on top of that. It is not the model.
2. **One pattern system for the whole workspace.** It lives in a Harmonia strip under every editor, so it looks and behaves the same in Cube Dance, Tonnetz and later Circle of Fifths (theirs, option C).
3. **At least Circle of Fifths' options, plus six improvements** (theirs, "All of them, especially accents and custom presets traveling"):
   1. Separate Hold (let the previous notes ring) from Rest (silence).
   2. An accent for each step: soft, normal or accent.
   3. Triplet subdivision. Patterns in 3/4 are the next project (theirs): neither editor has a song meter today, so this project stays in 4/4, with the pattern model able to hold a meter later.
   4. Top and Next ↑ steps, for chords with more than four notes.
   5. Patterns longer than one bar.
   6. Custom presets that are named, stored in the workspace and saved in the shared project file, so they travel with it.
4. **Apply All with locks** (theirs). Each chord card has a lock toggle. Apply All changes only unlocked chords.
5. **The same notes everywhere.** A pattern sounds the same in each editor and in every export, and the exported file plays correctly in GarageBand and MuseScore 4 (theirs, stated as the wince test).

## Anti-goals (what would make this a failure even if it works)

- A pattern built in one editor sounds different in another (theirs).
- An exported MIDI file sounds different in GarageBand or MuseScore 4 from what Harmonia plays (theirs). Rhythm, accents, swing and note lengths must all come through in the file.
- Hand-tuned chords get overwritten without you choosing it (theirs).
- Emojis in the UI (theirs: "not a big fan of emojis"). Use text labels or small drawn icons that match the editors' style.
- Fewer options than Circle of Fifths has today.

## Non-goals (this project)

- Changing `standalone/` files, `SHA256SUMS` or the baseline tag. Editor changes go only through runtime patches in `scripts/runtime.mjs`.
- Bringing Circle of Fifths into the workspace. That is a later project. This design must be ready for it (see Circle of Fifths readiness).
- Drum and groove tracks, and Circle of Fifths' click and brush groove. Only chord-instrument patterns are in scope.
- Changing the editors' instruments or sample banks, or sharing one instrument across editors.
- Song meters other than 4/4 (next project).

## What the user sees

**The pattern strip.** It is a collapsible bar under whichever editor is open. It belongs to the workspace, not to an editor, and stays in place when you switch editors. It has two parts:

1. **Chord cards.** One card per chord in the shared progression, in song order. Each card shows the chord symbol, its pattern name and a lock toggle (a text label or drawn padlock, never an emoji). Clicking a card selects that chord for editing. Selection should follow the editor's own selected chord where possible (builder's choice of mechanism).
2. **The editor for the selected chord.** It matches the approved mockup, `pattern-placement.html` in the brainstorm session:
   - Preset picker with ◀ ▶ and a grouped dropdown.
   - **+ Save as…**, which asks for a name.
   - Subdivision: 8th / 16th / Triplet.
   - Length: ½ / 1 / 2 / 4 bars. ½, 1 and 2 match Circle of Fifths. Adding 4 is my call, for goal 3.5.
   - Copy, Paste, Apply All.
   - A paint palette: ↓ Down, ↑ Up, B Bass, H High, 1 2 3 4 (single chord notes), Top, Next ↑, × Mute, — Hold, · Rest.
   - The step grid.
   - An accent row under the grid. Clicking a cell cycles soft → normal → accent.

**Song-wide controls** in the strip: Swing (0–100, as in Circle of Fifths). Swing stays song-wide (my guess, unconfirmed but low-stakes).

**Collapsing.** Collapsing the strip only hides it. Patterns keep driving playback (my guess).

**The editors' own selectors.** In the workspace, Cube's `#selArp` and Tonnetz's `#grooveSelect` are hidden, and the strip drives playback (my call). Standalone editors keep them unchanged.

## Pattern behaviour

**Step actions.** These carry Circle of Fifths' `RHYTHM_ACTIONS` meanings, with the additions above:

| Paint | Meaning |
|---|---|
| ↓ D / ↑ U | Strum all chord notes, low→high / high→low, with a small strum spread |
| B | Bass (lowest chord note) |
| H | High strings (upper notes of the chord) |
| 1–4 | The nth chord note from the bottom |
| Top | The highest chord note |
| Next ↑ | The next chord note above the last single note played, wrapping to the bottom. Lets an arpeggio walk through chords of five or more notes |
| × Mute | Muted chuck: a short, quiet percussive hit |
| — Hold | The previous sounding notes keep ringing through this step |
| · Rest | Silence. Notes that were sounding end at this step |

If a step names a note the chord lacks (4 on a triad), use the nearest note that exists (builder's choice of rule; it must be the same everywhere because it lives in the shared renderer).

**Accents.** Soft, normal and accent map to fixed MIDI velocities. The exact values are the builder's choice; a starting point is about 60, 90 and 115. They are written into the note velocities so they survive export.

**Meter.** This project is 4/4 only (theirs). The step count is bars × 4 × steps per beat: 8th = 2, 16th = 4, triplet = 3, so triplets at 1 bar give 12 steps. The pattern stores its meter so the 3/4 project can add it without migration.

**Length versus chord duration.** If a chord is longer than its pattern, the pattern repeats. If it is shorter, the pattern is cut at the chord's end. Circle of Fifths' `expandRhythmSteps` is the reference for how 8 base steps stretch to a length and subdivision.

**Chord boundaries** (my call). Notes never ring past the end of their chord; a strum or Hold that would cross it is cut at the boundary. A Hold on a chord's first step acts as a Rest.

**New chords.** A new chord starts with the previous chord's pattern, unlocked. The first chord starts with Whole Bar Ring (my guess, from Circle of Fifths' inheritance rule).

## Locks and Apply All

Everything in this section was confirmed by the user ("yes that sounds good").

- The lock protects the whole pattern: steps, accents, subdivision and length.
- Painting a step or an accent on a chord locks that chord automatically. One click unlocks it.
- Choosing a preset with ◀ ▶ or the dropdown does not lock the chord.
- Paste works on a locked chord, because it is a deliberate action on that one chord.
- Apply All copies the selected chord's pattern to every unlocked chord. It then shows a short text note such as "Applied to 9 chords · 3 locked chords kept".
- Locks are saved with the chord and travel between editors and in the project file.

## Presets

- **Circle of Fifths' 28 presets**, in its five categories with the same names and steps. These are copied as data into the workspace. The standalone file stays untouched.
- **A "Harmonia classics" group** that keeps the editors' current styles available: Tonnetz's Ballad, Waltz, Syncopated and Drive 8ths, rebuilt as patterns. Block maps to Whole Bar Ring. Cube's Arp Up, Arp Down and Tonnetz's Arp map to arpeggio presets (my call). They should sound close to today's versions, but they don't have to match note for note.
- **Custom presets.** Created with + Save as… and a name. They are kept in one workspace preset library, shared by all editors, and saved in the shared project file so they travel with it (theirs). Renaming and deleting them is in scope (my call). A chord keeps its own copy of the steps, so deleting a preset never changes a chord.

## How sameness is guaranteed (the core architecture, my call)

The anti-goals require one source of truth for the notes, so:

1. **Harmonia renders each chord's pattern into notes.** One shared renderer in `site/shell/` turns chords (with their `resolvedMidiNotes`, start, duration and pattern) plus song swing and tempo into a list of MSE note events. Each event has `startTick`, `durationTicks`, `midi`, `velocity` and `chordId`. Both editors already use 960 PPQ. Swing, strum spread and accents are baked into the ticks and velocities.
2. **Each editor plays those rendered notes** through its own existing imported-performance playback path (Cube `performanceEvents`, Tonnetz imported `noteEvents`). Each editor uses its own instrument, so timbre can differ between editors (see the open question), but the notes cannot.
3. **Every export uses the same rendered notes.** That covers MIDI from Cube, MIDI and MusicXML from Tonnetz, and the workspace export. The same project therefore produces identical note lists (start, duration, pitch, velocity) from every exporter, which is what GarageBand and MuseScore will import.
4. **Sync carries patterns, not notes.** The pattern goes on each chord in the shared document, under a Harmonia-owned extension that MSE already preserves. Today `harmonySync.progression()` strips rendered notes, and that stays. After every load, Harmonia re-renders, so all editors get the same result.
5. **The sync digest includes pattern data** (my call). Today `digest()` in `harmony-sync.js` ignores extensions, so an edit that only changes a pattern or lock would publish no revision. Patterns, locks and the custom preset library must count as changes.
6. **Existing material is never silently re-rendered** (my call, from the anti-goal). A chord that arrives with its own linked notes (imported MIDI, Tonnetz hand edits) gets an "As played" state: it is locked, keeps its notes and shows "As played" on its card. Choosing a preset replaces them, as an explicit act.
7. **Migration of chords with no pattern** (my call). They get the preset matching the editor style they were saved with (Ballad → Ballad, Block → Whole Bar Ring, Arp Up → its arpeggio preset), so opening an old project sounds as before. With no saved style, Whole Bar Ring.
8. **Which actions use the pattern** (my call). Song and section playback, export, and clicking a chord to audition it. The strip has a Play chord button that plays the selected chord's pattern once through the open editor. Painting a step does not sound it.
9. **Notes you add by hand outside the pattern are kept.** Free note events not linked to a chord keep travelling as they do today.

Which runtime patches are needed in each editor to feed and play the rendered notes is the builder's choice. Use the existing `replace`/`insert`/`guard` helpers, with exactly one anchor match per patch.

## Circle of Fifths readiness

Circle of Fifths' per-slot `rhythmPresetId`, `rhythm`, `bars` and `subdiv` must map losslessly into this pattern model, so it can join later. When Circle of Fifths joins, a separate design will decide whether its own rhythm card is hidden in the workspace.

## Constraints

- `standalone/`, `SHA256SUMS` (8 OK) and the baseline tag are immutable. Editor changes go through runtime patches only.
- Plain browser JavaScript, matching `site/shell/*.js` style. No build step and no new dependencies.
- Existing gates must stay green:
  - jsdom tests (`node --test tests/*.test.mjs`, 91 today)
  - the three browser probes
  - `node scripts/parity.mjs --check`
  - the checksums
- Push after each task and confirm the GitHub Pages deploy, as in `docs/HANDOFF.md`.

## Success criteria

1. In Cube Dance and in Tonnetz, the user can give each chord a different preset, customize it with every paint action, set accents, triplets and up to 4 bars, save a named preset, and use Apply All with locks.
2. After switching editors, each chord's pattern, lock and custom presets are unchanged. The rendered note list is identical in both editors (automated test).
3. MIDI exported from Cube and from Tonnetz for the same project contains identical notes, velocities and timing. The test compares the parsed files.
4. The user listens to an exported MIDI file in GarageBand and MuseScore 4 and it matches what Harmonia plays (the user's manual check).
5. Saving and reopening the project file restores the patterns, locks and custom presets.
6. The strip contains no emojis.

## Decided after review

- **Instrument:** each editor keeps its own instrument; matching rhythm, notes and dynamics is what counts (theirs).
- **3/4:** the next project, not this one (theirs).

## Left to the builder

- File layout in `site/shell/` and the data shape of a pattern, within the rules above.
- Velocity values, strum spread, mute length and the rule for missing chord notes.
- How the strip follows the editor's selected chord.
- Visual styling, within the editors' existing look.
- Task order and test design.

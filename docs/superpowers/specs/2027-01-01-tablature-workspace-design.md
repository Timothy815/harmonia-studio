# Tablature in the Workspace — Design

## Intent

The user is a guitarist. They want to see a progression written out as guitar tab and keep composing on top of it, adding and layering parts. Later they want to design their own accompaniment and make jam tracks: drums, bass and chords, perhaps strings, with them playing guitar over it. That accompaniment designer is a separate, later project. This project comes first. It brings Tablature Studio into the workspace as a full editor alongside Cube Dance, Tonnetz and Circle of Fifths (CoF), live-linked to the shared progression.

## Goals

- **A workspace editor.** Tablature is a workspace editor next to Cube, Tonnetz and CoF, with its full native UI. It is "an equally effective editor": a piece can be started from scratch in Tablature.
- **The progression arrives as tab.** A progression from the harmony editors shows up in Tablature as tab with guitar fingerings. Per-chord patterns from the pattern drawer (strums, arpeggios, triplets, two-bar patterns, swing, locks) arrive laid out as they were designed.
- **Linked both ways.** This uses the same switch-based sync as the harmony trio (see `docs/NATIVE_SYNC.md`):
  - Change a chord in Tonnetz and the tab updates.
  - Change a chord or its fingering in Tablature and the harmony editors update.
  - Chords written from scratch in Tablature show up as a progression in the harmony editors.
- **Only the chord part is linked.** Lead lines, bass and drum tracks belong to Tablature. They are saved with the project and survive switching editors.
- **Later:** a piece started in Notation can be imported into Tablature. This needs Notation in the workspace, which is a separate project. This design must not block it.

## Non-goals (this project)

- The accompaniment designer (chords in, bass, comping and strings out, in a style).
- Notation in the workspace.
- Euclidean Rhythm, Signal Forge and Circle of Intervals.
- Making Tablature sound like the harmony editors' instruments.
- Changing `standalone/`.

## Anti-goals (the user's words: "would make me wince")

- **It sounds different.** The import sounds different from the design tools.
- **A fingering changes.** A fingering specified in CoF is modified in the transfer.
- **The timing is off.**
- **Something is cut out.** Nothing may be dropped silently, whether a note, a chord, a pattern step or a lead note.

## Definitions, as agreed

- **"Sounds the same"** means the same notes, voicings, rhythm and tempo, played on Tablature's own guitar sound. It does not mean copying the harmony editor's instrument. *(My call; the user did not object.)*
- **The test.** For the chord part, Tablature's MIDI export must carry the same `[start, duration, pitch, velocity]` rows as Cube, Tonnetz and CoF, compared as sorted rows the way `tests/patterns-browser.mjs` already does for the trio. Any difference is a failure unless it is a flagged, reported exception.

## Constraints

- **Preserve the baselines.** Never modify `standalone/`, `SHA256SUMS` (must stay 8 OK) or the baseline tag.
  - Tablature gets a generated `site/editors/tab.html` through `scripts/runtime.mjs`, the same way as the other three.
  - Patches are anchor-verified and there is a hosted helper `scripts/tab.js`.
  - Shell code lives in `site/shell/*.js`.
- **No new tooling.**
  - Plain IIFE JavaScript, no build step, no new dependencies.
  - Shared timing is PPQ 960.
  - No emojis in the UI.
- **Known overlaps.** `docs/APPLICATION_INVENTORY.md` lists Tablature's CSS and DOM IDs (`capoSelect`, `diagnosticsModal`) as overlapping with CoF. Each editor runs in its own iframe, so this should not matter. The builder confirms it.
- **Storage keys.** Rename Tablature's local-storage keys to `harmonia.tab.*`, as was done for CoF, so the hosted copy does not collide with the standalone app.
- **Gates.** All existing gates stay green:
  - unit tests
  - `scripts/parity.mjs`
  - `SHA256SUMS`
  - the five browser tests
- **Parity.** Tablature's features join `tests/parity/features.json`.
- **This supersedes `docs/NATIVE_SYNC.md` for Tablature.** That doc says Compose-workspace apps only get an explicit Send, with no live sync. Tablature now joins the live-linked set. Update that doc.
- **This must fit the meter work (the time-signatures design, 2027-01-01).**
  - The piece's meter (4/4, 3/4) and tempo are linked. 3/4 in Cube is 3/4 in Tablature.
  - Tablature's own Time menu follows the shared meter, or is hidden in hosted mode. *(Builder's call, as with Tonnetz.)*

## What exists today (from recon)

- **The app.** `standalone/tablature_studio_v3_3_0_...html` has 22,221 lines.
- **Features.**
  - Tracks: multitrack guitar, bass and percussion, with per-track mute, solo and volume, using MusyngKite and Salamander samples.
  - Drums: drum grooves and Euclidean patterns.
  - Bass: auto-bass (`generateAutoBassTrack`).
  - Playing: strum direction, humanize, swing at the master, track and layer levels, and an A–B loop.
  - Import and export: `.mse.json` in both directions, in Profile A (editable chords) or Profile B (performance with string, fret, tuning and capo), plus Import Circle of Fifths, MIDI, MusicXML and PDF.
- **The internal grid is 48 ticks per quarter.** Durations are w, h, q, e and s (whole down to sixteenth), each of which can be dotted or a triplet. There are no 32nds and no arbitrary offsets. Exchange happens at 960 PPQ.
- **The key timing risk.** The shared pattern renderer (`site/shell/patterns.js`, `renderChord`) produces onsets the 48-tick grid cannot write:
  - strum spreads, where note offsets fall within a stroke
  - swing delays, which are arbitrary even tick values
  - notes held across step boundaries

  Tablature has its own swing and strum playback, but nobody has checked that they produce the same ticks. **Writing patterns as ordinary tab beats and letting Tablature's playback interpret them will probably break "timing exact".** The builder must choose a mechanism that keeps the chord part's exact 960-PPQ events, and prove it with the MIDI test above. Example mechanisms:
  - the chord part plays from the rendered events, and the tab is their written picture
  - a patched scheduler path for linked chords

  Any event that cannot be shown exactly on the tab still sounds exactly. It gets a visible marker, for example "strum spread not shown".
- **Fingering engine.** Tablature has a fingering engine (`GuitarFingeringEngine`), chord recognition and capo 0–7 (`state.capo`). Its frets are relative to the capo.
- **Fingering records.** CoF fingerings travel as `extensions.harmonia.fingered = {v:1, midis, frets, key}`. `frets` are absolute and capo-free, low E to high E. See `site/shell/fingering.js`.

## The design, as decided with the user

### The chord part and the rest

- **Tablature's own parts.** Tablature's project has a chord part linked to the shared progression. It also has any number of Tablature-owned parts: lead, bass, drums and others.
- **How the chord part is stored.** *(Builder's call.)* A dedicated chord track is the obvious shape. It is clearly labeled and cannot be confused with a lead track.

### Fingerings

- **A CoF fingering arrives exactly.**
  - The strings and the sounding notes are the same.
  - Tablature's capo follows the project's capo. Tab frets = absolute frets − capo, so the shape on screen is the shape the user fingered.
  - The capo and tuning travel with the progression. If they cannot be matched, the chord keeps its exact sounding notes and is flagged. It is never silently re-fingered.
- **Chords with no fingering record** (from Cube or Tonnetz) are fingered by Tablature so they sound their shared `resolvedMidiNotes` exactly. *(Builder's call which engine: Tablature's own or `Harmonia.fingering.mapFrets`. It must be deterministic, so re-entering Tablature never reshuffles a fingering.)*
- **Changing a fingering in Tablature** writes a fingering record back to the shared chord, in the same format and under the same same-chord and transpose rules as CoF. CoF then shows that shape.
- **One shared capo.** *(My call.)*
  - No shared capo exists today. CoF's capo is local (`hostCapo()` in `scripts/fifths.js`).
  - The capo becomes a project setting in the Harmonia extension, linked both ways. Changing it in Tablature changes it in CoF, and the other way round.
  - Fingering records stay capo-free, so their format does not change.
- **Standard tuning only for the linked chord track.** *(My call.)*
  - Fingering records assume standard tuning (`GUITAR.strings`). That stays, with no v2 record.
  - If the user retunes the chord track (drop D, for example), each chord keeps its exact sounding notes and its frets are recomputed for that tuning. This is flagged once, and is never a silent re-finger.
  - Tablature-owned tracks can use any tuning.

### Linking both ways

- Editing a chord in any harmony editor updates that chord's tab when Tablature is entered.
- Editing a chord or its fingering in Tablature updates the harmony editors when they are entered.
- Writing chords from scratch in Tablature creates a progression the harmony editors receive, with their fingerings as records. *(Builder's call how a chord is marked in the tab: chord symbols, chord stamps, or chord recognition the user confirms. The user must be able to see which tab notes make up a chord.)*

### Lead lines when the chords change

This was the user's decision: lead lines slide along with the chords they were written over. The details are my extensions, which the user accepted:

- **A chord gets longer or shorter.** Everything after it shifts by the same amount: lead, bass and drums. Notes written over the changed chord keep their offset from its start. If the chord gets shorter than the notes written over it, the extra notes are kept and flagged, never cut.
- **A chord is deleted.** Its chord part goes. Lead notes written over it are kept and flagged for the user to deal with.
- **A chord is inserted.** It opens space, and everything after it shifts later.
- **A chord is moved.** The notes written over it move with it.
- **A lead note that now clashes** with a changed chord stays where it is. Clashes are the user's business.
- **Drum tracks.** Drums follow the same shifting. *(My call.)* A groove that repeats per bar may need re-tiling rather than stretching. That is the builder's call, but nothing is dropped.
- **Alignment.** Which chord a Tablature-owned note "belongs to" is decided by where it starts. *(My call.)*
- **Stable chord identity.** *(My call.)*
  - Telling a move from a change, or a change from a delete plus an insert, needs each chord to have an id that survives every editor's import and export. Today ids are rebuilt, and pattern mapping matches by nearest `startTick`.
  - Stable ids travel in the Harmonia extension. Cube, Tonnetz and CoF preserve them through their adapters.
  - A chord edited in place keeps its id, so it counts as a change and its notes stay. A reorder keeps ids, so it counts as a move and the notes travel.
  - Where an editor can't preserve an id, matching falls back to position and chord. An uncertain match counts as a change plus flags, never a silent move or drop.

### Patterns

This was the user's decision, and it fits how they'd work:

- **An edit in the tab is local by default.** Editing a pattern's notes in Tablature changes only that spot. Examples: adding a hammer-on, moving a note to another string, changing the picking of one bar. A spot edited by hand gets a subtle marker showing it differs from its pattern.
- **An explicit "Send to pattern" action** pushes a local edit back to that chord's pattern in the drawer. Only what the pattern model can express goes back: rhythm, chord tones and strum direction. Guitar techniques stay in the tab, and the action says which ones it kept there.
- **What the harmony editors play: exactly what was written.** This was the user's decision.
  - A hand-edited spot publishes as exact as-played notes. The chord shows as "as played" and locked in the pattern drawer, so Apply All skips it. Cube, Tonnetz and CoF play the edited bar note for note.
  - "Send to pattern" turns it back into a pattern chord.
  - Chords written from scratch in Tablature publish the same way, with their exact written rhythm.
  - The four-way MIDI test therefore covers hand edits and from-scratch chords too, with no allowed difference.
- **When the chord under a hand-edited spot changes** in a harmony editor, the spot keeps its rhythm and techniques and takes the new chord's notes where it can. Where it can't, it is flagged, not dropped. *(My call.)*

### Tablature's playback controls on the chord track

*(My call.)*

- On the linked chord track, Tablature's own swing (master, track and layer), humanize and strum controls are locked, with a note: "Set in the pattern drawer."
- The chord part's feel comes only from the shared pattern and swing, so the four-way MIDI test stays exact.
- Tablature-owned tracks keep all these controls.

### Nothing cut out

Anything Tablature can't lay out cleanly stays in the project and shows a clear marker saying what couldn't be shown. Candidate cases to check while building:

- sustained drones
- half-bar chords that cross tab-beat boundaries
- voicings with more than six notes or outside the guitar's range
- strum spreads and swing offsets

Nothing is dropped quietly.

### Saving

- The workspace project saves and restores Tablature's full native state (all tracks), alongside the shared progression.
- A reopened project plays exactly as before, and the tab looks exactly as before.

## Left to the builder

- **The chord-part mechanism.** How the chord part keeps exact 960-PPQ timing inside a 48-tick tab, as above. This is the hardest part. Prototype it first and prove it with the MIDI comparison before building the rest.
- **The adapter.** Its shape (`scripts/tab.js`, runtime anchors), and how Tablature's export and import are exposed to `site/shell/harmony-sync.js`: through `.mse.json` Profile B, or directly.
- **Workspace placement.** Tablature is listed with the live-linked editors. It moves from the Compose group to the Harmony group, or the grouping is renamed. *(Builder's call; the user wants it "alongside" the harmony editors.)*
- **The shared transport, loop, click and pattern drawer.** The drawer should work with Tablature active, since patterns are part of the linked chord part. The builder decides how much of the shared transport, loop and click Tablature uses this round, and says so.
- **Marker design.** Markers for flags and hand-edited spots must be plain text or simple SVG, no emojis.
- **Tests.** The test additions, which must include:
  - the trio's six-chord project, with fingered chords 2 and 4, patterns, swing, a lock and Apply All, compared MIDI-equal across Cube, Tonnetz, CoF and Tablature on the chord part
  - a CoF fingering compared fret-for-fret in the tab, with a capo
  - a lead line that slides correctly when a chord lengthens, shortens, is deleted and is inserted
  - a from-scratch Tablature progression that arrives in Tonnetz and plays MIDI-equal there
  - a hand-edited bar that plays note for note in Cube, locked as played, and returns to its pattern after "Send to pattern"
  - a save and reopen round trip with drums, bass and lead tracks intact

# Native-first harmony sync

Decision of 2026-12-31. Supersedes the Phase 3E shell-owned editing model for day-to-day use.

## Problem

Phase 3E made the shell the only writer. In shared mode `scripts/harmonic-controls.js` marks every editor control inert except a short allow-list, intercepts those buttons and replays a small set of shell commands. Every native feature must be rebuilt in the shell before it works. Features the standalone files already test go missing, and nobody can tell which.

## Rule

The standalone files define behavior. A hosted editor runs with its full native UI, its own undo history and its own selection. The shell never edits music. It only moves the progression between editors when the user switches.

## Harmony workspace (Cube Dance, Tonnetz, Circle of Fifths, Tablature)

One shared progression per project, edited in any of the four editors. The shell keeps a **head**:

```text
head = { revision, origin, mse, digest, natives: { <app>: { revision, snapshot } } }
```

1. **Leaving an editor.** The shell calls the editor's own exporter (`export` → MSE performance) and `snapshot` (native payload). It then drops notes rendered from chords, so each editor plays the progression through its own groove, arpeggio and instrument. Independent notes stay. It computes `digest` from the musical content only. If the digest differs from the head, it publishes `revision+1`, sets `origin` to that app and stores the native snapshot against that revision. Otherwise nothing changes.
2. **Entering an editor.** If the editor last saw the current revision, it is shown as it was left. If not, the shell loads it through the editor's own importer. When `natives[app].revision === head.revision`, it loads that native snapshot (lossless return). Otherwise it loads `head.mse`.
3. **Nothing is lost.** Live frames stay alive. Each import is recorded in the session recovery store with the head. Undo inside an editor stays native. Undo never crosses editors. Switching back after an unintended overwrite is handled by File → Shared progressions → previous revisions, which keeps the last 20 heads.
4. **Digest.** Built from sections (name, order, span), chords (start, duration, symbol, resolved MIDI) and note events (midi, start, duration, velocity, track, channel). IDs, titles, timestamps and editor extensions are excluded, so re-exporting unchanged music never creates a revision.

## Compose and Rhythm workspaces

Tablature is not part of this: it joins the Harmony workspace live (below). Cross-workspace transfer for the other apps stays an explicit **Send** that creates a new track or document in the destination through that app's own import, as in the [roadmap](INTEGRATION_ROADMAP.md). No live sync.

## Tablature

Tablature is a fourth live-linked editor (`scripts/tab.js`). Only its chord track (`harmonia-chords`) is shared.

- **Chord part only.** The chord track carries the shared chords. Lead, bass and drum tracks belong to Tablature and live only in its native snapshot. They slide with their chords when another editor changes the progression, and a note that no longer fits is kept and marked.
- **Shared capo.** The capo is shared with Circle of Fifths. A fingering arrives fret-for-fret under the current capo. A shape that lies below the capo keeps its sound, is re-fingered and is flagged.
- **Stable chord ids.** Each chord written in Tablature carries `extensions.harmonia.cid`, so an edit elsewhere keeps its hand-written notes.
- **As-played hand edits.** Editing a chord's notes by hand publishes the notes as played and marks the chord `Edited in tab`. Other editors play the written notes. **Send to pattern** returns the chord to its drawer pattern. If the chord changes, the hand notes are retargeted to it. A note that matches no note of the new chord is marked `Not in new chord`.
- **Loose notes.** Chord-track notes outside any marked chord stay Tab-only and carry the marker "Not shared with other editors".
- **Cube MIDI.** Cube's MIDI export mode "A. Block Chords" stays block chords for as-played chords, because that is the mode's stated purpose. The performance export (mode B) carries the written notes.
- **Growing the progression** past Tablature's written arrangement permanently extends the arrangement's last segment.
- **Meter and tempo.** Hosted, the shared meter and tempo always win. Tablature's time-signature and tempo controls are hidden, its own meter change is blocked, and a preset or drum-import "adopt" snaps back to the shared meter and tempo. A preset keeps its own non-empty bar lengths.
- **Feel.** On the chord track, humanize (`#humanizeBtn`) and strum (`#beatStrumSelect`) are locked, with the title "Set in the pattern drawer." Swing for chords is set in the pattern drawer.
- **Markers.** Plain-text markers above the chord track name what the tab cannot show. The list is `computeMarkers` in `scripts/tab.js`.

## Per-chord patterns

Every chord in the shared progression carries one pattern (4/4, PPQ 960, even tick values so Tonnetz's 480 PPQ export is exact). Cube Dance and Tonnetz render the same events from `Harmonia.patterns.renderChord`, so playback and MIDI export agree. Patterns own only the chord voicing. Bass is a separate option in both editors: a patterned chord gets a held bass only while that editor's pedal bass is on, and neither editor adds a root bass of its own under a pattern. A slash chord's bass is part of its voicing (Tonnetz places it below the chord and sends it in `resolvedMidiNotes`), so both editors pattern it the same way. Tonnetz's workspace Export, MusicXML and MIDI exports render patterned chords through the pattern.

How patterns travel:

- **Extension.** The workspace stores patterns in `extensions.harmonia.patterns` of the shared MSE (`v`, `swing`, `library`, and one `{startTick, pattern, locked, asPlayed}` entry per chord). Editors never see the extension; the workspace pushes `{byChord, swing}` through `setPatterns`.
- **Position mapping.** Chord ids can change when an editor rebuilds the progression, so on load each chord takes the stored entry with the nearest `startTick`, each entry used once. Chords with no entry get a fresh pattern from the chord's style.
- **As-played rule.** A chord whose notes came from a recorded or imported performance is marked `asPlayed`. It is locked, keeps its original notes, receives no pattern and is skipped by Apply All.

Circle of Fifths uses the same pattern drawer. Its chords are keyed by the same ids as its export (`hostChordIds`), so a pattern set there reaches the other editors.

## Fingered voicings (Circle of Fifths)

A chord fingered in Circle of Fifths, on the fretboard or the piano keys, travels on the shared chord as `extensions.harmonia.fingered` (`site/shell/fingering.js`):

```text
fingered = { v: 1, midis, frets, key }
```

- **Capo-free record.** `midis` are the exact sounding notes. `frets` are six absolute frets, low E to high E, as if played without a capo, or `null` for a chord fingered only on the keyboard. `key` is the chord's identity: its pitch-class set and bass (`chordKey`).
- **The sounding chord.** The shared chord is the chord that sounds under the capo. Its `resolvedMidiNotes` are the fingered midis, and every editor plays, patterns and exports exactly those notes, with no added slash or root bass. A fingered step takes its symbol and bass from the shared chord, not from its lowest fingered note, so a shape stripped to three strings is still that chord.
- **Same-chord rule.** A record survives an edit in another editor only while the chord keeps the same key. Respelling the same notes keeps the key. Changing the chord drops the record, and the chord is voiced natively again.
- **Transpose rule.** Every semitone shift or transpose moves the fingering, at any scope and in any editor. A fretted shape slides along the neck, open strings included. Below the nut it plays an octave up. Past fret 15 it is re-fingered from its moved notes, and `frets` may come back `null` while the midis stay exact. A keyboard-only record (`frets: null`) moves by plain semitones. A chord edited on the piano keys is keyboard-only unless it was already a fretboard shape.
- **Three-editor sync.** Leaving any editor publishes its records with the head, and entering an editor restores them: Circle of Fifths restores the frets, Cube Dance and Tonnetz keep the record on the step and sound its midis.

## Exports

MIDI from all three editors and the workspace Export carry the same notes. Circle of Fifths MusicXML is written at divisions 960 (PPQ 960), so patterned strums, triplets and swing keep their exact ticks, as Tonnetz writes them. Exports carry notes only: the interop MusicXML has no `<fingering>` or `<technical>` elements. Technical marks appear only on the Circle of Fifths tab staff, which the interop profile leaves out.

`tests/patterns-browser.mjs` proves sameness in two projects:

- A Cube project (saved preset, accents, triplet, two bars, one locked chord, Apply All with Campfire Strum) exports MIDI from Cube and Tonnetz, and the `[start, duration, pitch, velocity]` lists are deep-equal. Patterns, locks and the library survive an editor switch and a save and reopen of the harmony file.
- Six chords built in Cube. In Circle of Fifths, chord 2 is fingered on the fretboard and stripped to three strings, and chord 4 is fingered on the piano keys. The chords get a strum, an arpeggio, a triplet and a two-bar pattern, chord 5 is locked, and Apply All with Campfire Strum runs with swing 30. MIDI from Cube, Tonnetz and Circle of Fifths and the workspace Export are deep-equal as sorted rows, and chords 2 and 4 sound only their fingered midis. Circle of Fifths and Tonnetz MusicXML have equal pitch and duration sequences, equal to the MIDI, with no fingering marks. The harmony file reopens in a fresh page with the same notes, fingerings, patterns and locks. A transpose of +2 in Circle of Fifths moves both fingered shapes, and all three editors stay deep-equal.

Pending: the user's manual import check of these MIDI and MusicXML files in GarageBand and MuseScore 4.

## Tracking

`tests/parity/features.json` lists every user-facing feature of each standalone app with its hosted status. `node scripts/parity.mjs` prints the matrix and writes [PARITY.md](PARITY.md). A feature is `works` only when an automated check or a dated manual check backs it.

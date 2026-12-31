# Native-first harmony sync

Decision of 2026-12-31. Supersedes the Phase 3E shell-owned editing model for day-to-day use.

## Problem

Phase 3E made the shell the only writer. In shared mode `scripts/harmonic-controls.js` marks every editor control inert except a short allow-list, intercepts those buttons and replays a small set of shell commands. Every native feature must be rebuilt in the shell before it works. Features the standalone files already test go missing, and nobody can tell which.

## Rule

The standalone files define behavior. A hosted editor runs with its full native UI, its own undo history and its own selection. The shell never edits music. It only moves the progression between editors when the user switches.

## Harmony workspace (Cube Dance, Tonnetz, later Circle of Fifths)

One shared progression per project. The shell keeps a **head**:

```text
head = { revision, origin, mse, digest, natives: { <app>: { revision, snapshot } } }
```

1. **Leaving an editor.** The shell calls the editor's own exporter (`export` → MSE performance) and `snapshot` (native payload). It then drops notes rendered from chords, so each editor plays the progression through its own groove, arpeggio and instrument. Independent notes stay. It computes `digest` from the musical content only. If the digest differs from the head, it publishes `revision+1`, sets `origin` to that app and stores the native snapshot against that revision. Otherwise nothing changes.
2. **Entering an editor.** If the editor last saw the current revision, it is shown as it was left. If not, the shell loads it through the editor's own importer. When `natives[app].revision === head.revision`, it loads that native snapshot (lossless return). Otherwise it loads `head.mse`.
3. **Nothing is lost.** Live frames stay alive. Each import is recorded in the session recovery store with the head. Undo inside an editor stays native. Undo never crosses editors. Switching back after an unintended overwrite is handled by File → Shared progressions → previous revisions, which keeps the last 20 heads.
4. **Digest.** Built from sections (name, order, span), chords (start, duration, symbol, resolved MIDI) and note events (midi, start, duration, velocity, track, channel). IDs, titles, timestamps and editor extensions are excluded, so re-exporting unchanged music never creates a revision.

## Compose and Rhythm workspaces

Cross-workspace transfer stays an explicit **Send** that creates a new track or document in the destination through that app's own import, as in the [roadmap](INTEGRATION_ROADMAP.md). No live sync.

## Per-chord patterns

Every chord in the shared progression carries one pattern (4/4, PPQ 960, even tick values so Tonnetz's 480 PPQ export is exact). Cube Dance and Tonnetz render the same events from `Harmonia.patterns.renderChord`, so playback and MIDI export agree. Patterns own only the chord voicing. Bass is a separate option in both editors: a patterned chord gets a held bass only while that editor's pedal bass is on, and neither editor adds a root bass of its own under a pattern. A slash chord's bass is part of its voicing (Tonnetz places it below the chord and sends it in `resolvedMidiNotes`), so both editors pattern it the same way. Tonnetz's workspace Export, MusicXML and MIDI exports render patterned chords through the pattern.

How patterns travel:

- **Extension.** The workspace stores patterns in `extensions.harmonia.patterns` of the shared MSE (`v`, `swing`, `library`, and one `{startTick, pattern, locked, asPlayed}` entry per chord). Editors never see the extension; the workspace pushes `{byChord, swing}` through `setPatterns`.
- **Position mapping.** Chord ids can change when an editor rebuilds the progression, so on load each chord takes the stored entry with the nearest `startTick`, each entry used once. Chords with no entry get a fresh pattern from the chord's style.
- **As-played rule.** A chord whose notes came from a recorded or imported performance is marked `asPlayed`. It is locked, keeps its original notes, receives no pattern and is skipped by Apply All.

`tests/patterns-browser.mjs` proves sameness: a four-chord Cube project (saved preset, accents, triplet, two bars, one locked chord, Apply All with Campfire Strum) exports MIDI from Cube and from Tonnetz, and the `[start, duration, pitch, velocity]` lists are deep-equal. It also checks patterns, locks and the library survive an editor switch and a save and reopen of the harmony file.

Pending: the user's manual import check of these MIDI files in GarageBand and MuseScore 4.

## Tracking

`tests/parity/features.json` lists every user-facing feature of each standalone app with its hosted status. `node scripts/parity.mjs` prints the matrix and writes [PARITY.md](PARITY.md). A feature is `works` only when an automated check or a dated manual check backs it.

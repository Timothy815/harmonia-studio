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

## Tracking

`tests/parity/features.json` lists every user-facing feature of each standalone app with its hosted status. `node scripts/parity.mjs` prints the matrix and writes [PARITY.md](PARITY.md). A feature is `works` only when an automated check or a dated manual check backs it.

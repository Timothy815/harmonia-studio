# Harmonia Studio handoff

Continue from branch `feature/circle-of-fifths-harmony`. The user is conserving weekly usage. Keep changes focused and reports short. Push after each task. GitHub Pages deploys the branch for testing and outside audits.

## Current behavior

- Cube Dance, Tonnetz and Circle of Fifths keep their full native controls and share one progression. See [Native sync](NATIVE_SYNC.md).
- Leaving an editor exports its progression and publishes a revision only when the music changed. Entering the other imports it through that editor's own importer. Re-rendering a loaded progression publishes nothing.
- **File → Shared progression** lists 20 previous versions and downloads or loads a `.harmony.json` backup. The head survives a refresh in the same tab.
- Sync carries chords and voicings, not rendered notes, so Groove, Arpeggio and Instrument apply after a switch. Runtime patches fix standalone bugs: Tonnetz's instrument select threw before switching, its guitar and harp sample URLs were rejected, and an instrument chosen before the first Play never loaded. Cube's Guitar option had no sample bank and its Arp Up and Arp Down options played block chords.
- Send to Tonnetz still creates an independent, reviewed copy. Copies do not sync.
- An edit syncs on switch. A refresh straight after an edit, before switching, loses that edit. The project title no longer survives a refresh.

## Run and verify

Run `./Start\ Workspace.command` from the repository root and open http://127.0.0.1:8732/?workspace. After changes to runtime snippets or shell assets, run `node scripts/runtime.mjs && node scripts/version.mjs`.

The jsdom suite runs with `node --test tests/*.test.mjs` (set `HARMONIA_JSDOM` to a jsdom package path). With the launcher running, the Chromium probes take a Playwright package path:

```sh
node tests/harmonic-editing-browser.mjs "$PLAYWRIGHT"
node tests/workspace-browser.mjs "$PLAYWRIGHT"
node tests/navigation-browser.mjs "$PLAYWRIGHT"
node tests/patterns-browser.mjs "$PLAYWRIGHT"
node tests/loop-browser.mjs "$PLAYWRIGHT"
```

On 2026-12-31 all five probes passed in Chromium. The sync probe builds chords in Cube Dance, shifts an octave in Tonnetz, checks both directions, confirms native Play schedules audio in each editor, and checks refresh recovery. Audible Salamander playback after switching still needs the user's listening check before the playback parity entries are marked.

Unified per-chord patterns are complete: Cube Dance and Tonnetz play and export identical pattern notes (`tests/patterns-browser.mjs`; see docs/NATIVE_SYNC.md).

Circle of Fifths joined Harmony on 2026-12-31. Chords fingered on its fretboard or piano keys travel as capo-free fingered records, move with every shift and transpose, and sound exactly their fingered notes in all three editors. MIDI from each editor, the workspace Export and MusicXML from Circle of Fifths and Tonnetz carry identical notes, with no fingering marks (`tests/patterns-browser.mjs`; see [Native sync](NATIVE_SYNC.md#fingered-voicings-circle-of-fifths)). Circle of Fifths tab and sheet previews are still drawn on a 16th grid.

Pending manual check: the user imports the Cube, Tonnetz and Circle of Fifths MIDI files and the Circle of Fifths and Tonnetz MusicXML files in GarageBand and MuseScore 4 and confirms the same notes.

Untracked possible flake: `tests/workspace-browser.mjs` has exited 1 twice in batch runs: once right after regeneration, and once on 2026-12-31 when the editor iframe rect read as zeros straight after the pattern drawer collapsed (line 170). Each time the reruns passed.

## Next

Sending to Notation and Tablature, then Euclidean Rhythm, Signal Forge and Circle of Intervals. Preserve `standalone/`, `SHA256SUMS` and the baseline tag.

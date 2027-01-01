# Tablature in the Workspace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tablature Studio runs as a fourth live-linked workspace editor. It shows the shared progression as a fingered chord track that sounds exactly like Cube, Tonnetz and CoF. It writes chords, fingerings and hand edits back to them. Its own lead, bass and drum tracks slide with the chords and survive saving.

**Architecture:**
- **The build.** `scripts/runtime.mjs` builds `site/editors/tab.html` from the untouched standalone. It adds a hosted adapter, `scripts/tab.js`, which implements the bridge's `editor` contract (the same one used by `scripts/cube.js`, `scripts/tonnetz.js` and `scripts/fifths.js`).
- **How the chord part sounds (ruling).** The linked chord part plays from its rendered 960-PPQ events. The tab beats on the chord track are only their written picture.
  - The adapter keeps `chordPart`, a list of rows: `[{cid,startTick,durationTicks,midi,velocity}]`, taken from `Harmonia.patterns.renderChord`, or from the as-played notes.
  - Patches make the chord track play and export only these rows, not its tab beats. The transport path is `MasterTransport.initRun`; the MIDI path is `buildMidiFromProject`.
- **New shell helpers.** Two pure modules carry the new logic, each with node tests:
  - `site/shell/chord-ids.js` gives chords stable ids.
  - `site/shell/tab-slide.js` slides Tablature's own notes when the chords change.
- **The shared progression.** Tablature's own tracks never enter the shared progression. They live only in Tablature's native snapshot.

**Tech Stack:** plain IIFE JS, no build step. Tests use `node:test` with jsdom, plus Playwright browser scripts.

**Spec:** `docs/superpowers/specs/2027-01-01-tablature-workspace-design.md`

## Global Constraints

- **Protected files.** Never modify `standalone/`, `SHA256SUMS` (8 OK) or the baseline tag.
- **How editors change.** Editor changes go only through `scripts/runtime.mjs` patches or hosted helpers. Every `replace` or `insert` anchor must occur exactly once. `site/editors/*.html` is generated.
- **No new tooling.**
  - Plain IIFE JS, no build step, no new dependencies.
  - PPQ 960, and every emitted tick is even.
  - No emojis in the UI. Markers are plain text or simple SVG.
- **Storage.** Tablature's storage keys become `harmonia.tab.*`, and its IndexedDB name becomes `harmonia.tab.db`.
- **The tab baseline.** `standalone/tablature_studio_v3_3_0_multi_track_guitar_bass_and_percussion_workstation.html`, at version `3.3.0`.
- **The chord track is linked and labeled `Chords (linked)`.** On it:
  - the tuning is standard only
  - swing, humanize and strum are locked, with the copy `Set in the pattern drawer.`
  - tab fret = absolute fret − capo
- **Fingering records are unchanged.** They stay `extensions.harmonia.fingered={v:1,midis,frets,key}`, with absolute, capo-free frets, low E to high E.
- **The shared capo** is `extensions.harmonia.capo`, an integer from 0 to 7. If it is missing, the capo is 0.
- **Nothing is dropped silently.** Every note that can't be shown exactly, or that was orphaned, is kept and gets a marker.
- **The gates after every task:**
  1. `node scripts/runtime.mjs && node scripts/version.mjs`
  2. `HARMONIA_JSDOM=/Users/timothykoerner/Desktop/ArcadeII/node_modules/jsdom NODE_PATH=/Users/timothykoerner/Desktop/ArcadeII/node_modules node --test tests/*.test.mjs`. It passes when the output shows `ℹ fail 0`.
  3. `node scripts/parity.mjs --check`
  4. `shasum -a 256 -c SHA256SUMS | grep -c OK` prints `8`.
  5. From Task 2 on, start `python3 scripts/serve.py 8732`, then run `for t in patterns workspace navigation loop harmonic-editing tab; do node tests/$t-browser.mjs /Users/timothykoerner/Desktop/ArcadeII/node_modules/playwright; done`. Drop `tab` from the list until Task 2 creates that file.
- **Commits** end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Going back and forth without edits.** Enter Tablature, leave for Tonnetz, and come back, three times, with no edits. Every fingering, chord id, hand-edit marker and Tablature-owned note must stay the same, with no re-fingering and no duplicate tracks. Tested in Task 6 (`revisit x3 is stable`).
2. **The capo changes while fingered chords exist.** Fingering records stay absolute, and the tab frets move by the change in capo. A shape that would go below fret 0 under the new capo keeps its sounding notes and is flagged. Tested in Task 3 (`capo above a fret flags, keeps notes`).
3. **Meter change with owned tracks.** Going from 4/4 to 3/4 changes chord lengths. Lead notes slide through the same length-change path, and drums re-tile per bar. Nothing is dropped. Tested in Task 5 (`meter change slides owned notes`).
4. **Playing in Tablature, then switching editors.** No chord-part notes, standalone-scheduled notes or clicks may keep sounding. Tested in Task 2: the browser test plays, switches, and asserts that `hostAudio.timers.size===0` and the scheduler interval is cleared.
5. **An empty project started in Tablature.** Tablature has no chords and the user writes the first one. The chord must publish. An empty chord track must never wipe out a progression that other editors already hold. Tested in Task 7 (`empty tab does not clear head`).

---

### Task 1: Host Tablature as an editor

**Files:**
- Modify: `scripts/runtime.mjs`. Add `tab` to the apps, with the baseline above. Rename the storage keys, `TablatureStudioDB` and the audio guards.
- Create: `scripts/tab.js`, with an `editor` object at version `3.3.0` (template: `scripts/fifths.js:368`).
- Modify: `site/shell/registry.js`. The tab entry becomes `['tab','Harmony','Tablature','Tablature Studio','3.3.0','./editors/tab.html']`.
- Modify: `site/shell/workspace.js:484-497`. Add a `tab` branch to the open and show logic.
- Test: `tests/registry.test.mjs`, `tests/integration.test.mjs`

**Interfaces:**
- Produces:
  - `site/editors/tab.html`.
  - The `editor` object. `id:'tab'`, `title()`, `playing()`, `arm()` and `stop()` are real. Until their tasks land:
    - `snapshot` returns `serializeProjectState()`.
    - `performance()` returns an empty mse.
    - `chords()` returns `[]`.
    - `load(text)` is a no-op.
  - Audio is gated. `startPlayback` and `audio.ensureContext` start with `if (!hostAudio.allowed) return;`. `stopPlayback()` is what `editor.stop()` calls.

- [ ] **Step 1: Write the failing tests.**
  - `registry.test.mjs`:
    - The runtime list becomes `'tonnetz,cube,fifths,tab'`.
    - `get('tab').group==='Harmony'`.
    - The group-check lines that select `tab` switch to another Compose tool.
  - `integration.test.mjs`, a new test `tab runtime is hosted and isolated`. It reads `site/editors/tab.html` and asserts:
    - it includes `harmonia.tab.projects`
    - it does not include `'tablature_studio_v3'`
    - it does not include `'TablatureStudioDB'`
    - it includes `if (!hostAudio.allowed) return;` at least twice
    - the CSP meta has `worker-src blob:`
  - The same test loads the file in jsdom (the way the fifths tests do) and asserts the editor reports `version==='3.3.0'` and `id==='tab'`.
- [ ] **Step 2: Run the tests.** Run `node --test tests/registry.test.mjs tests/integration.test.mjs`. Expected: FAIL, with no tab runtime.
- [ ] **Step 3: Implement.**
  - `runtime.mjs`: add the tab block. Use the same patterns as the fifths block: renamed keys, `guard(...)` on `startPlayback` and `ensureContext`, and hooks before `end`, with `scripts/tab.js` before `editor-bridge`.
  - `scripts/tab.js`: the skeleton editor object.
  - The registry entry.
  - The workspace branch: `show(id==='tab'?tabFrame:...)`, opened like `circle`.
- [ ] **Step 4: Run all the gates.** Expected: all pass, with parity unchanged.
- [ ] **Step 5: Commit.** `git commit -m "Host Tablature Studio as a workspace editor"`

### Task 2: The chord track plays the shared progression exactly

This is the riskiest mechanism, so it comes first. If the exact rows can't be reached through `initRun` and `buildMidiFromProject`, stop and report. Don't build Tasks 3 to 10 on top of it.

**Files:**
- Modify: `scripts/tab.js`. Add `load(text)`, the `chordPart` state, the chord-track picture, and `performance()`.
- Modify: `scripts/runtime.mjs`. Add an `insert` at the start of `MasterTransport.initRun`, and another in `buildMidiFromProject`.
- Create: `tests/tab-browser.mjs`
- Modify: `tests/patterns-browser.mjs`. `exports()` gains `out.tab`, taken from `#exportMidiBtn` after `to('tab')`. `same()` asserts `out.tab` equals `out.cube`.

**Interfaces:**
- Consumes:
  - `Harmonia.patterns.renderChord({startTick,durationTicks,midi},pattern,swing)`, which returns `[{startTick,durationTicks,midi,velocity}]`.
  - `hostPatterns.byChord` and `hostPatterns.swing`.
- Produces:
  - `chordTrack()`. It returns the single track whose `id==='harmonia-chords'`, named `Chords (linked)`, with `type:'guitar'`, created on demand.
  - `chordPart`. An array of rows `{cid,startTick,durationTicks,midi,velocity}`. It is rebuilt by `renderPart()` from the shared chords and `hostPatterns`. An as-played chord contributes its own notes, as they are.
  - `hostedRows(trackId)`. It returns `chordPart` for the chord track and `null` otherwise. The `initRun` and `buildMidiFromProject` patches replace the chord track's events with these rows whenever the result is non-null.
  - `performance()`. It returns the shared mse with the chord part's `noteEvents`, built from `chordPart`, linked by `chordId`. It never includes notes from Tablature's own tracks.
  - `chords()`. It returns the shared chords, in the same shape as `scripts/fifths.js` produces them.

- [ ] **Step 1: Write the failing tests.**
  - In `tests/patterns-browser.mjs`, the existing six-chord trio scenario now also checks `deepEqual(out.tab,out.cube)`, at every point where `same()` is called:
    - patterns
    - swing
    - a lock
    - Apply All
  - In `tests/tab-browser.mjs`, test `playing then switching leaves nothing sounding`. It:
    1. loads the fixture
    2. calls `to('tab')` and clicks Play
    3. waits 800 ms, then calls `to('tonnetz')`
    4. asserts, inside the tab frame, that `hostAudio.timers.size===0`, that `editor.playing()===false`, and that the scheduler interval id is null
- [ ] **Step 2: Run the tests.** Run `node tests/patterns-browser.mjs …playwright`. Expected: FAIL, because `out.tab` is empty or differs.
- [ ] **Step 3: Implement.**
  - `load(text)` goes through `ImportTransaction` (the `editable_progression` profile). It puts the chords on `chordTrack()` and calls `renderPart()`.
  - The tab picture quantizes each row to the 48-tick grid only for display (960/48 = 20 ticks per grid step).
  - `setPatterns` and `setMeter` both call `renderPart()`.
- [ ] **Step 4: Run all the gates.** Expected: all pass. The trio MIDI now equals Tablature's MIDI exactly.
- [ ] **Step 5: Commit.** `git commit -m "Play Tablature's linked chord track from the shared pattern events"`

### Task 3: Fingerings and the shared capo

**Files:**
- Modify: `site/shell/fingering.js`. Add `capoOf(mse)` and `withCapo(mse,capo)`.
- Modify: `site/shell/harmony-sync.js:12-15`. The digest appends the capo only when it is non-zero, so old digests stay as they are.
- Modify: `scripts/tab.js`. Add `receiveFingerings`, `fingerings()` and capo linking.
- Modify: `scripts/fifths.js:72`. `hostCapo()` reads the shared capo, and CoF's capo select writes it back.
- Test: `tests/fingering.test.mjs`, `tests/harmony-sync.test.mjs`, `tests/tab-browser.mjs`

**Interfaces:**
- Produces:
  - `Harmonia.fingering.capoOf(mse)`. It returns an integer from 0 to 7, and 0 when missing.
  - `Harmonia.fingering.withCapo(mse,capo)`. It returns a new mse with `extensions.harmonia.capo` set.
- In `tab.js`:
  - `fingerings()` returns `[{startTick,record}]` in the format `Harmonia.fingering.attach` expects.
  - A chord with no record is fingered by `Harmonia.fingering.mapFrets(midis)`. **Ruling:** use the shell engine, because it is deterministic and shared.
  - Tab frets are `record.frets[i]-capo`.
  - If any fret would be below 0, the chord keeps its sounding notes, moves to the lowest playable shape, and gets the marker `Capo above this shape; fingering changed to keep the sound`.

- [ ] **Step 1: Write the failing tests.**
  - `fingering.test.mjs`:
    - `capoOf({})===0`
    - `capoOf(withCapo(m,3))===3`
    - `withCapo(m,9)` clamps to 7
  - `harmony-sync.test.mjs`:
    - The digest is the same for capo 0 and for a missing capo.
    - The digest differs for capo 2.
  - `tab-browser.mjs`:
    - `CoF fingering arrives fret-for-fret under capo 2`. In CoF, set capo 2 and finger chord 2 as `[3,5,5,4,3,3]`. After `to('tab')`, the chord track's chord 2 shows frets `[1,3,3,2,1,1]`, and its sounding MIDI equals the CoF record's `midis`.
    - `changing capo in tab moves CoF`. Set Tablature's capo to 1. After `to('fifths')`, CoF's capo select reads 1.
    - `capo above a fret flags, keeps notes`. A record with an open string under capo 2 shows the marker, and the chord's MIDI is unchanged.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** the helpers, the digest tail, the adapter's fingering paths and the CoF capo link.
- [ ] **Step 4: Run all the gates.** Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "Share the capo and carry fingerings fret-for-fret into Tablature"`

### Task 4: Stable chord ids

**Files:**
- Create: `site/shell/chord-ids.js`
- Modify: `scripts/runtime.mjs`, to inject it into all four editors.
- Modify: `site/shell/workspace.js:40`, so `chordsFrom` carries `cid`.
- Modify: `scripts/cube.js`, `scripts/tonnetz.js`, `scripts/fifths.js`, `scripts/tab.js`. Each adapter remembers the cids it imported and re-attaches them on export.
- Test: `tests/chord-ids.test.mjs`, `tests/harmonic-editing-browser.mjs`

**Interfaces:**
- Produces:
  - `Harmonia.chordIds.carry(prev,next)`. It returns `{chords,flags}`.
    - `prev` and `next` are mse chord arrays. `next` chords that already carry `extensions.harmonia.cid` keep it.
    - The others are matched to `prev` by sequence alignment on `(rootPc, quality)` and then on nearest `startTick`.
    - Chords that still don't match get a new `crypto.randomUUID()`.
    - Each entry of `flags` is `{cid,reason:'uncertain-match'}`, for matches made only by position.
  - `Harmonia.chordIds.of(chord)`. It returns the cid string, or null.

- [ ] **Step 1: Write the failing tests** in `tests/chord-ids.test.mjs`:
  - `edit in place keeps id`. Change C to Cm at the same tick: it keeps the same cid, with no flag.
  - `reorder keeps ids`. Swap chords 2 and 3: their cids swap positions.
  - `insert gets new id`. The other chords keep their cids.
  - `delete drops only that id`
  - `ambiguous match flags`. Two identical chords where one is removed: the flags have length ≥ 1, and no cid is lost silently.
  - `tests/harmonic-editing-browser.mjs`: `cid survives trio round trip`. Cube to Tonnetz to CoF and back: every chord keeps its cid.
- [ ] **Step 2: Run** `node --test tests/chord-ids.test.mjs`. Expected: FAIL, because the module is missing.
- [ ] **Step 3: Implement** `carry` using an LCS over the chord keys, then the adapter wiring.
- [ ] **Step 4: Run all the gates.** Expected: all pass. The parity digest is unchanged, because the cid sits in extensions that `digest` ignores. Confirm this: if `digest` hashes chord extensions, exclude `cid` there.
- [ ] **Step 5: Commit.** `git commit -m "Give chords stable ids that every editor preserves"`

### Task 5: Tablature's own notes slide with the chords

**Files:**
- Create: `site/shell/tab-slide.js`
- Modify: `scripts/tab.js`. Convert the native owned tracks to absolute events `{trackId,startTick,durationTicks,...native}` and back, using the standalone's own measure layout (`getMeasureCapacityTicks`). Call `tabSlide.apply` in `load()`.
- Test: `tests/tab-slide.test.mjs`, `tests/tab-browser.mjs`

**Interfaces:**
- Consumes: the cids from Task 4.
- Produces: `Harmonia.tabSlide.apply(oldChords,newChords,notes,{barTicks})`, which returns `{notes,flags}`.
  - Chords are `{cid,startTick,durationTicks}`. Notes are `{startTick,durationTicks,drum?:true,...}`. Each note belongs to the chord whose span contains its start.
  - **A changed length:** the notes after that chord shift by the delta. A note inside the chord keeps its offset from the chord's start. If it now starts past the new end, it is kept and flagged `{reason:'past-chord-end'}`.
  - **A deleted cid:** its notes are kept at the collapsed position and flagged `{reason:'chord-deleted'}`.
  - **An inserted cid:** everything after it shifts later.
  - **A moved cid:** its notes move with the chord's new start.
  - **Drums:** drum notes inside a changed chord are re-tiled. Their bar pattern repeats, or is cut at the new end, in steps of `barTicks`. Drum notes that are cut are flagged `{reason:'drum-trimmed'}`, never deleted.
  - **Notes before the first chord** don't move.
  - **Invariant:** `result.notes.length >= notes.length`. Nothing is removed.

- [ ] **Step 1: Write the failing tests** in `tests/tab-slide.test.mjs`. Use three chords of 3840 ticks each, with a lead note at every chord start +960.
  - `lengthen shifts later notes`. Chord 1 becomes 5760: the notes of chords 2 and 3 move +1920, and chord 1's note is unchanged.
  - `shorten keeps and flags overhang`. Chord 1 becomes 960, and a note at offset 1920 is flagged `past-chord-end`. The note count is unchanged.
  - `delete keeps and flags`
  - `insert opens space`
  - `move carries notes`
  - `drums re-tile per bar`
  - `nothing dropped`, a property loop over 50 random edits.
  - `tab-browser.mjs`: `lead slides in the workspace`. Write a lead note over chord 2 in Tablature. Lengthen chord 1 in Cube. After `to('tab')`, the note's absolute tick moved by exactly the delta.
  - `tab-browser.mjs`: `meter change slides owned notes`. Switch the drawer to 3/4. The note follows chord 2's new start, and the drum notes per bar are all present or flagged.
- [ ] **Step 2: Run** `node --test tests/tab-slide.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** `apply`, then the adapter's conversion.
- [ ] **Step 4: Run all the gates.** Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "Slide Tablature's own tracks with the chords they were written over"`

### Task 6: Full save and restore, and tracks that survive switching

**Files:**
- Modify: `scripts/tab.js`. `snapshot` returns `{v:1,native:serializeProjectState(),cids,handEdits}`. Restoring goes through the standalone's own restore path.
- Modify: `site/shell/workspace.js:471`. Add `saveFile` for the tab kind.
- Test: `tests/tab-browser.mjs`, `tests/workspace.test.mjs`

**Interfaces:**
- Produces: the native snapshot format, which Task 7 extends with `handEdits: {[cid]:{rows,techniques}}`.

- [ ] **Step 1: Write the failing tests.**
  - `save and reopen keeps drums, bass and lead`. Add a drum groove, auto-bass and a lead line in Tablature. Save the workspace project and reload the page. After `to('tab')`:
    - the track list and every note are deep-equal to before
    - the chord track's MIDI export is deep-equal
  - `revisit x3 is stable`. Go Tablature, Tonnetz, Tablature three times with no edits:
    - the snapshot JSON is identical each time
    - there is still exactly one `harmonia-chords` track
  - `workspace.test.mjs`: the project file includes `natives.tab.snapshot` when Tablature has been opened.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all the gates.** Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "Save and restore Tablature's full project in the workspace"`

### Task 7: Chords written in Tablature publish to the progression

**Files:**
- Modify: `scripts/tab.js`.
  - **Chord stamps (ruling):** a chord on the chord track is a "stamp". It is a beat group the user marks through the chord-track toolbar button `Mark as chord`, and it shows the recognized chord symbol above it. Its notes are outlined.
  - `chords()` and `performance()` build chords from the stamps, with fingering records from their frets plus the capo. They are published as `asPlayed:true` with their exact written rhythm.
- Test: `tests/tab-browser.mjs`

**Interfaces:**
- Consumes: `Harmonia.fingering.record`, `chordIds.carry`, and pattern-state's `asPlayed` (locked and skipped by Apply All).
- Produces: `stamp(beatRange)`, which returns `{cid,midis,frets}`, and `stamps()`.

- [ ] **Step 1: Write the failing tests.**
  - `from-scratch progression arrives in Tonnetz MIDI-equal`. Start a new project with Tablature as the first editor. Write four chords on the chord track and mark each one. After `to('tonnetz')`:
    - Tonnetz shows four chords with the recognized roots.
    - `midiRows` from Tonnetz deep-equal Tablature's chord-track MIDI.
    - The drawer shows each one as `as played`, locked.
  - `empty tab does not clear head`. Load a project with six chords in Cube. Open Tablature, add no chords, and switch back: the head still has 6 chords.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** A chord track with no stamps and no imported chords exports nothing, and sync treats that as "no change".
- [ ] **Step 4: Run all the gates.** Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "Publish chords written in Tablature as an as-played progression"`

### Task 8: Hand edits, as played, and Send to pattern

**Files:**
- Modify: `scripts/tab.js`. Detect hand edits, add markers, add `Send to pattern`, and reapply when the chord changes.
- Modify: `site/shell/pattern-state.js`, only if `toMse` needs an entry point to clear `asPlayed` for a cid.
- Test: `tests/tab-browser.mjs`, `tests/patterns-browser.mjs`

**Interfaces:**
- Produces:
  - `handEdits[cid]={rows,techniques}`, where `rows` are exact 960-PPQ rows.
  - A hand-edited chord:
    - publishes `asPlayed:true` with those rows as its notes
    - shows the marker text `Edited in tab`
    - gets a chord-track button, `Send to pattern`
  - `sendToPattern(cid)`:
    - Builds a pattern from the rows: rhythm steps, chord-tone degrees and strum direction, in the `steps` format of `site/shell/patterns.js`.
    - Clears `asPlayed`.
    - Reports the techniques it kept in the tab, with the copy `Kept in tab: ` followed by a comma-separated list such as `hammer-on, slide`.
  - When the chord changes under a hand edit, `retarget(rows,oldMidis,newMidis)` maps each note to the same chord-tone index. A note with no match keeps its pitch and gets the marker `Not in new chord`.

- [ ] **Step 1: Write the failing tests.**
  - `hand-edited bar plays note for note in Cube`:
    1. In Tablature, move one note of chord 3 to another string and add a hammer-on.
    2. After `to('cube')`, Cube's MIDI rows for chord 3's span deep-equal Tablature's.
    3. The drawer shows chord 3 as `as played` and locked.
    4. Apply All leaves chord 3 unchanged.
  - `Send to pattern returns it to a pattern`. The drawer shows chord 3 with a pattern, not locked, and the report text includes `Kept in tab: hammer-on`.
  - `chord change keeps hand-edit rhythm`. Change chord 3 in Tonnetz from C to Am. After `to('tab')`, the onset ticks are unchanged, the pitches are Am tones, and any unmatched note is marked.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all the gates.** Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "Publish tab hand edits as played and send them back to patterns"`

### Task 9: Locked controls, meter and tempo, and markers

**Files:**
- Modify: `scripts/tab.js`.
  - `setMeter(meter,lengths)` sets `state.timeSig` and calls `renderPart()`.
  - Hosted mode hides `#timeSigSelect`. **Ruling:** hide it, as with Tonnetz.
  - Tempo comes from the mse.
  - On the chord track, the swing, humanize (`#humanizeBtn`) and strum controls are disabled, with `title` set to `Set in the pattern drawer.`
  - The markers layer.
- Test: `tests/tab-browser.mjs`

**Interfaces:**
- Produces: `markers()`, which returns `[{cid,text}]`. The text comes from this fixed copy:
  - `Strum spread not shown`
  - `Swing offset not shown`
  - `Drone held across chords`
  - `Starts off the tab grid`
  - `More than six notes; extra notes sound, not shown`
  - `Outside guitar range; sounds, not shown`
  - the markers from Tasks 3, 5 and 8

  Markers render as plain text labels above the chord track.

- [ ] **Step 1: Write the failing tests.**
  - `3/4 in Cube is 3/4 in tab`. Switch the drawer to 3/4: Tablature's measures are 3 beats long, and its MIDI equals Cube's.
  - `locked controls on chord track`. Select the chord track: `#humanizeBtn.disabled===true`, with the title text above. Select a lead track: it is enabled.
  - `seven-note voicing sounds and is marked`. Import a seven-note chord: MIDI has all 7 pitches, and `markers()` contains the six-note text.
  - `swing offsets are marked`. With swing 60, `markers()` contains `Swing offset not shown` for the swung chords.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all the gates.** Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "Follow the shared meter and tempo, lock chord-track feel, and mark what the tab cannot show"`

### Task 10: Parity entries and docs

**Files:**
- Modify: `tests/parity/features.json`. Add `tab.*` entries. Each has `hosted` set to `"tested"` with `evidence` naming the test, or to `"untested"`.
- Modify: `docs/NATIVE_SYNC.md`. Tablature joins the live-linked set. Cover:
  - the chord part only
  - the shared capo
  - stable chord ids
  - as-played hand edits
  - that owned tracks stay only in the native snapshot
- Test: `node scripts/parity.mjs --check`, `tests/parity.test.mjs`

- [ ] **Step 1: Add the entries.** Run `node --test tests/parity.test.mjs`. Expected: PASS, with every control id present in `site/editors/tab.html`.
- [ ] **Step 2: Update NATIVE_SYNC.md**, replacing the "Compose apps: explicit Send only" line for Tablature.
- [ ] **Step 3: Run all the gates**, including the six browser scripts. Expected: all pass, with SHA256SUMS at 8 OK.
- [ ] **Step 4: Commit.** `git commit -m "Document Tablature's live link and record its parity"`

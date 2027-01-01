# Circle of Fifths Harmony Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Host Circle of Fifths as the third Harmony editor. It shares one progression and one pattern drawer with Cube Dance and Tonnetz, and a chord fingered in Circle of Fifths travels unchanged, with identical notes in all three editors and every export.

**Architecture:** Circle of Fifths gets a runtime branch in `scripts/runtime.mjs` and a hosted helper script `scripts/fifths.js`, following the native-first pattern in `docs/NATIVE_SYNC.md`. A new pure module `site/shell/fingering.js` defines the fingered-chord record, the same-chord test and the shape-keeping transpose. It is inlined into all three runtimes and loaded by the shell. The bridge attaches fingerings to every export under each chord's `extensions.harmonia.fingered` and hands them to each editor on import. Each editor then plays the fingered `midis` as the pattern renderer's full union.

**Tech Stack:** Plain browser JavaScript (IIFE modules on `globalThis.Harmonia`), `node --test` with jsdom, and the Playwright browser probes. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-31-circle-of-fifths-harmony-design.md`

## Global Constraints

- `standalone/`, `SHA256SUMS` and the baseline tag are immutable. Editor changes go only through `scripts/runtime.mjs` patches (`replace`, `insert` or `guard`, each with exactly one anchor match, or `replaceAll` with an asserted count) or through hosted helper scripts.
- Plain browser JavaScript in the IIFE style. No build step and no new dependencies.
- No emojis in the UI. The tag is the plain text "Fingered".
- 4/4 only. PPQ 960, with even ticks.
- Circle of Fifths keeps all its native controls, except the slot rhythm controls that the drawer replaces (spec goal 3).
- After every task, regenerate with `node scripts/runtime.mjs && node scripts/version.mjs`, then run the gates:
  - `HARMONIA_JSDOM=/Users/timothykoerner/Desktop/ArcadeII/node_modules/jsdom node --test tests/*.test.mjs`
  - Start `python3 scripts/serve.py 8732`, then run each `node tests/<name>-browser.mjs /Users/timothykoerner/Desktop/ArcadeII/node_modules/playwright`.
  - `node scripts/parity.mjs --check`
  - `shasum -a 256 -c SHA256SUMS`
- Then commit (the message ends `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`), `git push`, and confirm the deploy: sleep 20, `gh run list --limit 1 --json databaseId,headSha,status`, check that headSha equals HEAD, then `gh run watch <id> --exit-status`.
- Keep reports to the user short. They are conserving weekly usage.

## Review Focus

1. **A shared chord whose length is not 2, 4 or 8 beats** (1, 3 or 6 beats, from Cube or Tonnetz). Circle of Fifths' native `bars` is limited to `[0.5, 1, 2]` (standalone lines 6459 and 12416). The length must survive a trip through Circle of Fifths unchanged. Test: Task 3 `fifths keeps 1, 3 and 6 beat chords through a round trip`.
2. **A progression with more than four sections, or a section name Circle of Fifths does not know.** The extra sections must come back byte-identical after Circle of Fifths writes. Test: Task 3 `sections beyond D survive a Circle of Fifths edit`.
3. **A stripped fingering that no longer spells its chord** (C reduced to E and G on two strings). It must keep the symbol C, must not be "repaired" by any importer or slash voicing, and must play only E and G. Test: Task 6 `a two-string C stays C and plays only its fingered notes`.
4. **Transpose near the ends of the neck.** An open-position shape moved down must jump +12. A shape that would then pass fret 15 falls back to the plain interval. Test: Task 7, the three `transposeFingered` cases.
5. **An editor reloaded from its native snapshot after another editor changed the chord.** The stale fingering must not come back. Test: Task 6 `a Cube move drops the fingering in the next revision and Circle of Fifths shows the new chord unfingered`.

---

### Task 1: Host Circle of Fifths in the runtime

**Files:**
- Modify: `scripts/runtime.mjs`. Add `'fifths'` to the `runtime(app)` whitelist and the main loop. Per-app anchors: Circle of Fifths is not an IIFE. Its script ends `    });\n  </script>\n</body>` (standalone lines 13121-13133), not `})();\n</script>\n</body>`. Its CSP anchor is `<head>\n  <meta charset="UTF-8" />`.
- Create: `scripts/fifths.js`, the hosted helper and `editor` object.
- Modify: `scripts/version.mjs` (add `'fifths'`), `site/shell/registry.js` (give the fifths entry `'./editors/fifths.html'`), `site/index.html` (the `?v=` key)
- Create: `site/editors/fifths.html` (generated)
- Test: `tests/registry.test.mjs`, `tests/native-ui.test.mjs`, `tests/integration.test.mjs`, `tests/parity.test.mjs`, `tests/parity/features.json`, `tests/cache.test.mjs`

**Interfaces:**
- Consumes: `tests/host.mjs` `host(app, options)`, `scripts/editor-bridge.js` and its editor contract.
- Produces: the `editor` object in `scripts/fifths.js`, with `id:'fifths'`, `version:'5.1.3'`, `title()`, `playing()`, `snapshot()`, `performance()`, `load(text)`, `stop()` and `arm()`. `snapshot()` is `CircleOfFifthsFileExchange.serializeNativeProject()`. `load(text)` goes through `loadNativeProject` for native JSON, else `commitImportTransaction`. `export` is `buildMusicStudioExchange({profile:'editable_progression'})`. `chords()` and `audition(id)` are stubs that return `[]` and do nothing until Task 4. Undo stays native (`#undoBtn`, `#redoBtn`).
- Storage: rename `'cof_studio_projects_v2'` and `'cof_studio_custom_rhythms_v2'` to `'harmonia.fifths.projects'` and `'harmonia.fifths.rhythms'` with `replaceAll` and an asserted count, following the cube and tonnetz pattern.
- Audio: every native entry point into Tone starts with the `hostAudio.allowed` guard, as in cube and tonnetz.
- CSP: `script-src` allows the first inline script's sha256, `https://cdn.tailwindcss.com` and `https://cdnjs.cloudflare.com/ajax/libs/tone/14.8.49/Tone.js`. `style-src` allows Google Fonts and `'unsafe-inline'`, which the Tailwind Play CDN needs. `font-src` allows `https://fonts.gstatic.com`.

- [ ] **Step 1: Write the failing tests.**
  - `registry lists runtimes tonnetz,cube,fifths`: update the assertion in `tests/registry.test.mjs`.
  - `fifths runtime loads with native controls`: add `'fifths'` to the `native-ui.test.mjs` loop, with the controls map `{add:'#addChordBtn', undo:'#undoBtn'}`. Add a chord, undo, and assert that the chord count goes back.
  - `fifths bridge answers summary, snapshot and export`: in `integration.test.mjs`. `export` returns `format` and a `chords` array with `startTick` even and PPQ 960.
  - `fifths stores under harmonia.fifths keys`: after a save, assert that `localStorage` has no key starting `cof_studio_`.
  - `fifths runtime CSP allows Tailwind and Tone`: parse the meta and assert both URLs are present.
  - `parity covers every fifths control`: map the standalone in `parity.test.mjs`. Replace `fifths.whole-app` in `features.json` with per-control entries. The rhythm controls (`#rhythmCard`, `#rhythmPresetSelect`, `#rhythmModal`) are recorded as `hidden-by-drawer`, and everything else as hosted.
- [ ] **Step 2: Run the tests and confirm they fail.** Run: `HARMONIA_JSDOM=/Users/timothykoerner/Desktop/ArcadeII/node_modules/jsdom node --test tests/registry.test.mjs tests/native-ui.test.mjs tests/integration.test.mjs tests/parity.test.mjs`. Expected: FAIL, with "runtime: unknown app fifths" or a runtimes mismatch.
- [ ] **Step 3: Implement the runtime branch, `scripts/fifths.js`, the registry entry and `version.mjs`.** Only the print popup's `onclick` (standalone line 7729) is blocked by CSP. Leave it, and record it in `features.json` as a known gap.
- [ ] **Step 4: Regenerate and run all gates.** Expected: all PASS, and SHA256SUMS OK.
- [ ] **Step 5: Commit, push and confirm the deploy.** Message: `Host Circle of Fifths with its native controls`.

### Task 2: Three editors share one progression

**Files:**
- Modify: `site/shell/workspace.js`. `synced` includes `fifths`. `navigateTo` handles `'fifths'`. The `names` map gets `fifths:'Circle of Fifths'`. The `revise` error becomes "Open Cube Dance, Tonnetz or Circle of Fifths first".
- Modify: `site/index.html`. The `harmonyFiles` text becomes "Cube Dance, Tonnetz and Circle of Fifths share this progression."
- Modify: `scripts/fifths.js`. The `importHarmony` path plays every chord's `resolvedMidiNotes` exactly.
- Test: `tests/workspace.test.mjs`, `tests/native-import.test.mjs`, `tests/navigation-browser.mjs`

**Interfaces:**
- Consumes: `Harmonia.sync.leave/enter` (unchanged), Task 1's `editor`.
- Produces: the invariant that **every editor plays an imported chord's `resolvedMidiNotes` exactly until a deliberate change.** For Circle of Fifths, a hosted import sets each slot's `midis` to `resolvedMidiNotes` and `frets` to `mapMidisToFretsGlobal(midis).frets`. It also sets `performanceSource:'native'` and `literalPitchLocked:false`, except for chords with `asPlayed`, which keep the native `imported_exact` path. It sets `customVoicing` to false unless the chord is fingered (Task 5). A hosted flag `slot.hostVoiced=true` stops CAGED re-voicing until the user changes the chord.

- [ ] **Step 1: Write the failing tests.**
  - `fifths is synced and follows the head`, in `workspace.test.mjs`: leave Cube with 3 chords, enter fifths, and assert the symbols and `startTick`s match.
  - `a fifths edit reaches cube and tonnetz`: change chord 2's root in fifths, leave, enter cube, then tonnetz. Assert the new symbol in both.
  - `fifths imports cube voicings exactly`, in `native-import.test.mjs`: for each chord, `resolvedMidiNotes` after a fifths round trip equals before, and no slot is `literalPitchLocked`.
  - `navigation visits all three editors`, in `navigation-browser.mjs`: cube, fifths, tonnetz, then fifths again. The chord list is equal at every stop.
- [ ] **Step 2: Run the tests and confirm they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Regenerate and run all gates.**
- [ ] **Step 5: Commit, push and confirm the deploy.** Message: `Share the progression across all three Harmony editors`.

### Task 3: Sections and durations round-trip

**Files:**
- Modify: `scripts/runtime.mjs` (fifths patches), `scripts/fifths.js`
- Test: `tests/native-import.test.mjs`, `tests/harmony-sync.test.mjs`

**Interfaces:**
- Section map: shared `sections[0..3]` go to Circle of Fifths `A..D`, in order. Circle of Fifths' labels `Verse (A)`, `Chorus (B)`, `Bridge (C)` and `Outro (D)` stay local. The shared `name` is kept in `scripts/fifths.js` as `hostSections = [{key, name, startTick, durationTicks}]` and written back unchanged, unless the user renamed the section in Circle of Fifths.
- Extras: shared sections at index 4 and later, with their chords and notes, are held in `hostExtras` on import. On export they are appended after D, at their original ticks shifted by the change in D's end tick.
- Durations: a hosted patch widens the two `bars` whitelists (`[0.5, 1, 2].includes(s.bars)` at standalone lines 6459 and 12416, matched with `replaceAll` count 2) to `Number.isInteger(s.bars*4) && s.bars > 0`, so a duration is any whole number of beats. The native bars control is unchanged.

- [ ] **Step 1: Write the failing tests.**
  - `fifths keeps 1, 3 and 6 beat chords through a round trip`: `durationTicks` are `[960, 2880, 5760]` before and after.
  - `sections beyond D survive a Circle of Fifths edit`: 6 sections, with a chord edited in B. Sections E and F and their chords deep-equal the input, shifted by 0 ticks.
  - `section names round-trip through fifths`: names `Intro`, `Verse`, `Hook` and `Tag` come back identical.
  - `digest is unchanged by a no-op fifths visit`: enter then leave fifths without edits, and assert that no new revision is published.
- [ ] **Step 2: Run the tests and confirm they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Regenerate and run all gates.**
- [ ] **Step 5: Commit, push and confirm the deploy.** Message: `Round-trip sections and beat durations through Circle of Fifths`.

### Task 4: The shared pattern drawer drives Circle of Fifths

**Files:**
- Modify: `scripts/fifths.js`, `scripts/runtime.mjs` (fifths patches to `buildPlaybackPlan` ~3667, `buildTimelineEvents` ~3953, `buildMidiData` ~5944, `buildSegmentEvents` ~7057, `buildMeasureEvents` ~7209 and the MusicXML builder)
- Test: `tests/integration.test.mjs`

**Interfaces:**
- Consumes: `Harmonia.patterns.renderChord({startTick, durationTicks, midi}, pattern, swing)`, the `hostPatterns` global and the `setPatterns`/`chords`/`auditionChord` bridge ops (already generic).
- Produces: `editor.chords() → [{id, startTick, durationTicks, midi, asPlayed, style, symbol}]`. Here `midi` is the slot's sorted unique `midis`, `asPlayed` is `slot.literalPitchLocked`, `style` is `'fifths'` and `id` is `slot.id`. `editor.audition(id)` plays that chord once through the renderer.
- When `hostPatterns.enabled`, each chord's note events come from `renderChord`, using `byChord[slot.id]` and `hostPatterns.swing`. This applies to playback, MIDI and MusicXML. As-played slots keep their native events.
- `#rhythmCard` and `#rhythmModal` are hidden, and Apply Preset is disabled when hosted. `rhythmPresetId` and `rhythm` are never written while hosted, and they round-trip through `snapshot()` unchanged.

- [ ] **Step 1: Write the failing tests.**
  - `fifths chords() matches its export`: the `midi` of each chord equals that chord's `resolvedMidiNotes`.
  - `fifths MIDI equals renderChord output`: set `campfire` on chord 1 and `arp-up` on chord 2 with swing 30. Parse the MIDI with the SMF reader from `patterns-browser.mjs` (move it to `tests/smf.mjs`) and deep-equal it against concatenated `renderChord` results.
  - `fifths hides its rhythm controls when hosted`: `#rhythmCard` is hidden, and the count of other visible controls is unchanged.
  - `slot rhythms survive hosting untouched`: load a snapshot with a custom `rhythm`, apply a drawer pattern, then deep-equal the `rhythm` and `rhythmPresetId` in `snapshot()`.
  - `setPatterns during fifths playback does not throw`.
- [ ] **Step 2: Run the tests and confirm they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Regenerate and run all gates.**
- [ ] **Step 5: Commit, push and confirm the deploy.** Message: `Play Circle of Fifths through the shared pattern drawer`.

### Task 5: Fingered chords travel with the progression

**Files:**
- Create: `site/shell/fingering.js`
- Modify: `scripts/runtime.mjs` (the inlined hooks become `pattern-presets.js`, `patterns.js`, `fingering.js`, `scripts/<app>.js`, `editor-bridge.js`), `scripts/editor-bridge.js` (the `export` and `importHarmony` ops), `site/shell/harmony-sync.js` (`digest`), `site/index.html` (load `fingering.js`), `scripts/fifths.js`
- Test: create `tests/fingering.test.mjs`; modify `tests/harmony-sync.test.mjs` and `tests/integration.test.mjs`

**Interfaces:**
- Produces, on `Harmonia.fingering`:
  - Record: `{v:1, midis:number[], frets:(number|null)[6]|null, key:string}`. `midis` is sorted and unique. `frets` is present only when the fingering was set on the fretboard. `key` is the chord identity.
  - `chordKey(pcs:number[], bassPc:number) → string`. The pitch classes are sorted and unique, joined with `,`, then `'/'` and the bass, for example `'0,4,7/0'`.
  - `sameChord(record, pcs, bassPc) → boolean`, implementing spec call 3. Enharmonic respelling gives the same key.
  - `attach(mse, list:[{startTick, fingered}]) → mse`, which sets `chord.extensions.harmonia.fingered` and makes `chord.resolvedMidiNotes` equal `fingered.midis`.
  - `collect(mse) → Map<startTick, record>`
- Editor contract (optional, used by the bridge): `editor.fingerings() → [{startTick, fingered}]` and `editor.receiveFingerings(map)`. The bridge `export` op calls `attach(exported, editor.fingerings())`. `importHarmony` calls `editor.receiveFingerings(collect(mse))` after `load`.
- Fifths: a slot with `customVoicing` exports `{midis: slot.midis, frets: slot.frets if any fret is non-null, key: chordKey(chord pcs, bass)}`. The chord pcs and bass come from `rootPc`, `quality` and the slash bass, not from `midis`. On receive, it sets `customVoicing:true`, `midis`, `frets` (or `mapMidisToFretsGlobal(midis).frets` when `frets` is null) and `syncSlotAfterPitchEdit(slot,{voicingMode:'exact_midi'})`.
- `digest` appends `JSON.stringify(fingered)` to a chord's row only when that chord has a fingering, so existing heads keep their digests.
- Fingered chords are not `asPlayed`. They take patterns, Apply All and Lock as normal chords do, so `pattern-state.js` is unchanged.

- [ ] **Step 1: Write the failing tests.**
  - `chordKey ignores order, duplicates and octave`: `chordKey([7,0,4,12],0) === '0,4,7/0'`.
  - `sameChord is true for the same notes respelled and false for a new bass`: C/E versus C gives false.
  - `attach then collect round-trips midis and frets`: a fretboard fingering `[null,3,2,0,1,0]` and a keyboard one with `frets:null`.
  - `a fingering-only change publishes a revision`, in `harmony-sync.test.mjs`. `digest` of a plain progression equals the value before this task (hard-code the string from HEAD).
  - `fifths exports and receives a fingering`, in `integration.test.mjs`: finger chord 1 on the fretboard by clicking `[data-f]` cells, export it, load it into a fresh fifths, and assert that the slot's `customVoicing`, `midis` and `frets` are equal.
- [ ] **Step 2: Run the tests and confirm they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Regenerate and run all gates.**
- [ ] **Step 5: Commit, push and confirm the deploy.** Message: `Carry fingered voicings in the shared progression`.

### Task 6: Cube Dance and Tonnetz honor fingered chords

**Files:**
- Modify: `scripts/cube.js`, `scripts/tonnetz.js`, `scripts/runtime.mjs` (cube and tonnetz patches)
- Test: `tests/integration.test.mjs`, `tests/native-import.test.mjs`

**Interfaces:**
- Consumes: Task 5's `Harmonia.fingering` and the `fingerings` and `receiveFingerings` contract.
- Produces: each step can carry `step.hostFingered` (the record). It lives on the step, so native undo snapshots include it.
- Playback, `chords().midi` and export use `hostFingered.midis` in place of the resolved voicing. For Cube, that is where `resolved.midi` is read (scripts/cube.js:33 and the playback path). For Tonnetz, it is `resolveStepSoundingMidi` and the bass union (scripts/tonnetz.js ~122).
- Cannot reshape: Tonnetz `slashVoicing`, voicing and inversion controls, and Cube voicing and voice-leading passes skip steps that have `hostFingered`.
- Dropped on a deliberate change: when a Tonnetz transform, a Cube move or a new chord pick changes the step's chord, `sameChord(hostFingered, pcs, bass)` is checked, and `hostFingered` is deleted when it is false. The check runs in the hosted commit path, so sync import never drops a fingering.
- Tag: the plain text `Fingered` as a small label (class `host-fingered`) beside the chord in each progression list. Cube shows it in the section step list, Tonnetz in the progression row.

- [ ] **Step 1: Write the failing tests.**
  - `cube plays fingered midis exactly` and `tonnetz plays fingered midis exactly`: the MIDI notes of a fingered chord equal `fingered.midis`.
  - `a two-string C stays C and plays only its fingered notes`: fingering `{midis:[64,67]}` on C. The symbol is `C` in both editors, the notes are only 64 and 67, and Tonnetz slash voicing leaves it untouched.
  - `fingered chord shows the Fingered tag`: the text is exactly `Fingered`, and a regex for the emoji range finds nothing.
  - `a Cube move drops the fingering in the next revision and Circle of Fifths shows the new chord unfingered`: the move, then leave, then enter fifths. The slot has `customVoicing` false and its CAGED voicing.
  - `undo restores the fingering` in both editors.
  - `patterns play over fingered notes`: the union of all `renderChord` note midis for a fingered chord is a subset of `fingered.midis`.
- [ ] **Step 2: Run the tests and confirm they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Regenerate and run all gates.**
- [ ] **Step 5: Commit, push and confirm the deploy.** Message: `Play and protect fingered chords in Cube Dance and Tonnetz`.

### Task 7: Hosted transpose keeps the shape

**Files:**
- Modify: `site/shell/fingering.js`, `scripts/runtime.mjs`. The fifths patch replaces the `customVoicing` branch of `transposeSlotMusicalData` at the anchor `      } else if (slot.customVoicing && Array.isArray(slot.midis) && slot.midis.length) {\n        const nextMidis = slot.midis.map(m => Math.round(m) + delta);`.
- Test: `tests/fingering.test.mjs`, `tests/integration.test.mjs`

**Interfaces:**
- Produces: `Harmonia.fingering.transpose(record, semitones, {strings:[40,45,50,55,59,64], maxFret:15}) → record`. The result has a new `key` with every pitch class and the bass shifted by `semitones`. The rules:
  - With `frets`, add `semitones` to every non-null fret, open strings included.
  - If any fret falls below 0, add 12 to all of them.
  - If any fret then exceeds 15, shift `midis` by `semitones` and re-map them with the fretboard mapper.
  - Without `frets`, shift `midis` by `semitones`.
  - `midis` is always recomputed from the frets when frets exist.
- The Tonnetz whole-progression transpose (the `setTransposeMode` path), when hosted, calls `transpose` on `hostFingered` rather than dropping it. Cube has no progression transpose.

- [ ] **Step 1: Write the failing tests.**
  - `transposeFingered moves the shape up the neck`: C `[null,3,2,0,1,0]` up 2 gives `[null,5,4,2,3,2]`.
  - `transposeFingered jumps 12 when below the nut`: `[null,3,2,0,1,0]` down 1 gives `[null,14,13,11,12,11]`, with midis one octave above a literal shift.
  - `transposeFingered falls back past fret 15`: `[null,14,13,11,12,11]` up 3 gives `midis` equal to the input midis plus 3.
  - `keyboard-only fingerings shift by semitones`: `{midis:[60,64,67], frets:null}` down 5 gives `[55,59,62]`.
  - `hosted fifths transpose keeps the fingered shape`: the Transpose card moves C to D, and the slot frets equal the first case.
- [ ] **Step 2: Run the tests and confirm they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Regenerate and run all gates.**
- [ ] **Step 5: Commit, push and confirm the deploy.** Message: `Keep fingered shapes when transposing`.

### Task 8: The drawer stops above the transport rows

**Files:**
- Modify: `scripts/editor-bridge.js` (a new `layout` op with payload keys `''`), `scripts/cube.js`, `scripts/tonnetz.js`, `scripts/fifths.js` (`editor.transport()`), `site/shell/workspace.js`, `site/shell/workspace.css:93`
- Test: `tests/integration.test.mjs`, `tests/workspace-browser.mjs`

**Interfaces:**
- Produces: `editor.transport() → Element`. Cube returns the parent of `#btnPlaySec`. Tonnetz returns the parent of `#playProgBtn`. Circle of Fifths returns the parent of `#playProgBtn`.
- The `layout` op returns `{reserve:number}`. `reserve` is `innerHeight - rect.top` when the row's top is in the lower half of the viewport, else 0, rounded up to whole pixels.
- The workspace sets `--drawer-reserve` on `#patterns` from `layout`. It re-measures on activate, on drawer open and on window resize. `.pbody` becomes `bottom: calc(100% + var(--drawer-reserve, 0px))`, with a max-height of `min(42dvh, available)`.

- [ ] **Step 1: Write the failing tests.**
  - `layout op reports the transport reserve`, in `integration.test.mjs`: for each app, the op returns a number of 0 or more.
  - `open drawer leaves every transport row clickable`, in `workspace-browser.mjs`: at widths 1280 and 390, open the drawer in each of the three editors. The drawer's bottom must be at or above the transport row's top, and `elementFromPoint` at the play button's centre must hit the play button.
- [ ] **Step 2: Run the tests and confirm they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Regenerate and run all gates.**
- [ ] **Step 5: Commit, push and confirm the deploy.** Message: `Stop the pattern drawer above each editor's transport`.

### Task 9: Same notes everywhere, and docs

**Files:**
- Modify: `tests/patterns-browser.mjs`, `docs/NATIVE_SYNC.md`, `docs/HANDOFF.md`, `docs/PARITY.md` (the fifths rows)

**Interfaces:**
- Consumes everything above, and `tests/smf.mjs` from Task 4.

- [ ] **Step 1: Extend the probe.** In the workspace:
  - Build 6 chords in Cube. Open Circle of Fifths and finger chord 2 on the fretboard (strip it to 3 strings) and chord 4 on the keyboard.
  - Give each chord a different pattern: a strum, an arpeggio, a triplet and a 2-bar pattern. Lock chord 5, Apply All with campfire and set swing 30.
  - Export MIDI from Cube, Tonnetz and Circle of Fifths, plus the workspace export. Parse each to sorted rows of `[startTick, durationTicks, midi, velocity]`, and assert that all four are deep-equal.
  - Assert that chords 2 and 4 sound only their fingered midis.
  - Export MusicXML from Circle of Fifths and Tonnetz. Assert equal pitch and duration sequences, and no `<fingering>` or `<technical>` elements.
  - Save the harmony file, reopen it in a fresh page, and assert the same rows and that fingerings, patterns and locks are unchanged.
  - Transpose up 2 in Circle of Fifths, and assert the fingered shapes moved and the three editors still deep-equal.
- [ ] **Step 2: Run it.** Expected: PASS. If a mismatch appears, debug with superpowers:systematic-debugging before changing anything.
- [ ] **Step 3: Update the docs.** In `NATIVE_SYNC.md`, describe the fingered record, the same-chord rule, the transpose rule and the three-editor sync. In `HANDOFF.md`, record the status, and list the user's manual GarageBand and MuseScore 4 check as pending.
- [ ] **Step 4: Run every gate.**
- [ ] **Step 5: Commit, push and confirm the deploy.** Message: `Verify identical fingered, patterned notes across all editors and exports`.

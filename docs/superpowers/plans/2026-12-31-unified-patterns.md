# Unified Patterns Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every chord its own rhythm pattern, edited in one workspace strip and rendered by one shared renderer, so Cube Dance, Tonnetz and their MIDI exports produce identical notes.

**Architecture:** A pure renderer (`site/shell/patterns.js`) turns a chord and its pattern into note events at 960 PPQ. The workspace owns the pattern state (`site/shell/pattern-state.js`) and the strip UI. It pushes per-chord patterns into whichever editor is open through new bridge ops. The same renderer file is inlined into each editor's runtime, and small runtime patches route playback, audition and MIDI export through it. Sync carries patterns under `mse.extensions.harmonia.patterns` as a list in song order.

**Tech Stack:** Plain browser JavaScript (IIFE modules on `globalThis.Harmonia`), `node --test` with jsdom, and the Playwright browser probes. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-31-unified-patterns-design.md`

## Global Constraints

- `standalone/`, `SHA256SUMS` (8 OK) and the baseline tag are immutable. Editor changes go only through `scripts/runtime.mjs` `replace`/`insert`/`guard`, with exactly one anchor match, or `html.replaceAll` where the count is asserted.
- No emojis anywhere in the strip or its labels. The lock is the text "Lock" / "Locked", or a small inline SVG padlock.
- 4/4 only. Each pattern stores `meter: [4,4]`.
- PPQ 960 everywhere in the renderer. Every tick value it emits is an even integer, so Tonnetz's 480 PPQ export is exact.
- Gates stay green after every task:
  - `HARMONIA_JSDOM=/Users/timothykoerner/Desktop/ArcadeII/node_modules/jsdom node --test tests/*.test.mjs`
  - the three browser probes (`node tests/<name>-browser.mjs /Users/timothykoerner/Desktop/ArcadeII/node_modules/playwright` with `python3 scripts/serve.py 8732` running)
  - `node scripts/parity.mjs --check`
  - `shasum -a 256 -c SHA256SUMS`
- After touching runtime or shell files, regenerate with `node scripts/runtime.mjs && node scripts/version.mjs`.
- Each task ends with: commit (message ends `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`), then `git push`, then deploy confirmation. Deploy confirmation means: sleep 20, `gh run list --limit 1 --json databaseId,headSha,status`, check that headSha equals HEAD, then `gh run watch <id> --exit-status`.
- Keep reports to the user short (they are conserving weekly usage).

## Review Focus

1. **Chords inserted, deleted or reordered inside an editor.** Patterns must stay with their chord, not with its position. A new chord inherits the previous chord's pattern, unlocked. Test: Task 2 `reconcile keeps patterns with ids across insert and reorder`.
2. **The chord count changes between editors** (for example, one editor drops an empty step). Position mapping must not shift every later pattern by one. Test: Task 2 `fromMse aligns by startTick, not by index`.
3. **A chord shorter than its pattern, or not a whole number of steps** (1.5 beats, ½ bar). Notes are cut at the boundary and nothing rings past it. Test: Task 1 `cuts at chord end and never crosses it`.
4. **Editor-only layers** (Cube pedal bass and melody, Tonnetz pedal bass and melody pin). These sit outside the pattern and must not make the two editors' rendered chord notes differ. Test: Task 8 compares exports with these layers off, and asserts that the renderer input equals the chord's `resolvedMidiNotes` in both editors.
5. **Pattern edits made while a song is playing.** No crash. The change takes effect from the next chord played. Test: Task 7 `setPatterns during playback does not throw`.

---

### Task 1: Pattern model, presets and renderer

**Files:**
- Create: `site/shell/patterns.js`
- Create: `site/shell/pattern-presets.js`
- Test: `tests/patterns.test.mjs`

**Interfaces:**
- Produces, on `(globalThis.Harmonia ||= {}).patterns`:
  - `PPQ = 960`
  - `VELOCITY = {soft:60, normal:90, accent:115}`
  - `ACTIONS = ['D','U','B','H','1','2','3','4','T','N','X','-','.']`. `T` is Top, `N` is Next ↑, `-` is Hold and `.` is Rest.
  - `stepsPerBeat(subdiv)` returns 2 for `'8'`, 4 for `'16'` and 3 for `'3'`.
  - `stepCount(pattern)` returns `bars*4*stepsPerBeat`.
  - Pattern shape: `{v:1, meter:[4,4], subdiv:'8'|'16'|'3', bars:0.5|1|2|4, steps:string[], accents:(0|1|2)[], presetId:string|null, name:string}`. `accents` has the same length as `steps`; 0 is soft, 1 normal, 2 accent.
  - `resize(pattern, {subdiv?, bars?}) → pattern`.
  - `renderChord({startTick, durationTicks, midi:number[]}, pattern, swing) → [{startTick, durationTicks, midi, velocity}]`
  - `fromCof({rhythm, bars, subdiv, rhythmPresetId}) → pattern`
  - `PRESETS`: an array of `{id, group, name, pattern}`
  - `preset(id) → pattern`, a fresh copy
- `pattern-presets.js` sets `Harmonia.patternPresets` to the raw data. `patterns.js` reads it if present. In the editor runtime both files are inlined in order (Task 4).

- [ ] **Step 1: Write failing tests in `tests/patterns.test.mjs`.** Load both files with `vm.runInContext` on a `{Harmonia:{}}` context, the way `tests/harmony-sync.test.mjs` loads its module. Tests and assertions:
  - `presets include all 28 Circle of Fifths presets and the Harmonia classics`: `PRESETS.length === 34`. The groups are exactly the five CoF categories plus `'Harmonia classics'`. Every CoF id from `RHYTHM_PRESETS` (standalone/circle_of_fifths_studio_v5_1_3.html:2438) is present. `preset('travis').steps` deep-equals `['B','3','2','4','B','3','2','4']`.
  - `Circle of Fifths symbols map losslessly`: `fromCof({rhythm:['A1','-','X','D'], bars:1, subdiv:16})` gives `subdiv '16'`, steps `['1','-','X','D']`, all accents 1. CoF `'-'` maps to Hold `'-'`.
  - `step counts follow 4/4`: 8th at ½, 1, 2 and 4 bars gives 4, 8, 16 and 32 steps. Triplet at 1 bar gives 12. 16th at 1 bar gives 16.
  - `whole bar ring on a C triad over 4 beats`: `renderChord({startTick:0,durationTicks:3840,midi:[60,64,67]}, preset('ballad-pad'), 0)` equals three events starting at 0, 16 and 32. Each ends at 3840 and has velocity 90.
  - `actions pick chord notes`: on `[48,60,64,67,71]`, B → 48, H → `[64,67,71]`, `'4'` → 67, Top → 71. Rendering steps `N,N,N,N,N,N` gives 48, 60, 64, 67, 71, 48. On a triad, `'4'` gives the top note (clamp rule).
  - `hold extends, rest ends`: steps `['D','-','.','D',...]` at 8th. The first strum's notes end at tick 960; the second starts at 1440.
  - `hold on the first step is a rest`: the reggae preset produces no event at tick 0.
  - `mute is short and quiet`: an `X` step gives the lowest three notes at velocity 40, duration 120, with no spread.
  - `accents set velocity`: accents `[2,0,1,...]` give 115, 60, 90. `U` is the accent velocity minus 8.
  - `swing delays the off-beat eighths only`: at swing 100, 8th step 1 starts at `480+158`. 16th steps 1 and 3 are unchanged, while 16th step 2 is delayed by 158. Triplets are unchanged. All ticks are even.
  - `pattern repeats over a longer chord`: a ½-bar pattern on a 4-bar chord repeats 8 times.
  - `cuts at chord end and never crosses it`: a 1-bar Driving 8ths on a 1.5-beat chord (`durationTicks:1440`) gives onsets only below 1440, and every `startTick+durationTicks <= 1440`.
  - `minimum duration is 120 ticks unless the chord end cuts it`.
  - `resize keeps onsets`: resizing an 8th pattern to 16th puts the old step i at new step 2i, with Hold between. Resizing 1 bar to 2 bars repeats the steps.
- [ ] **Step 2: Run the tests and confirm they fail.** Run `node --test tests/patterns.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3: Write `pattern-presets.js`.** Copy the 28 CoF presets verbatim (ids, categories, names and steps) as 8-step 8th patterns, with `A1`–`A4` already mapped to `1`–`4`. Add the Harmonia classics. Two of them are rebuilt from `buildGrooveEvents` (tonnetz standalone ~8325).
  - `h-ballad`, 16th, 1 bar: `B`+accent on step 0; `D` on 4, 8 and 12, soft; Hold elsewhere.
  - `h-waltz`, triplet, 1 bar: `B` on 0, `H` on 4 and 8, soft.
  - `h-syncopated`, 16th, 1 bar: `D` on 0 (accent), and `H` on 3, 6, 10 and 13.
  - `h-drive8`, 8th: `D` on even steps (accent), `H` on odd steps (soft).
  - `h-arp-up`, 8th: `N` ×8.
  - `h-arp-down`, 8th: `T,3,2,1,T,3,2,1`.
- [ ] **Step 4: Write `patterns.js`.** The render algorithm:
  - Step length = `960/stepsPerBeat`. Step `k` of the chord uses `steps[k % n]` and starts at `startTick + k*stepTicks`. Stop when the start reaches or passes the chord end.
  - A sounding action ends the previous notes. Its notes end at the onset of the next step that is not `-`, or at the chord end.
  - `.` ends the previous notes and emits nothing.
  - Swing applies only when the step's offset within its beat is exactly 480: `2*Math.round(swing*0.792)`, which is 158 at 100.
  - Strum spread is 16 ticks per note, in pitch order for D and reverse order for U. The notes share their end tick.
  - `N` keeps a cursor per render. Single-note actions (B, 1–4, T, N) set the cursor to that note's index.
  - Dedupe and sort the chord notes first.
- [ ] **Step 5: Run the tests and confirm they pass.** Run `node --test tests/patterns.test.mjs`, then the full jsdom suite. Expected: all PASS.
- [ ] **Step 6: Commit, push and confirm the deploy.** Message: `Add the shared pattern renderer and presets`.

### Task 2: Pattern state

**Files:**
- Create: `site/shell/pattern-state.js`
- Test: `tests/pattern-state.test.mjs`

**Interfaces:**
- Consumes: `Harmonia.patterns.preset`, `resize`, `fromCof`.
- Produces: `Harmonia.patternState.create({onChange}) → store` with:
  - `reconcile(chords)`. `chords` is `[{id, startTick, durationTicks, midi, asPlayed:boolean, style:string|null}]` in song order. Known ids keep their entry. A new id copies the previous chord's pattern, unlocked. The first chord gets `preset('ballad-pad')`. An `asPlayed` chord gets `{asPlayed:true, locked:true}`. A chord with no entry and a `style` migrates via `STYLE_PRESET = {block:'ballad-pad', arpUp:'h-arp-up', arpDown:'h-arp-down', arp:'h-arp-up', ballad:'h-ballad', waltz:'h-waltz', syncopated:'h-syncopated', drive8:'h-drive8'}`.
  - `entry(id) → {pattern, locked, asPlayed}`
  - `setPattern(id, pattern, {lock})`. Painting passes `lock:true`. Choosing a preset passes `lock:false` and clears `asPlayed`.
  - `toggleLock(id)`
  - `copy(id)`; `paste(id)`, which works on a locked chord and leaves it locked.
  - `applyAll(id) → {applied, kept}`
  - `swing` (get/set, 0–100)
  - Library: `library()`, `savePreset(name, pattern) → id`, `renamePreset(id, name)` and `deletePreset(id)`. Custom ids start with `u-`.
  - `byChord() → {[id]: pattern}`, for the editor. As-played chords are left out, so the editor keeps their own notes.
  - `toMse(chords) → {v:1, swing, library, chords:[{startTick, pattern, locked, asPlayed}]}`
  - `fromMse(ext, chords)`, which aligns by nearest `startTick` and does not rely on index.

- [ ] **Step 1: Write failing tests.** `reconcile keeps patterns with ids across insert and reorder`, `new chord inherits previous pattern unlocked`, `first chord defaults to Whole Bar Ring`, `migration maps saved styles`, `as played chords are locked and excluded from byChord`, `painting locks, choosing a preset does not`, `paste works on a locked chord`, `applyAll skips locked and reports counts`: with 4 chords, 1 of them locked, applyAll from chord 0 returns `{applied:2, kept:1}`. Also `deleting a library preset leaves chords unchanged`, `toMse/fromMse round trip keeps patterns, locks, swing and library`, and `fromMse aligns by startTick, not by index`: an ext with chords at 0, 3840 and 7680, applied to chords at 0 and 7680, gives the second chord the third pattern.
- [ ] **Step 2: Run the tests and confirm they fail.**
- [ ] **Step 3: Implement `pattern-state.js`.** Store entries in a `Map` keyed by id. Call `onChange()` after every mutation.
- [ ] **Step 4: Run the tests and confirm they pass,** then run the full suite.
- [ ] **Step 5: Commit, push and confirm the deploy.** Message: `Add per-chord pattern state with locks and a preset library`.

### Task 3: Sync and the project file carry patterns

**Files:**
- Modify: `site/shell/harmony-sync.js` (`digest`, `create`)
- Modify: `site/shell/workspace.js`. Create the store next to `sync` at line 32. Change `saveHarmony`/open (~372–390) only if a test shows the head alone is not enough.
- Test: `tests/harmony-sync.test.mjs`, `tests/workspace.test.mjs`

**Interfaces:**
- Consumes: `patternState.toMse` and `fromMse`.
- Produces:
  - `harmonySync.create({storage, key, decorate})`. `decorate(mse) → mse` runs on the progression in `leave` before digesting and publishing.
  - `digest(mse)` also covers `JSON.stringify(mse?.extensions?.harmonia?.patterns ?? null)`.
  - `Harmonia.patternStore`, the workspace's single store.

- [ ] **Step 1: Write failing tests.**
  - `digest changes when only a pattern or lock changes`.
  - `leave publishes a pattern-only change`: the export is unchanged and decorate returns a different pattern ext, so `published:true`.
  - `progression keeps extensions.harmonia`.
  - In workspace.test: `saved harmony file restores patterns, locks and library`. Save, then open in a fresh workspace, then check that `patternStore.entry(id)` matches.
- [ ] **Step 2: Run the tests and confirm they fail.**
- [ ] **Step 3: Implement.**
  - The workspace passes `decorate: mse => ({...mse, extensions:{...mse.extensions, harmonia:{...mse.extensions?.harmonia, patterns:patternStore.toMse(mse.chords)}}})`.
  - On `enter` and `adopt`, after the import: call `patternStore.fromMse(head.mse.extensions?.harmonia?.patterns, chords)` with chords from the new `chords` op (Task 4), then push `setPatterns`.
  - Pattern edits call the existing `revise` path so a revision is published.
- [ ] **Step 4: Run the tests and confirm they pass.** Run the full suite and the workspace browser probe.
- [ ] **Step 5: Commit, push and confirm the deploy.** Message: `Carry patterns through sync and the harmony file`.

### Task 4: Bridge ops and renderer in the editor runtime

**Files:**
- Modify: `scripts/editor-bridge.js` (`operations` ~66, the payload key map ~117)
- Modify: `scripts/runtime.mjs:92`. Hooks become `['site/shell/pattern-presets.js','site/shell/patterns.js','scripts/'+app+'.js','scripts/editor-bridge.js']`.
- Modify: `scripts/cube.js`, `scripts/tonnetz.js` (the `editor` object)
- Test: `tests/integration.test.mjs` (existing runtime harness)

**Interfaces:**
- Produces, in each editor closure: `const hostPatterns = {enabled:false, byChord:{}, swing:0}`, declared in `editor-bridge.js` before `editor` is used.
- The `editor` object gains:
  - `chords() → [{id, startTick, durationTicks, midi, asPlayed, style}]`. `midi` is exactly what the renderer gets: Cube passes `resolved.midi`; Tonnetz passes the sorted unique union of its bass note and `resolveStepSoundingMidi(step)`, using the same `full` rule as `buildGrooveEvents`. `asPlayed` is true for Cube `step.preserveImportedEvents` and for Tonnetz steps with `ownedNotes(step).length`. `style` is `state.arpMode` for Cube and `state.groove` for Tonnetz.
  - `audition(id)`, which plays that chord once through the patched path.
- New bridge ops with their payload keys:
  - `chords` (`''`)
  - `setPatterns` (`'byChord,swing'`). It sets `hostPatterns.enabled=true` and the other fields, then calls `changed()`.
  - `auditionChord` (`'id'`)
- `Harmonia.patterns` is available inside both editors.

- [ ] **Step 1: Write failing tests.** `runtime inlines the pattern renderer once per editor`, `bridge exposes chords, setPatterns and auditionChord`, and `setPatterns rejects unknown payload keys`.
- [ ] **Step 2: Run the tests and confirm they fail.**
- [ ] **Step 3: Implement.** The CSP hash in runtime.mjs is already computed after insertion, so it needs no change.
- [ ] **Step 4: Regenerate, then run the full suite, parity and checksums.**
- [ ] **Step 5: Commit, push and confirm the deploy.** Message: `Expose chords and pattern ops through the editor bridge`.

### Task 5: Cube plays and exports patterns

**Files:**
- Modify: `scripts/runtime.mjs`, in the `cube` branch
- Test: `tests/harmonic-editing-browser.mjs`, plus a jsdom case in `tests/integration.test.mjs` if the harness can resolve performance events

**Interfaces:**
- Consumes: `hostPatterns`, `Harmonia.patterns.renderChord`.
- Patches. Each anchor matches once in `standalone/cube_dance_composer_studio_v1_2_1.html`.
  - Before `      // Materialize authored chord voicing events with stable unique IDs`, insert a hosted branch. If `isPerf && hostPatterns.enabled && hostPatterns.byChord[step.id]`, render with `{startTick:relStart, durationTicks:durTicks, midi:chordMidi}`. Push the events in the existing shape (`id: ne_${step.id}_${i}`, trackId, sectionId, `chordId: step.id`, role `'performance'`, `origin: source`, channel 0, secKey, `stepIndex: sIdx`), and update `maxTick`, `ownedIds`, `emittedEventIds` and `chordOwnedEventIds` as the block branch does. Then `return`.
  - Chord audition (~2995, `AudioEngine.playChord(resolved.midi, …)`) and `btnAuditionCurrent` (6519): when hosted, call `editor.audition(step.id)` instead. It schedules the rendered events with `AudioEngine.playNote(midi, durSec, velocity/127, delaySec)`.
  - Hide `#selArp` in the runtime (a `style` element with `#selArp,label[for=selArp]{display:none}`). Look up the real label markup and hide whatever wraps the select.

- [ ] **Step 1: Write a failing browser test.** In the probe, call `setPatterns` with Travis Pick on chord 1 and Driving 8ths on chord 2. Then `export` and assert that the MSE `noteEvents` for each chordId equal `renderChord(...)` for that chord. Assert that `#selArp` is not visible.
- [ ] **Step 2: Run it and confirm it fails.**
- [ ] **Step 3: Implement the patches.**
- [ ] **Step 4: Regenerate and run the probe, the suite, parity and checksums.**
- [ ] **Step 5: Commit, push and confirm the deploy.** Message: `Render Cube playback and export from chord patterns`.

### Task 6: Tonnetz plays and exports patterns

**Files:**
- Modify: `scripts/runtime.mjs`, in the `tonnetz` branch
- Test: `tests/harmonic-editing-browser.mjs`

**Interfaces:**
- Consumes: `hostPatterns`, `Harmonia.patterns.renderChord`.
- Adds, in `scripts/tonnetz.js`: `hostGrooveEvents(step, notes, bassMidi, beats) → [{offsetBeats, durBeats, notes:[midi], vel}]`. It renders the hosted pattern (start 0, `durationTicks: Math.round(beats*960)`, midi = the `full` union) into one event per note, with `offsetBeats=startTick/960` and `durBeats=durationTicks/960`. It falls back to `buildGrooveEvents(notes, bassMidi, beats, state.groove)` when the step is not hosted or is as-played.
- Patches. Assert each count.
  - `replaceAll` `playGrooveForStep(state.activeNotes, pcToBassMidi(effBassPc), beats);` → `playGrooveForStep(state.activeNotes, pcToBassMidi(effBassPc), beats, step);` (2 matches).
  - `function playGrooveForStep(chordNotes, bassMidi, beats) {` gains a `step` parameter, and its `buildGrooveEvents(...)` line uses `hostGrooveEvents(step, chordNotes, bassMidi, beats)`.
  - Its trigger becomes `playMidiNotes(ev.notes, durSec, false, ev.vel)`. `playMidiNotes` gains a 4th parameter `vel=null`. When set, the two `triggerAttackRelease` velocities use `vel/127`, and the native fallback gain is scaled by `vel/90`.
  - In `exportProgressionMidi`: `buildGrooveEvents(notes, bassMidi, beats, state.groove)` → `hostGrooveEvents(step, notes, bassMidi, beats)`. The existing 60-tick floor never triggers, because rendered durations are at least 120 at 960 PPQ.
  - The MSE export (`buildMusicStudioExchange`): when hosted, include the rendered events as chord-linked `noteEvents`, so the workspace export matches Cube. Add this only if a test shows they are missing today.
  - Hide `#grooveSelect` and its label.

- [ ] **Step 1: Write a failing browser test.** Load the same two-chord project and patterns as Task 5. Capture `playMidiNotes` calls through `window.__TONNETZ_AUDITION_CAPTURE__` during song playback, and assert that the onset order and pitches match `renderChord`. Assert that the progression MIDI download parses to the rendered notes, normalized to beats. Assert that `#grooveSelect` is hidden.
- [ ] **Step 2: Run it and confirm it fails.**
- [ ] **Step 3: Implement the patches.**
- [ ] **Step 4: Regenerate and run the probe, the suite, parity and checksums.**
- [ ] **Step 5: Commit, push and confirm the deploy.** Message: `Render Tonnetz playback and export from chord patterns`.

### Task 7: The pattern strip

**Files:**
- Create: `site/shell/pattern-strip.js`
- Modify: `site/shell/workspace.css`, `site/index.html` (add the strip container and the two pattern scripts before `workspace.js`), `site/shell/workspace.js` (mount the strip, and push `setPatterns` after store changes and after `enter`)
- Test: `tests/workspace.test.mjs`, `tests/workspace-browser.mjs`

**Interfaces:**
- Consumes: `Harmonia.patternStore`, `Harmonia.patterns.PRESETS`, and the `chords`/`setPatterns`/`auditionChord` ops through `channel.call`.
- Produces: `Harmonia.patternStrip.mount(root, {store, call}) → {refresh(chords), select(id)}`.
- Copy and layout, from the spec and the mockup:
  - Header: "Patterns", a collapse toggle, and Swing (0–100).
  - Chord cards show the symbol, the pattern name ("As played" where it applies) and a lock button labelled "Lock" or "Locked".
  - Editor row 1: ◀, a grouped `<select>` (one `optgroup` per group, plus "My presets"), ▶, "+ Save as…" (which uses `prompt` for the name), Rename and Delete (shown for custom presets only), 8th / 16th / Triplet, ½ / 1 / 2 / 4 bars, Copy, Paste, Apply All, Play chord.
  - Palette: ↓ Down, ↑ Up, B Bass, H High, 1, 2, 3, 4, Top, Next ↑, × Mute, — Hold, · Rest.
  - Then the step grid and the accent row, which cycles soft → normal → accent.
  - The Apply All note reads `Applied to N chords · M locked chords kept`.

- [ ] **Step 1: Write failing tests.**
  - `strip has no emoji`: no character in `\p{Extended_Pictographic}` in `root.textContent` or in any `title`/`aria-label`.
  - `painting a step locks the chord`.
  - `choosing a preset does not lock`.
  - `apply all shows the kept count`.
  - `collapsing hides the strip but keeps patterns`.
  - `setPatterns during playback does not throw` (browser probe: start the song, paint, wait 500 ms, and check the console has no errors).
- [ ] **Step 2: Run them and confirm they fail.**
- [ ] **Step 3: Implement.** Selection follows the editor: on each status heartbeat, if the summary carries a selected chord id, call `select(id)`. Add a `selected` field to the bridge `summary()` for both editors (Cube `state.selectedStepIndex`, Tonnetz the active step).
- [ ] **Step 4: Regenerate and run the suite and the three probes.**
- [ ] **Step 5: Commit, push and confirm the deploy.** Message: `Add the workspace pattern strip`.

### Task 8: Sameness across editors, and docs

**Files:**
- Create: `tests/patterns-browser.mjs`
- Modify: `docs/NATIVE_SYNC.md` (a patterns section), `docs/HANDOFF.md` (status), `tests/parity/features.json` if a feature entry is expected for new UI

**Interfaces:**
- Consumes everything above.

- [ ] **Step 1: Write the probe.**
  - In the workspace, build a 4-chord project in Cube with pedal bass and melody off. Give it 4 different patterns: one custom saved preset, one with accents, one triplet and one 2-bar. Lock one chord. Use Apply All with Campfire Strum.
  - Assert that the 3 unlocked chords changed and the locked one did not.
  - Export Cube MIDI. Switch to Tonnetz and export the progression MIDI. Parse both with a small SMF reader in the test, into `[startBeat, durBeat, midi, velocity]` sorted.
  - Assert they are deep-equal.
  - Assert that each chord's pattern, lock and the library are unchanged after the switch.
  - Save the harmony file, reopen it in a fresh page and assert the same.
- [ ] **Step 2: Run it.** Expected: PASS. If a mismatch appears, debug with superpowers:systematic-debugging before changing anything.
- [ ] **Step 3: Update the docs.** Explain how patterns travel (the extension, the position mapping and the as-played rule), and list the user's manual GarageBand and MuseScore 4 check as pending.
- [ ] **Step 4: Run every gate.**
- [ ] **Step 5: Commit, push and confirm the deploy.** Message: `Verify identical pattern notes across editors and exports`.

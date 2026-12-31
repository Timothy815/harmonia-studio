# Native Harmony Sync Implementation Plan (Milestone 1: Cube Dance ↔ Tonnetz)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cube Dance and Tonnetz run with their full standalone features inside the workspace and share one progression by syncing on every switch, with a parity tracker showing what works.

**Architecture:** Remove the Phase 3E shell-owned editing layer (control gating, intercepted buttons, shell commands). Each hosted editor keeps its native UI and undo. A new shell module, `Harmonia.harmonySync`, exports from the editor being left and imports into the editor being entered, using each app's own exporter and importer. A musical digest prevents spurious revisions. Native snapshots give a lossless return to the editor that made the change.

**Tech Stack:** Plain browser JavaScript (deferred scripts that attach to the global `Harmonia`), Node 24 `node:test`, jsdom (via `tests/host.mjs`), Playwright with Chromium for browser probes.

**Spec:** [docs/NATIVE_SYNC.md](../../NATIVE_SYNC.md)

## Global Constraints

- The files in `standalone/`, `SHA256SUMS` and the tag `standalone-baseline-v1.0.0` stay unchanged. `shasum -a 256 -c SHA256SUMS` must report 8 OK after every task.
- The standalone behavior is the reference. A runtime patch is allowed only for hosting: storage key renames, audio guards and output routing, Tone async load, CSP, bridge injection, and `allowEmptyShared` for empty progressions. A patch that changes musical behavior is not allowed.
- Run jsdom tests as `HARMONIA_JSDOM=/Users/timothykoerner/Desktop/ArcadeII/node_modules/jsdom node --test tests/<file>.test.mjs`.
- Run browser probes with `./Start\ Workspace.command` running and `node tests/<probe>.mjs /Users/timothykoerner/Desktop/ArcadeII/node_modules/playwright`.
- After editing `scripts/*` run `node scripts/runtime.mjs`. After editing `site/shell/*` or `site/index.html` run `node scripts/version.mjs`.
- Match the existing code style: two-space indent, compact expressions, sparse comments, no modules in `site/` (attach to `Harmonia`).
- Work on `feature/phase-3e-harmonic-editing` or a branch cut from it. Do not merge to `main`.
- Keep commit messages ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Push after every task's commit (`git push`). The Pages workflow redeploys https://timothy815.github.io/harmonia-studio/?workspace from this branch. Confirm the run with `gh run watch` before starting the next task.

## Review Focus

1. **Empty progression.** Switching away from an editor that has no chords, before anything is written, creates no revision and does not clear the other editor. Owner: Task 4 (`leave with empty export at revision 0 publishes nothing`).
2. **Chord one editor cannot represent.** A Tonnetz seventh chord entering Cube Dance keeps its notes and timing. The parity report lists the loss and nothing throws. Owner: Task 3 (`tonnetz seventh chord survives import into cube`).
3. **Switch during playback.** Playback in the editor being left stops, and its export still completes. Owner: Task 5 (`switching while playing stops audio and still syncs`).
4. **Refresh mid-session.** The head and its last 20 revisions come back, and the first editor shown loads the head. Owner: Task 5 (`refresh restores head and editors load it`).
5. **Rapid repeated switching.** Clicking tabs faster than switches finish never interleaves an export with an import. Owner: Task 5 (`overlapping switch requests run in order`).

---

### Task 1: Parity tracker

**Files:**
- Create: `tests/parity/features.json`
- Create: `scripts/parity.mjs`
- Create: `docs/PARITY.md` (generated)
- Test: `tests/parity.test.mjs`

**Interfaces:**
- Produces: `features.json` is an array of `{id, app, feature, controls: string[], hosted: 'works'|'broken'|'untested'|'not-hosted', evidence: string|null}`. `app` is one of `cube, tonnetz, fifths, notation, tablature, euclidean, signal, intervals`. `id` is `<app>.<kebab-name>`. `evidence` is a test name or `manual YYYY-MM-DD`.
- Produces: `node scripts/parity.mjs` writes `docs/PARITY.md` with one table per app and a totals line per status. `node scripts/parity.mjs --check` exits 1 when any `works` entry has `evidence: null`.

- [ ] **Step 1: Write the failing tests** in `tests/parity.test.mjs`:
  - `every cube and tonnetz button id is covered`: read each standalone file, collect every `<button id="...">` and `<select id="...">`. Assert each appears in some Cube or Tonnetz feature's `controls`.
  - `works requires evidence`: run `scripts/parity.mjs --check` and assert exit 0.
  - `ids are unique and well formed`: assert `/^(cube|tonnetz|fifths|notation|tablature|euclidean|signal|intervals)\.[a-z0-9-]+$/` and uniqueness.
- [ ] **Step 2: Run it.** Expected: FAIL, the files are missing.
- [ ] **Step 3: Write `features.json`.** Group Cube Dance and Tonnetz controls into user-facing features from each standalone's UI, for example "add chord", "PLR transform", "save native project", "MIDI input", "ear training". Set them all to `untested`. Add one `not-hosted` entry per other app, with feature `"whole app"` and `controls: []`.
- [ ] **Step 4: Implement `scripts/parity.mjs`** as an ES module, in the style of `scripts/version.mjs`.
- [ ] **Step 5: Run the tests and `node scripts/parity.mjs`.** Expected: PASS, and `docs/PARITY.md` exists.
- [ ] **Step 6: Commit** with the message `Track hosted feature parity against the standalone apps`.

### Task 2: Run hosted editors with their full native UI

**Files:**
- Modify: `scripts/runtime.mjs` (remove shared-mode patches and hooks)
- Delete: `scripts/harmonic-controls.js`, `scripts/harmonic-view.js`, `scripts/harmonic-piano.js`
- Modify: `scripts/cube.js`, `scripts/tonnetz.js` (remove `harmonic*` members, `markSharedChord` and the owned-note helpers in `tonnetz.js`)
- Modify: `scripts/editor-bridge.js` (remove `harmonicLoad/Read/Select/Status/Camera`, `submitHarmonic` and `notifyHarmonic`. Keep `summary, snapshot, export, activate, deactivate, stop, panic, preview, cancel, accept`.)
- Test: `tests/native-ui.test.mjs`

**Interfaces:**
- Produces: hosted editors whose behavior differs from standalone only by the allowed hosting patches. The bridge keeps the operation set listed above.

- [ ] **Step 1: Write the failing tests** in `tests/native-ui.test.mjs`, using `host(app)` from `tests/host.mjs`:
  - `no hosted element is inert`: for cube and tonnetz, call `activate` and assert `document.querySelectorAll('[inert]').length===0`.
  - `native add chord works hosted`: in cube, click `#btnAddCurrent` and assert `call('export').chords.length` grows by 1. In tonnetz, click `#addCustomToProgBtn` with the same assertion.
  - `native undo works hosted`: after the add, click `#btnUndo` (cube) or `#undoProgBtn` (tonnetz) and assert the chord count returns.
  - `runtime has no musical patches`: assert `runtime(app)` contains none of `harmonicPick`, `sharedNeutralGraph`, `syncOwnedPitches`, `removeOwnedNotes`, `harmonicStrip`.
- [ ] **Step 2: Run it.** Expected: FAIL on inert elements and on the musical-patch strings.
- [ ] **Step 3: Remove the patches.** In `runtime.mjs`, delete every `replace`, `insert` and `replaceAll` whose code references `harmonic`, `sharedNeutralGraph`, `harmonicStrip`, `Owned`, `originalPerformance`, `progression.length > 24` or the section `span` cursor. Keep the storage keys, `guard(...)` calls, the `hostAudio.output` regex, the Tone script removal, `hostAudio.schedule`, `allowEmptyShared`, `silence/unmute`, the auto-orbit and timeline `hostAudio.active` checks, and the CSP. Drop the deleted files from `hooks`.
- [ ] **Step 4: Regenerate and run the tests.** Run `node scripts/runtime.mjs`, then this task's test, `tests/integration.test.mjs` and `tests/exchange.test.mjs`. Expected: PASS. Delete `tests/harmonic-edits.test.mjs`, `tests/harmony-audio.test.mjs` and `tests/harmony.test.mjs`. They test the removed layer. Note that removal in the commit message.
- [ ] **Step 5: Update parity.** Set the add and undo features of both apps to `works` with this task's test names as evidence. Run `node scripts/parity.mjs`.
- [ ] **Step 6: Commit** with the message `Host Cube Dance and Tonnetz with their full native controls`.

### Task 3: Native import operation in both editors

**Files:**
- Modify: `scripts/editor-bridge.js`, `scripts/cube.js`, `scripts/tonnetz.js`
- Test: `tests/native-import.test.mjs`

**Interfaces:**
- Consumes: Cube `parseImportedJson(text,{allowEmptyShared:true})` and `commitImportTransaction(pkg)`. Tonnetz `TonnetzFileExchange.parseJsonExchange(text)` and `commitImportTransaction(parsed,{mode:'replace'})`. Both accept a native project or an MSE document.
- Produces: bridge op `importHarmony({text})` → `summary()`. It replaces the editor's progression through the native importer and throws `Error('<app> declined import')` on failure. Add `importHarmony:'text'` to the payload-key table. Each editor object gains `load(text)`.

- [ ] **Step 1: Write the failing tests** in `tests/native-import.test.mjs`:
  - `cube native snapshot round-trips`: add 3 chords natively, take `snapshot`, import into a fresh cube via `importHarmony({text:JSON.stringify(snap)})` and assert `deepEqual(call('snapshot').sections, snap.sections)`.
  - `tonnetz native snapshot round-trips`: same test for tonnetz.
  - `cube mse enters tonnetz with notes preserved`: import the cube `export` into tonnetz. Assert that `Harmonia.compare`'s note statuses are all `preserved`. Use the same call shape as `tests/integration.test.mjs`.
  - `tonnetz mse enters cube with notes preserved`: the reverse direction.
  - `tonnetz seventh chord survives import into cube`: build a tonnetz progression with a dominant seventh, import its `export` into cube and assert the note multiset (midi, startTick, durationTicks) is equal. Assert no errors on `h.errors`.
  - `empty mse imports without error`: import an MSE with no chords into each editor. Assert the chord count is 0 and nothing throws.
- [ ] **Step 2: Run it.** Expected: FAIL with `Request ignored: importHarmony`.
- [ ] **Step 3: Implement `editor.load(text)` and the bridge op.** Cube uses the native parse and commit. Tonnetz reuses `editor.parse` and `editor.commit`. Remove `state.harmonicStrip` usage. Use the commit's default undo recording, so the import is undoable natively. If a round-trip test fails because of a standalone importer limit, mark the test `todo` with the measured difference. Do not patch the importer. Log the difference as a `broken` parity entry.
- [ ] **Step 4: Regenerate and run the tests.** Expected: PASS or `todo` only.
- [ ] **Step 5: Commit** with the message `Load shared progressions through each editor's native importer`.

### Task 4: Shell sync module

**Files:**
- Create: `site/shell/harmony-sync.js`
- Test: `tests/harmony-sync.test.mjs`

**Interfaces:**
- Consumes: the editor operations `export`, `snapshot` and `importHarmony` from Task 3, reached through an async `call(op,payload)`.
- Produces `Harmonia.harmonySync.create({storage, key='harmonia.harmony.head'})`, which returns:
  - `digest(mse) → string`. It is JSON of `[sections[{name,startTick,durationTicks}], chords[{startTick,durationTicks,symbol,resolvedMidiNotes}], noteEvents[{midi,startTick,durationTicks,velocity,trackId,channel}]]`, with chords and notes sorted by `startTick` then `midi`. Field names follow the MSE fields used in `site/shared/exchange/compare.js`.
  - `async leave(app, call) → {published:boolean, revision}`.
  - `async enter(app, call) → {loaded:'none'|'native'|'mse', revision}`.
  - `head() → {revision, origin, mse, digest, natives}|null`, `history() → [{revision, origin, at}]` (last 20, newest first), `async restore(revision, app, call)` and `seen(app) → revision`.
  - State is saved to `storage` (sessionStorage in the shell) after every publish and every `enter`.

- [ ] **Step 1: Write the failing tests** with fake `call` functions backed by plain objects:
  - `leave publishes only on musical change`: two leaves with exports that differ only in IDs and `metadata` give `published:false` the second time.
  - `leave with empty export at revision 0 publishes nothing`.
  - `enter loads native when the head came from that app`: leave cube, then enter cube after another app only viewed it. Expect `loaded:'native'`, with the native snapshot passed as `text`.
  - `enter loads mse into the other app`: leave cube, then enter tonnetz. Expect `loaded:'mse'`.
  - `enter skips an app that saw the head`: expect `loaded:'none'` and no `importHarmony` call.
  - `history keeps 20 revisions and restore republishes one`.
  - `state survives a new instance on the same storage`.
- [ ] **Step 2: Run it.** Expected: FAIL, the module is missing.
- [ ] **Step 3: Implement the module.** Natives are stored per app as `{revision, snapshot}`. History entries keep `mse` and `natives` so `restore` can reload them. A restore publishes a new revision instead of rewinding.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** with the message `Add switch-time harmony sync with musical digests and revision history`.

### Task 5: Wire sync into the workspace

**Files:**
- Modify: `site/shell/workspace.js` (replace the shared-mode paths `showShared`, `receiveIntent`, `harmonicEditor`, `leaveShared`, `selectHarmony`, `addHarmony` and `blankProgression`, plus their `harmonicLoad` staging)
- Modify: `site/index.html` (load `harmony-sync.js`. Drop `harmonic-edits.js`, `harmony.js` and `piano.js`. Change File → Shared progressions to "Download shared", "Load shared" and "Previous versions".)
- Delete: `site/shell/harmonic-edits.js`, `site/shell/harmony.js`, `site/shell/piano.js`
- Modify: `tests/workspace.test.mjs` (replace the Phase 3E cases), `tests/harmonic-editing-browser.mjs` (rewrite for native sync)
- Test: `tests/workspace.test.mjs`

**Interfaces:**
- Consumes: `Harmonia.harmonySync.create` (Task 4) and the channel `call` from `site/shell/channel.js`.
- Produces: switching between `cube` and `tonnetz` in the Harmony group runs `await sync.leave(from, fromCall)` after `deactivate` and `await sync.enter(to, toCall)` before `activate`, inside the existing serialized transition in `show`. The Exchange Preview and independent Send flow stay as they are.

- [ ] **Step 1: Write the failing tests** in `tests/workspace.test.mjs`:
  - `a progression built in cube appears in tonnetz`: add chords by native clicks in cube and switch to tonnetz. Assert tonnetz `export` notes equal cube's (midi, startTick, durationTicks multiset).
  - `an edit in tonnetz returns to cube`: apply a native P transform in tonnetz, switch back and assert cube's notes match tonnetz's.
  - `switching without edits creates no revision`: run 100 switches, then assert the revision is unchanged and both snapshots are equal to before.
  - `switching while playing stops audio and still syncs`: start native playback in cube, add a chord and switch. Assert cube `summary().playing===false` and tonnetz has the chord.
  - `refresh restores head and editors load it`: rebuild the shell on the same sessionStorage. Assert `head().revision` and that the first editor shown matches the head notes.
  - `overlapping switch requests run in order`: fire `navigate('tonnetz')`, `navigate('cube')` and `navigate('tonnetz')` without awaiting. Assert the final view is tonnetz, tonnetz notes match the head, and no error occurs.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement the wiring.** Remove the shared-mode code listed above. Keep `saveRecovery` and the leave-page warning, now driven by `sync.head()`. "Download shared" saves `{format:'harmonia-harmony/1', head, history}`. "Load shared" reads it and publishes it as a new revision.
- [ ] **Step 4: Regenerate and run everything.** Run `node scripts/runtime.mjs && node scripts/version.mjs`, then all `tests/*.test.mjs`. Expected: all PASS.
- [ ] **Step 5: Commit** with the message `Sync the shared progression between native editors on every switch`.

### Task 6: Browser verification and documentation

**Files:**
- Modify: `tests/harmonic-editing-browser.mjs`, `tests/parity/features.json`, `docs/PARITY.md`
- Modify: `docs/HANDOFF.md`, `docs/PHASE_3E.md` (add a superseded note at the top linking `NATIVE_SYNC.md`), `docs/WORKSPACE_ARCHITECTURE.md` (shared harmonic views section), `docs/PRODUCT_VISION.md` (current boundary)

- [ ] **Step 1: Rewrite the browser probe.** It clicks native controls to build 4 chords in Cube, switches to Tonnetz and checks the strip shows 4 chords. It applies a native transform, switches back and checks Cube. It checks `window.startedAudioSources` grows after native Play in each editor, reloads the page and checks recovery.
- [ ] **Step 2: Run all three browser probes.** Expected: exit 0. If Chromium cannot start, record the error output in the handoff and stop. Do not mark browser-only features `works`.
- [ ] **Step 3: Manual listening check with the user.** Confirm Salamander playback in both editors after switching. Mark the audio parity entries `manual 2026-MM-DD` only after the user confirms.
- [ ] **Step 4: Update the docs and parity.** Run `node scripts/parity.mjs --check`, all jsdom tests and `shasum -a 256 -c SHA256SUMS`. Expected: exit 0, all PASS, 8 OK.
- [ ] **Step 5: Commit** with the message `Verify native harmony sync in Chromium and document the new model`.

---

## Later milestones (one plan each, written when the previous one lands)

2. **Circle of Fifths joins Harmony.** Derive `site/editors/fifths.html` in `runtime.mjs`, with the same hosting-only patches. Add a bridge `export` (its MSE performance export) and `importHarmony` (its `previewImport` and `commitImport` path, line 12799 onward in the standalone file). Enrol it in `harmonySync`. Add parity entries.
3. **Send progression to Notation and Tablature.** Host both apps. Send creates a new track through Notation `exchangeEngine.validateAndPreview` and `applyImport`, and Tablature `analyzeImportPreview` and `commitImportTransaction`. Add a loss report and round-trip note tests.
4. **Send rhythm from Euclidean.** Host Euclidean. Send `exportMusicStudioExchange` (arrangement scope) to a percussion track in Notation or Tablature, with exact tick and kit mapping tests.
5. **Signal Forge and Circle of Intervals.** Host them as independent tools first, with no music sync.

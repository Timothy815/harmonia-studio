# Time Signatures (3/4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A piece can be in 4/4 or 3/4, chosen once in the pattern drawer, and it plays, looks, clicks and exports as that meter in Cube Dance, Tonnetz and Circle of Fifths (CoF).

**Architecture:**
- The shell owns the meter (`patternStore.meter`, saved with the patterns) and the per-chord 4/4 snapshots.
- Pure helpers do the math: meter-aware patterns in `patterns.js`, and chord-length conversion in a new `meter.js`.
- One new bridge op, `setMeter`, pushes the meter (and converted lengths) into each editor. Each adapter sets its native time signature from it.
- One shared click module runs inside the editor frame and reports beats back to the drawer counter.

**Tech Stack:** plain IIFE JS, no build, node:test + jsdom, Playwright browser scripts.

**Spec:** `docs/superpowers/specs/2027-01-01-time-signatures-design.md` (the section "Calls settled after the builder review" is binding).

## Global Constraints

- Never modify `standalone/`, `SHA256SUMS` (8 OK) or the baseline tag.
- Editor changes go only through `scripts/runtime.mjs` patches or hosted helpers. A `replace` or `insert` anchor must occur exactly once. `site/editors/*.html` is generated.
- Plain IIFE JS, no build step, no new dependencies. PPQ 960. Every emitted tick is even. No emojis in the UI.
- 4/4 output must stay identical: `node scripts/parity.mjs --check` exits 0 and the existing browser scripts pass unchanged.
- The meter is `[numerator, denominator]` in the shell and `timeSignatureMap: [{tick:0, numerator, denominator}]` in the exchange. Old files with no meter are 4/4.
- Beats per bar = `numerator * 4 / denominator`, never a literal 4.
- The gates after every task:
  1. `node scripts/runtime.mjs && node scripts/version.mjs`.
  2. `HARMONIA_JSDOM=/Users/timothykoerner/Desktop/ArcadeII/node_modules/jsdom node --test tests/*.test.mjs`, where `^ℹ fail 0` means it passed.
  3. `node scripts/parity.mjs --check`.
  4. `shasum -a 256 -c SHA256SUMS`.
  5. For tasks 4 and later, with `python3 scripts/serve.py 8732` running: `for t in patterns workspace navigation loop harmonic-editing; do node tests/$t-browser.mjs /Users/timothykoerner/Desktop/ArcadeII/node_modules/playwright; done`.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Many round trips.** A user flips 4/4 → 3/4 → 4/4 → 3/4 several times with no edits. Every pattern and length must come back exactly each time, with no drift. Tested in Task 3 (`round trip x3`).
2. **A new chord added while in 3/4.** It has no 4/4 snapshot. Switching to 4/4 must extend it (holds on beat 4) and must not crash on the missing snapshot. Tested in Task 3.
3. **Reload in 3/4.** Save and reopen a 3/4 project: the drawer reads 3/4, the editors are 3/4 and the snapshots still restore. Tested in Task 7 (browser).
4. **Switching during playback.** Changing the meter while playing must stop or restart cleanly, with no hung notes and no second click. Tested in Task 8: the switch stops the transport first.
5. **Tonnetz's own Click button.** In hosted mode, two clicks must never sound at once. Tested in Task 8 (the Tonnetz click is disabled in hosted mode).

---

### Task 1: Meter-aware patterns and 3/4 presets

**Files:**
- Modify: `site/shell/patterns.js`, `site/shell/pattern-presets.js`
- Test: `tests/patterns.test.mjs`

**Interfaces:**
- Produces, on `Harmonia.patterns`:
  - `beatsPerBar(meter:[n,d]) -> number`
  - `stepCount(p)`, now `p.bars * beatsPerBar(p.meter) * stepsPerBeat(p.subdiv)`
  - `resize(p, {subdiv, bars})`, now meter-aware
  - `cut(p) -> pattern`: 4/4 to 3/4, dropping beat 4 of each bar. It sets `meter:[3,4]` and `cut:true` and keeps `presetId` and `name`.
  - `extend(p) -> pattern`: 3/4 to 4/4, inserting `stepsPerBeat` holds `-` (accent 1) after beat 3 of each bar. It sets `meter:[4,4]`, `presetId:null` and `name:'Custom'`, and drops `cut`.
  - `presetsFor(meter) -> PRESETS entries whose pattern.meter matches`
  - `fromCof(..., meter = [4,4])`
  - `PRESETS`, which now holds all meters
- `renderChord` is unchanged.

- [ ] **Step 1: Write failing tests** in `tests/patterns.test.mjs`:
  - `beatsPerBar`: `[4,4]` gives 4, `[3,4]` gives 3, `[6,8]` gives 3.
  - `stepCount(mk(...,{meter:[3,4]}))`: subdiv '4' gives 3, '8' gives 6, '16' gives 12, '3' gives 9.
  - `cut(mk('D - D U D U D U'.split(' ')))`: steps `['D','-','D','U','D','U']`, meter `[3,4]`, `cut === true`, the same presetId.
  - `cut` with 2 bars of 16ths: 24 steps, taking steps 0-11 and 16-27 of the 32.
  - `extend(cut(p))` on 8ths: `['D','-','D','U','D','U','-','-']`, `presetId === null`, no `cut`.
  - `presetsFor([3,4])`: exactly the nine ids below, all with `pattern.meter` `[3,4]`. `presetsFor([4,4]).length === 34`.
  - Update the existing count test to `P.PRESETS.length === 43`.
  - `renderChord` of `preset('w-waltz')` over `durationTicks: 2880`: onsets at 0, 960 and 1920, the first at accent velocity 115.
  - `resize(preset('w-folk'), {subdiv:'16'})` has 12 steps.
- [ ] **Step 2: Run** `node --test tests/patterns.test.mjs`. Expected: FAIL (`beatsPerBar` is not a function).
- [ ] **Step 3: Implement.**
  - Replace every `* 4` that means beats per bar with `beatsPerBar(p.meter)`.
  - Add a `waltz` array to `pattern-presets.js`, rows `[id, name, subdiv, steps, accents]`, in group `'Waltz & 3/4'`, built with `meter:[3,4]`:
    - `w-waltz`, Waltz, '4': `B H H`, accents `2 0 0`
    - `w-quarter`, Quarter strums, '4': `D D D`, accents `1 1 1`
    - `w-folk`, Folk strum, '8': `D - D U D U`, accents all 1
    - `w-broken`, Broken chord, '8': `1 2 3 2 3 2`, accents all 1
    - `w-jazz`, Jazz waltz, '8': `B - - H - -`, accents `2 1 1 1 1 1`
    - `w-accent1`, Accented 1, '4': `D D D`, accents `2 0 0`
    - `w-rise`, Rising arpeggio, '8': `N N N N N N`, accents all 1
    - `w-upback`, Up and back, '8': `1 2 3 T 3 2`, accents all 1
    - `w-waltzarp`, Waltz arpeggio, '8': `B - 2 3 T 3`, accents `2 1 1 1 1 1`
  - Change the file header comment from "4/4 only" to "any meter with a quarter-note beat".
- [ ] **Step 4: Run** `node --test tests/patterns.test.mjs`. Expected: PASS. Then run all the gates. Parity must be unchanged.
- [ ] **Step 5: Commit** "Make patterns meter-aware and add nine 3/4 presets".

### Task 2: Chord-length conversion (pure)

**Files:**
- Create: `site/shell/meter.js`, which defines `Harmonia.meter`. Add it to the `hooks` list in `scripts/runtime.mjs:347` after `patterns.js`, and load it in `site/index.html` after `patterns.js`.
- Test: `tests/meter.test.mjs`

**Interfaces:**
- Produces:
  - `Harmonia.meter.convertBeats(beats:number[], fromBpb:number, toBpb:number) -> number[]`, with whole beats, each at least 1.
  - `Harmonia.meter.same(a,b) -> boolean`, which compares two meters.
  - `Harmonia.meter.fromExchange(mse) -> [n,d]`, reading `metadata.timeSignature`, then `timeSignatureMap[0]`, then `[4,4]`.

- [ ] **Step 1: Write failing tests**, each `convertBeats(input, 4, 3)` unless noted:

| input | expected | why |
|---|---|---|
| `[4,4,4]` | `[3,3,3]` | whole measures stay whole |
| `[8]` | `[6]` | |
| `[2,2,2,2]` | `[2,1,2,1]` | a shared measure is split in whole beats |
| `[3,1]` | `[2,1]` | the boundary at 3 becomes round(2.25) = 2 |
| `[1,3]` | `[1,2]` | |
| `[4,2,2]` | `[3,2,1]` | |
| `[1,1,1,1]` | `[2,1,2,1]` | four starts in a measure: it becomes two 3/4 measures |
| `[1,1,1,1,4]` | `[2,1,2,1,3]` | later bar lines shift by one measure |
| `[3,3]` with `(3,4)` | `[4,4]` | the reverse direction |
| `[2,1]` with `(3,4)` | `[3,1]` | round(2.67) = 3 |
| `[4,4]` with `(4,4)` | `[4,4]` | no change |

  Plus `fromExchange({})` gives `[4,4]`, and `fromExchange({metadata:{timeSignatureMap:[{tick:0,numerator:3,denominator:4}]}})` gives `[3,4]`.
- [ ] **Step 2: Run** `node --test tests/meter.test.mjs`. Expected: FAIL (file missing).
- [ ] **Step 3: Implement `convertBeats`:**
  1. Turn the input into chord start positions in beats.
  2. Group the starts by source measure, `floor(pos/fromBpb)`.
  3. For a measure with k starts that are not on its bar line (plus one if a start is on the line), use 1 target measure when that count is at most toBpb, else 2 target measures.
  4. Map each offset to `round(offset * span / fromBpb)`, with ties rounding up. `span` is the target beats given to that measure.
  5. Then force the offsets to be strictly increasing, at least 1 beat apart and below `span`, pushing later ones forward.
  6. The target bar lines are the running sum of the spans. Lengths are the differences between the new starts, and the last chord ends at its mapped end.
- [ ] **Step 4: Run** the test. Expected: PASS. Then run all the gates.
- [ ] **Step 5: Commit** "Convert chord lengths between meters in whole beats".

### Task 3: Pattern state: meter, snapshots, cut and restore

**Files:**
- Modify: `site/shell/pattern-state.js`
- Test: `tests/pattern-state.test.mjs`

**Interfaces:**
- Consumes: `cut` and `extend` from Task 1, and `convertBeats` from Task 2.
- Produces on the store:
  - `store.meter`, `[4,4]` by default.
  - `store.setMeter(meter, chords:[{id,startTick,durationTicks}]) -> {lengths:[{id,beats}]|null}`.
    - Going 4/4 to 3/4: it snapshots each chord that has none (`entry.orig = {pattern, beats}`), cuts each chord from its snapshot, and returns the converted lengths.
    - Going 3/4 to 4/4: a chord with a snapshot gets it back exactly. A chord without one is `extend`ed, and its length comes from `convertBeats`. The snapshot is kept, so that the next cut re-cuts from it.
    - Either way it calls onChange once.
  - `store.lengthEdited(id)` drops `orig`. It is called when a chord's durationTicks differs from the last one the store set.
  - `setPattern`, called from any user edit, drops `orig` for that chord and clears `cut`.
  - `toMse` adds `meter` and each chord's `orig`. `fromMse` restores both. A missing meter means `[4,4]`.
  - `applyAll` and `paste` in 3/4 copy 3/4 patterns.

- [ ] **Step 1: Write failing tests:**
  - `cut then restore`: 2 chords on `preset('campfire')` at 4 beats. `setMeter([3,4])` gives patterns of 6 steps with `cut` true and lengths `[{id:'a',beats:3},{id:'b',beats:3}]`. `setMeter([4,4])` gives back the original patterns deep-equal and lengths of 4.
  - `round trip x3`: three 3/4↔4/4 cycles end deep-equal to the start.
  - `edit in 3/4 keeps edits`: after the cut, `setPattern('a', ...)`, then `setMeter([4,4])`. Chord a is the extended edit (8 steps ending `- -`) and chord b is restored.
  - `new chord in 3/4`: reconcile adds chord c while in 3/4, then `setMeter([4,4])`. c is extended with no throw.
  - `toMse/fromMse keeps meter and orig`: a store rebuilt from `toMse` restores a 4/4 chord correctly.
  - `old file`: `fromMse` with no `meter` gives `store.meter` `[4,4]`.
- [ ] **Step 2: Run** `node --test tests/pattern-state.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** the interfaces above in `pattern-state.js`.
- [ ] **Step 4: Run** the test. Expected: PASS. Then run all the gates.
- [ ] **Step 5: Commit** "Keep each chord's 4/4 pattern and length so 3/4 restores exactly".

### Task 4: Drawer meter control and the `setMeter` bridge op

**Files:**
- Modify:
  - `site/shell/pattern-strip.js`: the header row, the preset list and the chip label.
  - `site/shell/workspace.js`: `push` and a new `applyMeter`.
  - `scripts/editor-bridge.js`: the op and the whitelist.
  - `site/shell/workspace.css`, if needed.
- Test: `tests/workspace.test.mjs`, `tests/patterns-browser.mjs`

**Interfaces:**
- Consumes: `store.setMeter` from Task 3 and `presetsFor` from Task 1.
- Produces:
  - Bridge op `setMeter({meter:[n,d], lengths:[{id,beats}]|null})`. The whitelist entry is `setMeter:'meter,lengths'`. It calls `editor.setMeter(meter, lengths)` if the adapter has it, then `changed()`.
  - `workspace.js` has `applyMeter(meter)`:
    1. It stops playback (`stop`).
    2. It calls `channel.call('chords')`, then `store.setMeter`.
    3. It calls `setMeter` on the active editor, then `rekey`, then `push`.
    4. The inactive editors get the meter on their next `enter` (Task 7).
  - The strip takes `getMeter()` and `onMeter(meter)` options.
- UI:
  - Two chips, `4/4` and `3/4`, with `aria-pressed` and the title "Time signature", placed before the subdivision chips.
  - The preset menu lists `presetsFor(store.meter)`.
  - A cut chip reads `"<name> (cut)"`.

- [ ] **Step 1: Write failing tests:**
  - workspace.test: after `applyMeter([3,4])`, the fake channel received `setMeter` with meter `[3,4]` and lengths. `store.meter` is `[3,4]`.
  - patterns-browser:
    - Clicking `3/4` shows 6 cells for an 8th pattern.
    - The preset menu contains "Waltz arpeggio" and not "Travis Pick".
    - The chip reads "Campfire Strum (cut)".
    - Clicking `4/4` shows 8 cells and "Campfire Strum".
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement.** Adapters without `setMeter` yet ignore the op. Tasks 5 and 6 add it.
- [ ] **Step 4: Run** all the gates, including the browser scripts. Expected: PASS.
- [ ] **Step 5: Commit** "Add the 4/4 and 3/4 control to the pattern drawer".

### Task 5: Cube Dance and Tonnetz follow the meter

**Files:**
- Modify: `scripts/cube.js`, `scripts/tonnetz.js`, `scripts/runtime.mjs`
- Test: `tests/integration.test.mjs`

**Interfaces:**
- Consumes: the `setMeter` op from Task 4.
- Produces:
  - Each adapter's `editor.setMeter(meter, lengths)`:
    - It sets the native time signature. In Cube that is `state.timeSignature = {numerator, denominator}`, with `importedTimeSigMap` cleared. In Tonnetz it is `state.tabSettings.timeSignature = 'n/d'`, which its exchange and MIDI export already read through `TIME_SIGNATURES`.
    - It applies `lengths` by chord id. Cube sets `beats` and `durationTicks = beats*960`, then `recomputeSectionTicks()`. Tonnetz sets `step.beats`.
    - It re-renders.
  - A host global `hostMeter` (`[n,d]`, default `[4,4]`) that the patches read.
- `runtime.mjs` patches:
  - Cube `cycleStepDuration`: `const cycle = [1, 2, 3, 4];` becomes `const cycle = hostMeter[0]===3 ? [1,2,3,6] : [1,2,3,4];`.
  - Tonnetz beats button (baseline line 8274):
    - The click cycles 1→2→3→6→1 in 3/4. In 4/4 it keeps 1→2→4→1.
    - The title reads `(1b / 2b / 3b / 6b)` in 3/4.
  - Tonnetz `tabTimeSigSelect` in hosted mode: disabled. It shows the piece's meter and has the title "Set in the pattern drawer".

- [ ] **Step 1: Write failing tests** in integration.test:
  - `IT-M1`: Cube `setMeter([3,4],[{id,beats:3},...])`. The exported exchange has `timeSignatureMap[0]` numerator 3, durations of 2880, and the MIDI has time signature meta `FF 58 04 03 02` (use `tests/smf.mjs`).
  - `IT-M2`: the same for Tonnetz.
  - `IT-M3`: the Cube beat cycle in 3/4 from 3 goes to 6, then to 1.
  - `IT-M4`: 4/4 exports deep-equal to before for both editors, with no setMeter call.
- [ ] **Step 2: Run** `node --test tests/integration.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.** Then run `node scripts/runtime.mjs && node scripts/version.mjs`.
- [ ] **Step 4: Run** all the gates. Expected: PASS, with parity unchanged.
- [ ] **Step 5: Commit** "Cube Dance and Tonnetz play and export the piece's meter".

### Task 6: Circle of Fifths follows the meter

**Files:**
- Modify: `scripts/fifths.js`, `scripts/runtime.mjs`
- Test: `tests/integration.test.mjs`

**Interfaces:**
- Consumes: the `setMeter` op. CoF ignores `lengths`, because its lengths are in bars.
- Produces `editor.setMeter(meter)`, which sets `state.timeSignature` and re-renders.
- Fixes to hard-coded 4/4:
  - `hostXmlMeasure` in `fifths.js:268`: `measureTicks=3840` becomes `CanonicalTimelineResolver.measureTicks(state.timeSignature)`.
  - The native `<time><beats>4</beats>...` (baseline line 7581) becomes `${state.timeSignature?.numerator||4}` and `${state.timeSignature?.denominator||4}` through a `replace` patch.
  - Check the export's measure split and `Number.isInteger(s.bars*4)` (runtime.mjs:96-97). Half-bar lengths in 3/4 are 1.5 beats (1440 ticks, which is even), and that is allowed.

- [ ] **Step 1: Write failing tests:**
  - `IT-M5`: CoF `setMeter([3,4])` with two 1-bar chords. The exchange has durations of 2880 and `timeSignatureMap` 3/4. The MusicXML has `<beats>3</beats>`, two measures, and each measure's durations sum to 2880 at divisions 960. The MIDI meta is `03 02`.
  - `IT-M6`: patterned playback events in 3/4 start at 0, 2880, ... and no note crosses a bar line wrongly.
- [ ] **Step 2: Run** the test. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** all the gates. Expected: PASS.
- [ ] **Step 5: Commit** "Circle of Fifths plays and exports the piece's meter".

### Task 7: The meter travels: sync digest and files

**Files:**
- Modify: `site/shell/harmony-sync.js`, `site/shell/workspace.js`
- Test: `tests/harmony-sync.test.mjs`, `tests/workspace-browser.mjs`

**Interfaces:**
- Consumes: `Harmonia.meter.fromExchange` and `same`, and the `setMeter` op.
- Produces:
  - `digest(mse)` now includes the meter (`fromExchange`), so a meter-only change counts as a change.
  - When an editor is entered, or a file is opened in it: the meter of the content being sent wins.
    - If the incoming mse's meter differs from `store.meter`, the workspace sets `store.meter` without converting. The content is already in its meter, so no lengths are sent.
    - It then calls `setMeter({meter, lengths:null})` on the receiving editor.
    - The drawer control updates.
  - Tonnetz import does not read the exchange meter into `tabSettings`, so this `setMeter` call is what keeps it in agreement.

- [ ] **Step 1: Write failing tests:**
  - harmony-sync: two mse that differ only in `timeSignatureMap` give different digests.
  - workspace-browser:
    - Set 3/4 in Cube, then switch to Tonnetz and to CoF. Each editor's `snapshot` metadata meter is 3/4, and the drawer shows 3/4 pressed.
    - Reload the page. It is still 3/4 and the snapshots still restore (Review Focus 3).
    - Opening a 4/4 exchange file in CoF while the piece is 3/4 sets the control to 4/4.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** all the gates. Expected: PASS.
- [ ] **Step 5: Commit** "Every editor agrees on the meter after a sync or a file open".

### Task 8: Click and beat counter

**Files:**
- Create: `site/shell/click.js`, which defines `Harmonia.click`. Add it to the runtime `hooks` list. It runs in the editor frame.
- Modify:
  - `scripts/editor-bridge.js`
  - `scripts/cube.js`, `scripts/tonnetz.js`, `scripts/fifths.js`: each adds `position()`.
  - `scripts/runtime.mjs`: suppress Tonnetz's click in hosted mode.
  - `site/shell/channel.js`: the `beat` message and `onBeat`.
  - `site/shell/pattern-strip.js`, `site/shell/workspace.js`
- Test: `tests/click.test.mjs`, `tests/patterns-browser.mjs`

**Interfaces:**
- Each adapter has `editor.position() -> {playing:boolean, tick:number, bpm:number}`.
  - `tick` is the current playback position at PPQ 960 from the piece start, following loops.
  - Finding each editor's transport clock is the builder's job. It should read the audio-context time against the editor's recorded play start, not a wall clock.
- `Harmonia.click.create({position, audio:()=>AudioContext, meter:()=>[n,d], onBeat:(bar,beat)=>void}) -> {setEnabled(bool), setCounting(bool), dispose()}`.
  - A 25 ms timer detects beat crossings (`floor(tick/960)`).
  - When the click is enabled it schedules a short tone: beat 1 at 1500 Hz and gain 0.5, other beats at 1000 Hz and gain 0.25, 30 ms long.
  - When counting is on it calls `onBeat`.
- Bridge op `setClick({click:boolean, count:boolean})`, with the whitelist entry `setClick:'click,count'`. The bridge sends `{type:'beat', value:{bar, beat}}`, and channel.js calls `onBeat(channel, value)`.
- Tonnetz hosted mode:
  - `state.clickEnabled` is forced false.
  - Its Click button is hidden.
  - `playMetronomeClick` returns early while `hostClickOwned` is true.
- Drawer:
  - Toggle buttons `Click` and `Count`, with `aria-pressed`, both off by default. They are stored with the patterns (`store.click` and `store.count`) and pushed on `enter`.
  - The counter shows `1 2 3` (or `1 2 3 4`), with the current beat highlighted.
- Changing the meter stops playback first (Task 4's `applyMeter`). This pins Review Focus 4.

- [ ] **Step 1: Write failing tests:**
  - click.test, with a fake position and a fake AudioContext that records oscillator frequencies:
    - Playing through ticks 0 to 5760 in 3/4 gives onBeat `(0,1),(0,2),(0,3),(1,1),(1,2),(1,3)` and frequencies `1500,1000,1000,1500,1000,1000`.
    - With click disabled there are no oscillators.
    - With `playing:false` there are no beats.
  - patterns-browser:
    - Turning on Count and pressing play shows the counter element changing.
    - In Tonnetz, the native Click button is hidden.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** all the gates. Expected: PASS.
- [ ] **Step 5: Commit** "Add an optional click and beat counter that follow the meter".

### Task 9: CoF tab and sheet previews at real timing

**Files:**
- Modify: `scripts/fifths.js`, `scripts/runtime.mjs`, at the `hostedXmlEvents` and `Math.round(e.startTick/240)` path.
- Test: `tests/integration.test.mjs`, `tests/patterns-browser.mjs`

**Interfaces:**
- Consumes: `hostXmlMeasure` (the exact export path) and `measureTicks(state.timeSignature)`.
- Produces: the CoF tab preview and sheet preview draw from the same per-measure note list that `hostXmlMeasure` builds (PPQ 960, meter-aware), not from the 16th grid.
  - The builder chooses between rendering the preview from the hosted MusicXML, or feeding the native preview exact events.
  - The preview must show triplets as triplets and 3/4 measures as three beats.

- [ ] **Step 1: Write failing tests:**
  - IT: a patterned CoF chord on the triplet grid (`subdiv '3'`). The preview's note onsets equal the MusicXML onsets (0, 320, 640, ...), not values rounded to 240.
  - IT: in 3/4 the sheet preview has 3 beats per measure.
  - patterns-browser: the sheet preview renders in 3/4 without errors.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** all the gates. Expected: PASS, and 4/4 straight-8th previews are unchanged.
- [ ] **Step 5: Commit** "Draw Circle of Fifths previews at the exported timing".

---

After Task 9, a final whole-branch review runs, then the deploy, then a PR. Don't merge without asking.

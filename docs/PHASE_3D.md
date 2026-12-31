# Phase 3D · shared harmonic views

## Implementation decisions

The project owns versioned, immutable progressions. Each creation captures a native snapshot and an explicit performance once. Ground the model in absolute 960 PPQ events, section spans, independent chord descriptions and stable object IDs. Treat event multiplicity as identity, even when every musical field matches. Keep opaque source data and geometry hints separately. Only a user command creates or changes a progression. Tabs select a view.

Cube Dance's replace transaction can load literal notes but its legacy playback scheduler uses a single tempo. Tonnetz's scheduler follows tempo changes but its importer can infer geometry and recompute labels. Circle of Fifths also distinguishes literal sounding pitches from capo-adjusted slot playback. Use the existing importers for disposable visual state, and feed an explicit timing plan to each hosted sound engine. Read back native geometry separately. A reduction or inferred embedding has no authority over a chord symbol or note.

Retain at most two shared frames for the selected head. Stage and verify a candidate while the previous editor remains available. Keep a stable chord selection outside both frames, preserve each frame's camera while switching the same progression, and guard late projection responses against the current head. Keep the legacy independent workflow available through the File menu and the existing transfer path.

## Workflow

Run `./Start\ Workspace.command` from the repository root or double-click the launcher. Open [the workspace](http://127.0.0.1:8732/?workspace).

1. Open **File → Shared progressions**. Choose **Create from editor** in either native editor or **Open shared reference**. **New empty** creates a named scaffold.
2. Change Harmony tabs. Use the shared panel for section and chord selection, camera movement, zoom and playback. Unavailable geometry leaves the authored chord label and literal MIDI in the panel.
3. Select, rename, duplicate or remove progressions from File. Duplicate generates new musical object IDs and records lineage. Remove asks for confirmation. Select **Independent documents** to resume your native editors.
4. Download a `.harmonic-v1.json` file for recovery. Reopening validates identity, musical links and timing. An ID already in this session gets a separate document ID. The download covers one progression.
5. **Open editable Tonnetz copy** uses the original staged import and readback verifier. It refuses a copy that diverges. The shared source stays available.

## Implemented data contract

[harmony.js](../site/shell/harmony.js) holds immutable records indexed by project and progression. Each head carries schema version, title, timestamps, revision, rename history, provenance and native recovery data. The musical record owns ordered sections, section occurrences, tracks, chords, events, end tick, conductor maps, markers, automation and opaque extensions. Source IDs are stable within the progression. Source exchange records are retained for exact timing and metadata recovery.

An arrangement can refer to a section more than once. In this milestone the absolute event timeline already includes each sounding occurrence. Section references and chord descriptions do not generate new notes. Capture may materialize generated events once through the native exporter and retains available role and origin fields. Canonical conversion accepts exact 960 PPQ representations. A conversion requiring rounding is refused before capture.

The bridge checks the plan that feeds the runtime voice scheduler. It checks native geometry separately against voiced pitch classes. Native geometry failures fall back to the authored labels and explicit notes. Camera and zoom remain local to each cached frame while switching the same head. Selecting another progression releases the prior frames. Native project state and undo remain independent.

Both editor engines receive the same note IDs, pitch, velocity, attack and release times. Their native instruments and envelopes can sound different and impose minimum gate and gain behavior. Audition uses pitched voices. It preserves but does not apply percussion semantics or controller automation. Shared editing, pickup interpretation, arrangement edits, authored analysis and shared undo remain extension points. The implemented rename transaction checks the base revision and records provenance and the prior title.

## Verification

The original reference retained three sections, twelve chords and thirty-six events. A separate 100-switch fixture used forty events, including an extended slash chord, repeated identical voices, uneven durations and three tempos. The tests ran both real generated editor scripts under simulated DOM, messaging and audio APIs. They checked exact musical content, stable selection, unchanged revision, two retained shared frames, stopped playback and unchanged independent documents.

Run the following with locally resolvable jsdom and Playwright or with the temporary installations described in [Phase 3C](PHASE_3C.md).

```sh
HARMONIA_JSDOM="$tools/node_modules/jsdom" node --test tests/*.test.mjs
node tests/ui.mjs jsdom "$tools/node_modules/jsdom"
shasum -a 256 -c SHA256SUMS
node tests/workspace-browser.mjs "$tools/node_modules/playwright"
node tests/harmonic-editing-browser.mjs "$tools/node_modules/playwright"
```

Start the workspace launcher before the browser probes. The navigation probe waits for three matching animation frames before applying its layout assertions. Here the launcher generated the runtime copies, then loopback binding returned EPERM. Chromium failed Mach port registration before loading a page. Rendered layout, keyboard focus and audible output need independent review.

## Recommended Phase 3E sequence

1. Qualify the shared workflow in Chromium and listen through tempo changes and overlapping unisons.
2. Add one literal pitch edit as a typed transaction. Resolve owned notes by ID, validate the expected revision and stage both projections before publication.
3. Add inverse transactions and redo. Test conflicts, recovery and absence of update loops. Qualify duration edits and geometric transforms after literal edits pass.

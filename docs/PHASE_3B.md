# Phase 3B · Editable Cube Dance → Tonnetz transfer

## Start on macOS

Double-click [Start Workspace.command](../Start%20Workspace.command) in Finder. The launcher needs Node and Python 3. It verifies both source files, generates the hosted copies, then serves only site/ on loopback. With the server running open [the workspace](http://127.0.0.1:8732/?workspace). Stop with Control-C. To restart, repeat the launcher or run from the repository root:

```sh
node scripts/runtime.mjs
python3 -m http.server 8732 --bind 127.0.0.1 --directory site
```

Keep the query string. The plain [index](http://127.0.0.1:8732/) is still Phase 3A, including direct-file preview. Hosted editing requires a secure context on localhost or HTTPS. A fresh checkout must generate site/editors/ before serving. Generated copies are ignored by Git and replaced on each launch. No dependency install or compilation is needed to run the workspace.

## Review workflow

1. In Cube Dance add or edit a chord. Choose **Send to Tonnetz**. Snapshot and export happen in memory with Cube Dance's complete_performance profile. The source frame remains mounted.
2. Inspect the Phase 3A comparison, including the detailed maps, notes and inferred geometry. You can also load the reference or an external file from Exchange Preview. Cancel Transfer drops the pending copy and returns to Cube Dance. Return to Cube Dance alone keeps the pending preview.
3. Acknowledge the displayed limitations and choose **Open in Tonnetz**. The shell imports into a fresh hidden frame. Only a successful working-document re-export check opens the new copy. Previous Tonnetz documents remain available in the selector, including unsaved edits. A failed staging frame is removed. No rollback writes to an existing editor are necessary.
4. Click a progression pill to audition. In Transform, keep Selected Chord and Literal Pitch for signed semitones and ±12 octave shifts. Try a P transformation, the beat badge, Add Chord, remove, undo, redo and Play Song. Use Stop All Audio, then switch back and forth.
5. Download native and Export MSE use the active editor. In a transferred destination, Original MSE retrieves the accepted bytes and Source snapshot retrieves the corresponding Cube Dance native document for direct sends. Use the editor's own file importer to reopen a native download. Verify downloads before closing. The Expand control hides the secondary bar until restored.

## Architecture and runtime differences

The shell adds only these two editors. Its scripts live under site/shell/. Phase 3A exposes its existing load/reset entry points and an optional completed-preview callback. The parent stores the accepted bytes, transaction UUID, source frame identity, source version, title, interaction revision, profile, native snapshot, initial destination snapshot and verification counts in memory per destination. The source frame ID identifies the working session, not a persistent project ID.

[scripts/runtime.mjs](../scripts/runtime.mjs) verifies the SHA-256 of the two inputs listed in SHA256SUMS and applies explicit source anchors. The generated documents retain the original controls, visualizations, transformations, imports, downloads, audio implementations and histories. The only added code runs inside each original IIFE. Review the generator and [Cube](../scripts/cube.js), [Tonnetz](../scripts/tonnetz.js) and [common bridge](../scripts/editor-bridge.js) snippets together.

- Both editors use distinct hosted localStorage keys to avoid reading or writing standalone saves. Separate same-origin iframe documents isolate CSS, IDs, keyboard handlers and globals. A generated script hash restricts inline script execution. Tonnetz can load its pinned Tone.js URL. Only reviewed applications belong in these same-origin frames. This is not a security boundary for third-party plugins.
- Cube Dance adds master mute/unmute hooks and gates playNote and idle graph rotation. It exposes buildNativeProjectPayload and buildMusicStudioExchange('performance') to the bridge. Its normal native save and import controls remain available.
- Tonnetz defers Tone.js and graph startup until interaction, uses the existing Web Audio fallback, routes native audio through disposable gain nodes, gates MIDI/audio entry points, cancels delayed demo auditions and avoids rescheduling an invisible timeline. Both transports stop before switching. Panic stops timers and releases voices, mutes Cube Dance and disconnects existing Tonnetz outputs. A new active-editor interaction can rearm sound. No shared engine or automatic playback during acceptance.
- Tonnetz parses through TonnetzFileExchange.parseJsonExchange, calls commitImportTransaction in replace mode **only inside the fresh staging frame**, and sets Literal Pitch. Its original resolver counts materialized notes once. The bridge calls buildMusicStudioExchange again after commit, independently of the isolated Phase 3A parser.
- Hosted edit hooks synchronize linked authored voices on literal and geometric transformations, auto-voicing release, duration edits, deletion, clearing, path replacement and order changes. They preserve independent tracks and the original performance archive. Beat edits scale the owned note offsets and gates in place. They do not ripple later onsets, so a lengthened chord can overlap its neighbor. Reordering places moved material sequentially. Hosted automatic first-step eviction at 24 steps is disabled when stored notes exist. Section export honors explicit starts, spans and overlaps. Native Tonnetz snapshots also retain originalPerformance and explicitEndTick.
- Tonnetz may reconstruct slash labels and inversion categories from the lowest sounding pitch, add empty section slots and fill mixer defaults. The original symbols, unsupported metadata and Cube Dance geometry remain recoverable from the source. Tonnetz geometry inferred at import is marked separately.

## Protocol and transaction safety

[Channel](../site/shell/channel.js) and frame bridge exchange structured messages using exact target origins. Both check source window, origin, app, per-load UUID and protocol `harmonia/1`. Ready carries editor version, capabilities and summary. Requests have a monotonic numeric ID, an allowlisted op and an object payload. Unknown peers, old IDs and unsupported operations are ignored. Invalid arguments or application exceptions return a correlated error. Calls time out after 20 seconds. Dirty and transport status messages include title and revision.

| Operation | Payload and response |
| --- | --- |
| ready, status | Frame notifications with identity or summary |
| summary, snapshot, export | Empty payload retrieves state, native JSON or performance MSE |
| activate, deactivate | Empty payload changes ownership and returns status |
| stop, panic | Empty payload stops local transport and silences output |
| preview | Transaction ID and JSON text. Tonnetz parses without committing. |
| cancel | Clears the frame's pending parsed import. Shell cancellation before staging discards the parent preview. |
| accept | Matching transaction ID only. One commit in an inactive fresh frame. Completion returns the transaction ID and completed flag. |

[Transfer checks](../site/shell/transfer.js) block unsupported or invalid documents, timing and performance discrepancies, ambiguous note ownership and changes to core chord identity or voicings. Acknowledgment cannot bypass them. Post-commit verification checks MSE validity, title, PPQ, declared total duration, conductor maps, markers, automation, original track fields, sections, chord order/voicing/linkage, the note multiset and Cube Dance extension. Additional zero-length slots and default track fields are tolerated. When a conversion would change raw timing, this milestone conservatively keeps it preview-only.

## Test record

Run the unchanged Phase 3A tests with Node. The integration harness additionally requires jsdom (tested with an existing 29.1.1 installation). If it is not locally resolvable, set HARMONIA_JSDOM to its absolute package directory. No runtime dependency was added.

```sh
node --test tests/exchange.test.mjs
node --test tests/integration.test.mjs tests/workspace.test.mjs
shasum -a 256 -c SHA256SUMS
```

| Verification | Outcome |
| --- | --- |
| Phase 3A | 22/22 Node regression checks. Separate jsdom UI probe passed. |
| IT01–IT08 | Both full runtime scripts booted. Exercised actual Cube add and export, direct preview, cancellation, guarded acceptance and real Tonnetz commit. |
| IT09–IT12 | Verified 3 sections, 12 chords and 36 notes at 960 PPQ from the committed working document. Direct edited Cube seed also passed. |
| IT13–IT16 | High repeated pitches, uneven gates, tempo change and automation, ±12, ±2, P geometry, duration, undo and redo passed. |
| IT17–IT21 | Independent changes, add/delete, switching, overwrite refusal, forced post-commit discrepancy and staging disposal, single-count resolver passed. |
| IT22–IT25 | Both transport stops, invalid messages, native save/reload into a separate Tonnetz instance and all eight baseline checksums passed. |
| Shell | One additional test exercised the navigation, acknowledgement, cancellation, repeated approval, Stop All Audio and return to the first edited document. |

Tests run full generated JavaScript in jsdom with simulated canvas, message delivery and browser APIs. They verify musical values, audition requests and transport state, not sound reaching hardware or rendered geometry. The shell test supplies synthetic window identities and origins. The host does not evaluate uploaded JavaScript.

**Browser verification still required.** Loopback bind returned EPERM here. The installed headless Chromium failed macOS Mach service registration before opening a page. With the launcher running and Playwright available, run `node tests/workspace-browser.mjs` or pass the Playwright package path and optionally the Chromium executable path as arguments. This real-browser probe is provided but did not run to completion in this sandbox. Check actual canvas layout, keyboard focus, downloaded files, audio tails, autoplay policies, sample/CDN availability, MIDI permissions and hardware manually. Phase 3A's independent Chromium approval does not cover the hosted additions.

## Remaining scope

Session protection is temporary. The shell conservatively marks editor interactions dirty, including some nonmusical clicks. A browser-provided unload warning is requested for pending or dirty work, but a crash or forced close can still lose it. No full project persistence or automatic restoration is claimed. Each accepted document keeps a full iframe, so memory grows with transfers. The audit covers this route's authored chord voices, not arbitrary changes to foreign extensions, every advanced guitar edit, all alternate import modes or every legacy editor command. Test on trusted documents.

Next, qualify this exact branch in Chromium with real audio and native file reload. After review, consider crash recovery and revision-aware return transfers as a separate milestone. No return edits, other applications, arrangement, shared sample bank, public deployment or release are included.

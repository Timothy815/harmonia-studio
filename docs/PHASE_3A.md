# Phase 3A · Musical Exchange Preview

One read-only route from Cube Dance Composer Studio 1.2.1 to Tonnetz Composer Studio 3.0.1. The preview compares the imported representation before any commit. It cannot alter either editor or play a project.

## Open and restart

Open [site/index.html](../site/index.html) directly in a local browser. All runtime assets are local and use relative paths. If a browser restricts local scripts, use HTTP. On macOS double-click [Start Preview.command](../Start%20Preview.command) or run this from the checkout root with Python 3.

```sh
python3 -m http.server 8731 --bind 127.0.0.1 --directory site
```

Open [http://127.0.0.1:8731/](http://127.0.0.1:8731/) once listening. Stop with Control-C and repeat to restart. Only site/ is served. No install, external CDN, account or build step is required.

## Implementation

- site/index.html, studio.css and preview.js implement keyboard-accessible controls, responsive summaries, status groups, warnings and paginated comparison tables. Expand item IDs to see raw comparison records. Untrusted strings are inserted as text. There is no HTML injection, uploaded script execution or data transmission.
- site/shared/exchange/session.js holds the registry and independent sessions. The two entry points use the same UTF-8 → JSON → validate → read → interpret → compare path. The reference is serialized once. Imports keep a private copy of the exact original bytes, including whitespace, until clear, cancellation, replacement or page close. No reserialization before destination parsing. A generation counter discards stale asynchronous reads. Cancellation drops references and clears rendered data. It cannot interrupt synchronous parsing already underway.
- site/adapters/cube-runtime.js contains Cube Dance's original buildReferenceInteropMse and constants. site/adapters/tonnetz-runtime.js contains the original MSE branch of parseJsonExchange, note validation, theory, chord embedding, geometry, fingering and note-only inference helpers. Closure-scoped copies use the editor's default spelling, key overlay and instrument. The only shared namespace is Harmonia. Classic deferred scripts keep direct file opening possible without an ES module server. This isolates mutable editor state, not untrusted application code.
- site/adapters/route.js registers the source reader and destination projector. Source accepts complete_performance exports, not editable progressions or native projects. Destination parses its own fresh object, collects A/B/C and extra sections, reconstructs display symbols with Tonnetz chordLabel or customLabel, and reports geometry independently. The schema is read from the parser's returned summary. No application UI is scraped. Raw notes come only from parsed.noteEvents. Neither the backup originalPerformance nor linked chord arrays add voices.
- site/shared/exchange/validate.js checks format, 1.x version, PPQ, required lists, timing, MIDI ranges, unique IDs and core links. Invalid input cancels the current session. Limits are 8 MiB per upload and 20,000 entries per primary list. This is a route validator, not full validation of arbitrary foreign extension payloads.
- site/shared/exchange/compare.js matches note occurrences by ID plus musical tuple, then consumes equal tuples once regardless of order. It compares remaining stable IDs for edits and identifies missing and extra occurrences. An extra note with an existing pitch, time, duration, track and channel is flagged as a possible duplicate. Matched unisons remain separate. The engine compares actual event and step lists, maps and extensions. It never generates playback from chord descriptions.
- tests/fixtures.mjs creates pristine and deliberately changed cases in memory. tests/exchange.test.mjs covers the data path and compares each marked runtime excerpt to its original HTML lines, ignoring trailing whitespace. tests/ui.mjs provides optional DOM simulation and Playwright probes.

## Provenance and limits

The baseline is standalone-baseline-v1.0.0 at 7de1348. See the [source inventory](APPLICATION_INVENTORY.md) for filenames. Each copied block is marked with inclusive line numbers. Cube Dance uses 1182–1186, 1214 and 4094–4178. Tonnetz uses 3747–4450, 4453, 7162–7176, 13868, 14077–14135, 14138–14140, 15283–15339 and 15377–15601. The wrapper closes the parser with an unsupported-format error. Native and guitar-only import branches, editor boot, storage, audio, permissions and commit code are excluded. For a new baseline review the slices and rerun provenance and behavior tests.

- Preserved means equality for checked fields only. Reconstructed means a display or step was rebuilt. Inferred means new information such as lattice placement. Unsupported means the projection lacks a corresponding field. Altered, missing and duplicated mark differences or excess occurrences. No overall percentage is calculated.
- The reference retains its Cube Dance extension. Tonnetz does not independently expose all source header fields, the source's totalDurationTicks declaration or the inversion and voicing mode labels. The calculated musical span still matches. A declared end is separate from an observed event/section extent. The original bytes remain available in memory.
- Raw tick differences after conversion to 960 PPQ are reported even for equivalent beat positions. Nonintegral scaling can round. Maps, controller arrays and extensions are structural comparisons, not guarantees of identical audible playback. Opaque foreign data and extension-internal IDs are not semantically audited. Note names use a fixed chromatic display convention. A missing note plus an added note is safer to report than guessing when both identity and pitch change.
- The prototype uses the trusted functions in the same browser realm. Do not mount unreviewed apps in that realm. No other routes, shared devices, saved destinations, project archive, timeline or launcher are included.

## Verification record

Run from the repository root with Node 26 or a compatible modern Node.

```sh
node --test tests/exchange.test.mjs
shasum -a 256 -c SHA256SUMS
```

**22 Node tests passed.** EX01–07 verify the shared load path, 3 sections, 12 reconstructed steps, 36 notes, pitches, octaves, timing and velocity at 960 PPQ. EX08–10 cover simultaneous unisons, linked notes and metadata/bytes. EX11–16 exercise rejection and deliberate differences. EX17–19 cover cancellation, forbidden API guards and inferred geometry. EX20 runs the original Cube Dance createChordStep and buildMusicStudioExchange('performance') against two graph vertices in a disposable Node VM, then sends the six-note export through the file path. This is a real exporter call, not a manual editor download. Two further tests check provenance and PPQ/default map reporting.

**DOM simulation passed** with an existing jsdom 29.1.1 installation. It ran page scripts with a simulated subpath, loaded the reference and repeated file inputs, rendered 12 chord and 36 note rows, displayed warnings and rejected a future major, cancelled, and checked storage sentinels and script errors. This excludes layout, CSP enforcement, native picker, browser networking and real permission behavior.

**Real browser and live HTTP verification remain blocked in the development sandbox.** Python and Node both failed to bind loopback with EPERM. Sandbox escalation was disabled. Playwright's expected Chromium revision was absent. Explicitly launching the installed headless shell reached macOS Mach port registration and failed with permission denied. Installed Firefox exited 134 during a headless probe. No passing browser run or running server is claimed.

Optional checks when the corresponding tools are already available, with the HTTP server running for Playwright. An absolute package directory may be passed after the mode and a Chromium executable after the Playwright package.

```sh
node tests/ui.mjs jsdom
node tests/ui.mjs playwright
```

### Manual browser review

1. Open the preview in a fresh browser profile. Inspect console and storage before loading. Expect no microphone, MIDI, network service or audio prompt.
2. Load Reference Example. Confirm 3 sections, 12 steps, 36 notes, 960 PPQ and 23,040 ticks on each side. Inspect Notes and Geometry. Confirm 36 preserved note rows, inferred positions and separate metadata warnings.
3. In a separate Cube Dance session export Complete Musical Performance. Import that .mse.json twice. Compare a voice and the extension payload. Check the narrow layout and keyboard focus, disclosure controls and horizontal table scrolling.
4. Try malformed JSON and a copy declaring 2.0.0. Confirm a readable error and no stale report. Reload, then Clear, Cancel and Escape. Confirm unchanged storage and no unexpected console errors.

## Next milestone for review

First close the real-browser verification gap. Then consider an isolated destination workspace with native checkpoints, an explicitly approved copy operation, re-export comparison and rollback. Keep this preview as the read-only control. No write path is authorized by Phase 3A.

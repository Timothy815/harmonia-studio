# Testing strategy and evidence

Baseline 7de1348. No changes to the HTML, no added packages. Chrome headless exited 134 before providing a session. Instead, Node's vm ran original JavaScript slices in memory, with fresh contexts and cloned fixtures. This measures data functions only. It does not establish browser startup, audible correctness, file dialogs, permission behavior or UI round trips. No full DOM regression suite, hardware MIDI, microphone, cache, browser storage or XML/MXL runtime result is claimed.

## Reproduction recipe

Use the [file key](APPLICATION_INVENTORY.md). Read UTF-8 split on LF, select inclusive lines, join with newlines. Evaluate only the reviewed baseline in disposable contexts, never untrusted project text. Wrap N's method in an object literal. Use a fresh fixture per probe.

1. F:1099–2132, call ModalTheoryEngine.runValidationTests(). **Passed 130 reported checks**, no failures. This is the built-in mode/letter diagnostic only.
2. C:1182–1186, 1214 and 4094–4178, call buildReferenceInteropMse(). A:15192–15281, call buildExampleMusicStudioExchange(). These are bundled test fixtures, not live workspace exports.
3. Run F:1104–1106 + 10561–10754 validateMusicStudioExchange, E:1901–1903 + 4741–4923 ExchangeValidator.validate, T:11991–12119 ExchangeValidator.validate and N:1768–1770 + 8297–8376 validateMseDocument. Record valid, warnings, unsupportedFeatures and summary separately.
4. For A use 3747–4453 and 13867–17218, empty window, state spelling auto and keyOverlay none (defaults at 4463–4464). Run TonnetzFileExchange.parseJsonExchange on stringified C. For S use 1202–1208, 1479, 1935–1976 and 2160–3025. Run MusicStudioExchangeAdapter.parse and export with includeSignalForgeExtension false to avoid dependence on a live patch.
5. For SMF extend S through 3381. Supply standard Blob, TextEncoder, TextDecoder and same-realm Uint8Array. Run StandardMidiAdapter.export on each parsed fixture with midiType 0 then 1. Read blob bytes into C:5263–5332 decodeMidiBytes and A.parseMidiBinary with skipPercussion true and false. Compare sorted tuples of startTick, durationTicks, midi, velocity and channel to the original, retaining multiplicity.

## Observations

- C reference, 3 sections, 12 chords, 36 notes. Four validators passed. T warned of dual playback representations and labelled origin Unknown Studio. A parsed 12 steps and 36 notes, retained cubeDance.referenceTest and inferred geometry. S produced 36 performance events. Re-export retained 12 chords and all 36 ordered tuples plus the reference extension.
- A example, 3 tracks, 3 chords, 14 notes including 2 percussion. All four passed. F reported initial-tempo-only playback. T warned about playable chords. S had 14 performance events, both tempo points (92 at 0 and 104 at 3840) and externalPartnerStudio routing and tags.
- All four SMFs were 480 PPQ. C decoded 36 or 14 notes as appropriate. A recovered matching 960 PPQ tuples and tempo points in all cases. Both skipPercussion settings retained two drum events in the A example's noteEvents. This says nothing about derived chord analysis or other MIDI messages.
- In A's fixture replace automation with two tick-zero entries using parameter pitchBend value 0.5 and parameter cc64 value 127. S kept raw entries but populated neither active lane. With type pitchBend and type cc plus cc 64 the lanes populated. A further type cc with cc 0 and value 7 emerged as CC1.

Single mutations of C fixture | F | E | T | N | S parse then export
---|---|---|---|---|---
Delete metadata.ticksPerQuarter | pass | pass | pass | reject | produced 36
schemaVersion 2.0.0 | reject | reject | reject | pass | produced 36
Second event ID equals first | reject | reject | reject | reject | produced 36
Declare 480 PPQ only | pass | pass | pass | pass | fourth onset 1920 → 3840
Clear notes leaving dangling chord links | reject | reject | reject | reject | emitted 12 chords and zero explicit notes

Producing output is not proof of validation. The last case is malformed, not a valid editable-profile test. S can derive separate performance events. The PPQ case intentionally changes the declared musical duration.

## Future verification gates

- Run each [inventory](APPLICATION_INVENTORY.md) diagnostic in a disposable browser profile, both independently and hosted. Capture version, fixture digest, settings, failed and untested checks. I needs manual root, voicing, keyboard and audition checks. Compare E scheduled capture with its resolver. Restore state after diagnostics.
- Exercise all 42 directed composition pairs by supported profile. Start with the [eight routes](MUSICAL_DATA_MODEL.md). Compare export → preview → apply → re-export → reload → return. Verify IDs, explicit end, note multiplicity and order, maps, controller releases, opaque data and native recovery. Zero unexplained deviations. Preview every intentional rounding or omission.
- Include overlapping unisons, octave doublings, pickups, odd meters, tempo changes, 480/960/nondividing PPQ, tuplets, alternating repeats, ties, silence, transposing winds, capo, locked and impossible grips, drum chokes, pitch bend range and pedal across selection. Validate XML and nested MXL independently against a second reader.
- Exercise Chrome, Firefox and Safari on desktop plus mobile Safari, small screens, keyboard focus, denied devices, offline cold/warm loads, stale caches, storage exhaustion, failed migrations, two-tab edits, malformed archives, wrong message origin and duplicate commits. Test stop/seek and frame teardown for stuck notes, stale timers, worklets, tracks and memory growth. Record actual drift and resource budgets before allowing concurrent playback.
- Before each milestone verify SHA256SUMS against the tag and rerun the standalone checks. A failed import must leave the prior project reopenable. Cosmetic deviations are tracked separately.

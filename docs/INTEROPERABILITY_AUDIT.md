# Interoperability audit

[Source key](APPLICATION_INVENTORY.md) · [Capability matrix](COMPATIBILITY_MATRIX.md) · [Executed probes](TESTING_STRATEGY.md)

## What is actually shared

Seven tools speak **MusicStudioExchange** (exact format token), nominally 1.0.0 at 960 ticks per quarter. They share a useful performance vocabulary, but neither a single schema nor one interpretation of edits. I has no exchange implementation. Native JSON restores editor-specific state. Renaming it to .mse.json cannot supply missing semantics.

Producer or reader | Wire contract and discrepancies
---|---
A:14868–15030, 15032–15190, 15336 | Schema requires top-level source, metadata, tempo and meter maps, sections, tracks, chords, noteEvents and extensions. Example at 15192 supplies source. Main builder instead writes metadata.sourceApplication/sourceVersion. Reader rescales with a 24 PPQ floor and separates foreign extensions.
C:3899–4093, 4180–4218, 4241 | Schema requires metadata.bpm and ticksPerQuarter, sections and chords. Array automation. Builder argument 'performance' selects explicit performance, default 'editable' is different from F's option syntax. Native Tonnetz explicitly rejected at 4254. A's example BPM lives in tempoMap, accepted by a more flexible read path at 4454.
F:10540–10754, 11042–11062, 12837 | Checks a 1. prefix, defaults missing PPQ to 960. Writes both source aliases, initial maps and array automation. Defaults to editable_progression. buildSlotsFromMse (12173) rescales events and slots.
E:4741–4923, 4925–5075, 6289–6316 | Numeric 1.x.y. Validator accepts metadata.ppq and top-level resolution. Emits sourceApp, artist, totalTicks and euclideanRhythmStudio context. Default beat scope excludes pitched accompaniment. Select arrangement and combined explicitly.
T:11991–12119, 12228–12296 | Schema pins 1.0.0 and requires all three maps. Validator accepts numeric 1.x.y with defaults. Source label can fall back to Unknown Studio. Augments tablature extension, rewrites other apps' extension content and remaps IDs.
N:8129–8297, 8297–8399 | Full performance by default, editable strips notes, percussion filters events. Validator demands metadata.ticksPerQuarter but accepts a future major in testing. applyImport calls a distinct validateAndPreview path. Parameter-based automation arrays.
S:2775–3025 | Reads source aliases, top-level PPQ before metadata, rounds to 960, clamps tempo to 20–300. Raw automation can pass through or transformed output can use grouped objects. No equivalent strict major check in parser. Patch name and counts omit sample data by design.

The schema builders are documentation and export surfaces. Runtime acceptance does not establish conformance. An adapter should identify producer and profile, validate the actual payload, reject contradictory timing declarations, preserve original bytes, and report normalized fields before committing.

## Prioritized findings

Severity describes consequence in a specific workflow. No irrecoverable corruption of the originals was observed.

- **CRITICAL · conditional design risk** — Replacing the sole native project with an exchange projection loses information that cannot be reconstructed, especially S:10950–10985 versus 2912–2923 (DSP graph and assets) and E:2749 versus rendered hits. Never delete the last good revision on transfer or failed save.
- **SERIOUS · timing** — N:8428–8469 rescales events with a 12-tick minimum for notes and 120 for synthesized chords. On replace N:8496–8506 copies maps, sections and authored chords directly. At 480 PPQ an onset of 480 becomes 960 while a tempo point at 480 can remain at 480. Pre-normalize all lanes. F:10735 flags initial-tempo playback. C:2855 uses a single BPM despite imported map retention at 4046. E:6398 clamps BPM to 30–240. Never use these projections as timing masters for changing tempo.
- **SERIOUS · expression** — N:8240–8257 emits parameter names such as cc64 and pitchBend. S:2835–2858 branches on type, cc or controller. Tested raw retention with empty active lanes and CC0 becoming CC1. Grouped output at S:3013 is also unsafe for array-only consumers such as E:6298. Normalize controller number, units, sensitivity, channel, order and pedal releases explicitly.
- **SERIOUS · wrong scope or duplicated playback** — E:4925 defaults to beat, respects mute/solo and omits pitched material. C:4143–4146 supplies playable chords alongside linked notes. T:12337 and S:2608 implement guards, but an independent renderer summing both doubles voices. N:8452 chooses notes globally if any exist, so unrelated chord-only tracks may be silent. Resolve authority per clip and track before export. Never apply repeats twice to an unfolded score.
- **SERIOUS · pitch and editability** — Preserve sounding integers, including octave doublings, independently from pitch classes, symbols and bass. A:15199–15210 describes guitar conventions. F:12811–12817 exposes literal locks and capoBakedIn. S:2430 and 3430 handle transposition. Applying capo or written-instrument transposition twice changes pitch. T:12376 groups near onsets and 12457–12468 rounds to 48 PPQ with minimum slots. A physically impossible grip belongs in unresolved notes (T:21217), never a silent octave shift.
- **MODERATE · metadata and validation** — A/C sourceApplication vs T display fallback, N:8498 artist vs composer, projectDurationTicks vs totalDurationTicks vs totalTicks. Preserve explicit end and trailing rests. Duplicate IDs accepted by S parsing require central checks. Opaque extensions may survive while referring to obsolete IDs after append.
- **MINOR · version display** — S:1935 identifies its interoperability layer as 1.4.0 while title and native save at 10969 say 1.4.1. Record both identifiers.

## Other formats

SMF is useful for performance, but loses native editor structures, spellings and patch graphs. A:15639–15882 collects controllers and bends, which alone does not prove re-export. T has legacy 480 PPQ writers at 5813/8663 alongside the newer exchange engine. Inspect the actual header per file. C's decoder is used in tests, not evidence of an import workflow. XML supports score parts and written pitches, but repeat expansion, transposition, ties, voice allocation and drum mapping need independent checks. MXL adds ZIP packaging and decompression constraints (S:2006). Neither XML packaging nor MIDI program numbers make samples portable. Native restore remains the fidelity reference.

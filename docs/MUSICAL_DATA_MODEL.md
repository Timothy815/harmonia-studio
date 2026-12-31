# Musical data model and workflows

Proposed internal model v1. Keep MSE 1.x as a file boundary and the [project container](PROJECT_FORMAT.md) as the recovery boundary. The canonical model indexes shared musical meaning. It cannot replace native editor state.

## Canonical records

Record | Fields and invariants
---|---
Source | Stable project, document and revision IDs, producer and version, format, original byte digest, export options, source PPQ, native IDs and opaque extensions
Conductor | 960 PPQ projection, explicit end, ordered tempo (quarter BPM), meter (numerator and denominator), key (fifths, mode and spelling), markers, sections, repeat roadmap and performed occurrence IDs
Track | Stable ID, role, channel 0–15, optional bank/program, instrument revision or patch reference, routing, tuning low to high, capo and written-to-sounding semitone offset
Clip | ID, source revision, local start/end, track placements, authority by layer, mute, region, origin links and edits
Harmony | Symbol as authored, root and bass spelling and pitch classes, quality, inversion, ordered resolved MIDI with doublings, voicing locks, authored/analysis/generated role, linked event IDs and generation policy
Note or hit | Unique ID, track, section, start and positive duration, sounding MIDI 0–127, optional written pitch and literal octave, attack/release velocity, voice, ties, dynamics, articulation, drum identity/kit, string and fret, optional raw and performed timing
Control | Tick, stable order, track/channel, target, type, CC number and value, program, pressure or pitch bend with raw 14-bit value, center 8192 and range in semitones. Retain original units and source bytes.
Extension | Namespaced payload with owner, schema, original IDs and mapping. Retain unknown fields without executing or rewriting them.

Scale each absolute boundary by 960/sourcePPQ using rational arithmetic, including automation, maps, section ends, markers and trailing rests. Round once at a destination boundary and derive duration from converted endpoints. Keep original fractions where inexact. Report collapsed notes and coincident changes. Reject invalid or conflicting PPQ. Integrate tempo segments for seconds. Meter changes affect bars, not tick rate.

C4 is MIDI 60. Derive written display separately. Mark already sounding notes and applied capo. Validate guitar pitch from tuning, string 1 highest, fret relative to capo, open 0, muted -1. Preserve unresolved notes off the fretboard. Map kit ID and drum name as well as GM pitch and channel 9. A channel alone is ambiguous. Convert velocity scales explicitly and distinguish note-off from a soft hit.

Prefer explicit events for their linked material. Generate from resolved voicings only when requested for uncovered harmony. Never sound analysis twice. Keep unrelated melody, percussion and harmony independent. A link identifies a duplicate representation. Equal start and pitch alone do not identify duplicates. Preserve loops and written repeats separately from performed occurrences.

## Transfer semantics

1. Send opens a destination preview. Copy freezes a source selection with native revision, scoped MSE and ID map. Use half-open ranges, include active map and controller state, mark clipped ties, chase active notes by explicit option and release pedal at an isolated clip boundary.
2. Default to a new independent track or document. Append shifts all relative events by the chosen end, including silence. Replace only a selected track range with previewed boundary splits. Merge remaps every incoming ID and linked reference. Never resolve collisions by pitch alone.
3. Keep destination maps unless explicitly adopting incoming changes. Offer alignment by beats or elapsed time and show resulting duration. Report omitted, preserved-only, approximated and blocked fields with counts, locations and before/after values. Disallow silent substitutions and destructive writes with unresolved references. Permit an explicitly accepted derivative while preserving the original.
4. Compare target re-export before publishing a revision. Return creates a proposal against the common base. Auto-merge only disjoint edits with stable identities. If both changed a note, conductor map, asset or opaque payload, keep both revisions and offer side-by-side choice or fork. If IDs were regenerated without a reliable map, return as a new clip.

## Proposed routes

These are design targets, not claims of completed UI transfers. Evidence is in the [audit](INTEROPERABILITY_AUDIT.md).

Route | Operation | Acceptance and fallback
---|---|---
Tonnetz → Fifths → Tablature | A.buildMusicStudioExchange → F.previewImport, then complete_performance → T.analyzeImportPreview and solveGuitarFingering | Keep authoring geometry, literal bass and capo flags. Compare note multiset after both hops. Preserve original maps and unresolved grips separately. Avoid F playback as tempo reference.
Cube Dance → Notation | C.buildMusicStudioExchange('performance') → N.exchangeEngine.validateAndPreview and applyImport on a copy | Prefer note IDs, retain analysis and graph. Offer editable chord generation separately. Compare note count, voices and sections before accepting.
Euclidean → Tablature | E.exportMusicStudioExchange with arrangement scope → T percussion track | Resolve actual hits including accents and offsets, keep layer recipe, compare kit substitutions and exact ticks before grid conversion.
Euclidean → Notation | Same export → N percussion staff | Map unpitched identities and display positions separately. Keep microtiming even if notation is quantized. Flag duration floors.
Tonnetz → Signal Forge | Complete performance → S composition import and suite player | Keep patch selection independent. Check tempo changes, percussion router, register and explicit event count.
Notation → Signal Forge | N.exchangeEngine.buildMse → normalized expression → S | Convert parameter lanes to typed events with bend sensitivity, pedal and order. Choose performed roadmap once. Preserve notation-only markings and effects in native snapshot.
Signal Forge → composers | Register native patch revision plus assets and route note events to S | No general patch loader in the other tools. Provide rendered stem or labelled substitute when DSP unavailable. MSE metadata cannot recreate a patch.
Multiple editors → arrangement | Place immutable clip revisions on separate tracks | One conductor and renderer per part. Audition conflicts and explicitly update linked revisions. Retain dry events alongside rendered audio.

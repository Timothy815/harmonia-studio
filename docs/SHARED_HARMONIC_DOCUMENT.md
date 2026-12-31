# Shared harmonic document

Phase 3E adds typed edits with revision checks, inverse data and portable musical history. See [Phase 3E](PHASE_3E.md) for the ownership and support rules.

Phase 3D implements version 1 and read-only projections. The [implemented format](PHASE_3D.md) covers the current workflow. The design below includes provisions for later editing.

A project indexes multiple named progressions by durable UUID. Forking an experiment allocates fresh IDs and a lineage map to the source revision. Renaming or moving a chord keeps its ID. Never key a chord by symbol, tick or array position.

| Record | Musical authority and constraints |
| --- | --- |
| Progression | ID, name, schema, head revision, optional parent revision, conductor reference or local tempo, meter and key maps, PPQ 960 and original timebase |
| Section | ID, name, ordered chord IDs, local span. Arrangement occurrences have distinct IDs, section references, offsets and repeat order. Preserve rests and overlaps. |
| Chord | ID, local start and duration, authored symbol, root spelling and pitch class, quality, extensions, alterations, slash bass, explicit inversion and ordered voices. Keep unknown syntax verbatim. |
| Voice | ID, literal MIDI and octave spelling, order, optional doubling, lock and voice-leading decision with provenance. Keep repeated pitches distinct. |
| Event | ID, track, owner chord and optional voice, onset, gate, velocity, articulation, channel and automation references. Independent melodies and pedals can lack a chord owner. |
| Revision | Parent, transaction ID, authoring tool, changed object IDs, inverse patch and optional source revision. Keep tombstones for references. |

An occurrence and event ID together identify playback across repeats. Editing a section affects its repetitions. Make a variation by explicitly forking the section. Store exact source ticks and PPQ with the 960 projection, using rational remainders for nonintegral conversions. Distinguish chord span from note gate. An explicit performance owns playback, including intentional omissions. Only a declared generated part may synthesize notes. Transposition changes owned voices and linked events atomically or fails range checks. A spelling edit alone cannot transpose. Preserve contradictions between authored inversion and observed bass for review.

## Separate projections

- Cube Dance 1.2.1 builds steps at standalone line 1589, resolves performance at 2561 and exports at 3899. Preserve graph edges, traversal and chord mappings in a Cube namespace keyed by chord ID. Keep native payloads from buildNativeProjectPayload (3693).
- Tonnetz 3.0.1 generates an embedding at 14077 and resolves stored events at 14306. Keep lattice coordinates, transformation path and viewport separate. applyPerformanceTransformForSteps (7508) needs a musical edit intent distinct from analysis. An inferred triangle carries algorithm and basis revision. It cannot replace a literal voicing.
- Circle of Fifths 5.1.3 uses ModalTheoryEngine (1247), symbol spelling and Roman analysis (3029–3051), and buildSlotsFromMse (12173). Keep tonal context, mode, key suggestions, capo interpretation and Roman labels separate from authored key changes. Never apply capo twice to sounding pitches.

Store each projection with editor version, basis revision and origin (authored, inferred or derived). Invalidate stale analysis on dependent edits, retaining authored annotations. When no geometric match exists, show the original symbol and event list, disable only incompatible transformations and retain every extension. A view-only round trip must leave the musical revision untouched.

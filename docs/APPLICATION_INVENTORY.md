# Application inventory

Baseline [7de1348](https://github.com/Timothy815/harmonia-studio/tree/7de1348bd2f37376eed0b506f59844d42ad8dbd1/standalone). All references such as F:2486 are one-based HTML line numbers in this table. Versions come from title elements at line 6, except N and T at 15. The links open source. See [transfer evidence](INTEROPERABILITY_AUDIT.md) and [external assets](DEPENDENCIES_AND_LICENSING.md).

ID | Application | Release | File under standalone/
---|---|---|---
F | Circle of Fifths Studio | 5.1.3 | [circle_of_fifths_studio_v5_1_3.html](../standalone/circle_of_fifths_studio_v5_1_3.html)
I | Circle of Intervals Studio | 1.2.1 | [circle_of_intervals_studio_v1_2_1_guitar_keyboard_explorer.html](../standalone/circle_of_intervals_studio_v1_2_1_guitar_keyboard_explorer.html)
C | Cube Dance Composer Studio | 1.2.1 | [cube_dance_composer_studio_v1_2_1.html](../standalone/cube_dance_composer_studio_v1_2_1.html)
E | Euclidean Rhythm Studio | 2.0.1 | [euclidean_rhythm_studio_v2_0_1.html](../standalone/euclidean_rhythm_studio_v2_0_1.html)
N | Notation Composer Studio | 2.0.0 | [notation_composer_studio_v2_0_0_stable_standalone_release (1).html](../standalone/notation_composer_studio_v2_0_0_stable_standalone_release%20%281%29.html)
S | Signal Forge Modular Studio | 1.4.1 | [signal_forge_modular_studio_v1_4_1.html](../standalone/signal_forge_modular_studio_v1_4_1.html)
T | Tablature Studio | 3.3.0 | [tablature_studio_v3_3_0_multi_track_guitar_bass_and_percussion_workstation.html](../standalone/tablature_studio_v3_3_0_multi_track_guitar_bass_and_percussion_workstation.html)
A | Tonnetz Composer Studio | 3.0.1 | [tonnetz_composer_studio_v3_0_1_neo_riemannian_theory_guitar_exchange_analysis_workstation.html](../standalone/tonnetz_composer_studio_v3_0_1_neo_riemannian_theory_guitar_exchange_analysis_workstation.html)

Each is a full document with inline styles, controls, event bindings and a classic inline script. I, C, E, N, T and A wrap their main logic in closures. F and S also declare top-level lexical bindings. None exposes a common host lifecycle. All need an audio activation path and network access for remote resources where listed. File selection and downloads are user actions. Web MIDI input is distinct from MIDI files. No microphone call found outside S, no IndexedDB calls outside S and T. No suite-wide messaging bridge found.

## A · Tonnetz

- Canvas lattice, geometric chord transformations, voice leading, ear training, guitar shapes, tablature, analysis and multitrack playback. Theory and selection at 3747, 4318, 4377, 5272. Mutable state at 4456. Section steps carry coordinates, roots, quality, pivot, bass and literal notes. ensureProjectModel (14166) adds tracks, event IDs, maps and extra sections. Check locked fingerings at 10636.
- Tone.js, Salamander, acoustic guitar and harp (7, 4663–4685). scheduleNextProgStep (8466) and scheduleAuthoritativeMultitrackPlayback (8766) are distinct paths. Web MIDI access and input at 9067–9082. Saved progressions in localStorage (4452, 6959–6969) are distinct from buildNativeProject (14793) and TonnetzNativeProject load (15342).
- TonnetzFileExchange (17194–17221) offers JSON, SMF, XML, MXL, example catalog, preview and commit. Other window exports include TonnetzTransformEngine, TonnetzGuitarEngine, TonnetzPercussionEngine, TonnetzAnalysisEngine and TonnetzPerformanceModel. validateProjectIntegrity (14652), __TONNETZ_DEV_TESTS__ (19705 onward) and runDiagnostics (22675). CSS 9/33, IDs playProgBtn and exportMidiBtn collide with F.

## C · Cube Dance

- Graph mathematics (1178), shortest paths (1445), 2D/3D views (5359), semitone transforms, lessons and arrangement editor. State (2190) separates graph exploration from section selection (2948/2972), literal locks, step timing, performance events and undo snapshots. resolveProjectPerformanceEvents (2561) drives timed playback. Timers update the UI and events receive second offsets using one BPM (2855–2890).
- Web Audio (1930), Salamander and gleitz nylon, electric piano, harp and strings (1883–1887). No Web MIDI request. CubeDanceNativeProject (3693), localStorage with legacy fallback (3760–3774), JSON file controls (6792–6825), parseImportedJson (4241), commitImportTransaction (4870). MSE in/out, MIDI export (5212), decodeMidiBytes (5263) for inspection and tests. No MIDI project import UI or XML path found.
- window.__CUBEDANCE_STUDIO__ (7702) exposes graph, snapshots, undo/redo, exchange, MIDI, checkEditableProfileOmissions (3881) and runAllDiagnostics (6898) with optional Tonnetz bridge. CSS 8/39, btnFileExchange and btnRecord overlap N.

## F · Circle of Fifths

- ModalTheoryEngine (1247), harmonic exploration, transposition, rhythm sequencer (5331), score sheet SVG (7354). State (2486) stores key/mode, capo, section slots, bars, literal MIDI, imported events, grooves and extensions. resolveProjectTimeline (10168) and resolveProjectPerformanceEvents (10355) separate slots from performance. Tone.js guitar and piano (3283/3306), imported note scheduling (3382), lookahead (4004–4107). No Web MIDI request.
- localStorage project and rhythm banks (2483–2484, 2609, 6332). serializeCurrentProject (6343), validateProjectObject (6383), normalizeAndLoadProject (6411), legacy and collection detection (10541). Native schema 4.0.1 differs from app version. MSE, MIDI and XML both ways.
- window.CircleOfFifthsFileExchange (12803–12865) provides summary, profile builders, preview, commit, transpose, native save/load, reports and runDiagnostics (8498). Theory tests at 2078. Tailwind, Inter and Tone globals/resources (7–11), broad styles (13–14), undoBtn overlaps T and savedProjectsList overlaps N.

## I · Circle of Intervals

- Educational circle, keyboard and fretboard with chord presets, inversions, pinned voicings, comparison and CAGED grips. Closure state (1990) includes activeDegrees and pinnedGuitar Maps, spelling, root and inspected interval. setRoot (3379) and toggleInterval (3395) change the exploration.
- ensureAudio (2118), buffer scheduling (2293), Rhodes synthesis (2318), Salamander and FluidR3_GM (2343–2350), delayed arpeggios (2635–2679), interval audition (2743) and playCagedChordGrip (3267). MIDI numbers are pitches. No Web MIDI request, project file exchange, browser persistence, public JS bridge or dedicated regression runner located.
- CSS 8/33/39 and IDs playCompareABtn, sampleStatusBadge overlap sibling apps. Offer optional read-only root, spelling and pitch context later. No composition adapter required.

## E · Euclidean Rhythm

- Bjorklund patterns (1736), polyrhythm layers, accents, rotations, manual edits, arrangement, drills (7059). makeLayer (2749) and state (2827) separate generation from preserved imported context and exact events (6395). Web Audio (2178), Dirt-Samples with two hosts (2099–2150), lookahead (3025), canonical resolver (4190), schedule capture (4683). No Web MIDI request.
- serializeProject (7312) produces JSON text. loadProjectObject (7343), localStorage v2/v1 (7309, 7705–7714). MSE (4925), SMF (5132/5258), XML (5572/5847), preview and commit (6364). window.__ERS_MATH__ and EuclideanRhythmFileExchange (7983–8054) expose pattern math, mutable state, validator (4741), resolver, capture and reports. Compare captured events to resolved events. CSS 8/34, inspectorTitle overlaps I and btnPanic overlaps C/N.

## T · Tablature

- Multitrack guitar, bass and percussion editor, markup (3545), PDF (5989), chord recognition (10869), GuitarFingeringEngine (11005), MusicalSyncEngine (11202). Mutable state (2628), track events, fret arrays, tuning/capo, dynamics, percussion layers, unresolved events and undo history. Internal quarter = 48 ticks (3106). Web Audio and sample fetch (2706–2806), Salamander, MusyngKite and FluidR3_GM. runScheduler (5392) and schedulePercussionWindow (8100), MIDI input (5625–5631).
- serializeProjectState/validateProjectPayload (3298/3317), localStorage recovery and TablatureStudioDB (3245–3491). Native JSON, Fifths and Euclidean import paths (6152, 8242), MSE, MIDI (13001), XML (13305/13462). window.TablatureFileExchange (21197–21228) exposes preview, transaction, fingering, snapshots and integrity reports. DiagnosticsEngine (14298), MusicalConsistencyEngine (14190), globals MasterTransport, PercussionResolver, MusicXmlValidator and safeFiniteNum. CSS 17/43, capoSelect and diagnosticsModal overlap F.

## N · Notation Composer

- Score editor with voices, measures, guitar, percussion, harmonic analysis (2063), arrangements (3025), repeat roadmap (3412), measure editing (3589), recording (6654) and quantization (6815). state.project (2439) contains tracks with notes, raw and edited expression, sections, maps and effects. Tempo conversion at 2514. PlaybackScheduler (7415, 7460, 7786) builds performed events and schedules ahead.
- Sample manifest (1785 onward), layered piano, Salamander fallback and orchestral/guitar samples. SampledAudioEngine (5384), TrackEffectsEngine (4691), Web MIDI input and learn (6335–6403). localStorage for FX presets, mappings, autosave and projects (4624, 6166, 11740–11751). Native .ncs.json, legacy Aurelia (9489), FX JSON, MSE, MIDI, XML and MXL via ExchangeEngine (8128–9552).
- window.NotationComposerFileExchange (13195) exposes live project, engines, validation, playback and diagnostics runPerformanceRegressionSuite (10532), runWebAudioEffectsDiagnostic (11637), runSampleLoadingVerification (11728). CSS 17/55, fretboardWrap shared with I/A.

## S · Signal Forge Modular

- Patch graph with typed cables, modules, subpatches, automation, mappings, imported compositions and user samples. MODULE_REGISTRY (4078), state (5110), CompositionStore (2473), AudioEngine (5143). Local DSP, sample trigger (5926), transport polling (7686), suite event routing (8084), AudioWorklet bitcrusher and recorder (5041–5083), WAV/MP3 and worker (1796–1902). MIDI input without SysEx (8329), microphone (8434) for external audio. No external instrument bank found.
- SampleAssetStore in IndexedDB (1233–1245), localStorage patches (12567). serializeProject (10950) optionally embeds assets and includes compositions, custom modules and cables. loadProjectObject (10998). MSE, MIDI, XML/MXL via adapters (2775, 3028, 3384). window.SignalForgeFileExchange (13951) exposes composition import/export, selection and loadInstrumentPatch. SignalForgeDiagnostics (15859), regression (12781), interop (14179), subpatch (15031). CSS 9/39. Generic state and MSE_FORMAT bindings overlap F. Worker messages are internal.

## Reuse boundaries

Compare E:1736 with S:1512 before sharing pattern math (rotation and limits differ). Compare A:3752, C:1214 and F:2570 for pitch-class arithmetic. Share fixtures first for E:4741/T:11991 validation, A:13867/N:9086/S:1979 archive handling, F:5944/C:5212/E:5132 MIDI encoding, sample URL resolution and tick conversion. Keep distinct fingering, harmonic recognition, notation layout and scheduling rules until equivalent behavior is measured. Duplicate document IDs, broad selectors and keyboard listeners make concatenation unsafe even where variables are closure-scoped.

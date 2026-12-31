// Isolated baseline excerpts. See docs/PHASE_3A.md. No editor initialization.
globalThis.Harmonia.cube = (() => {
  "use strict";
// baseline cube 1182-1186
  const APP_NAME = 'Cube Dance Composer Studio';
  const APP_VERSION = '1.2.1';
  const NATIVE_SCHEMA_VERSION = '1.2.1';
  const MSE_SCHEMA_VERSION = '1.0.0';
  const PPQ = 960;

// baseline cube 1214-1214
  function mod12(n) { return ((n % 12) + 12) % 12; }

// baseline cube 4094-4178
  function buildReferenceInteropMse() {
    const spec = [
      {
        secId: 'sec_A', key: 'A', name: 'Verse A', startTick: 0,
        chords: [
          { symbol: 'Cm', root: 0, quality: 'min', midi: [60, 63, 67] },
          { symbol: 'E♭', root: 3, quality: 'maj', midi: [63, 67, 70] },
          { symbol: 'Gm', root: 7, quality: 'min', midi: [67, 70, 74] },
          { symbol: 'F',  root: 5, quality: 'maj', midi: [65, 69, 72] }
        ]
      },
      {
        secId: 'sec_B', key: 'B', name: 'Chorus B', startTick: 7680,
        chords: [
          { symbol: 'Fm', root: 5, quality: 'min', midi: [65, 68, 72] },
          { symbol: 'A♭', root: 8, quality: 'maj', midi: [68, 72, 75] },
          { symbol: 'Cm', root: 0, quality: 'min', midi: [72, 75, 79] },
          { symbol: 'B♭', root: 10, quality: 'maj', midi: [70, 74, 77] }
        ]
      },
      {
        secId: 'sec_C', key: 'C', name: 'Bridge C', startTick: 15360,
        chords: [
          { symbol: 'Am', root: 9, quality: 'min', midi: [57, 60, 64] },
          { symbol: 'C',  root: 0, quality: 'maj', midi: [60, 64, 67] },
          { symbol: 'Em', root: 4, quality: 'min', midi: [64, 67, 71] },
          { symbol: 'D',  root: 2, quality: 'maj', midi: [62, 66, 69] }
        ]
      }
    ];
    const sections = [], chords = [], noteEvents = [];
    let cIdx = 1, nIdx = 1;
    spec.forEach(sec => {
      sections.push({ id: sec.secId, key: sec.key, name: sec.name, startTick: sec.startTick, durationTicks: 7680 });
      sec.chords.forEach((ch, i) => {
        const cid = `ref_ch_${cIdx++}`;
        const st = sec.startTick + i * 1920;
        const pcs = [...new Set(ch.midi.map(mod12))].sort((a, b) => a - b);
        const evIds = [];
        ch.midi.forEach(m => {
          const eid = `ref_ev_${nIdx++}`;
          evIds.push(eid);
          noteEvents.push({
            id: eid, trackId: 'trk_chords', sectionId: sec.secId, chordId: cid,
            role: 'performance', origin: 'reference_interop', startTick: st, durationTicks: 1920,
            midi: m, velocity: 86, channel: 0
          });
        });
        chords.push({
          id: cid, trackId: 'trk_chords', sectionId: sec.secId, role: 'authored', origin: 'reference_interop',
          generatePlayback: true, generateMidi: true, startTick: st, durationTicks: 1920,
          symbol: ch.symbol, rootPitchClass: ch.root, quality: ch.quality, bassPitchClass: ch.root,
          pitchClasses: pcs, resolvedMidiNotes: [...ch.midi], noteEventIds: evIds, inversion: 0, voicingMode: 'literal'
        });
      });
    });
    return {
      format: 'MusicStudioExchange',
      schemaVersion: MSE_SCHEMA_VERSION,
      metadata: {
        title: 'Reference Interoperability Composition',
        composer: 'Cube Dance / Tonnetz Reference',
        exportedAt: new Date().toISOString(),
        sourceApplication: APP_NAME,
        sourceVersion: APP_VERSION,
        exportProfile: 'complete_performance',
        ticksPerQuarter: PPQ,
        bpm: 84,
        totalDurationTicks: 23040,
        timeSignature: { numerator: 4, denominator: 4 }
      },
      tempoMap: [{ tick: 0, bpm: 84 }],
      timeSignatureMap: [{ tick: 0, numerator: 4, denominator: 4 }],
      keySignatureMap: [{ tick: 0, fifths: -3, mode: 'minor' }],
      sections,
      tracks: [{ id: 'trk_chords', name: 'Harmony / Chords', role: 'chords', channel: 0, instrument: 'piano' }],
      chords,
      noteEvents,
      automation: [],
      markers: [],
      extensions: {
        cubeDance: { referenceTest: true }
      }
    };
  }
return { reference: buildReferenceInteropMse, name: APP_NAME, version: APP_VERSION };
})();

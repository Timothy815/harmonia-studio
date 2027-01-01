// A chord fingered in Circle of Fifths: its exact sounding notes, and its frets when set on the fretboard.
// It travels on the shared chord as extensions.harmonia.fingered, and the chord plays exactly those notes.
(() => {
  const H = (globalThis.Harmonia ||= {});
  const mod12 = n => ((Math.round(n) % 12) + 12) % 12;
  const unique = list => [...new Set(list)].sort((a, b) => a - b);

  // The chord's identity: its pitch-class set and its bass. Respelling the same notes keeps the key.
  function chordKey(pcs, bassPc) {
    return unique((pcs || []).map(mod12)).join(',') + '/' + mod12(bassPc);
  }
  function sameChord(record, pcs, bassPc) {
    return Boolean(record) && record.key === chordKey(pcs, bassPc);
  }
  function record({midis, frets = null, key}) {
    return {v: 1, midis: unique((midis || []).map(Math.round)), frets: Array.isArray(frets) ? [...frets] : null, key: String(key)};
  }
  const valid = r => r && typeof r === 'object' && r.v === 1 && Array.isArray(r.midis) && r.midis.length &&
    r.midis.every(Number.isFinite) && typeof r.key === 'string' &&
    (r.frets === null || (Array.isArray(r.frets) && r.frets.length === 6));

  // Marks each listed chord fingered; a fingered chord's resolvedMidiNotes are its fingered notes.
  function attach(mse, list) {
    const at = new Map((list || []).map(({startTick, fingered}) => [startTick, record(fingered)]));
    for (const chord of mse?.chords || []) {
      const fingered = at.get(chord.startTick);
      if (!fingered) continue;
      chord.extensions = {...chord.extensions, harmonia: {...chord.extensions?.harmonia, fingered}};
      chord.resolvedMidiNotes = [...fingered.midis];
    }
    return mse;
  }
  function collect(mse) {
    const out = new Map();
    for (const chord of mse?.chords || []) {
      const fingered = chord?.extensions?.harmonia?.fingered;
      if (valid(fingered)) out.set(chord.startTick, record(fingered));
    }
    return out;
  }
  // The small plain-text label each editor shows beside a fingered chord in its progression list.
  function tag(doc = globalThis.document) {
    if (!doc.getElementById('host-fingered-style')) doc.head.appendChild(Object.assign(doc.createElement('style'), {id: 'host-fingered-style',
      textContent: '.host-fingered{font-size:9px;letter-spacing:.04em;padding:0 4px;margin-left:4px;border:1px solid currentColor;border-radius:3px;opacity:.75}'}));
    return Object.assign(doc.createElement('span'), {className: 'host-fingered', textContent: 'Fingered',
      title: 'Fingered in Circle of Fifths: plays exactly its fingered notes'});
  }
  H.fingering = {chordKey, sameChord, attach, collect, tag};
})();

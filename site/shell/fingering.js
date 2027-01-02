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

  // Standard tuning, low E to high E, and the highest fret the editors finger.
  const GUITAR = {strings: [40, 45, 50, 55, 59, 64], maxFret: 15};
  const fretMidis = (frets, strings) => frets.flatMap((f, i) => (f === null || f === undefined) ? [] : [strings[i] + f]);
  // One string per note, every fret within reach: of all such shapes, the one whose fretted notes
  // (open strings aside) span the fewest frets, then the one lowest on the neck. Null when none fits.
  function mapFrets(midis, {strings, maxFret} = GUITAR) {
    const notes = unique(midis), frets = strings.map(() => null);
    let best = null, bestScore = null;
    const place = i => {
      if (i === notes.length) {
        const on = frets.filter(f => f !== null && f > 0);
        const score = on.length ? [Math.max(...on) - Math.min(...on), Math.max(...on)] : [0, 0];
        if (!best || score[0] < bestScore[0] || (score[0] === bestScore[0] && score[1] < bestScore[1])) { best = [...frets]; bestScore = score; }
        return;
      }
      strings.forEach((open, s) => {
        const f = notes[i] - open;
        if (frets[s] !== null || f < 0 || f > maxFret) return;
        frets[s] = f; place(i + 1); frets[s] = null;
      });
    };
    if (notes.length && notes.length <= strings.length) place(0);
    return best;
  }
  // The same chord moved by semitones. A fretted shape slides along the neck, open strings included;
  // below the nut it plays an octave up, and past the last fret it is re-fingered from its moved notes.
  function transpose(rec, semitones, guitar = GUITAR) {
    const d = Math.round(Number(semitones) || 0);
    const [pcs = '', bass = '0'] = String(rec.key).split('/');
    const key = chordKey(pcs.split(',').filter(x => x !== '').map(p => Number(p) + d), Number(bass) + d);
    const shifted = rec.midis.map(m => Math.round(m) + d);
    if (!Array.isArray(rec.frets)) return record({midis: shifted, frets: null, key});
    let frets = rec.frets.map(f => (f === null || f === undefined) ? null : f + d);
    if (frets.some(f => f !== null && f < 0)) frets = frets.map(f => f === null ? null : f + 12);
    if (frets.some(f => f !== null && f > guitar.maxFret)) return record({midis: shifted, frets: mapFrets(shifted, guitar), key});
    return record({midis: fretMidis(frets, guitar.strings), frets, key});
  }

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
  // An as-played chord's record describes the notes it carries; editors play those notes, never re-finger them.
  function collect(mse) {
    const out = new Map();
    for (const chord of mse?.chords || []) {
      const fingered = chord?.extensions?.harmonia?.fingered;
      if (valid(fingered) && !chord.asPlayed) out.set(chord.startTick, record(fingered));
    }
    return out;
  }
  // Where an unfingered chord sits on the neck: capo-free frets, low E to high E. It is only a hint; an editor
  // shows it while it still plays the chord's notes, and otherwise fingers the chord itself.
  function shape(mse, list) {
    const at = new Map((list || []).map(({startTick, frets}) => [startTick, frets]));
    for (const chord of mse?.chords || []) {
      const frets = at.get(chord.startTick);
      if (!Array.isArray(frets) || frets.length !== 6 || chord.extensions?.harmonia?.fingered) continue;
      chord.extensions = {...chord.extensions, harmonia: {...chord.extensions?.harmonia, shape: {frets: [...frets]}}};
    }
    return mse;
  }
  // The chord's hinted frets when they play exactly these notes, else null.
  function shapeFor(chord, midis, strings = GUITAR.strings) {
    const frets = chord?.extensions?.harmonia?.shape?.frets;
    if (!Array.isArray(frets) || frets.length !== strings.length) return null;
    return unique(fretMidis(frets, strings)).join() === unique(midis).join() ? [...frets] : null;
  }
  // The small plain-text label each editor shows beside a fingered chord in its progression list.
  function tag(doc = globalThis.document) {
    if (!doc.getElementById('host-fingered-style')) doc.head.appendChild(Object.assign(doc.createElement('style'), {id: 'host-fingered-style',
      textContent: '.host-fingered{font-size:9px;letter-spacing:.04em;padding:0 4px;margin-left:4px;border:1px solid currentColor;border-radius:3px;opacity:.75}'}));
    return Object.assign(doc.createElement('span'), {className: 'host-fingered', textContent: 'Fingered',
      title: 'Fingered in Circle of Fifths: plays exactly its fingered notes'});
  }
  // The shared capo travels on the progression; 0 when no editor has set one.
  const clampCapo = n => Math.min(7, Math.max(0, Math.round(Number(n) || 0)));
  // An older document without the shared capo falls back as Circle of Fifths imports it.
  const capoOf = mse => clampCapo([mse?.extensions?.harmonia?.capo, mse?.extensions?.circleOfFifths?.capo,
    mse?.tracks?.[0]?.capo, mse?.metadata?.capo].find(n => typeof n === 'number'));
  const withCapo = (mse, capo) => ({...mse, extensions: {...mse?.extensions, harmonia: {...mse?.extensions?.harmonia, capo: clampCapo(capo)}}});
  H.fingering = {chordKey, sameChord, record, mapFrets, transpose, attach, collect, shape, shapeFor, tag, capoOf, withCapo};
})();

Harmonia.validate = doc => {
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const integer = (v, lo=0, hi=1e10) => Number.isSafeInteger(v) && v >= lo && v <= hi;
  const record = v => v && typeof v === 'object' && !Array.isArray(v);
  check(doc?.format === 'MusicStudioExchange', 'Invalid document. Choose a MusicStudioExchange JSON export.');
  check(/^1\.\d+\.\d+$/.test(doc.schemaVersion), 'Unsupported schema version. Expected MusicStudioExchange 1.x.x.');
  const meta = doc.metadata;
  check(record(meta) && integer(meta.ticksPerQuarter, 1, 1e6), 'Missing or invalid source PPQ.');
  for (const ppq of [doc.ticksPerQuarter, meta.ppq])
    check(ppq == null || ppq === meta.ticksPerQuarter, 'Conflicting PPQ declarations.');
  check(!doc.extensions || record(doc.extensions), 'Invalid extension data.');
  const sets = {};
  for (const key of ['sections','tracks','chords','noteEvents']) {
    const list = doc[key], ids = sets[key] = new Set();
    check(Array.isArray(list) && list.length <= 20000, 'Invalid or oversized ' + key);
    for (const item of list) {
      check(record(item) && typeof item.id === 'string' && item.id.trim(), 'Missing ID in ' + key);
      check(!ids.has(item.id), 'Duplicate ID in ' + key + ' · ' + item.id);
      ids.add(item.id);
      if (key !== 'tracks') check(integer(item.startTick) && integer(item.durationTicks, key==='sections'?0:1), 'Invalid timing · ' + item.id);
      if (item.channel != null) check(integer(item.channel,0,15), 'Invalid channel · ' + item.id);
    }
  }
  function link(key,id,owner) {
    if (id != null) check(sets[key].has(id), 'Dangling reference · ' + owner + ' → ' + key + ' / ' + id);
  }
  for (const item of [...doc.noteEvents,...doc.chords]) {
    link('tracks',item.trackId,item.id);
    link('sections',item.sectionId,item.id);
  }
  for (const note of doc.noteEvents) {
    check(integer(note.midi,0,127) && integer(note.velocity,1,127), 'Invalid MIDI pitch or velocity · ' + note.id);
    link('chords',note.chordId,note.id);
  }
  for (const chord of doc.chords) {
    for (const field of ['noteEventIds','derivedFromNoteEventIds']) {
      const ids = chord[field] ?? [];
      check(Array.isArray(ids) && new Set(ids).size === ids.length, 'Invalid or duplicate event links · ' + chord.id);
      for (const id of ids) link('noteEvents',id,chord.id);
    }
    const notes = chord.resolvedMidiNotes ?? [];
    check(Array.isArray(notes) && notes.every(m=>integer(m,0,127)), 'Invalid voicing · ' + chord.id);
    check(chord.rootPitchClass == null || integer(chord.rootPitchClass,0,11), 'Invalid root · ' + chord.id);
  }
  for (const key of ['tempoMap','timeSignatureMap','keySignatureMap','markers','automation']) {
    const entries = doc[key] ?? [];
    check(Array.isArray(entries), 'Invalid ' + key);
    for (const item of entries) {
      check(record(item), 'Invalid entry in ' + key);
      if (key.endsWith('Map')) check(integer(item.tick), 'Invalid tick in ' + key);
      if (key==='tempoMap') check(Number.isFinite(item.bpm) && item.bpm>0, 'Invalid tempo');
      if (key==='timeSignatureMap') check(integer(item.numerator,1) && integer(item.denominator,1),'Invalid meter');
      link('tracks',item.trackId,key);
    }
  }
};

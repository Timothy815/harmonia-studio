// Isolated baseline excerpts. See docs/PHASE_3A.md. No editor initialization.
globalThis.Harmonia.tonnetz = (() => {
  "use strict";
// baseline tonnetz 3747-4450
  const NOTE_NAMES_SHARP = ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
  const NOTE_NAMES_FLAT  = ['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];
  const NOTE_NAMES_AUTO  = ['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
  const TONE_NAMES       = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];

  const mod12 = n => ((n % 12) + 12) % 12;

  const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
  const FLAT_KEY_PCS = new Set([5, 10, 3, 8, 1, 6]); // F, Bb, Eb, Ab, Db, Gb
  const SHARP_KEY_PCS = new Set([0, 7, 2, 9, 4, 11, 6, 1]); // C, G, D, A, E, B, F#, C#

  // Canonical root spellings: { letterIdx, acc } for each pc under sharp/flat/contextual preferences
  const ROOT_SPELLING_SHARP = [
    { l: 0, a: 0 }, { l: 0, a: 1 }, { l: 1, a: 0 }, { l: 1, a: 1 },
    { l: 2, a: 0 }, { l: 3, a: 0 }, { l: 3, a: 1 }, { l: 4, a: 0 },
    { l: 4, a: 1 }, { l: 5, a: 0 }, { l: 5, a: 1 }, { l: 6, a: 0 }
  ];
  const ROOT_SPELLING_FLAT = [
    { l: 0, a: 0 }, { l: 1, a: -1 }, { l: 1, a: 0 }, { l: 2, a: -1 },
    { l: 2, a: 0 }, { l: 3, a: 0 }, { l: 4, a: -1 }, { l: 4, a: 0 },
    { l: 5, a: -1 }, { l: 5, a: 0 }, { l: 6, a: -1 }, { l: 6, a: 0 }
  ];
  const ROOT_SPELLING_AUTO_MAJ = [
    { l: 0, a: 0 }, { l: 1, a: -1 }, { l: 1, a: 0 }, { l: 2, a: -1 },
    { l: 2, a: 0 }, { l: 3, a: 0 }, { l: 3, a: 1 }, { l: 4, a: 0 },
    { l: 5, a: -1 }, { l: 5, a: 0 }, { l: 6, a: -1 }, { l: 6, a: 0 }
  ];
  const ROOT_SPELLING_AUTO_MIN = [
    { l: 0, a: 0 }, { l: 0, a: 1 }, { l: 1, a: 0 }, { l: 2, a: -1 },
    { l: 2, a: 0 }, { l: 3, a: 0 }, { l: 3, a: 1 }, { l: 4, a: 0 },
    { l: 4, a: 1 }, { l: 5, a: 0 }, { l: 6, a: -1 }, { l: 6, a: 0 }
  ];

  // Diatonic interval recipes (letterSteps 0..6, semitones 0..11) per chord quality
  const CHORD_SPELLING_RECIPES = {
    maj:   [[0,0],[2,4],[4,7]],
    min:   [[0,0],[2,3],[4,7]],
    dim:   [[0,0],[2,3],[4,6]],
    aug:   [[0,0],[2,4],[4,8]],
    sus2:  [[0,0],[1,2],[4,7]],
    sus4:  [[0,0],[3,5],[4,7]],
    maj7:  [[0,0],[2,4],[4,7],[6,11]],
    min7:  [[0,0],[2,3],[4,7],[6,10]],
    dom7:  [[0,0],[2,4],[4,7],[6,10]],
    m7b5:  [[0,0],[2,3],[4,6],[6,10]],
    dim7:  [[0,0],[2,3],[4,6],[6,9]],
    minmaj7: [[0,0],[2,3],[4,7],[6,11]],
    aug7:  [[0,0],[2,4],[4,8],[6,10]],
    maj6:  [[0,0],[2,4],[4,7],[5,9]],
    min6:  [[0,0],[2,3],[4,7],[5,9]],
    add9:  [[0,0],[2,4],[4,7],[1,2]],
    maj9:  [[0,0],[2,4],[4,7],[6,11],[1,2]],
    min9:  [[0,0],[2,3],[4,7],[6,10],[1,2]],
    dom9:  [[0,0],[2,4],[4,7],[6,10],[1,2]],
    '7sus4': [[0,0],[3,5],[4,7],[6,10]],
    power: [[0,0],[4,7]]
  };

  function formatAccidental(acc) {
    if (acc === 0) return '';
    if (acc === 1) return '♯';
    if (acc === -1) return '♭';
    if (acc === 2) return '𝄪';
    if (acc === -2) return '𝄫';
    return acc > 0 ? '♯'.repeat(acc) : '♭'.repeat(-acc);
  }

  function spellFromLetterAndPc(letterIdx, targetPc, spellingMode = 'auto') {
    const li = ((letterIdx % 7) + 7) % 7;
    const natPc = LETTER_PC[li];
    let diff = mod12(targetPc - natPc);
    if (diff > 6) diff -= 12;
    if (spellingMode === 'simplified') {
      // Avoid E#, B#, Cb, Fb, double-sharps, double-flats
      const isWhiteEnharm = (li === 2 && diff === 1) || (li === 6 && diff === 1) || (li === 0 && diff === -1) || (li === 3 && diff === -1);
      if (Math.abs(diff) >= 2 || isWhiteEnharm) {
        return { text: NOTE_NAMES_AUTO[mod12(targetPc)], letterIdx: li, acc: 0, simplified: true };
      }
    }
    return { text: LETTERS[li] + formatAccidental(diff), letterIdx: li, acc: diff, simplified: false };
  }

  function resolveRootSpelling(rootPc, quality = 'maj', spellingMode = state.spelling, keyOverlay = state.keyOverlay) {
    const p = mod12(rootPc);
    if (spellingMode === 'sharps') return ROOT_SPELLING_SHARP[p];
    if (spellingMode === 'flats') return ROOT_SPELLING_FLAT[p];
    if (spellingMode === 'simplified') return ROOT_SPELLING_AUTO_MAJ[p];
    // Contextual / Theoretical: check active tonal center first, then chord quality
    if (keyOverlay && keyOverlay !== 'none') {
      const kPc = parseInt(keyOverlay, 10);
      if (!isNaN(kPc)) {
        const isMinorMode = state.modeOverlay === 'aeolian' || state.modeOverlay === 'dorian' || state.modeOverlay === 'phrygian' || state.modeOverlay === 'harmonic_minor' || state.modeOverlay === 'melodic_minor';
        const flatKeys = isMinorMode ? new Set([0, 5, 10, 3, 8, 2, 7]) : new Set([5, 10, 3, 8, 1, 6]);
        if (flatKeys.has(mod12(kPc))) return ROOT_SPELLING_FLAT[p];
        return ROOT_SPELLING_SHARP[p];
      }
    }
    const isMinLike = quality === 'min' || quality === 'min7' || quality === 'm7b5' || quality === 'dim' || quality === 'dim7' || quality === 'min6' || quality === 'min9';
    return isMinLike ? ROOT_SPELLING_AUTO_MIN[p] : ROOT_SPELLING_AUTO_MAJ[p];
  }

  function spellPitchClassInChord(pc, rootPc, quality = 'maj', spellingMode = state.spelling, explicitRootSpec = null) {
    const p = mod12(pc);
    const r = mod12(rootPc);
    if (spellingMode === 'sharps') return NOTE_NAMES_SHARP[p];
    if (spellingMode === 'flats') return NOTE_NAMES_FLAT[p];
    const rootSpec = explicitRootSpec || resolveRootSpelling(r, quality, spellingMode);
    const recipe = CHORD_SPELLING_RECIPES[quality];
    if (recipe) {
      const iv = mod12(p - r);
      const match = recipe.find(([, st]) => st === iv);
      if (match) {
        const targetLetter = (rootSpec.l + match[0]) % 7;
        return spellFromLetterAndPc(targetLetter, p, spellingMode).text;
      }
    }
    // Fallback for non-recipe / custom chords: follow root accidental tendency
    if (rootSpec.a > 0 || (rootSpec.a === 0 && [2, 4, 7, 9, 11].includes(r))) {
      return NOTE_NAMES_SHARP[p];
    }
    if (rootSpec.a < 0 || r === 5) {
      return NOTE_NAMES_FLAT[p];
    }
    return NOTE_NAMES_AUTO[p];
  }

  function spellMidiInChord(midi, rootPc, quality = 'maj', spellingMode = state.spelling, explicitRootSpec = null) {
    const pc = mod12(midi);
    const name = spellPitchClassInChord(pc, rootPc, quality, spellingMode, explicitRootSpec);
    let oct = Math.floor(midi / 12) - 1;
    // Correct octave rollover for B# / Cbb / Cb / B##
    if (name.startsWith('B♯') && pc === 0) oct -= 1;
    else if (name.startsWith('B𝄪') && pc === 1) oct -= 1;
    else if (name.startsWith('C♭') && pc === 11) oct += 1;
    else if (name.startsWith('C𝄫') && pc === 10) oct += 1;
    return name + oct;
  }

  function pcName(pc, spelling = state.spelling) {
    const p = mod12(pc);
    if (spelling === 'sharps') return NOTE_NAMES_SHARP[p];
    if (spelling === 'flats')  return NOTE_NAMES_FLAT[p];
    if (spelling === 'simplified') return NOTE_NAMES_AUTO[p];
    if (state.keyOverlay && state.keyOverlay !== 'none') {
      const kPc = parseInt(state.keyOverlay, 10);
      if (!isNaN(kPc)) {
        const isMin = state.modeOverlay === 'aeolian' || state.modeOverlay === 'dorian' || state.modeOverlay === 'phrygian' || state.modeOverlay === 'harmonic_minor';
        const flatKeys = isMin ? new Set([0, 5, 10, 3, 8, 2, 7]) : new Set([5, 10, 3, 8, 1, 6]);
        return flatKeys.has(mod12(kPc)) ? NOTE_NAMES_FLAT[p] : NOTE_NAMES_SHARP[p];
      }
    }
    return NOTE_NAMES_AUTO[p];
  }

  function midiToTone(midi) {
    const pc = mod12(midi);
    const oct = Math.floor(midi / 12) - 1;
    return TONE_NAMES[pc] + oct;
  }

  function midiToDisplay(midi, ctx = null) {
    if (ctx && ctx.rootPc !== undefined && ctx.rootPc !== null) {
      return spellMidiInChord(midi, ctx.rootPc, ctx.quality || 'maj', ctx.spelling || state.spelling, ctx.rootSpec || null);
    }
    const pc = mod12(midi);
    const oct = Math.floor(midi / 12) - 1;
    return pcName(pc) + oct;
  }

  // ==================== CHORD DEFINITIONS & TONNETZ GEOMETRY ====================
  const SQRT3_2 = Math.sqrt(3) / 2;

  // Shared lattice-to-screen projection convention (positive r points UP, matching main interactive Tonnetz)
  function projectAxialToCartesian(q, r) {
    return { x: q + r * 0.5, y: -r * SQRT3_2 };
  }

  function nodePc(q, r) {
    return mod12(7 * q + 4 * r);
  }

  // ==================== AUTHORITATIVE LATTICE GEOMETRY ENGINE (v2.4.2) ====================
  // Triangular lattice squared distance: dq^2 + dq*dr + dr^2
  function axialDistSq(v1, v2) {
    const dq = v2.q - v1.q;
    const dr = v2.r - v1.r;
    return dq * dq + dq * dr + dr * dr;
  }

  // Exact rigid lattice translation vectors matching nodePc(q,r) = mod12(7*q + 4*r) (v2.5.0):
  // +m2:(-1,2), +M2:(2,0), +m3:(1,-1), +M3:(0,1), +P4:(-1,0), +TT:(2,-2),
  // +P5:(1,0), +m6:(0,-1), +M6:(-1,1), +m7:(-2,0), +M7:(1,-2), +P8:(0,0).
  // Every negative interval uses the exact opposite vector (-dq, -dr).
  // Compound intervals separate complete octaves from signed remainder (e.g. +19 -> +7, -19 -> -7).
  function getTranslationVectorForSemitones(signedSemitones) {
    const s = Math.trunc(Number(signedSemitones) || 0);
    const rem = s % 12; // JS signed remainder: +19 -> +7, -19 -> -7, ±12/±24 -> 0
    const POS_VECTORS = {
      0:  { dq:  0, dr:  0 },
      1:  { dq: -1, dr:  2 },
      2:  { dq:  2, dr:  0 },
      3:  { dq:  1, dr: -1 },
      4:  { dq:  0, dr:  1 },
      5:  { dq: -1, dr:  0 },
      6:  { dq:  2, dr: -2 },
      7:  { dq:  1, dr:  0 },
      8:  { dq:  0, dr: -1 },
      9:  { dq: -1, dr:  1 },
      10: { dq: -2, dr:  0 },
      11: { dq:  1, dr: -2 }
    };
    if (rem === 0) return { dq: 0, dr: 0 };
    if (rem > 0) return { ...POS_VECTORS[rem] };
    const pos = POS_VECTORS[-rem];
    return { dq: -pos.dq, dr: -pos.dr };
  }

  const INTERVAL_META = {
    0:  { abbr: 'P1', name: 'Perfect Unison' },
    1:  { abbr: 'm2', name: 'Minor Second' },
    2:  { abbr: 'M2', name: 'Major Second' },
    3:  { abbr: 'm3', name: 'Minor Third' },
    4:  { abbr: 'M3', name: 'Major Third' },
    5:  { abbr: 'P4', name: 'Perfect Fourth' },
    6:  { abbr: 'TT', name: 'Tritone' },
    7:  { abbr: 'P5', name: 'Perfect Fifth' },
    8:  { abbr: 'm6', name: 'Minor Sixth' },
    9:  { abbr: 'M6', name: 'Major Sixth' },
    10: { abbr: 'm7', name: 'Minor Seventh' },
    11: { abbr: 'M7', name: 'Major Seventh' },
    12: { abbr: 'P8', name: 'Perfect Octave' }
  };

  function formatSignedIntervalName(signedSemitones) {
    const s = Math.trunc(Number(signedSemitones) || 0);
    if (s === 0) return 'Perfect Unison (0 semitones)';
    const dir = s > 0 ? 'Ascending' : 'Descending';
    const abs = Math.abs(s);
    const signStr = s > 0 ? `+${s}` : `${s}`;
    if (abs <= 12) {
      const m = INTERVAL_META[abs];
      return `${dir} ${m.name} (${signStr} st)`;
    }
    const COMPOUND_NAMES = {
      13: 'Minor Ninth', 14: 'Major Ninth', 15: 'Minor Tenth', 16: 'Major Tenth',
      17: 'Perfect Eleventh', 18: 'Augmented Eleventh', 19: 'Perfect Twelfth',
      20: 'Minor Thirteenth', 21: 'Major Thirteenth', 22: 'Minor Fourteenth',
      23: 'Major Fourteenth', 24: 'Double Octave', 36: 'Three Octaves', 48: 'Four Octaves'
    };
    const octs = Math.floor(abs / 12);
    const rem = abs % 12;
    if (COMPOUND_NAMES[abs]) {
      const breakdown = rem === 0 ? '' : ` · ${octs} oct + ${INTERVAL_META[rem].name}`;
      return `${dir} ${COMPOUND_NAMES[abs]} (${signStr} st${breakdown})`;
    }
    const octLbl = octs === 1 ? '1 octave' : `${octs} octaves`;
    return rem === 0
      ? `${dir} ${octLbl} (${signStr} st)`
      : `${dir} ${octLbl} + ${INTERVAL_META[rem].name} (${signStr} st)`;
  }

  function spellTargetRootForInterval(rootPc, signedSemitones) {
    const targetPc = mod12(rootPc + signedSemitones);
    if (state.spelling === 'sharps') return NOTE_NAMES_SHARP[targetPc];
    if (state.spelling === 'flats') return NOTE_NAMES_FLAT[targetPc];
    // Educational interval spelling preference in Auto mode:
    // m2 (+1), m3 (+3), m6 (+8), m7 (+10), -M3 (-4), -M2 (-2), -M6 (-9), -M7 (-11) prefer flats;
    // +TT (+6), +M3 (+4), +M6 (+9), +M7 (+11) prefer sharps when ambiguous
    const abs = Math.abs(signedSemitones) % 12;
    const preferFlat = (signedSemitones > 0 && [1, 3, 5, 8, 10].includes(abs)) ||
                       (signedSemitones < 0 && [2, 4, 6, 7, 9, 11].includes(abs));
    return preferFlat ? NOTE_NAMES_FLAT[targetPc] : NOTE_NAMES_SHARP[targetPc];
  }

  function extractBuiltInTopology(q, r, quality) {
    const def = getChordDef(quality);
    const rawVerts = def.vertices(q, r);
    const vertices = rawVerts.map((v, idx) => ({
      id: `v${idx}`, q: v.q, r: v.r, pc: nodePc(v.q, v.r), role: v.role
    }));
    const keyToIdx = new Map();
    vertices.forEach((v, idx) => {
      const k = `${v.q},${v.r}`;
      if (!keyToIdx.has(k)) keyToIdx.set(k, idx);
    });
    const polygons = [];
    const edgeSet = new Set();
    const edges = [];
    const addEdge = (a, b) => {
      if (a === undefined || b === undefined || a === b) return;
      const k = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (!edgeSet.has(k)) { edgeSet.add(k); edges.push([a, b]); }
    };
    (def.polygons ? def.polygons(q, r) : []).forEach(poly => {
      const idxs = poly.map(p => keyToIdx.get(`${p.q},${p.r}`)).filter(i => i !== undefined);
      if (idxs.length >= 3) {
        polygons.push(idxs);
        for (let i = 0; i < idxs.length; i++) addEdge(idxs[i], idxs[(i + 1) % idxs.length]);
      }
    });
    (def.tailEdges ? def.tailEdges(q, r) : []).forEach(([a, b]) => {
      addEdge(keyToIdx.get(`${a.q},${a.r}`), keyToIdx.get(`${b.q},${b.r}`));
    });
    if (edges.length === 0 && vertices.length >= 2) {
      for (let i = 0; i < vertices.length - 1; i++) addEdge(i, i + 1);
    }
    return { vertices, polygons, edges, rootVertexId: vertices[0]?.id || 'v0' };
  }

  function ensureVertexIds(nodes) {
    return (nodes || []).map((n, idx) => ({
      id: n.id || `v${idx}`,
      q: n.q,
      r: n.r,
      pc: nodePc(n.q, n.r),
      ...(n.role ? { role: n.role } : {})
    }));
  }

  function translateVerticesRigid(verts, dq, dr) {
    return ensureVertexIds(verts).map(v => {
      const nq = v.q + dq;
      const nr = v.r + dr;
      return { ...v, q: nq, r: nr, pc: nodePc(nq, nr) };
    });
  }

  function getStepGeometry(step) {
    if (step.isCustom) {
      const vertices = ensureVertexIds(step.customNodes);
      const polygons = step.customPolygons ? step.customPolygons.map(p => [...p]) : null;
      const edges = step.customEdges ? step.customEdges.map(e => [...e]) : null;
      return {
        vertices,
        polygons,
        edges,
        pivotVertexId: step.pivotVertexId || vertices[0]?.id || 'v0',
        rootVertexId: step.rootVertexId || vertices[0]?.id || 'v0'
      };
    }
    const topo = extractBuiltInTopology(step.q, step.r, step.quality);
    return {
      ...topo,
      pivotVertexId: step.pivotVertexId || topo.rootVertexId
    };
  }

  function formatStepFullLabel(step) {
    if (!step) return '';
    if (step.isCustom) {
      if (step.customLabel) return step.customLabel;
      if (step.customNodes && step.customNodes.length > 0) {
        return step.customNodes.map(n => pcName(nodePc(n.q, n.r))).join('–');
      }
      return 'Custom Chord';
    }
    return chordFullLabel(step.root, step.quality);
  }

  const CHORD_DEFS = {
    maj: {
      shortSuffix: '', fullSuffix: ' Major', tag: 'Major △', colorClass: 'major', shapeType: 'triad',
      intervals: [0, 4, 7],
      vertices: (q, r) => [{ q, r, role: '1' }, { q: q + 1, r, role: '5' }, { q, r: r + 1, role: '3' }],
      polygons: (q, r) => [[{ q, r }, { q: q + 1, r }, { q, r: r + 1 }]],
      tailEdges: () => [], alias: () => ''
    },
    min: {
      shortSuffix: 'm', fullSuffix: ' Minor', tag: 'Minor ▽', colorClass: 'minor', shapeType: 'triad',
      intervals: [0, 3, 7],
      vertices: (q, r) => [{ q, r, role: '1' }, { q: q + 1, r, role: '5' }, { q: q + 1, r: r - 1, role: '♭3' }],
      polygons: (q, r) => [[{ q, r }, { q: q + 1, r }, { q: q + 1, r: r - 1 }]],
      tailEdges: () => [], alias: () => ''
    },
    maj7: {
      shortSuffix: 'maj7', fullSuffix: ' Major 7th', tag: 'Diamond (△ + L)', colorClass: 'major', shapeType: 'diamond',
      intervals: [0, 4, 7, 11],
      vertices: (q, r) => [{ q, r, role: '1' }, { q, r: r + 1, role: '3' }, { q: q + 1, r, role: '5' }, { q: q + 1, r: r + 1, role: '7' }],
      polygons: (q, r) => [[{ q, r }, { q: q + 1, r }, { q, r: r + 1 }], [{ q, r: r + 1 }, { q: q + 1, r: r + 1 }, { q: q + 1, r }]],
      tailEdges: () => [], alias: (root) => `Glues ${pcName(root)} △ + ${pcName(root + 4)}m ▽`
    },
    min7: {
      shortSuffix: 'm7', fullSuffix: ' Minor 7th', tag: 'Diamond (▽ + R)', colorClass: 'minor', shapeType: 'diamond',
      intervals: [0, 3, 7, 10],
      vertices: (q, r) => [{ q, r, role: '1' }, { q: q + 1, r: r - 1, role: '♭3' }, { q: q + 1, r, role: '5' }, { q: q + 2, r: r - 1, role: '♭7' }],
      polygons: (q, r) => [[{ q, r }, { q: q + 1, r }, { q: q + 1, r: r - 1 }], [{ q: q + 1, r: r - 1 }, { q: q + 2, r: r - 1 }, { q: q + 1, r }]],
      tailEdges: () => [], alias: (root) => `Same shape as ${pcName(root + 3)}6`
    },
    maj6: {
      shortSuffix: '6', fullSuffix: ' Major 6th', tag: 'Diamond (△ + R)', colorClass: 'major', shapeType: 'diamond',
      intervals: [0, 4, 7, 9],
      vertices: (q, r) => [{ q, r, role: '1' }, { q, r: r + 1, role: '3' }, { q: q + 1, r, role: '5' }, { q: q - 1, r: r + 1, role: '6' }],
      polygons: (q, r) => [[{ q, r }, { q: q + 1, r }, { q, r: r + 1 }], [{ q: q - 1, r: r + 1 }, { q, r: r + 1 }, { q, r }]],
      tailEdges: () => [], alias: (root) => `Same shape as ${pcName(root + 9)}m7`
    },
    min6: {
      shortSuffix: 'm6', fullSuffix: ' Minor 6th', tag: '▽ + m3 Tail', colorClass: 'minor', shapeType: 'tail',
      intervals: [0, 3, 7, 9],
      vertices: (q, r) => [{ q, r, role: '1' }, { q: q + 1, r: r - 1, role: '♭3' }, { q: q + 1, r, role: '5' }, { q: q - 1, r: r + 1, role: '6' }],
      polygons: (q, r) => [[{ q, r }, { q: q + 1, r }, { q: q + 1, r: r - 1 }]],
      tailEdges: (q, r) => [[{ q: q - 1, r: r + 1 }, { q, r }]],
      alias: (root) => `Same shape as ${pcName(root + 9)}m7♭5`
    },
    dom7: {
      shortSuffix: '7', fullSuffix: ' Dominant 7th', tag: '△ + m3 Tail', colorClass: 'extended', shapeType: 'tail',
      intervals: [0, 4, 7, 10],
      vertices: (q, r) => [{ q, r, role: '1' }, { q, r: r + 1, role: '3' }, { q: q + 1, r, role: '5' }, { q: q + 2, r: r - 1, role: '♭7' }],
      polygons: (q, r) => [[{ q, r }, { q: q + 1, r }, { q, r: r + 1 }]],
      tailEdges: (q, r) => [[{ q: q + 1, r }, { q: q + 2, r: r - 1 }]],
      alias: (root) => `Contains ${pcName(root + 4)}° line (${pcName(root + 4)}–${pcName(root + 7)}–${pcName(root + 10)})`
    },
    m7b5: {
      shortSuffix: 'm7♭5', fullSuffix: ' Half-Diminished', tag: 'm3 Line + ♭7', colorClass: 'extended', shapeType: 'tail',
      intervals: [0, 3, 6, 10],
      vertices: (q, r) => [{ q, r, role: '1' }, { q: q + 1, r: r - 1, role: '♭3' }, { q: q + 2, r: r - 2, role: '♭5' }, { q: q + 2, r: r - 1, role: '♭7' }],
      polygons: (q, r) => [[{ q: q + 1, r: r - 1 }, { q: q + 2, r: r - 1 }, { q: q + 2, r: r - 2 }]],
      tailEdges: (q, r) => [[{ q, r }, { q: q + 1, r: r - 1 }]],
      alias: (root) => `Same shape as ${pcName(root + 3)}m6`
    },
    mmaj7: {
      shortSuffix: 'm(maj7)', fullSuffix: ' Minor-Major 7th', tag: '▽ + M3 Tail', colorClass: 'extended', shapeType: 'tail',
      intervals: [0, 3, 7, 11],
      vertices: (q, r) => [{ q, r, role: '1' }, { q: q + 1, r: r - 1, role: '♭3' }, { q: q + 1, r, role: '5' }, { q: q + 1, r: r + 1, role: '7' }],
      polygons: (q, r) => [[{ q, r }, { q: q + 1, r }, { q: q + 1, r: r - 1 }]],
      tailEdges: (q, r) => [[{ q: q + 1, r }, { q: q + 1, r: r + 1 }]],
      alias: (root) => `Contains ${pcName(root + 3)}+ line (${pcName(root + 3)}–${pcName(root + 7)}–${pcName(root + 11)})`
    },
    dim7: {
      shortSuffix: 'dim7', fullSuffix: ' Diminished 7th', tag: 'm3 Line ↘', colorClass: 'extended', shapeType: 'line',
      intervals: [0, 3, 6, 9],
      vertices: (q, r) => [{ q, r, role: '1' }, { q: q + 1, r: r - 1, role: '♭3' }, { q: q + 2, r: r - 2, role: '♭5' }, { q: q + 3, r: r - 3, role: '°7' }],
      polygons: () => [],
      tailEdges: (q, r) => [[{ q, r }, { q: q + 1, r: r - 1 }], [{ q: q + 1, r: r - 1 }, { q: q + 2, r: r - 2 }], [{ q: q + 2, r: r - 2 }, { q: q + 3, r: r - 3 }]],
      alias: () => 'Symmetric 4-node minor-3rd chain'
    },
    aug: {
      shortSuffix: '+', fullSuffix: ' Augmented', tag: 'M3 Line ↗', colorClass: 'extended', shapeType: 'line',
      intervals: [0, 4, 8],
      vertices: (q, r) => [{ q, r, role: '1' }, { q, r: r + 1, role: '3' }, { q, r: r + 2, role: '♯5' }],
      polygons: () => [],
      tailEdges: (q, r) => [[{ q, r }, { q, r: r + 1 }], [{ q, r: r + 1 }, { q, r: r + 2 }]],
      alias: () => 'Symmetric 3-node major-3rd chain'
    },
    quintal: {
      shortSuffix: '6/9(no3)', fullSuffix: ' Quintal Stack', tag: 'P5 Line →', colorClass: 'extended', shapeType: 'line',
      intervals: [0, 7, 2, 9],
      vertices: (q, r) => [{ q, r, role: '1' }, { q: q + 1, r, role: '5' }, { q: q + 2, r, role: '9' }, { q: q + 3, r, role: '13' }],
      polygons: () => [],
      tailEdges: (q, r) => [[{ q, r }, { q: q + 1, r }], [{ q: q + 1, r }, { q: q + 2, r }], [{ q: q + 2, r }, { q: q + 3, r }]],
      alias: () => 'Stacked Perfect 5ths along horizontal axis'
    },
    sus2: {
      shortSuffix: 'sus2', fullSuffix: ' Suspended 2nd', tag: 'P5 Line (1–5–2)', colorClass: 'extended', shapeType: 'line',
      intervals: [0, 2, 7],
      vertices: (q, r) => [{ q, r, role: '1' }, { q: q + 1, r, role: '5' }, { q: q + 2, r, role: '2' }],
      polygons: () => [],
      tailEdges: (q, r) => [[{ q, r }, { q: q + 1, r }], [{ q: q + 1, r }, { q: q + 2, r }]],
      alias: (root) => `Same notes as ${pcName(root + 7)}sus4`
    },
    sus4: {
      shortSuffix: 'sus4', fullSuffix: ' Suspended 4th', tag: 'P5 Line (4–1–5)', colorClass: 'extended', shapeType: 'line',
      intervals: [0, 5, 7],
      vertices: (q, r) => [{ q: q - 1, r, role: '4' }, { q, r, role: '1' }, { q: q + 1, r, role: '5' }],
      polygons: () => [],
      tailEdges: (q, r) => [[{ q: q - 1, r }, { q, r }], [{ q, r }, { q: q + 1, r }]],
      alias: (root) => `Same notes as ${pcName(root + 5)}sus2`
    },
    '7sus4': {
      shortSuffix: '7sus4', fullSuffix: ' Dom 7 Sus4', tag: 'P5 Line + ♭7 Tail', colorClass: 'extended', shapeType: 'tail',
      intervals: [0, 5, 7, 10],
      vertices: (q, r) => [{ q: q - 1, r, role: '4' }, { q, r, role: '1' }, { q: q + 1, r, role: '5' }, { q: q + 2, r: r - 1, role: '♭7' }],
      polygons: () => [],
      tailEdges: (q, r) => [[{ q: q - 1, r }, { q, r }], [{ q, r }, { q: q + 1, r }], [{ q: q + 1, r }, { q: q + 2, r: r - 1 }]],
      alias: (root) => `Resolves cleanly to ${pcName(root)}7 or ${pcName(root + 5)}`
    },
    add9: {
      shortSuffix: 'add9', fullSuffix: ' Major Add9', tag: '△ + P5 Tail (9)', colorClass: 'major', shapeType: 'tail',
      intervals: [0, 4, 7, 2],
      vertices: (q, r) => [{ q, r, role: '1' }, { q, r: r + 1, role: '3' }, { q: q + 1, r, role: '5' }, { q: q + 2, r, role: '9' }],
      polygons: (q, r) => [[{ q, r }, { q: q + 1, r }, { q, r: r + 1 }]],
      tailEdges: (q, r) => [[{ q: q + 1, r }, { q: q + 2, r }]],
      alias: (root) => `${pcName(root)} △ extended one P5 right to ${pcName(root + 2)}`
    },
    madd9: {
      shortSuffix: 'm(add9)', fullSuffix: ' Minor Add9', tag: '▽ + P5 Tail (9)', colorClass: 'minor', shapeType: 'tail',
      intervals: [0, 3, 7, 2],
      vertices: (q, r) => [{ q, r, role: '1' }, { q: q + 1, r: r - 1, role: '♭3' }, { q: q + 1, r, role: '5' }, { q: q + 2, r, role: '9' }],
      polygons: (q, r) => [[{ q, r }, { q: q + 1, r }, { q: q + 1, r: r - 1 }]],
      tailEdges: (q, r) => [[{ q: q + 1, r }, { q: q + 2, r }]],
      alias: (root) => `${pcName(root)}m ▽ extended one P5 right to ${pcName(root + 2)}`
    },
    maj9: {
      shortSuffix: 'maj9', fullSuffix: ' Major 9th', tag: 'Diamond + 9 Tail', colorClass: 'major', shapeType: 'tail',
      intervals: [0, 4, 7, 11, 2],
      vertices: (q, r) => [{ q, r, role: '1' }, { q, r: r + 1, role: '3' }, { q: q + 1, r, role: '5' }, { q: q + 1, r: r + 1, role: '7' }, { q: q + 2, r, role: '9' }],
      polygons: (q, r) => [[{ q, r }, { q: q + 1, r }, { q, r: r + 1 }], [{ q, r: r + 1 }, { q: q + 1, r: r + 1 }, { q: q + 1, r }]],
      tailEdges: (q, r) => [[{ q: q + 1, r }, { q: q + 2, r }]],
      alias: (root) => `${pcName(root)}maj7 + ${pcName(root + 2)} (upper ${pcName(root + 7)} △)`
    },
    min9: {
      shortSuffix: 'm9', fullSuffix: ' Minor 9th', tag: 'Diamond + 9 Tail', colorClass: 'minor', shapeType: 'tail',
      intervals: [0, 3, 7, 10, 2],
      vertices: (q, r) => [{ q, r, role: '1' }, { q: q + 1, r: r - 1, role: '♭3' }, { q: q + 1, r, role: '5' }, { q: q + 2, r: r - 1, role: '♭7' }, { q: q + 2, r, role: '9' }],
      polygons: (q, r) => [[{ q, r }, { q: q + 1, r }, { q: q + 1, r: r - 1 }], [{ q: q + 1, r: r - 1 }, { q: q + 2, r: r - 1 }, { q: q + 1, r }]],
      tailEdges: (q, r) => [[{ q: q + 1, r }, { q: q + 2, r }]],
      alias: (root) => `${pcName(root)}m7 + ${pcName(root + 2)} (upper ${pcName(root + 3)}maj7)`
    },
    dom9: {
      shortSuffix: '9', fullSuffix: ' Dominant 9th', tag: '△ + ♭7 & 9 Tails', colorClass: 'extended', shapeType: 'tail',
      intervals: [0, 4, 7, 10, 2],
      vertices: (q, r) => [{ q, r, role: '1' }, { q, r: r + 1, role: '3' }, { q: q + 1, r, role: '5' }, { q: q + 2, r: r - 1, role: '♭7' }, { q: q + 2, r, role: '9' }],
      polygons: (q, r) => [[{ q, r }, { q: q + 1, r }, { q, r: r + 1 }]],
      tailEdges: (q, r) => [[{ q: q + 1, r }, { q: q + 2, r: r - 1 }], [{ q: q + 1, r }, { q: q + 2, r }]],
      alias: (root) => `${pcName(root)}7 + ${pcName(root + 2)} (upper ${pcName(root + 7)}m △)`
    }
  };

  function getChordDef(quality) { return CHORD_DEFS[quality] || CHORD_DEFS.maj; }
  function chordLabel(rootPc, quality) { return pcName(rootPc) + getChordDef(quality).shortSuffix; }
  function chordFullLabel(rootPc, quality) { return pcName(rootPc) + getChordDef(quality).fullSuffix; }
  function chordPcs(rootPc, quality) { return getChordDef(quality).intervals.map(iv => mod12(rootPc + iv)); }
  function chordVertices(q, r, quality) { return getChordDef(quality).vertices(q, r); }

  // ==================== CUSTOM CHORD DETECTOR ====================
  const CUSTOM_PATTERNS = [
    { iv: '0,4,7',       name: ' Major',   tag: 'Major Triad' },
    { iv: '0,3,7',       name: ' Minor',   tag: 'Minor Triad' },
    { iv: '0,2,7',       name: 'sus2',     tag: 'Suspended 2nd' },
    { iv: '0,5,7',       name: 'sus4',     tag: 'Suspended 4th' },
    { iv: '0,3,6',       name: 'dim',      tag: 'Diminished' },
    { iv: '0,4,8',       name: '+',        tag: 'Augmented' },
    { iv: '0,7',         name: '5',        tag: 'Power Chord' },
    { iv: '0,4,7,11',    name: 'maj7',     tag: 'Major 7th' },
    { iv: '0,3,7,10',    name: 'm7',       tag: 'Minor 7th' },
    { iv: '0,4,7,10',    name: '7',        tag: 'Dominant 7th' },
    { iv: '0,4,7,9',     name: '6',        tag: 'Major 6th' },
    { iv: '0,3,7,9',     name: 'm6',       tag: 'Minor 6th' },
    { iv: '0,3,6,10',    name: 'm7♭5',     tag: 'Half-Dim 7th' },
    { iv: '0,3,6,9',     name: 'dim7',     tag: 'Diminished 7th' },
    { iv: '0,3,7,11',    name: 'm(maj7)',  tag: 'Minor-Major 7th' },
    { iv: '0,2,4,7',     name: 'add9',     tag: 'Major Add9' },
    { iv: '0,2,3,7',     name: 'm(add9)',  tag: 'Minor Add9' },
    { iv: '0,5,7,10',    name: '7sus4',    tag: 'Dom 7 Sus4' },
    { iv: '0,2,4,7,11',  name: 'maj9',     tag: 'Major 9th' },
    { iv: '0,2,4,7,10',  name: '9',        tag: 'Dominant 9th' },
    { iv: '0,2,3,7,10',  name: 'm9',       tag: 'Minor 9th' },
    { iv: '0,2,4,7,9',   name: '6/9',      tag: 'Major 6/9' },
    { iv: '0,2,7,9',     name: '6/9(no3)', tag: 'Quintal Stack' }
  ];

  const SHELL_PATTERNS = [
    { iv: '0,4,11',      name: 'maj7 (shell)',    tag: 'Maj7 Shell (1–3–7)' },
    { iv: '0,4,10',      name: '7 (shell)',       tag: 'Dom7 Shell (1–3–♭7)' },
    { iv: '0,3,10',      name: 'm7 (shell)',      tag: 'Min7 Shell (1–♭3–♭7)' },
    { iv: '0,3,11',      name: 'm(maj7) (shell)', tag: 'm(maj7) Shell (1–♭3–7)' },
    { iv: '0,5,10',      name: '7sus4 (shell)',   tag: '7sus4 Shell (no5)' },
    { iv: '0,2,4,11',    name: 'maj9 (shell)',    tag: 'Maj9 Shell (no5)' },
    { iv: '0,2,4,10',    name: '9 (shell)',       tag: 'Dom9 Shell (no5)' },
    { iv: '0,2,3,10',    name: 'm9 (shell)',      tag: 'Min9 Shell (no5)' },
    { iv: '0,2,4',       name: 'add9 (shell)',    tag: 'Add9 Shell (no5)' },
    { iv: '0,2,3',       name: 'm(add9) (shell)', tag: 'm(add9) Shell (no5)' }
  ];

  function inferCustomFamily(ivsStr) {
    const nums = ivsStr.split(',').map(Number);
    if (nums.includes(3)) return 'min';
    if (nums.includes(10)) return 'dom';
    return 'maj';
  }

  function detectCustomChord(pcsList) {
    const uniq = [...new Set(pcsList.map(mod12))];
    if (uniq.length === 0) return { title: 'Empty', tag: 'Free Build', alias: 'Click any lattice nodes to build a chord', rootPc: null, family: null };
    if (uniq.length === 1) return { title: pcName(uniq[0]), tag: 'Single Pitch', alias: 'Click more nodes to form intervals or chords', rootPc: null, family: null };

    // 1. Check full chord patterns first (prioritizing the lowest/first-clicked note as root)
    for (const root of uniq) {
      const ivs = uniq.map(p => mod12(p - root)).sort((a, b) => a - b).join(',');
      const match = CUSTOM_PATTERNS.find(p => p.iv === ivs);
      if (match) {
        let alias = `${uniq.length}-note custom voicing`;
        if (match.iv === '0,3,7' && root !== uniq[0]) {
          const bassIvs = uniq.map(p => mod12(p - uniq[0])).sort((a, b) => a - b).join(',');
          if (bassIvs === '0,4,9') alias = `Also ${pcName(uniq[0])}6 (shell · 1–3–6)`;
        }
        return { title: pcName(root) + match.name, tag: match.tag, alias, rootPc: root, family: inferCustomFamily(match.iv) };
      }
    }

    // 2. Check shell voicings (no 5th), prioritizing lowest/first-clicked note as root
    for (const root of uniq) {
      const ivs = uniq.map(p => mod12(p - root)).sort((a, b) => a - b).join(',');
      const shell = SHELL_PATTERNS.find(p => p.iv === ivs);
      if (shell) return { title: pcName(root) + shell.name, tag: shell.tag, alias: `Guide-tone shell voicing (5th omitted)`, rootPc: root, family: inferCustomFamily(shell.iv) };
    }

    return { title: `${uniq.map(p => pcName(p)).join('–')}`, tag: `${uniq.length}-Note Cluster`, alias: 'Custom polychord / pitch-class set', rootPc: null, family: null };
  }

  // ==================== NEO-RIEMANNIAN TRANSFORMATIONS ====================
  function isMinorFamily(quality) {
    return ['min', 'min7', 'min6', 'm7b5', 'mmaj7', 'madd9', 'min9'].includes(quality);
  }

  function flipQualityFamily(quality) {
    const map = {
      maj: 'min', min: 'maj', maj7: 'min7', min7: 'maj7', maj6: 'min6', min6: 'maj6',
      dom7: 'm7b5', m7b5: 'dom7', mmaj7: 'maj7', dim7: 'dim7', aug: 'aug', quintal: 'quintal',
      sus2: 'sus4', sus4: 'sus2', '7sus4': 'dom9', add9: 'madd9', madd9: 'add9',
      maj9: 'min9', min9: 'maj9', dom9: 'min9'
    };
    return map[quality] || (isMinorFamily(quality) ? 'maj' : 'min');
  }

  function applyTransform(rootPc, quality, op) {
    const r = mod12(rootPc);
    const isMaj = !isMinorFamily(quality);
    const nextQual = flipQualityFamily(quality);
    switch (op) {
      case 'P': return { root: r, quality: nextQual };
      case 'L': return { root: mod12(r + (isMaj ? 4 : 8)), quality: nextQual };
      case 'R': return { root: mod12(r + (isMaj ? 9 : 3)), quality: nextQual };
      case 'S': return { root: mod12(r + (isMaj ? 1 : 11)), quality: nextQual };
      case 'H': return { root: mod12(r + (isMaj ? 8 : 4)), quality: nextQual };
      case 'N': return { root: mod12(r + (isMaj ? 5 : 7)), quality: nextQual };
      default:  return { root: r, quality };
    }
  }

  function transformChordLattice(chord, op) {
    const { q, r, quality } = chord;
    const isMaj = !isMinorFamily(quality);
    const nextQual = flipQualityFamily(quality);
    if (isMaj) {
      switch (op) {
        case 'P': return { q, r, quality: nextQual };
        case 'L': return { q, r: r + 1, quality: nextQual };
        case 'R': return { q: q - 1, r: r + 1, quality: nextQual };
        case 'S': return { q: q - 1, r: r + 2, quality: nextQual };
        case 'H': return { q, r: r + 2, quality: nextQual };
        case 'N': return { q: q - 1, r, quality: nextQual };
      }
    } else {
      switch (op) {
        case 'P': return { q, r, quality: nextQual };
        case 'L': return { q, r: r - 1, quality: nextQual };
        case 'R': return { q: q + 1, r: r - 1, quality: nextQual };
        case 'S': return { q: q + 1, r: r - 2, quality: nextQual };
        case 'H': return { q, r: r - 2, quality: nextQual };
        case 'N': return { q: q + 1, r, quality: nextQual };
      }
    }
    return chord;
  }

  function isStandardTriad(q) {
    return q === 'maj' || q === 'min';
  }

  function detectRelation(prev, next) {
    if (!prev || !next) return '';
    if (prev.isCustom || next.isCustom) return '→';
    if (prev.root === next.root && prev.quality === next.quality) return '=';
    const bothTriads = isStandardTriad(prev.quality) && isStandardTriad(next.quality);
    const ops = ['P','L','R','S','H','N'];
    for (const op of ops) {
      const res = applyTransform(prev.root, prev.quality, op);
      if (res.root === next.root && res.quality === next.quality) {
        return bothTriads ? op : (op + '*');
      }
    }
    if (prev.root === next.root) return 'Q';
    if (mod12(prev.root - next.root) === 7) return 'V→I';
    if (mod12(next.root - prev.root) === 7) return 'I→V';
    const pairs = ['LP','PL','RP','PR','LR','RL'];
    for (const pair of pairs) {
      const mid = applyTransform(prev.root, prev.quality, pair[0]);
      const res = applyTransform(mid.root, mid.quality, pair[1]);
      if (res.root === next.root && res.quality === next.quality) {
        return bothTriads ? pair : (pair + '*');
      }
    }
    return '→';
  }

  function findNearestChord(rootPc, quality, refQ, refR) {
    let best = null;
    let bestDist = Infinity;
    for (let dq = -5; dq <= 5; dq++) {
      for (let dr = -5; dr <= 5; dr++) {
        const q = refQ + dq;
        const r = refR + dr;
        if (nodePc(q, r) === mod12(rootPc)) {
          const dx = (q - refQ) + 0.5 * (r - refR);
          const dy = SQRT3_2 * (r - refR);
          const d = dx * dx + dy * dy;
          if (d < bestDist) { bestDist = d; best = { q, r, quality }; }
        }
      }
    }
    return best || { q: 0, r: 0, quality };
  }

// baseline tonnetz 4453-4453
  const SECTION_NAMES = { A: 'Verse A', B: 'Chorus B', C: 'Bridge C' };

// baseline tonnetz 7162-7176
  function cloneGuitarFingering(gf) {
    if (!gf) return null;
    return {
      ...gf,
      frets: gf.frets ? [...gf.frets] : null,
      fingers: gf.fingers ? [...gf.fingers] : null,
      soundingMidiNotes: gf.soundingMidiNotes ? [...gf.soundingMidiNotes] : null,
      soundingPitchClasses: gf.soundingPitchClasses ? [...gf.soundingPitchClasses] : null,
      openStrings: gf.openStrings ? [...gf.openStrings] : null,
      mutedStrings: gf.mutedStrings ? [...gf.mutedStrings] : null,
      barrePositions: gf.barrePositions ? gf.barrePositions.map(b => ({ ...b })) : [],
      omittedNotes: gf.omittedNotes ? [...gf.omittedNotes] : [],
      addedDoublings: gf.addedDoublings ? [...gf.addedDoublings] : []
    };
  }

// baseline tonnetz 13868-13868
    const PPQ = 960;

// baseline tonnetz 14077-14135
    function generateTonnetzEmbeddingForChords(rawChords) {
      let refQ = 0, refR = 0;
      return rawChords.map(ch => {
        const midis = [...(ch.midiNotes || [])].sort((a, b) => a - b);
        const pcs = [...new Set(midis.map(mod12))];
        const det = detectCustomChord(pcs);
        const rootPc = ch.rootPc !== undefined && ch.rootPc !== null ? mod12(ch.rootPc) : (det.rootPc ?? (pcs[0] ?? 0));
        const qual = ch.quality && CHORD_DEFS[ch.quality] ? ch.quality : (det.quality && CHORD_DEFS[det.quality] ? det.quality : null);

        if (qual && pcs.length <= 4) {
          const placed = findNearestChord(rootPc, qual, refQ, refR);
          refQ = placed.q; refR = placed.r;
          return {
            q: placed.q, r: placed.r, quality: qual, root: rootPc,
            beats: ch.beats || 2,
            bassPc: (midis.length && mod12(midis[0]) !== rootPc) ? mod12(midis[0]) : null,
            pivotVertexId: 'v0',
            resolvedMidiNotes: midis,
            literalMidi: midis.length ? [...midis] : undefined,
            geometryInferred: true
          };
        }
        // Custom / extended shape: embed each pitch class at nearest lattice node to current centroid
        const nodes = [];
        let cq = refQ, cr = refR;
        pcs.forEach((pc, idx) => {
          let best = { q: cq, r: cr, d: Infinity };
          for (let q = cq - 4; q <= cq + 4; q++) {
            for (let r = cr - 4; r <= cr + 4; r++) {
              if (nodePc(q, r) === pc) {
                const d = axialDistSq({ q: cq, r: cr }, { q, r });
                if (d < best.d) best = { q, r, d };
              }
            }
          }
          nodes.push({ id: `v${idx}`, q: best.q, r: best.r, pc });
          cq = best.q; cr = best.r;
        });
        refQ = nodes[0]?.q ?? refQ; refR = nodes[0]?.r ?? refR;
        return {
          isCustom: true,
          customLabel: ch.symbol || det.title,
          customNodes: nodes,
          customPolygons: null,
          customEdges: null,
          customMidi: midis,
          resolvedMidiNotes: midis,
          literalMidi: midis.length ? [...midis] : undefined,
          pivotVertexId: 'v0',
          rootVertexId: 'v0',
          q: refQ, r: refR,
          quality: 'custom',
          root: rootPc,
          beats: ch.beats || 2,
          bassPc: (midis.length && mod12(midis[0]) !== rootPc) ? mod12(midis[0]) : null,
          geometryInferred: true
        };
      });
    }

// baseline tonnetz 14138-14140
    function deepClone(obj) {
      return obj === undefined ? undefined : JSON.parse(JSON.stringify(obj));
    }

// baseline tonnetz 15283-15339
    function validateImportedNoteEvent(ne, idx) {
      if (!ne || typeof ne !== 'object') throw new Error(`Invalid noteEvent at index ${idx}.`);
      const midi = Number(ne.midi);
      const vel = ne.velocity !== undefined ? Number(ne.velocity) : 88;
      const start = Number(ne.startTick);
      const dur = Number(ne.durationTicks);
      if (!Number.isFinite(midi) || midi < 0 || midi > 127) throw new Error(`Invalid MIDI note number (${ne.midi}) at noteEvent[${idx}]. Expected 0..127.`);
      if (!Number.isFinite(vel) || vel < 0 || vel > 127) throw new Error(`Invalid velocity (${ne.velocity}) at noteEvent[${idx}]. Expected 1..127.`);
      if (!Number.isFinite(start) || start < 0) throw new Error(`Invalid startTick (${ne.startTick}) at noteEvent[${idx}].`);
      if (!Number.isFinite(dur) || dur <= 0) throw new Error(`Invalid durationTicks (${ne.durationTicks}) at noteEvent[${idx}].`);
    }

    function inferStepsFromNoteEvents(noteEvents, { skipPercussion = true, toleranceTicks = 60, origin = 'inferred' } = {}) {
      const pitched = (noteEvents || []).filter(n => !skipPercussion || (n.channel !== 9 && n.role !== 'percussion'));
      if (pitched.length === 0) return [];
      const sorted = [...pitched].sort((a, b) => a.startTick - b.startTick || a.midi - b.midi);
      const regions = [];
      sorted.forEach(n => {
        const last = regions[regions.length - 1];
        if (last && Math.abs(n.startTick - last.startTick) <= toleranceTicks) {
          last.notes.push(n);
          last.endTick = Math.max(last.endTick, n.startTick + n.durationTicks);
        } else {
          regions.push({ startTick: n.startTick, endTick: n.startTick + n.durationTicks, sectionId: n.sectionId || null, notes: [n] });
        }
      });
      const rawChords = regions.map((reg, i) => {
        const nextT = regions[i + 1]?.startTick ?? reg.endTick;
        const durT = Math.max(1, nextT - reg.startTick);
        return {
          midiNotes: [...new Set(reg.notes.map(x => x.midi))].sort((a, b) => a - b),
          beats: Math.max(0.0625, durT / PPQ),
          sectionId: reg.sectionId,
          startTick: reg.startTick,
          durationTicks: durT,
          derivedFromNoteEventIds: reg.notes.map(x => x.id).filter(Boolean)
        };
      });
      const embedded = generateTonnetzEmbeddingForChords(rawChords);
      return embedded.map((step, i) => ({
        ...step,
        role: 'analysis',
        origin,
        derivedFromNoteEventIds: rawChords[i].derivedFromNoteEventIds,
        generatePlayback: false,
        generateMidi: false,
        startTick: rawChords[i].startTick,
        durationTicks: rawChords[i].durationTicks,
        sectionId: rawChords[i].sectionId || undefined,
        geometryInferred: true
      }));
    }

    function parseJsonExchange(jsonText) {
      let data;
      try { data = JSON.parse(jsonText); } catch (e) { throw new Error('Invalid JSON syntax: ' + e.message); }
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('JSON root must be an object.');

// baseline tonnetz 15377-15601
      // 2. Universal MusicStudioExchange v1.0.0
      if (data.format === 'MusicStudioExchange') {
        if (!/^1\./.test(String(data.schemaVersion || ''))) {
          throw new Error(`Unsupported MusicStudioExchange schemaVersion "${data.schemaVersion}". Expected 1.x.x.`);
        }
        const srcPpq = Math.max(24, parseInt(data.metadata?.ticksPerQuarter || PPQ, 10));
        const scaleTick = t => Math.round((Number(t || 0) * PPQ) / srcPpq);
        const tonnetzExt = data.extensions?.tonnetz || null;
        const tabExt = data.extensions?.tablature || null;
        const extMap = new Map((tonnetzExt?.steps || []).map(s => [s.chordId, s]));
        const gfMap = new Map((tabExt?.arrangements || []).map(a => [a.chordId, a]));

        // Preserve all unknown/foreign extensions verbatim
        const foreignExt = {};
        if (data.extensions && typeof data.extensions === 'object') {
          Object.keys(data.extensions).forEach(k => {
            if (k !== 'tonnetz' && k !== 'tablature') foreignExt[k] = deepClone(data.extensions[k]);
          });
        }

        // Validate and scale all noteEvents (preserving ALL tracks including melody, bass, percussion, note-only projects)
        const rawNotes = Array.isArray(data.noteEvents) ? data.noteEvents : [];
        const noteEvents = rawNotes.map((ne, idx) => {
          validateImportedNoteEvent(ne, idx);
          return {
            ...deepClone(ne),
            id: ne.id || `ne_imp_${idx + 1}`,
            trackId: ne.trackId || (ne.channel === 9 ? 'trk_percussion' : 'trk_notes'),
            startTick: scaleTick(ne.startTick),
            durationTicks: Math.max(1, scaleTick(ne.durationTicks)),
            midi: Math.round(ne.midi),
            velocity: Math.max(1, Math.min(127, Math.round(ne.velocity ?? 88))),
            channel: ne.channel !== undefined ? ne.channel : 0
          };
        });

        const tracks = Array.isArray(data.tracks) && data.tracks.length
          ? deepClone(data.tracks)
          : [{ id: 'trk_harmony', name: 'Harmony', instrument: state.instrument, channel: 0, role: 'harmony' }];

        // Map declared sections -> A, B, C, plus extraSections for >3 sections (never silently discard!)
        const declaredSections = Array.isArray(data.sections) ? data.sections : [];
        const secIdToSlot = new Map();
        const sectionsOut = { A: [], B: [], C: [] };
        const extraSections = [];
        const sectionMeta = {
          A: { id: 'sec_A', key: 'A', name: SECTION_NAMES.A },
          B: { id: 'sec_B', key: 'B', name: SECTION_NAMES.B },
          C: { id: 'sec_C', key: 'C', name: SECTION_NAMES.C }
        };
        const usedSlots = new Set();
        const slotOrder = ['A', 'B', 'C'];

        declaredSections.forEach((sec, si) => {
          const secId = sec.id || `sec_${si}`;
          let slot = null;
          if (sec.key && ['A', 'B', 'C'].includes(sec.key) && !usedSlots.has(sec.key)) slot = sec.key;
          else if (secId === 'sec_A' && !usedSlots.has('A')) slot = 'A';
          else if (secId === 'sec_B' && !usedSlots.has('B')) slot = 'B';
          else if (secId === 'sec_C' && !usedSlots.has('C')) slot = 'C';
          else {
            slot = slotOrder.find(k => !usedSlots.has(k)) || null;
          }
          if (slot) {
            usedSlots.add(slot);
            secIdToSlot.set(secId, slot);
            if (sec.key) secIdToSlot.set(sec.key, slot);
            sectionMeta[slot] = {
              id: secId,
              key: slot,
              name: sec.name || SECTION_NAMES[slot],
              startTick: scaleTick(sec.startTick),
              durationTicks: scaleTick(sec.durationTicks),
              customMeta: sec.metadata ? deepClone(sec.metadata) : undefined
            };
          } else {
            const extraEntry = {
              id: secId,
              key: sec.key || secId,
              name: sec.name || secId,
              startTick: scaleTick(sec.startTick),
              durationTicks: scaleTick(sec.durationTicks),
              steps: []
            };
            extraSections.push(extraEntry);
            secIdToSlot.set(secId, `extra:${extraSections.length - 1}`);
          }
        });

        // Resolve section slot for a chord using sectionId, tonnetz extension sectionKey, or startTick range
        const resolveChordSlot = (ch, te) => {
          if (ch.sectionId && secIdToSlot.has(ch.sectionId)) return secIdToSlot.get(ch.sectionId);
          if (te && te.sectionKey && ['A', 'B', 'C'].includes(te.sectionKey)) return te.sectionKey;
          const st = scaleTick(ch.startTick);
          for (const sec of declaredSections) {
            const s0 = scaleTick(sec.startTick);
            const s1 = s0 + scaleTick(sec.durationTicks);
            if (st >= s0 && st < s1 && secIdToSlot.has(sec.id)) return secIdToSlot.get(sec.id);
          }
          return 'A';
        };

        const noteById = new Map(noteEvents.map(n => [n.id, n]));
        const chords = Array.isArray(data.chords) ? data.chords : [];
        const warnings = [];

        if (chords.length > 0) {
          chords.forEach(ch => {
            const durTicks = Math.max(1, scaleTick(ch.durationTicks || srcPpq * 2));
            const beats = Math.max(0.25, durTicks / PPQ);
            const te = extMap.get(ch.id);
            const gfInfo = gfMap.get(ch.id);
            let midis = (ch.resolvedMidiNotes && ch.resolvedMidiNotes.length) ? [...ch.resolvedMidiNotes] : [];
            if (midis.length === 0 && Array.isArray(ch.noteEventIds)) {
              midis = ch.noteEventIds.map(nid => noteById.get(nid)?.midi).filter(m => Number.isFinite(m)).sort((a, b) => a - b);
            }
            let step;
            if (te && typeof te.q === 'number' && typeof te.r === 'number') {
              step = te.isCustom
                ? {
                    id: ch.id,
                    isCustom: true, customLabel: ch.symbol || 'Custom',
                    customNodes: ensureVertexIds(te.vertices || []),
                    customPolygons: te.polygons || null, customEdges: te.edges || null,
                    customMidi: midis, resolvedMidiNotes: midis,
                    ...(te.literalMidi ? { literalMidi: [...te.literalMidi] } : {}),
                    pivotVertexId: te.pivotVertexId || 'v0', rootVertexId: te.rootVertexId || 'v0',
                    q: te.q, r: te.r, quality: 'custom', root: ch.rootPitchClass ?? 0,
                    beats, bassPc: (ch.bassPitchClass !== undefined && ch.bassPitchClass !== ch.rootPitchClass) ? ch.bassPitchClass : null,
                    noteEventIds: Array.isArray(ch.noteEventIds) ? [...ch.noteEventIds] : undefined
                  }
                : {
                    id: ch.id,
                    q: te.q, r: te.r, quality: ch.quality || 'maj', root: ch.rootPitchClass ?? nodePc(te.q, te.r),
                    beats, bassPc: (ch.bassPitchClass !== undefined && ch.bassPitchClass !== ch.rootPitchClass) ? ch.bassPitchClass : null,
                    pivotVertexId: te.pivotVertexId || 'v0',
                    resolvedMidiNotes: midis,
                    ...(te.literalMidi ? { literalMidi: [...te.literalMidi] } : {}),
                    noteEventIds: Array.isArray(ch.noteEventIds) ? [...ch.noteEventIds] : undefined
                  };
            } else {
              step = generateTonnetzEmbeddingForChords([{ midiNotes: midis, rootPc: ch.rootPitchClass, quality: ch.quality, symbol: ch.symbol, beats }])[0];
              if (ch.id) step.id = ch.id;
              if (Array.isArray(ch.noteEventIds)) step.noteEventIds = [...ch.noteEventIds];
            }
            if (ch.role !== undefined) step.role = ch.role;
            if (ch.origin !== undefined) step.origin = ch.origin;
            if (Array.isArray(ch.derivedFromNoteEventIds)) step.derivedFromNoteEventIds = [...ch.derivedFromNoteEventIds];
            if (ch.generatePlayback !== undefined) step.generatePlayback = Boolean(ch.generatePlayback);
            if (ch.generateMidi !== undefined) step.generateMidi = Boolean(ch.generateMidi);
            if (ch.startTick !== undefined) step.startTick = scaleTick(ch.startTick);
            if (ch.durationTicks !== undefined) step.durationTicks = Math.max(1, scaleTick(ch.durationTicks));
            if (ch.trackId !== undefined) step.trackId = ch.trackId;
            if (ch.sectionId !== undefined) step.sectionId = ch.sectionId;
            if (ch.analysisLabel !== undefined) step.analysisLabel = ch.analysisLabel;
            if (gfInfo && gfInfo.fingering) {
              step.guitarFingering = cloneGuitarFingering(gfInfo.fingering);
              step.guitarFingeringLocked = Boolean(gfInfo.locked);
            }
            const slot = resolveChordSlot(ch, te);
            if (slot && slot.startsWith('extra:')) {
              const eIdx = parseInt(slot.slice(6), 10);
              if (extraSections[eIdx]) extraSections[eIdx].steps.push(step);
            } else {
              sectionsOut[slot || 'A'].push(step);
            }
          });
        } else if (noteEvents.length > 0) {
          // Note-only JSON project: preserve all noteEvents verbatim AND infer non-destructive ANALYTICAL steps!
          const inferred = inferStepsFromNoteEvents(noteEvents, { skipPercussion: true, origin: 'json_import' });
          sectionsOut.A = inferred;
          warnings.push(`Note-only project: preserved all ${noteEvents.length} note events verbatim${inferred.length ? ` and inferred ${inferred.length} analytical harmonic region(s) (non-sounding)` : ' (percussion/unpitched only)'}.`);
        }

        if (Object.keys(foreignExt).length) {
          warnings.push(`Preserved ${Object.keys(foreignExt).length} external extension namespace(s): ${Object.keys(foreignExt).join(', ')}`);
        }
        if (extraSections.length) {
          warnings.push(`Preserved ${extraSections.length} additional section(s) beyond A/B/C in projectModel.extraSections.`);
        }

        const totalChords = sectionsOut.A.length + sectionsOut.B.length + sectionsOut.C.length + extraSections.reduce((s, e) => s + e.steps.length, 0);
        const activeSec = (tonnetzExt?.activeSection && ['A', 'B', 'C'].includes(tonnetzExt.activeSection)) ? tonnetzExt.activeSection : 'A';
        const tempoMap = (Array.isArray(data.tempoMap) && data.tempoMap.length)
          ? data.tempoMap.map(t => ({ tick: scaleTick(t.tick), bpm: Number(t.bpm) }))
          : [{ tick: 0, bpm: 84 }];
        const timeSignatureMap = (Array.isArray(data.timeSignatureMap) && data.timeSignatureMap.length)
          ? data.timeSignatureMap.map(ts => ({ tick: scaleTick(ts.tick), numerator: ts.numerator, denominator: ts.denominator }))
          : [{ tick: 0, numerator: 4, denominator: 4 }];
        const keySignatureMap = Array.isArray(data.keySignatureMap) ? deepClone(data.keySignatureMap) : [];

        return {
          kind: 'mse',
          title: data.metadata?.title || 'Imported MSE Project',
          composer: data.metadata?.composer || '',
          bpm: tempoMap[0]?.bpm || 84,
          timeSignature: `${timeSignatureMap[0].numerator}/${timeSignatureMap[0].denominator}`,
          sections: sectionsOut,
          extraSections,
          sectionMeta,
          activeSection: activeSec,
          selectedStepIdx: Number.isInteger(tonnetzExt?.selectedStepIdx) ? tonnetzExt.selectedStepIdx : 0,
          tracks,
          noteEvents,
          tempoMap,
          timeSignatureMap,
          keySignatureMap,
          automation: deepClone(data.automation || []),
          markers: deepClone(data.markers || []),
          transformationHistory: deepClone(tonnetzExt?.transformationHistory || []),
          settings: {
            ...(tabExt?.guitarSettings ? { guitarSettings: deepClone(tabExt.guitarSettings) } : {}),
            ...(tabExt?.tabSettings ? { tabSettings: deepClone(tabExt.tabSettings) } : {}),
            ...(tonnetzExt?.spelling ? { spelling: tonnetzExt.spelling } : {})
          },
          preservedExtensions: foreignExt,
          transformationHistory: deepClone(tonnetzExt?.transformationHistory || []),
          explicitEndTick: Number.isFinite(Number(data.metadata?.explicitEndTick)) ? scaleTick(data.metadata.explicitEndTick) : null,
          originalPerformance: tonnetzExt?.originalPerformance
            ? deepClone(tonnetzExt.originalPerformance)
            : (noteEvents.length ? { sourceFormat: 'json', importedAt: new Date().toISOString(), tracks: deepClone(tracks), noteEvents: deepClone(noteEvents) } : null),
          warnings,
          summary: `MusicStudioExchange v${data.schemaVersion} · Sections A:${sectionsOut.A.length} B:${sectionsOut.B.length} C:${sectionsOut.C.length}${extraSections.length ? ` (+${extraSections.length} extra)` : ''} · ${tracks.length} track(s) · ${noteEvents.length} note events · BPM ${tempoMap[0]?.bpm || 84}`
        };
      }
      throw new Error("Only MusicStudioExchange is supported.");
    }
    const state = Object.freeze({ spelling: 'auto', keyOverlay: 'none', instrument: 'salamander' });
    return { parse: parseJsonExchange, ppq: PPQ, label: chordLabel };
})();

// Shared per-chord rhythm patterns: model, presets and renderer. Any meter with a quarter-note beat, PPQ 960, every emitted tick is even.
(() => {
  const H = (globalThis.Harmonia ||= {});
  const PPQ = 960;
  const VELOCITY = {soft: 60, normal: 90, accent: 115};
  const ACTIONS = ['D','U','B','H','1','2','3','4','T','N','X','-','.'];
  const SPREAD = 16, MIN_DUR = 120, MUTE_VEL = 40, MUTE_DUR = 120;
  const velOf = a => a === 2 ? VELOCITY.accent : a === 0 ? VELOCITY.soft : VELOCITY.normal;

  function stepsPerBeat(subdiv) { return subdiv === '16' ? 4 : subdiv === '3' ? 3 : subdiv === '4' ? 1 : 2; }
  function beatsPerBar(meter) { return meter ? meter[0] * 4 / meter[1] : 4; }
  function stepCount(p) { return Math.round(p.bars * beatsPerBar(p.meter) * stepsPerBeat(p.subdiv)); }
  const clone = p => ({...p, meter: [...p.meter], steps: [...p.steps], accents: [...p.accents]});

  function resize(pattern, {subdiv, bars} = {}) {
    let p = clone(pattern);
    if (subdiv && subdiv !== p.subdiv) {
      const from = stepsPerBeat(p.subdiv), to = stepsPerBeat(subdiv);
      const n = Math.round(p.bars * beatsPerBar(p.meter) * to), steps = [], accents = [];
      for (let j = 0; j < n; j++) {
        const pos = j * from / to;
        if (Number.isInteger(pos) && pos < p.steps.length) { steps.push(p.steps[pos]); accents.push(p.accents[pos]); }
        else { steps.push('-'); accents.push(1); }
      }
      p = {...p, subdiv, steps, accents};
    }
    if (bars && bars !== p.bars) {
      const n = Math.round(bars * beatsPerBar(p.meter) * stepsPerBeat(p.subdiv)), old = p.steps.length;
      const steps = [], accents = [];
      for (let j = 0; j < n; j++) { steps.push(p.steps[j % old]); accents.push(p.accents[j % old]); }
      p = {...p, bars, steps, accents};
    }
    if (p.steps.length !== pattern.steps.length || p.subdiv !== pattern.subdiv || p.bars !== pattern.bars) p.presetId = null;
    return p;
  }

  // Change the bar length in whole beats: keep the first `keep` beats of every bar, then pad with holds.
  function rebar(pattern, meter) {
    const spb = stepsPerBeat(pattern.subdiv), from = beatsPerBar(pattern.meter) * spb, to = beatsPerBar(meter) * spb;
    const steps = [], accents = [];
    for (let b = 0; b * from < pattern.steps.length; b++) for (let j = 0; j < to; j++) {
      const i = b * from + j;
      steps.push(j < from ? pattern.steps[i] : '-'); accents.push(j < from ? pattern.accents[i] : 1);
    }
    return {...clone(pattern), meter: [...meter], steps, accents};
  }
  // 4/4 to 3/4: beat 4 of each bar is dropped; the preset is kept and marked as cut.
  function cut(pattern) { return {...rebar(pattern, [3, 4]), cut: true}; }
  // 3/4 to 4/4: the last stroke rings through an added beat 4; the result is Custom.
  function extend(pattern) {
    const {cut: _, ...p} = rebar(pattern, [4, 4]);
    return {...p, presetId: null, name: 'Custom'};
  }

  function renderChord({startTick, durationTicks, midi}, pattern, swing) {
    const notes = [...new Set(midi)].sort((a, b) => a - b);
    const out = [];
    const n = pattern.steps.length;
    if (!notes.length || !n) return out;
    const end = startTick + durationTicks;
    const stepTicks = PPQ / stepsPerBeat(pattern.subdiv);
    const delay = 2 * Math.round((swing || 0) * 0.792);
    // Onset of step k, swung when it sits exactly on the off-beat eighth.
    const onset = k => {
      const base = startTick + k * stepTicks;
      return (base % PPQ === 480) ? base + delay : base;
    };
    const total = Math.ceil(durationTicks / stepTicks);
    let cursor = -1, open = null; // open: {tick, notes:[{midi, offset}], velocity}
    const close = at => {
      if (!open) return;
      const stop = Math.min(at, end);
      open.notes.forEach(({midi: m, offset}) => {
        const s = open.tick + offset, e = stop;
        if (s >= e) return;
        const dur = Math.min(Math.max(e - s, MIN_DUR), end - s);
        out.push({startTick: s, durationTicks: dur, midi: m, velocity: open.velocity});
      });
      open = null;
    };
    for (let k = 0; k < total; k++) {
      const t = onset(k);
      if (t >= end) break;
      const act = pattern.steps[k % n];
      if (act === '-') continue;
      close(t);
      if (act === '.') continue;
      const vel = velOf(pattern.accents[k % n]);
      let list, velocity = vel, spread = false;
      if (act === 'D') { list = notes; spread = true; }
      else if (act === 'U') { list = [...notes].reverse(); spread = true; velocity = vel - 8; }
      else if (act === 'H') list = notes.length <= 2 ? [notes[notes.length - 1]] : notes.slice(Math.max(1, notes.length - 3));
      else if (act === 'X') {
        notes.slice(0, 3).forEach(m => {
          const d = Math.min(MUTE_DUR, end - t);
          if (d > 0) out.push({startTick: t, durationTicks: d, midi: m, velocity: MUTE_VEL});
        });
        continue;
      } else {
        let idx;
        if (act === 'B') idx = 0;
        else if (act === 'T') idx = notes.length - 1;
        else if (act === 'N') idx = (cursor + 1) % notes.length;
        else idx = Math.min(Number(act) - 1, notes.length - 1);
        cursor = idx;
        list = [notes[idx]];
      }
      open = {tick: t, velocity, notes: list.map((m, i) => ({midi: m, offset: spread ? i * SPREAD : 0}))};
    }
    close(end);
    return out.sort((a, b) => a.startTick - b.startTick || a.midi - b.midi);
  }

  const mapCof = s => /^A[1-4]$/.test(s) ? s[1] : s;
  function fromCof({rhythm, bars, subdiv, rhythmPresetId}, meter = [4, 4]) {
    const found = PRESETS.find(p => p.id === rhythmPresetId);
    const steps = rhythm.map(mapCof);
    return {v: 1, meter: [...meter], subdiv: String(subdiv), bars, steps, accents: steps.map(() => 1),
      presetId: found ? found.id : null, name: found ? found.name : 'Custom'};
  }

  // Presets: the raw data comes from pattern-presets.js (inlined before this file in the editor runtime).
  const raw = H.patternPresets || {cof: [], classics: [], waltz: []};
  const PRESETS = [];
  raw.cof.forEach(([id, group, name, steps]) => {
    const s = steps.split(' ');
    PRESETS.push({id, group, name, pattern: {v: 1, meter: [4, 4], subdiv: '8', bars: 1, steps: s, accents: s.map(() => 1), presetId: id, name}});
  });
  raw.classics.forEach(c => {
    const n = Math.round(c.bars * 4 * stepsPerBeat(c.subdiv));
    const steps = [], accents = [];
    for (let i = 0; i < n; i++) { steps.push(c.steps[i] || '-'); accents.push(c.accents[i] ?? 1); }
    PRESETS.push({id: c.id, group: 'Harmonia classics', name: c.name,
      pattern: {v: 1, meter: [4, 4], subdiv: c.subdiv, bars: c.bars, steps, accents, presetId: c.id, name: c.name}});
  });
  (raw.waltz || []).forEach(([id, name, subdiv, steps, accents]) => {
    PRESETS.push({id, group: 'Waltz & 3/4', name, pattern: {v: 1, meter: [3, 4], subdiv, bars: 1,
      steps: steps.split(' '), accents: accents.split(' ').map(Number), presetId: id, name}});
  });
  const presetsFor = meter => PRESETS.filter(p => p.pattern.meter[0] === meter[0] && p.pattern.meter[1] === meter[1]);
  function preset(id) {
    const f = PRESETS.find(p => p.id === id);
    return f ? clone(f.pattern) : null;
  }

  H.patterns = {PPQ, VELOCITY, ACTIONS, stepsPerBeat, beatsPerBar, stepCount, resize, cut, extend, renderChord, fromCof, PRESETS, presetsFor, preset};
})();

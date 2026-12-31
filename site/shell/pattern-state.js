/* Per-chord pattern state: locks, clipboard, apply-all, custom preset library, save/restore. */
(function () {
  const H = (globalThis.Harmonia ||= {});
  const clone = o => JSON.parse(JSON.stringify(o));
  const STYLE_PRESET = {block: 'ballad-pad', arpUp: 'h-arp-up', arpDown: 'h-arp-down', arp: 'h-arp-up', ballad: 'h-ballad', waltz: 'h-waltz', syncopated: 'h-syncopated', drive8: 'h-drive8'};

  function create(opts) {
    const onChange = (opts && opts.onChange) || function () {};
    const P = () => H.patterns;
    const entries = new Map();
    let lib = [], swing = 0, clip = null, seq = 0, current = new Set();
    const clampSwing = v => Math.max(0, Math.min(100, Number(v) || 0));
    const changed = () => onChange();
    const fresh = (chord, prev) => {
      if (chord.asPlayed) return {pattern: P().preset('ballad-pad'), locked: true, asPlayed: true};
      const id = chord.style && STYLE_PRESET[chord.style];
      const pattern = id ? P().preset(id) : prev ? clone(prev.pattern) : P().preset('ballad-pad');
      return {pattern, locked: false, asPlayed: false};
    };

    const store = {
      reconcile(chords) {
        let prev = null;
        current = new Set(chords.map(c => c.id));
        chords.forEach(c => {
          if (!entries.has(c.id)) entries.set(c.id, fresh(c, prev));
          prev = entries.get(c.id);
        });
        changed();
      },
      entry: id => entries.get(id),
      setPattern(id, pattern, o) {
        const e = entries.get(id);
        if (!e) return;
        e.pattern = clone(pattern);
        e.locked = !!(o && o.lock);
        e.asPlayed = false;
        changed();
      },
      toggleLock(id) {
        const e = entries.get(id);
        if (!e) return;
        e.locked = !e.locked;
        changed();
      },
      copy(id) { const e = entries.get(id); if (e) clip = clone(e.pattern); },
      paste(id) {
        const e = entries.get(id);
        if (!e || !clip) return;
        e.pattern = clone(clip);
        e.asPlayed = false;
        changed();
      },
      applyAll(id) {
        const src = entries.get(id);
        let applied = 0, kept = 0;
        if (!src) return {applied, kept};
        current.forEach(k => {
          const e = entries.get(k);
          if (!e || k === id) return;
          if (e.locked || e.asPlayed) { kept++; return; }
          e.pattern = clone(src.pattern);
          applied++;
        });
        changed();
        return {applied, kept};
      },
      get swing() { return swing; },
      set swing(v) { swing = clampSwing(v); changed(); },
      library: () => lib.map(clone),
      savePreset(name, pattern) {
        const id = 'u-' + Date.now().toString(36) + (seq++).toString(36);
        const p = clone(pattern);
        p.presetId = id; p.name = name;
        lib.push({id, name, pattern: p});
        changed();
        return id;
      },
      renamePreset(id, name) {
        const f = lib.find(p => p.id === id);
        if (!f) return;
        f.name = name; f.pattern.name = name;
        changed();
      },
      deletePreset(id) { lib = lib.filter(p => p.id !== id); changed(); },
      byChord() {
        const out = {};
        current.forEach(id => { const e = entries.get(id); if (e && !e.asPlayed) out[id] = e.pattern; });
        return out;
      },
      toMse(chords) {
        return {v: 1, swing, library: clone(lib), chords: chords.map(c => {
          const e = entries.get(c.id) || fresh(c, null);
          return {startTick: c.startTick, pattern: clone(e.pattern), locked: e.locked, asPlayed: e.asPlayed};
        })};
      },
      fromMse(ext, chords) {
        if (ext && ext.v === 1) {
          swing = clampSwing(ext.swing);
          lib = Array.isArray(ext.library) ? clone(ext.library) : [];
        }
        entries.clear();
        current = new Set(chords.map(c => c.id));
        const pool = ext && Array.isArray(ext.chords) ? ext.chords.slice() : [];
        let prev = null;
        chords.forEach(c => {
          let best = -1;
          pool.forEach((x, i) => {
            if (best < 0 || Math.abs(x.startTick - c.startTick) < Math.abs(pool[best].startTick - c.startTick)) best = i;
          });
          const x = best >= 0 ? pool.splice(best, 1)[0] : null;
          entries.set(c.id, x
            ? {pattern: clone(x.pattern), locked: !!(c.asPlayed || x.locked), asPlayed: !!c.asPlayed}
            : fresh(c, prev));
          prev = entries.get(c.id);
        });
        changed();
      },
    };
    return store;
  }

  H.patternState = {STYLE_PRESET, create};
})();

/* Per-chord pattern state: locks, clipboard, apply-all, custom preset library, piece meter, save/restore. */
(function () {
  const H = (globalThis.Harmonia ||= {});
  const clone = o => JSON.parse(JSON.stringify(o));
  const STYLE_PRESET = {block: 'ballad-pad', arpUp: 'h-arp-up', arpDown: 'h-arp-down', arp: 'h-arp-up', ballad: 'h-ballad', waltz: 'h-waltz', syncopated: 'h-syncopated', drive8: 'h-drive8'};

  function create(opts) {
    const onChange = (opts && opts.onChange) || function () {};
    const P = () => H.patterns;
    const entries = new Map();
    let lib = [], swing = 0, clip = null, seq = 0, current = new Set(), meter = [4, 4];
    const clampSwing = v => Math.max(0, Math.min(100, Number(v) || 0));
    const changed = () => onChange();
    // A pattern written for another meter is cut to 3/4 or extended to 4/4.
    const conform = (p, m) => H.meter.same(p.meter, m) ? clone(p) : H.meter.same(m, [4, 4]) ? P().extend(p) : P().cut(p);
    const fresh = (chord, prev) => {
      if (chord.asPlayed) return {pattern: conform(P().preset('ballad-pad'), meter), locked: true, asPlayed: true};
      const id = chord.style && STYLE_PRESET[chord.style];
      const pattern = prev ? clone(prev.pattern) : id ? P().preset(id) : P().preset('ballad-pad');
      return {pattern: conform(pattern, meter), locked: false, asPlayed: false};
    };

    const store = {
      reconcile(chords) {
        let prev = null;
        current = new Set(chords.map(c => c.id));
        chords.forEach(c => {
          const e = entries.get(c.id);
          if (!e) entries.set(c.id, fresh(c, prev));
          // A chord an editor now plays as written is locked; one it sends back brings its pattern.
          else if (c.asPlayed && !e.asPlayed) Object.assign(e, {asPlayed: true, locked: true});
          else if (!c.asPlayed && c.pattern && e.asPlayed) { Object.assign(e, {pattern: conform(c.pattern, meter), asPlayed: false, locked: false}); delete e.orig; }
          prev = entries.get(c.id);
          // The first length an editor reports after a meter change is the one it set (Circle of Fifths keeps bars, not beats).
          if (prev.orig && prev.setTicks === undefined && c.durationTicks != null) prev.setTicks = c.durationTicks;
          else if (prev.orig && prev.setTicks != null && c.durationTicks != null && c.durationTicks !== prev.setTicks) delete prev.orig;
        });
        changed();
      },
      entry: id => entries.get(id),
      get meter() { return meter.slice(); },
      // Cutting to 3/4 snapshots each chord's 4/4 pattern and length; returning restores the snapshot, or extends an edited chord.
      setMeter(m, chords) {
        const to = [m[0], m[1]];
        if (H.meter.same(meter, to)) return {lengths: null};
        const PPQ = P().PPQ, toFour = H.meter.same(to, [4, 4]);
        const beats = chords.map(c => c.durationTicks / PPQ);
        const conv = H.meter.convertBeats(beats, P().beatsPerBar(meter), P().beatsPerBar(to));
        const lengths = chords.map((c, i) => {
          const e = entries.get(c.id);
          let b = conv[i];
          if (e && toFour && e.orig) { e.pattern = clone(e.orig.pattern); b = e.orig.beats; }
          else if (e && toFour) e.pattern = conform(e.pattern, to);
          else if (e) {
            if (!e.orig) e.orig = {pattern: clone(e.pattern), beats: beats[i]};
            e.pattern = conform(e.orig.pattern, to);
          }
          if (e) e.setTicks = undefined;
          return {id: c.id, beats: b};
        });
        meter = to;
        changed();
        return {lengths};
      },
      // Content that arrives already in a meter: patterns conform, lengths stay, and no 4/4 snapshot survives.
      adoptMeter(m) {
        const to = [m[0], m[1]];
        if (H.meter.same(meter, to)) return;
        meter = to;
        entries.forEach(e => { delete e.orig; e.pattern = conform(e.pattern, to); });
        changed();
      },
      lengthEdited(id) { const e = entries.get(id); if (e) delete e.orig; },
      setPattern(id, pattern, o) {
        const e = entries.get(id);
        if (!e) return;
        const p = clone(pattern);
        delete p.cut;
        e.pattern = conform(p, meter);
        delete e.orig;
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
        e.pattern = conform(clip, meter);
        delete e.orig;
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
          e.pattern = conform(src.pattern, meter);
          delete e.orig;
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
        return {v: 1, swing, meter: meter.slice(), library: clone(lib), chords: chords.map(c => {
          const e = entries.get(c.id) || fresh(c, null);
          const out = {startTick: c.startTick, pattern: clone(e.pattern), locked: e.locked, asPlayed: e.asPlayed};
          if (e.orig) out.orig = clone(e.orig);
          return out;
        })};
      },
      fromMse(ext, chords) {
        if (ext && ext.v === 1) {
          swing = clampSwing(ext.swing);
          lib = Array.isArray(ext.library) ? clone(ext.library) : [];
        }
        meter = ext && Array.isArray(ext.meter) ? [ext.meter[0], ext.meter[1]] : [4, 4];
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
          if (x && x.orig) { prev.orig = clone(x.orig); prev.setTicks = c.durationTicks; }
        });
        changed();
      },
    };
    return store;
  }

  H.patternState = {STYLE_PRESET, create};
})();

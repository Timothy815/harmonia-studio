// Slides an editor's own notes with the shared chords they were written over (960 PPQ throughout).
// Chords are {cid,startTick,durationTicks}; a note belongs to the chord whose span holds its start.
// Nothing is ever removed: a note that no longer fits is kept where it lands and flagged.
(() => {
  const H = (globalThis.Harmonia ||= {});
  const num = v => Number(v) || 0;
  const keyOf = (c, i) => c.cid ?? c.id ?? 'index:' + i;
  function apply(oldChords = [], newChords = [], notes = [], {barTicks = 3840} = {}) {
    const old = (oldChords || []).map((c, i) => ({key: keyOf(c, i), start: num(c.startTick), dur: num(c.durationTicks)}))
      .sort((a, b) => a.start - b.start);
    const next = new Map();
    (newChords || []).forEach((c, i) => { const k = keyOf(c, i); if (!next.has(k)) next.set(k, {start: num(c.startTick), dur: num(c.durationTicks)}); });
    // Where each old chord now lies; a deleted chord collapses to nothing where its neighbours meet.
    const place = old.map((c, i) => {
      const n = next.get(c.key);
      if (n) return {start: n.start, dur: n.dur, kept: true};
      for (let j = i - 1; j >= 0; j--) { const p = next.get(old[j].key); if (p) return {start: p.start + p.dur, dur: 0, kept: false}; }
      for (let j = i + 1; j < old.length; j++) { const p = next.get(old[j].key); if (p) return {start: p.start, dur: 0, kept: false}; }
      return {start: c.start, dur: 0, kept: false};
    });
    const out = [], flags = [];
    const flag = (reason, i, note, startTick) => flags.push({reason, cid: old[i].key, index: out.length, ...(note.id !== undefined ? {id: note.id} : {}), startTick});
    const owner = t => { let o = -1; for (let i = 0; i < old.length && old[i].start <= t; i++) o = i; return o; };
    const drumsOf = new Map();
    (notes || []).forEach((note, index) => {
      const t = num(note.startTick), i = owner(t);
      if (i < 0) { out.push({...note}); return; }
      const c = old[i], p = place[i], offset = t - c.start;
      if (offset >= c.dur) {
        // Between chords or after the last: keep the distance from the owner's end.
        out.push({...note, startTick: p.start + p.dur + (offset - c.dur)});
        return;
      }
      const startTick = p.start + offset;
      if (!p.kept) { flag('chord-deleted', i, note, startTick); out.push({...note, startTick}); return; }
      if (note.drum && p.dur !== c.dur) {
        if (offset >= p.dur) flag('drum-trimmed', i, note, startTick);
        out.push({...note, startTick});
        if (!drumsOf.has(i)) drumsOf.set(i, []);
        drumsOf.get(i).push({note, offset, index});
        return;
      }
      if (!note.drum && offset >= p.dur) flag('past-chord-end', i, note, startTick);
      out.push({...note, startTick});
    });
    // A lengthened chord's drum pattern repeats bar by bar (or chord by chord, under a bar) into the new room.
    for (const [i, list] of drumsOf) {
      const D = old[i].dur, nd = place[i].dur, base = place[i].start;
      if (nd <= D || D <= 0) continue;
      const P = D >= barTicks ? barTicks : D, full = Math.floor(D / P);
      for (let k = Math.floor(D / P); k * P < nd; k++) {
        const s = (k + 1) * P <= D ? k : k % full;
        for (const {note, offset, index} of list) {
          if (offset < s * P || offset >= (s + 1) * P) continue;
          const target = k * P + (offset - s * P);
          if (target < D || target >= nd) continue;
          const {id, ...rest} = note;
          out.push({...rest, startTick: base + target, repeatOf: index});
        }
      }
    }
    return {notes: out, flags};
  }
  H.tabSlide = {apply};
})();

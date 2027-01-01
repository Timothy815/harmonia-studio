// A stable id for each shared chord, extensions.harmonia.cid, that survives edits, reorders and every editor's round trip.
(() => {
  const H = (globalThis.Harmonia ||= {});
  const of = c => { const v = c?.extensions?.harmonia?.cid; return typeof v === 'string' && v ? v : null; };
  const withCid = (c, cid) => ({...c, extensions: {...c.extensions, harmonia: {...c.extensions?.harmonia, cid}}});
  const key = c => (c.rootPitchClass ?? c.quality) === undefined ? 's:' + (c.symbol ?? '') : (c.rootPitchClass ?? '') + ':' + (c.quality ?? '');
  const tick = c => Number(c?.startTick) || 0;
  function uuid() {
    const c = globalThis.crypto;
    if (c?.randomUUID) return c.randomUUID();
    const b = c?.getRandomValues ? c.getRandomValues(new Uint8Array(16)) : Uint8Array.from({length: 16}, () => Math.random() * 256);
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  // Pairs (p, n) nearest in startTick first; each side used once.
  function nearest(ps, ns, prev, next) {
    const pairs = ps.flatMap(p => ns.map(n => [Math.abs(tick(prev[p]) - tick(next[n])), p, n])).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    const up = new Set(), un = new Set(), out = [];
    for (const [d, p, n] of pairs) if (!up.has(p) && !un.has(n)) { up.add(p); un.add(n); out.push([p, n, d]); }
    return out;
  }
  // Next chords keep a cid they carry; the rest align to prev by (root, quality), then by key anywhere,
  // then by position between aligned neighbours. A match that another prev chord could equally take, or
  // a position match whose start moved, is flagged. Unmatched chords get a new id.
  function carry(prev = [], next = []) {
    const cid = new Array(next.length).fill(null), flags = [], taken = new Set();
    next.forEach((c, j) => { const v = of(c); if (v && !taken.has(v)) { cid[j] = v; taken.add(v); } });
    const P = [], seen = new Set();
    (prev || []).forEach(c => { const v = of(c); if (v && !taken.has(v) && !seen.has(v)) { seen.add(v); P.push(c); } });
    const N = next.map((_, j) => j).filter(j => !cid[j]);
    const a = P.map(key), b = N.map(j => key(next[j]));
    const L = Array.from({length: a.length + 1}, () => new Array(b.length + 1).fill(0));
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--)
      L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const anchors = [];
    for (let i = 0, j = 0; i < a.length && j < b.length;) {
      if (a[i] === b[j]) { anchors.push([i, j]); i++; j++; }
      else if (L[i + 1][j] >= L[i][j + 1]) i++;
      else j++;
    }
    const usedP = new Set(anchors.map(([i]) => i)), usedN = new Set(anchors.map(([, j]) => j));
    const flag = v => flags.push({cid: v, reason: 'uncertain-match'});
    // An aligned chord whose neighbours leave room for another prev chord of the same key is ambiguous.
    anchors.forEach((pair, k) => {
      const lo = k ? anchors[k - 1][0] : -1, hi = k < anchors.length - 1 ? anchors[k + 1][0] : P.length;
      const options = [];
      for (let i = lo + 1; i < hi; i++) if (a[i] === a[pair[0]] && (i === pair[0] || !usedP.has(i))) options.push(i);
      if (options.length < 2) return;
      const best = options.reduce((x, y) => Math.abs(tick(P[y]) - tick(next[N[pair[1]]])) < Math.abs(tick(P[x]) - tick(next[N[pair[1]]])) ? y : x);
      usedP.delete(pair[0]); usedP.add(best); pair[0] = best;
      pair.uncertain = true;
    });
    for (const pair of anchors) { cid[N[pair[1]]] = of(P[pair[0]]); if (pair.uncertain) flag(of(P[pair[0]])); }
    // Moved chords: the same key elsewhere.
    const freeP = () => P.map((_, i) => i).filter(i => !usedP.has(i)), freeN = () => N.map((_, j) => j).filter(j => !usedN.has(j));
    const groups = new Map();
    for (const j of freeN()) groups.set(b[j], [...(groups.get(b[j]) || []), j]);
    for (const [k, ns] of groups) {
      const ps = freeP().filter(i => a[i] === k);
      for (const [i, j] of nearest(ps, ns, P, N.map(n => next[n]))) {
        usedP.add(i); usedN.add(j); cid[N[j]] = of(P[i]);
        if (ps.length > 1) flag(of(P[i]));
      }
    }
    // Edited chords: by position within the gaps the alignment leaves.
    const bounds = [[-1, -1], ...anchors.map(([i, j]) => [i, j]).sort((x, y) => x[1] - y[1]), [P.length, N.length]];
    for (let g = 0; g < bounds.length - 1; g++) {
      const [pl, nl] = bounds[g], [ph, nh] = bounds[g + 1];
      const ps = freeP().filter(i => i > pl && i < ph), ns = freeN().filter(j => j > nl && j < nh);
      for (const [i, j, d] of nearest(ps, ns, P, N.map(n => next[n]))) {
        usedP.add(i); usedN.add(j); cid[N[j]] = of(P[i]);
        if (ps.length > 1 || d !== 0) flag(of(P[i]));
      }
    }
    return {chords: next.map((c, j) => of(c) === (cid[j] ||= uuid()) ? c : withCid(c, cid[j])), flags};
  }
  // An editor's memory of the cids it imported: by its own chord id first, then by carry. An id hit counts
  // only for the same chord, or an edit in place at its tick that no other remembered chord could explain,
  // since some editors number chords by position.
  function track() {
    let prev = [], byId = new Map(), flags = [];
    const byOwnId = c => {
      const p = !of(c) && byId.get(c.id);
      if (!p || !(key(p) === key(c) || (tick(p) === tick(c) && !prev.some(q => q !== p && key(q) === key(c))))) return c;
      return withCid(c, of(p));
    };
    const learn = chords => {
      prev = (chords || []).filter(of).map(c => ({id: c.id, startTick: tick(c), rootPitchClass: c.rootPitchClass, quality: c.quality,
        symbol: c.symbol, extensions: {harmonia: {cid: of(c)}}}));
      byId = new Map(prev.map(c => [c.id, c]));
    };
    return {
      remember(mse) { learn(mse?.chords); },
      stamp(mse) {
        if (!Array.isArray(mse?.chords)) return mse;
        const r = carry(prev, mse.chords.map(byOwnId));
        flags = r.flags;
        learn(r.chords);
        return {...mse, chords: r.chords};
      },
      save: () => JSON.parse(JSON.stringify(prev)),
      restore(list) { learn(Array.isArray(list) ? list : []); },
      get flags() { return flags; }
    };
  }
  H.chordIds = {carry, of, track};
})();

// Piece-level meter: [beats, beatUnit]. Converts chord lengths between meters in whole beats, keeping changes on bar lines.
(() => {
  const H = (globalThis.Harmonia ||= {});
  const norm = m => (Array.isArray(m) && m[0] > 0 && m[1] > 0 ? [m[0], m[1]] : [4, 4]);
  const same = (a, b) => { a = norm(a); b = norm(b); return a[0] === b[0] && a[1] === b[1]; };

  function fromExchange(mse) {
    const ts = mse && mse.metadata && mse.metadata.timeSignature;
    if (ts && ts.numerator) return norm([ts.numerator, ts.denominator]);
    const map = (mse && (mse.timeSignatureMap || (mse.metadata && mse.metadata.timeSignatureMap))) || [];
    return map[0] ? norm([map[0].numerator, map[0].denominator]) : [4, 4];
  }

  // Each source measure becomes one target measure, or two when it holds more chord changes than the target has beats.
  // Offsets inside a measure scale in proportion, round half up, and stay at least one beat apart.
  function convertBeats(beats, fromBpb, toBpb) {
    if (fromBpb === toBpb) return beats.slice();
    const starts = [];
    let pos = 0;
    for (const b of beats) { starts.push(pos); pos += b; }
    const points = starts.concat([pos]); // the last point is the piece's end
    const lastBar = Math.floor(pos / fromBpb);
    const byBar = new Map();
    points.forEach((p, i) => {
      const bar = Math.floor(p / fromBpb);
      if (!byBar.has(bar)) byBar.set(bar, []);
      byBar.get(bar).push(i);
    });
    const mapped = new Array(points.length);
    let barStart = 0;
    for (let bar = 0; bar <= lastBar; bar++) {
      const idx = byBar.get(bar) || [];
      const chordIdx = idx.filter(i => i < starts.length);
      const offLine = chordIdx.filter(i => points[i] - bar * fromBpb > 0).length;
      const span = offLine + 1 <= toBpb ? toBpb : toBpb * 2;
      const off = idx.map(i => Math.round((points[i] - bar * fromBpb) * span / fromBpb));
      for (let k = 0; k < idx.length; k++) {
        const onLine = points[idx[k]] === bar * fromBpb;
        if (onLine) off[k] = 0;
        else off[k] = Math.max(off[k], k ? off[k - 1] + 1 : 1);
      }
      // Pull back from the far bar line: chord starts end by span - 1, the piece's end by span.
      for (let k = idx.length - 1; k >= 0; k--) {
        const cap = idx[k] === starts.length ? span : span - (chordIdx.length - chordIdx.indexOf(idx[k]));
        off[k] = Math.min(off[k], cap);
      }
      idx.forEach((i, k) => { mapped[i] = barStart + off[k]; });
      barStart += span;
    }
    return starts.map((_, i) => mapped[i + 1] - mapped[i]);
  }

  H.meter = {same, fromExchange, convertBeats};
})();

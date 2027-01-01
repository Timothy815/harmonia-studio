/* Shared click and beat counter: follows an editor's transport position and the piece's meter. */
(function () {
  const H = (globalThis.Harmonia ||= {});
  const PPQ = 960;

  function create({position, audio, meter, onBeat, output = ctx => ctx.destination}) {
    let enabled = false, counting = false, timer = null, last = null;
    function tone(accent) {
      const ctx = audio && audio();
      if (!ctx) return;
      const osc = ctx.createOscillator(), gain = ctx.createGain(), t = ctx.currentTime;
      osc.frequency.value = accent ? 1500 : 1000;
      gain.gain.setValueAtTime(accent ? 0.5 : 0.25, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
      osc.connect(gain);
      gain.connect(output(ctx));
      osc.start(t);
      osc.stop(t + 0.03);
    }
    function poll() {
      const p = position();
      if (!p || !p.playing || !Number.isFinite(p.tick)) { last = null; return; }
      const b = Math.floor(p.tick / PPQ);
      if (b === last) return;
      last = b;
      const n = meter()[0];
      const bar = Math.floor(b / n), beat = b % n + 1;
      if (enabled) tone(beat === 1);
      if (counting) onBeat(bar, beat);
    }
    // The timer runs only while the click sounds or the counter counts.
    function update() {
      if ((enabled || counting) && timer === null) timer = setInterval(poll, 25);
      if (!enabled && !counting && timer !== null) { clearInterval(timer); timer = null; last = null; }
    }
    return {
      setEnabled(v) { enabled = !!v; update(); },
      setCounting(v) { counting = !!v; update(); },
      dispose() { enabled = counting = false; update(); },
    };
  }

  H.click = {create};
})();

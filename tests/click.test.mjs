import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// A fake timer the test drives by hand, and a fake AudioContext that records each oscillator's frequency.
function harness({playing = true} = {}) {
  let tick = 0, timer = null;
  const freqs = [], beats = [];
  const param = () => ({value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}});
  const node = extra => ({connect() { return this; }, disconnect() {}, ...extra});
  const ctx = {
    currentTime: 0, destination: node(),
    createOscillator() {
      const o = node({frequency: param(), start() {}, stop() {}, type: 'sine'});
      const rec = {o};
      freqs.push(rec);
      return o;
    },
    createGain: () => node({gain: param()}),
  };
  const globals = {
    Harmonia: {},
    setInterval: fn => { timer = fn; return 1; },
    clearInterval: () => { timer = null; },
  };
  const c = vm.createContext(globals);
  vm.runInContext(fs.readFileSync(new URL('../site/shell/click.js', import.meta.url), 'utf8'), c);
  const click = vm.runInContext('Harmonia.click', c).create({
    position: () => ({playing, tick, bpm: 90}),
    audio: () => ctx,
    meter: () => [3, 4],
    onBeat: (bar, beat) => beats.push([bar, beat]),
  });
  const run = () => { for (tick = 0; tick < 5760; tick += 240) timer?.(); };
  return {click, run, beats, freqs: () => freqs.map(r => r.o.frequency.value)};
}

test('playing through two bars of 3/4 counts every beat and accents beat one', () => {
  const h = harness();
  h.click.setEnabled(true);
  h.click.setCounting(true);
  h.run();
  assert.deepEqual(h.beats, [[0, 1], [0, 2], [0, 3], [1, 1], [1, 2], [1, 3]]);
  assert.deepEqual(h.freqs(), [1500, 1000, 1000, 1500, 1000, 1000]);
});

test('with the click off the counter still counts but nothing sounds', () => {
  const h = harness();
  h.click.setCounting(true);
  h.run();
  assert.equal(h.beats.length, 6);
  assert.deepEqual(h.freqs(), []);
});

test('nothing counts or sounds while stopped', () => {
  const h = harness({playing: false});
  h.click.setEnabled(true);
  h.click.setCounting(true);
  h.run();
  assert.deepEqual(h.beats, []);
  assert.deepEqual(h.freqs(), []);
});

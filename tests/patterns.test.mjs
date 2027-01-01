import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = vm.createContext({Harmonia: {}});
for (const f of ['pattern-presets.js', 'patterns.js']) vm.runInContext(fs.readFileSync(new URL('../site/shell/' + f, import.meta.url), 'utf8'), ctx);
const P = vm.runInContext('Harmonia.patterns', ctx);
const J = x => JSON.parse(JSON.stringify(x));
const html = fs.readFileSync(new URL('../standalone/circle_of_fifths_studio_v5_1_3.html', import.meta.url), 'utf8');
const cofIds = [...html.matchAll(/\{ id: '([^']+)',\s+cat: '/g)].map(m => m[1]);
const mk = (steps, o = {}) => ({v: 1, meter: [4, 4], subdiv: '8', bars: 1, steps, accents: steps.map(() => 1), presetId: null, name: 't', ...o});
const C = {startTick: 0, durationTicks: 3840, midi: [60, 64, 67]};

test('presets include all 28 Circle of Fifths presets and the Harmonia classics', () => {
  assert.equal(P.PRESETS.length, 43);
  assert.deepEqual([...new Set(P.PRESETS.map(p => p.group))], ['Strumming & Acoustic', 'Fingerpicking & Arpeggios', 'Rock, Country & Blues', 'Jazz, Soul & R&B', 'Latin & World', 'Harmonia classics', 'Waltz & 3/4']);
  assert.equal(cofIds.length, 28);
  for (const id of cofIds) assert.ok(P.PRESETS.some(p => p.id === id), id);
  assert.deepEqual(J(P.preset('travis').steps), ['B', '3', '2', '4', 'B', '3', '2', '4']);
});

test('Circle of Fifths symbols map losslessly', () => {
  const p = P.fromCof({rhythm: ['A1', '-', 'X', 'D'], bars: 1, subdiv: 16});
  assert.equal(p.subdiv, '16');
  assert.deepEqual(J(p.steps), ['1', '-', 'X', 'D']);
  assert.deepEqual(J(p.accents), [1, 1, 1, 1]);
});

test('step counts follow 4/4', () => {
  const n = (subdiv, bars) => P.stepCount(mk([], {subdiv, bars}));
  assert.deepEqual([0.5, 1, 2, 4].map(b => n('8', b)), [4, 8, 16, 32]);
  assert.equal(n('3', 1), 12);
  assert.equal(n('16', 1), 16);
  assert.deepEqual([0.5, 1, 2, 4].map(b => n('4', b)), [2, 4, 8, 16]);
});

test('quarter grid keeps on-beat strikes and plays one step per beat', () => {
  const p = mk(['D', 'U', 'B', '-', 'H', 'X', '.', 'U'], {accents: [2, 1, 0, 1, 1, 1, 1, 1]});
  const q = P.resize(p, {subdiv: '4'});
  assert.deepEqual(J(q.steps), ['D', 'B', 'H', '.']);
  assert.deepEqual(J(q.accents), [2, 0, 1, 1]);
  assert.equal(q.presetId, null);
  assert.deepEqual(J(P.resize(mk(Array(12).fill('B'), {subdiv: '3'}), {subdiv: '4'}).steps), ['B', 'B', 'B', 'B']);
  assert.deepEqual(J(P.resize(q, {subdiv: '8'}).steps), ['D', '-', 'B', '-', 'H', '-', '.', '-']);
  const ev = P.renderChord({startTick: 0, durationTicks: 3840, midi: [60]}, mk(['B', 'B', 'B', 'B'], {subdiv: '4'}), 60);
  assert.deepEqual(J(ev.map(e => e.startTick)), [0, 960, 1920, 2880]);
  assert.ok(ev.every(e => e.durationTicks === 960));
});

test('whole bar ring on a C triad over 4 beats', () => {
  const ev = J(P.renderChord(C, P.preset('ballad-pad'), 0));
  assert.deepEqual(ev, [60, 64, 67].map((m, i) => ({startTick: 16 * i, durationTicks: 3840 - 16 * i, midi: m, velocity: 90})));
});

test('actions pick chord notes', () => {
  const five = {startTick: 0, durationTicks: 3840, midi: [48, 60, 64, 67, 71]};
  const one = (a, c = five) => J(P.renderChord(c, mk([a, '.', '.', '.', '.', '.', '.', '.']), 0)).map(e => e.midi);
  assert.deepEqual(one('B'), [48]);
  assert.deepEqual(one('H'), [64, 67, 71]);
  assert.deepEqual(one('4'), [67]);
  assert.deepEqual(one('T'), [71]);
  assert.deepEqual(one('4', C), [67]);
  assert.deepEqual(J(P.renderChord(five, mk(['N', 'N', 'N', 'N', 'N', 'N', '.', '.']), 0)).map(e => e.midi), [48, 60, 64, 67, 71, 48]);
  const tri = {startTick: 0, durationTicks: 3840, midi: [60, 64, 67]};
  assert.deepEqual(one('4', tri), [67]);
});

test('hold extends, rest ends', () => {
  const ev = J(P.renderChord(C, mk(['D', '-', '.', 'D', '-', '-', '-', '-']), 0));
  const first = ev.filter(e => e.startTick < 480);
  assert.equal(first.length, 3);
  assert.ok(first.every(e => e.startTick + e.durationTicks === 960));
  assert.equal(Math.min(...ev.filter(e => e.startTick > 960).map(e => e.startTick)), 1440);
});

test('hold on the first step is a rest', () => {
  const ev = P.renderChord(C, P.preset('reggae'), 0);
  assert.ok(ev.length > 0);
  assert.ok(ev.every(e => e.startTick > 0));
});

test('mute is short and quiet', () => {
  const ev = J(P.renderChord({startTick: 0, durationTicks: 3840, midi: [48, 60, 64, 67]}, mk(['X', '.', '.', '.', '.', '.', '.', '.']), 0));
  assert.deepEqual(ev, [48, 60, 64].map(m => ({startTick: 0, durationTicks: 120, midi: m, velocity: 40})));
});

test('accents set velocity', () => {
  const p = mk(['B', 'B', 'B', 'U', '.', '.', '.', '.'], {accents: [2, 0, 1, 2, 1, 1, 1, 1]});
  const ev = J(P.renderChord(C, p, 0));
  const at = t => ev.find(e => e.startTick === t).velocity;
  assert.deepEqual([at(0), at(480), at(960)], [115, 60, 90]);
  assert.equal(ev.find(e => e.startTick >= 1440).velocity, 107);
});

test('swing delays the off-beat eighths only', () => {
  const b = mk(['B', 'B', 'B', 'B', '.', '.', '.', '.']);
  const t8 = J(P.renderChord(C, b, 100)).map(e => e.startTick);
  assert.deepEqual(t8, [0, 480 + 158, 960, 1440 + 158]);
  const s16 = mk(Array.from({length: 16}, (_, i) => i < 4 ? 'B' : '.'), {subdiv: '16'});
  assert.deepEqual(J(P.renderChord(C, s16, 100)).map(e => e.startTick), [0, 240, 480 + 158, 720]);
  const s3 = mk(['B', 'B', 'B', 'B', ...Array(8).fill('.')], {subdiv: '3'});
  assert.deepEqual(J(P.renderChord(C, s3, 100)).map(e => e.startTick), [0, 320, 640, 960]);
  for (const e of P.renderChord(C, P.preset('h-drive8'), 100)) { assert.equal(e.startTick % 2, 0); assert.equal(e.durationTicks % 2, 0); }
});

test('pattern repeats over a longer chord', () => {
  const p = mk(['B', '.', '.', '.'], {bars: 0.5});
  assert.equal(P.renderChord({startTick: 0, durationTicks: 15360, midi: [60, 64, 67]}, p, 0).length, 8);
});

test('cuts at chord end and never crosses it', () => {
  const ev = P.renderChord({startTick: 0, durationTicks: 1440, midi: [60, 64, 67]}, P.preset('h-drive8'), 0);
  assert.ok(ev.length > 0);
  for (const e of ev) { assert.ok(e.startTick < 1440); assert.ok(e.startTick + e.durationTicks <= 1440); }
});

test('minimum duration is 120 ticks unless the chord end cuts it', () => {
  const p = mk(Array(16).fill('B'), {subdiv: '16'});
  const ev = P.renderChord({startTick: 0, durationTicks: 3840, midi: [60]}, p, 0);
  assert.ok(ev.every(e => e.durationTicks >= 120));
  const cut = P.renderChord({startTick: 0, durationTicks: 3840, midi: [60]}, mk(['.', '.', '.', '.', '.', '.', '.', '.'].map((x, i) => i === 7 ? 'B' : x)), 0);
  assert.equal(cut[0].startTick + cut[0].durationTicks, 3840);
  const tiny = P.renderChord({startTick: 0, durationTicks: 3480 + 60, midi: [60]}, mk(['.', '.', '.', '.', '.', '.', '.', 'B']), 0);
  assert.equal(tiny[0].startTick + tiny[0].durationTicks, 3540);
});

test('resize keeps onsets', () => {
  const p = mk(['D', '-', 'U', 'B', '-', '-', 'H', 'X'], {accents: [2, 1, 0, 1, 1, 1, 1, 1]});
  const r = P.resize(p, {subdiv: '16'});
  assert.equal(r.steps.length, 16);
  assert.deepEqual(J(r.steps.slice(0, 6)), ['D', '-', '-', '-', 'U', '-']);
  assert.equal(r.steps[6], 'B');
  assert.equal(r.accents[0], 2);
  const two = P.resize(p, {bars: 2});
  assert.deepEqual(J(two.steps), [...p.steps, ...p.steps]);
});

test('High plays the upper notes above the bass', () => {
  const h = midi => J(P.renderChord({startTick: 0, durationTicks: 3840, midi}, mk(['H', '.', '.', '.', '.', '.', '.', '.']), 0)).map(e => e.midi);
  assert.deepEqual(h([60, 64, 67]), [64, 67]);
  assert.deepEqual(h([48, 60, 64, 67]), [60, 64, 67]);
  assert.deepEqual(h([48, 60, 64, 67, 71]), [60, 64, 67, 71].slice(1));
  assert.deepEqual(h([60, 67]), [67]);
  assert.deepEqual(h([60]), [60]);
});

const W3 = ['w-waltz', 'w-quarter', 'w-folk', 'w-broken', 'w-jazz', 'w-accent1', 'w-rise', 'w-upback', 'w-waltzarp'];

test('beats per bar come from the meter', () => {
  assert.equal(P.beatsPerBar([4, 4]), 4);
  assert.equal(P.beatsPerBar([3, 4]), 3);
  assert.equal(P.beatsPerBar([6, 8]), 3);
});

test('step counts follow 3/4', () => {
  const n = subdiv => P.stepCount(mk([], {subdiv, meter: [3, 4]}));
  assert.deepEqual(['4', '8', '16', '3'].map(n), [3, 6, 12, 9]);
});

test('cut drops beat 4 and keeps the preset', () => {
  const c = P.cut(mk('D - D U D U D U'.split(' '), {presetId: 'campfire'}));
  assert.deepEqual(J(c.steps), ['D', '-', 'D', 'U', 'D', 'U']);
  assert.deepEqual(J(c.meter), [3, 4]);
  assert.equal(c.cut, true);
  assert.equal(c.presetId, 'campfire');
});

test('cut keeps the first three beats of every bar', () => {
  const steps = Array.from({length: 32}, (_, i) => String(i));
  const c = P.cut(mk(steps, {subdiv: '16', bars: 2}));
  assert.equal(c.steps.length, 24);
  assert.deepEqual(J(c.steps), [...steps.slice(0, 12), ...steps.slice(16, 28)]);
});

test('extend adds a held beat 4 and makes it Custom', () => {
  const e = P.extend(P.cut(mk('D - D U D U D U'.split(' '), {presetId: 'campfire'})));
  assert.deepEqual(J(e.steps), ['D', '-', 'D', 'U', 'D', 'U', '-', '-']);
  assert.deepEqual(J(e.accents.slice(6)), [1, 1]);
  assert.deepEqual(J(e.meter), [4, 4]);
  assert.equal(e.presetId, null);
  assert.equal(e.name, 'Custom');
  assert.equal('cut' in e, false);
});

test('presets are listed per meter', () => {
  const w = P.presetsFor([3, 4]);
  assert.deepEqual(J(w.map(p => p.id)), W3);
  for (const p of w) assert.deepEqual(J(p.pattern.meter), [3, 4]);
  assert.equal(P.presetsFor([4, 4]).length, 34);
});

test('a 3/4 waltz renders three quarter strikes with beat 1 accented', () => {
  const ev = P.renderChord({startTick: 0, durationTicks: 2880, midi: [48, 60, 64, 67]}, P.preset('w-waltz'), 0);
  assert.deepEqual([...new Set(ev.map(e => e.startTick))], [0, 960, 1920]);
  assert.equal(ev[0].velocity, 115);
  assert.equal(P.resize(P.preset('w-folk'), {subdiv: '16'}).steps.length, 12);
});

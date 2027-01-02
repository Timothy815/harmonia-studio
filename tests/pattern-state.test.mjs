import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = vm.createContext({Harmonia: {}});
for (const f of ['pattern-presets.js', 'patterns.js', 'meter.js', 'pattern-state.js']) vm.runInContext(fs.readFileSync(new URL('../site/shell/' + f, import.meta.url), 'utf8'), ctx);
const PS = vm.runInContext('Harmonia.patternState', ctx);
const P = vm.runInContext('Harmonia.patterns', ctx);
const J = x => JSON.parse(JSON.stringify(x));
const ch = (id, startTick, o = {}) => ({id, startTick, durationTicks: 3840, midi: [60, 64, 67], asPlayed: false, style: null, ...o});
const four = () => [ch('a', 0), ch('b', 3840), ch('c', 7680), ch('d', 11520)];

test('reconcile keeps patterns with ids across insert and reorder', () => {
  const s = PS.create({});
  s.reconcile(four());
  s.setPattern('b', P.preset('h-waltz'), {lock: true});
  s.reconcile([ch('d', 0), ch('x', 3840), ch('b', 7680), ch('a', 11520)]);
  assert.equal(s.entry('b').pattern.presetId, 'h-waltz');
  assert.equal(s.entry('b').locked, true);
});

test('new chord inherits previous pattern unlocked', () => {
  const s = PS.create({});
  s.reconcile([ch('a', 0)]);
  s.setPattern('a', P.preset('h-waltz'), {lock: true});
  s.reconcile([ch('a', 0), ch('n', 3840)]);
  assert.equal(s.entry('n').pattern.presetId, 'h-waltz');
  assert.equal(s.entry('n').locked, false);
});

test('first chord defaults to Whole Bar Ring', () => {
  const s = PS.create({});
  s.reconcile([ch('a', 0)]);
  assert.equal(s.entry('a').pattern.presetId, 'ballad-pad');
});

test('migration maps saved styles for a first chord', () => {
  for (const [style, id] of [['waltz', 'h-waltz'], ['arp', 'h-arp-up'], ['block', 'ballad-pad']]) {
    const s = PS.create({});
    s.reconcile([ch('a', 0, {style})]);
    assert.equal(s.entry('a').pattern.presetId, id);
  }
});

test('a new chord clones the previous pattern before the editor style', () => {
  const s = PS.create({});
  s.reconcile([ch('a', 0, {style: 'waltz'})]);
  const custom = P.preset('h-drive8');
  custom.name = 'Edited';
  s.setPattern('a', custom, {lock: false});
  s.reconcile([ch('a', 0, {style: 'waltz'}), ch('b', 3840, {style: 'block'}), ch('c', 7680, {style: 'arp'})]);
  assert.deepEqual(J(s.entry('b').pattern), J(custom));
  assert.deepEqual(J(s.entry('c').pattern), J(custom));
  assert.notEqual(s.entry('b').pattern, s.entry('a').pattern);
});

test('as played chords are locked and excluded from byChord', () => {
  const s = PS.create({});
  s.reconcile([ch('a', 0), ch('b', 3840, {asPlayed: true})]);
  assert.equal(s.entry('b').asPlayed, true);
  assert.equal(s.entry('b').locked, true);
  assert.deepEqual(Object.keys(s.byChord()), ['a']);
});

test('a chord becoming as played locks; one sent back with a pattern takes it', () => {
  const s = PS.create({});
  s.reconcile([ch('a', 0)]);
  s.reconcile([ch('a', 0, {asPlayed: true})]);
  assert.equal(s.entry('a').asPlayed, true);
  assert.equal(s.entry('a').locked, true);
  s.reconcile([ch('a', 0)]);
  assert.equal(s.entry('a').asPlayed, true, 'no pattern, still as played');
  const pattern = {...P.preset('h-drive8'), presetId: null, name: 'From tab'};
  s.reconcile([ch('a', 0, {pattern})]);
  assert.equal(s.entry('a').asPlayed, false);
  assert.equal(s.entry('a').locked, false);
  assert.deepEqual(J(s.entry('a').pattern.steps), J(pattern.steps));
  assert.deepEqual(Object.keys(s.byChord()), ['a']);
});

test('painting locks, choosing a preset does not', () => {
  const s = PS.create({});
  s.reconcile([ch('a', 0, {asPlayed: true})]);
  s.setPattern('a', P.preset('h-drive8'), {lock: false});
  assert.equal(s.entry('a').locked, false);
  assert.equal(s.entry('a').asPlayed, false);
  s.setPattern('a', P.preset('h-drive8'), {lock: true});
  assert.equal(s.entry('a').locked, true);
});

test('paste works on a locked chord', () => {
  const s = PS.create({});
  s.reconcile(four());
  s.setPattern('a', P.preset('h-waltz'), {lock: false});
  s.toggleLock('b');
  s.copy('a');
  s.paste('b');
  assert.equal(s.entry('b').pattern.presetId, 'h-waltz');
  assert.equal(s.entry('b').locked, true);
  s.entry('a').pattern.steps[0] = 'Z';
  assert.notEqual(s.entry('b').pattern.steps[0], 'Z');
});

test('applyAll skips locked and reports counts', () => {
  const s = PS.create({});
  s.reconcile(four());
  s.toggleLock('c');
  s.setPattern('a', P.preset('h-waltz'), {lock: false});
  assert.deepEqual(J(s.applyAll('a')), {applied: 2, kept: 1});
  assert.equal(s.entry('b').pattern.presetId, 'h-waltz');
  assert.equal(s.entry('c').pattern.presetId, 'ballad-pad');
});

test('deleting a library preset leaves chords unchanged', () => {
  const s = PS.create({});
  s.reconcile([ch('a', 0)]);
  const id = s.savePreset('Mine', P.preset('h-waltz'));
  assert.ok(id.startsWith('u-'));
  s.setPattern('a', s.library().find(p => p.id === id).pattern, {lock: false});
  s.renamePreset(id, 'Renamed');
  assert.equal(s.library()[0].name, 'Renamed');
  s.deletePreset(id);
  assert.equal(s.library().length, 0);
  assert.equal(s.entry('a').pattern.steps.length, P.preset('h-waltz').steps.length);
});

test('toMse/fromMse round trip keeps patterns, locks, swing and library', () => {
  const s = PS.create({});
  const cs = four();
  s.reconcile(cs);
  s.setPattern('b', P.preset('h-waltz'), {lock: true});
  s.swing = 40;
  s.savePreset('Mine', P.preset('h-drive8'));
  const ext = J(s.toMse(cs));
  assert.equal(ext.v, 1);
  const t = PS.create({});
  t.reconcile(cs);
  t.fromMse(ext, cs);
  assert.equal(t.swing, 40);
  assert.equal(t.library().length, 1);
  assert.equal(t.entry('b').pattern.presetId, 'h-waltz');
  assert.equal(t.entry('b').locked, true);
});

test('fromMse aligns by startTick, not by index', () => {
  const s = PS.create({});
  const three = [ch('a', 0), ch('b', 3840), ch('c', 7680)];
  s.reconcile(three);
  s.setPattern('b', P.preset('h-waltz'), {lock: true});
  s.setPattern('c', P.preset('h-drive8'), {lock: true});
  const ext = J(s.toMse(three));
  const t = PS.create({});
  const two = [ch('p', 0), ch('q', 7680)];
  t.reconcile(two);
  t.fromMse(ext, two);
  assert.equal(t.entry('q').pattern.presetId, 'h-drive8');
});

test('onChange fires on mutation', () => {
  let n = 0;
  const s = PS.create({onChange: () => n++});
  s.reconcile([ch('a', 0)]);
  s.toggleLock('a');
  assert.ok(n >= 2);
});

test('removed chords stay out of counts but come back on reconcile', () => {
  const s = PS.create({});
  const cs = four();
  s.reconcile(cs);
  s.setPattern('d', P.preset('h-waltz'), {lock: false});
  s.reconcile(cs.slice(0, 3));
  assert.deepEqual(J(s.applyAll('a')), {applied: 2, kept: 0});
  assert.deepEqual(Object.keys(s.byChord()), ['a', 'b', 'c']);
  s.reconcile(cs);
  assert.equal(s.entry('d').pattern.presetId, 'h-waltz');
});

test('fromMse clamps swing', () => {
  const s = PS.create({});
  s.reconcile([ch('a', 0)]);
  s.fromMse({v: 1, swing: 500, library: [], chords: []}, [ch('a', 0)]);
  assert.equal(s.swing, 100);
});

test('fromMse takes asPlayed from the current chord', () => {
  const s = PS.create({});
  const x = {v: 1, swing: 0, library: [], chords: [
    {startTick: 0, pattern: P.preset('h-waltz'), locked: false, asPlayed: false},
    {startTick: 3840, pattern: P.preset('h-waltz'), locked: false, asPlayed: true}]};
  const cs = [ch('a', 0, {asPlayed: true}), ch('b', 3840)];
  s.fromMse(x, cs);
  assert.equal(s.entry('a').asPlayed, true);
  assert.equal(s.entry('a').locked, true);
  assert.equal(s.entry('b').asPlayed, false);
});

const two = () => [ch('a', 0), ch('b', 3840)];
const campfire = () => {
  const s = PS.create({});
  s.reconcile(two());
  s.setPattern('a', P.preset('campfire'));
  s.setPattern('b', P.preset('campfire'));
  return s;
};
// What the editor does with the lengths the store returns.
const relength = (cs, lengths) => {
  let t = 0;
  return cs.map((c, i) => { const d = lengths[i].beats * 960; const n = {...c, startTick: t, durationTicks: d}; t += d; return n; });
};

test('cut then restore', () => {
  const s = campfire();
  const start = J(s.entry('a').pattern);
  let cs = two();
  const r = s.setMeter([3, 4], cs);
  assert.deepEqual(J(s.meter), [3, 4]);
  assert.deepEqual(J(r.lengths), [{id: 'a', beats: 3}, {id: 'b', beats: 3}]);
  for (const id of ['a', 'b']) {
    assert.equal(s.entry(id).pattern.steps.length, 6);
    assert.equal(s.entry(id).pattern.cut, true);
    assert.deepEqual(J(s.entry(id).pattern.meter), [3, 4]);
  }
  cs = relength(cs, r.lengths);
  s.reconcile(cs);
  const back = s.setMeter([4, 4], cs);
  assert.deepEqual(J(back.lengths), [{id: 'a', beats: 4}, {id: 'b', beats: 4}]);
  assert.deepEqual(J(s.entry('a').pattern), start);
  assert.deepEqual(J(s.entry('b').pattern), start);
});

test('round trip x3', () => {
  const s = campfire();
  const start = J(s.toMse(two()));
  let cs = two();
  for (let i = 0; i < 3; i++) {
    cs = relength(cs, s.setMeter([3, 4], cs).lengths); s.reconcile(cs);
    cs = relength(cs, s.setMeter([4, 4], cs).lengths); s.reconcile(cs);
  }
  const end = J(s.toMse(cs));
  for (const c of end.chords) delete c.orig;
  for (const c of start.chords) delete c.orig;
  assert.deepEqual(end, start);
  assert.deepEqual(cs.map(c => c.durationTicks), [3840, 3840]);
});

test('edit in 3/4 keeps edits', () => {
  const s = campfire();
  const start = J(s.entry('b').pattern);
  let cs = two();
  cs = relength(cs, s.setMeter([3, 4], cs).lengths); s.reconcile(cs);
  s.setPattern('a', {...J(s.entry('a').pattern), steps: ['D', '-', 'D', 'U', 'D', 'U'], presetId: null, name: 'Custom'});
  assert.equal(s.entry('a').pattern.cut, undefined);
  s.setMeter([4, 4], cs);
  assert.deepEqual(J(s.entry('a').pattern.steps), ['D', '-', 'D', 'U', 'D', 'U', '-', '-']);
  assert.deepEqual(J(s.entry('a').pattern.meter), [4, 4]);
  assert.deepEqual(J(s.entry('b').pattern), start);
});

test('a length edit drops the snapshot', () => {
  const s = campfire();
  let cs = two();
  cs = relength(cs, s.setMeter([3, 4], cs).lengths); s.reconcile(cs);
  cs = [cs[0], {...cs[1], durationTicks: 960}];
  s.reconcile(cs);
  const r = s.setMeter([4, 4], cs);
  assert.deepEqual(J(r.lengths), [{id: 'a', beats: 4}, {id: 'b', beats: 1}]);
  assert.deepEqual(J(s.entry('a').pattern), J(P.preset('campfire')));
  assert.equal(s.entry('b').pattern.name, 'Custom');
});

test('new chord in 3/4', () => {
  const s = campfire();
  let cs = two();
  cs = relength(cs, s.setMeter([3, 4], cs).lengths);
  cs.push(ch('c', 5760, {durationTicks: 2880}));
  s.reconcile(cs);
  assert.deepEqual(J(s.entry('c').pattern.meter), [3, 4]);
  const r = s.setMeter([4, 4], cs);
  assert.deepEqual(J(r.lengths.map(l => l.beats)), [4, 4, 4]);
  assert.equal(s.entry('c').pattern.steps.length, 8);
  assert.deepEqual(J(s.entry('c').pattern.meter), [4, 4]);
});

test('a fresh chord in 3/4 gets a 3/4 pattern', () => {
  const s = PS.create({});
  s.setMeter([3, 4], []);
  s.reconcile([ch('a', 0, {durationTicks: 2880})]);
  assert.deepEqual(J(s.entry('a').pattern.meter), [3, 4]);
  assert.equal(s.entry('a').pattern.steps.length, P.stepCount(s.entry('a').pattern));
});

test('paste and applyAll in 3/4 copy 3/4 patterns', () => {
  const s = campfire();
  s.copy('a');
  let cs = two();
  cs = relength(cs, s.setMeter([3, 4], cs).lengths); s.reconcile(cs);
  s.paste('b');
  assert.deepEqual(J(s.entry('b').pattern.meter), [3, 4]);
  assert.equal(s.entry('b').pattern.steps.length, 6);
  s.applyAll('a');
  assert.deepEqual(J(s.entry('b').pattern.meter), [3, 4]);
});

test('toMse/fromMse keeps meter and orig', () => {
  const s = campfire();
  let cs = two();
  cs = relength(cs, s.setMeter([3, 4], cs).lengths); s.reconcile(cs);
  const ext = J(s.toMse(cs));
  assert.deepEqual(ext.meter, [3, 4]);
  const t = PS.create({});
  t.fromMse(ext, cs);
  assert.deepEqual(J(t.meter), [3, 4]);
  const r = t.setMeter([4, 4], cs);
  assert.deepEqual(J(r.lengths.map(l => l.beats)), [4, 4]);
  assert.deepEqual(J(t.entry('a').pattern), J(P.preset('campfire')));
});

test('old file', () => {
  const s = PS.create({});
  s.setMeter([3, 4], []);
  s.fromMse({v: 1, swing: 0, library: [], chords: []}, two());
  assert.deepEqual(J(s.meter), [4, 4]);
});

test('setMeter to the same meter changes nothing', () => {
  let n = 0;
  const s = PS.create({onChange: () => n++});
  s.reconcile(two());
  n = 0;
  assert.equal(s.setMeter([4, 4], two()).lengths, null);
  assert.equal(n, 0);
});

test('adoptMeter takes a meter without converting lengths and drops 4/4 snapshots', () => {
  const s = PS.create({});
  const cs = four();
  s.reconcile(cs);
  s.setMeter([3, 4], cs);
  assert.ok(s.entry('a').orig);
  s.adoptMeter([4, 4]);
  assert.deepEqual(J(s.meter), [4, 4]);
  assert.deepEqual(J(s.entry('a').pattern.meter), [4, 4]);
  assert.equal(s.entry('a').orig, undefined);
  s.adoptMeter([3, 4]);
  assert.deepEqual(J(s.entry('b').pattern.meter), [3, 4]);
  assert.deepEqual(J(s.setMeter([3, 4], cs)), {lengths: null});
});

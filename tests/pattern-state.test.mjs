import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = vm.createContext({Harmonia: {}});
for (const f of ['pattern-presets.js', 'patterns.js', 'pattern-state.js']) vm.runInContext(fs.readFileSync(new URL('../site/shell/' + f, import.meta.url), 'utf8'), ctx);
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

import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = vm.createContext({Harmonia: {}});
vm.runInContext(fs.readFileSync(new URL('../site/shell/meter.js', import.meta.url), 'utf8'), ctx);
const M = vm.runInContext('Harmonia.meter', ctx);
const J = x => JSON.parse(JSON.stringify(x));

test('convertBeats keeps chord changes on whole beats and bar lines', () => {
  const cases = [
    [[4, 4, 4], 4, 3, [3, 3, 3]],
    [[8], 4, 3, [6]],
    [[2, 2, 2, 2], 4, 3, [2, 1, 2, 1]],
    [[3, 1], 4, 3, [2, 1]],
    [[1, 3], 4, 3, [1, 2]],
    [[4, 2, 2], 4, 3, [3, 2, 1]],
    [[1, 1, 1, 1], 4, 3, [2, 1, 2, 1]],
    [[1, 1, 1, 1, 4], 4, 3, [2, 1, 2, 1, 3]],
    [[3, 3], 3, 4, [4, 4]],
    [[2, 1], 3, 4, [3, 1]],
    [[4, 4], 4, 4, [4, 4]],
  ];
  for (const [beats, from, to, want] of cases) assert.deepEqual(J(M.convertBeats(beats, from, to)), want, `${beats} ${from}->${to}`);
});

test('convertBeats never produces a length under one beat', () => {
  assert.deepEqual(J(M.convertBeats([1, 1, 1], 4, 3)), [1, 1, 1]);
  assert.deepEqual(J(M.convertBeats([3, 0.5, 0.5], 4, 3)), [1, 1, 1]);
});

test('same compares meters, missing means 4/4', () => {
  assert.equal(M.same([3, 4], [3, 4]), true);
  assert.equal(M.same([3, 4], [4, 4]), false);
  assert.equal(M.same(null, [4, 4]), true);
});

test('fromExchange reads the meter, old files are 4/4', () => {
  assert.deepEqual(J(M.fromExchange({})), [4, 4]);
  assert.deepEqual(J(M.fromExchange(null)), [4, 4]);
  assert.deepEqual(J(M.fromExchange({metadata: {timeSignature: {numerator: 3, denominator: 4}}})), [3, 4]);
  assert.deepEqual(J(M.fromExchange({timeSignatureMap: [{tick: 0, numerator: 3, denominator: 4}]})), [3, 4]);
  assert.deepEqual(J(M.fromExchange({metadata: {timeSignatureMap: [{tick: 0, numerator: 3, denominator: 4}]}})), [3, 4]);
});

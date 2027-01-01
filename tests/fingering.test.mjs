import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../site/shell/fingering.js';

const F=Harmonia.fingering;
const J=x=>JSON.parse(JSON.stringify(x));

test('chordKey ignores order, duplicates and octave',()=>{
  assert.equal(F.chordKey([7,0,4,12],0),'0,4,7/0');
  assert.equal(F.chordKey([4,7,0],12),'0,4,7/0');
});

test('sameChord is true for the same notes respelled and false for a new bass',()=>{
  const c={v:1,midis:[48,52,55,60,64],frets:null,key:F.chordKey([0,4,7],0)};
  // B# major (B#, D##, F##) is C major respelled: the same pitch classes and bass.
  assert.equal(F.sameChord(c,[12,16,19],12),true);
  // C/E is a different chord from C.
  assert.equal(F.sameChord(c,[0,4,7],4),false);
  assert.equal(F.sameChord(c,[0,3,7],0),false);
  assert.equal(F.sameChord(null,[0,4,7],0),false);
});

test('attach then collect round-trips midis and frets',()=>{
  const mse={chords:[
    {id:'a',startTick:0,durationTicks:1920,symbol:'C',resolvedMidiNotes:[48,52,55]},
    {id:'b',startTick:1920,durationTicks:1920,symbol:'G',resolvedMidiNotes:[43,47,50]},
    {id:'c',startTick:3840,durationTicks:1920,symbol:'F',resolvedMidiNotes:[41,45,48]}]};
  const fret={v:1,midis:[60,48,52,55,64],frets:[null,3,2,0,1,0],key:'0,4,7/0'};
  const keys={v:1,midis:[55,59,62,67],frets:null,key:'2,7,11/7'};
  const out=F.attach(mse,[{startTick:0,fingered:fret},{startTick:1920,fingered:keys}]);
  assert.equal(out,mse);
  assert.deepEqual(J(mse.chords[0].resolvedMidiNotes),[48,52,55,60,64]);
  assert.deepEqual(J(mse.chords[1].resolvedMidiNotes),[55,59,62,67]);
  assert.deepEqual(J(mse.chords[2].resolvedMidiNotes),[41,45,48]);
  assert.equal(mse.chords[2].extensions,undefined);
  const got=F.collect(J(mse));
  assert.deepEqual([...got.keys()],[0,1920]);
  assert.deepEqual(J(got.get(0)),{v:1,midis:[48,52,55,60,64],frets:[null,3,2,0,1,0],key:'0,4,7/0'});
  assert.deepEqual(J(got.get(1920)),{v:1,midis:[55,59,62,67],frets:null,key:'2,7,11/7'});
});

test('collect ignores chords without a usable fingering',()=>{
  const mse={chords:[{startTick:0,extensions:{harmonia:{fingered:{v:2,midis:[60],frets:null,key:'0/0'}}}},
    {startTick:960,extensions:{harmonia:{fingered:{v:1,midis:[],frets:null,key:'0/0'}}}},{startTick:1920}]};
  assert.equal(F.collect(mse).size,0);
  assert.equal(F.collect(null).size,0);
});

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

const fretMidis=frets=>frets.map((f,i)=>f===null?null:[40,45,50,55,59,64][i]+f).filter(m=>m!==null).sort((a,b)=>a-b);
const cShape={v:1,midis:[48,52,55,60,64],frets:[null,3,2,0,1,0],key:'0,4,7/0'};

test('transposeFingered moves the shape up the neck',()=>{
  const before=J(cShape);
  const d=F.transpose(cShape,2);
  assert.deepEqual(J(d),{v:1,midis:[50,54,57,62,66],frets:[null,5,4,2,3,2],key:'2,6,9/2'});
  assert.deepEqual(J(cShape),before);
  assert.notEqual(d.frets,cShape.frets);
});

test('transposeFingered jumps 12 when below the nut',()=>{
  const b=F.transpose(cShape,-1);
  assert.deepEqual(b.frets,[null,14,13,11,12,11]);
  assert.deepEqual(b.midis,cShape.midis.map(m=>m-1+12));
  assert.deepEqual(b.midis,fretMidis(b.frets));
  assert.equal(b.key,'3,6,11/11');
});

test('transposeFingered falls back past fret 15',()=>{
  const high={v:1,midis:fretMidis([null,14,13,11,12,11]),frets:[null,14,13,11,12,11],key:'3,6,11/11'};
  const d=F.transpose(high,3);
  assert.deepEqual(d.midis,high.midis.map(m=>m+3));
  assert.equal(d.key,'2,6,9/2');
  // No six-string shape holds these notes, so the chord keeps them and is fingered on the keyboard.
  assert.equal(d.frets,null);
  // Where a shape does hold them, the moved notes are re-fingered lower on the neck.
  const low=F.transpose({v:1,midis:[55,59],frets:[15,14,null,null,null,null],key:'7,11/7'},1);
  assert.deepEqual(J(low),{v:1,midis:[56,60],frets:[null,null,null,1,1,null],key:'0,8/8'});
});

test('the fretboard mapper finds a playable shape when one exists, in the tightest span',()=>{
  // Lowest string first puts middle C at the A string's 15th fret; one hand at the 5th fret plays it.
  assert.deepEqual(F.mapFrets([60,64,67]),[null,null,null,5,5,3]);
  // Lowest fret first leaves the G for the D string's 12th fret: the shape spans the neck.
  const span=f=>{const on=f.filter(x=>x!==null && x>0);return Math.max(...on)-Math.min(...on)};
  const e=F.mapFrets([52,59,64,67,71,76]);
  assert.deepEqual(fretMidis(e),[52,59,64,67,71,76]);
  assert.ok(span(e)<=4,'within one hand: '+JSON.stringify(e));
  assert.deepEqual(F.mapFrets([48,52,55,60,64]),[null,3,2,0,1,0],'the open C shape');
  assert.equal(F.mapFrets([30]),null,'below the low E');
  assert.equal(F.mapFrets([40,41,42,43,44,45,46]),null,'more notes than strings');
});

test('keyboard-only fingerings shift by semitones',()=>{
  const d=F.transpose({v:1,midis:[60,64,67],frets:null,key:'0,4,7/0'},-5);
  assert.deepEqual(J(d),{v:1,midis:[55,59,62],frets:null,key:'2,7,11/7'});
  assert.deepEqual(J(F.transpose(cShape,12)),{...J(cShape),midis:cShape.midis.map(m=>m+12),frets:[null,15,14,12,13,12]});
});

test('the shared capo reads 0 when missing and clamps to 0..7',()=>{
  const m={chords:[],extensions:{harmonia:{patterns:null}}};
  assert.equal(F.capoOf({}),0);
  assert.equal(F.capoOf(null),0);
  assert.equal(F.capoOf(F.withCapo(m,3)),3);
  assert.equal(F.capoOf(F.withCapo(m,9)),7);
  assert.equal(F.capoOf(F.withCapo(m,-2)),0);
  // A new document: the original and its other extensions are untouched.
  const c=F.withCapo(m,3);
  assert.notEqual(c,m);
  assert.equal(m.extensions.harmonia.capo,undefined);
  assert.equal(c.extensions.harmonia.patterns,null);
});
test('an older document without a shared capo falls back as Circle of Fifths imports it',()=>{
  assert.equal(F.capoOf({extensions:{circleOfFifths:{capo:3}}}),3);
  assert.equal(F.capoOf({tracks:[{capo:4}],metadata:{capo:1}}),4);
  assert.equal(F.capoOf({tracks:[{}],metadata:{capo:5}}),5);
  assert.equal(F.capoOf({extensions:{circleOfFifths:{capo:9}}}),7);
  // The shared capo wins, 0 included.
  assert.equal(F.capoOf({extensions:{harmonia:{capo:2},circleOfFifths:{capo:3}},tracks:[{capo:4}]}),2);
  assert.equal(F.capoOf({extensions:{harmonia:{capo:0},circleOfFifths:{capo:3}}}),0);
});

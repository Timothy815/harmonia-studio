import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../site/shell/fingering.js';
import '../site/shell/harmony-sync.js';
import '../site/shell/chord-ids.js';

const C=Harmonia.chordIds;
const Q={C:[0,'maj'],Cm:[0,'min'],F:[5,'maj'],G:[7,'maj'],Am:[9,'min'],Dm:[2,'min']};
const chord=(name,startTick,cid)=>({id:'n'+name+startTick,startTick,durationTicks:1920,symbol:name,rootPitchClass:Q[name][0],quality:Q[name][1],
  ...(cid?{extensions:{harmonia:{cid}}}:{})});
const prog=(...names)=>names.map((n,i)=>chord(n,i*1920,'id'+i));
const fresh=(...names)=>names.map((n,i)=>chord(n,i*1920));
const cids=list=>list.map(C.of);

test('of reads the cid or null',()=>{
  assert.equal(C.of(chord('C',0,'x')),'x');
  assert.equal(C.of(chord('C',0)),null);
  assert.equal(C.of(null),null);
});

test('edit in place keeps id',()=>{
  const {chords,flags}=C.carry(prog('C','F','G'),fresh('Cm','F','G'));
  assert.deepEqual(cids(chords),['id0','id1','id2']);
  assert.deepEqual(flags,[]);
});

test('reorder keeps ids',()=>{
  const {chords,flags}=C.carry(prog('C','F','G','Am'),fresh('C','G','F','Am'));
  assert.deepEqual(cids(chords),['id0','id2','id1','id3']);
  assert.deepEqual(flags,[]);
});

test('insert gets new id',()=>{
  const {chords,flags}=C.carry(prog('C','F','G'),fresh('C','Dm','F','G'));
  const got=cids(chords);
  assert.deepEqual([got[0],got[2],got[3]],['id0','id1','id2']);
  assert.match(got[1],/^[0-9a-f-]{36}$/);
  assert.deepEqual(flags,[]);
});

test('delete drops only that id',()=>{
  const {chords,flags}=C.carry(prog('C','F','G','Am'),fresh('C','F','Am'));
  assert.deepEqual(cids(chords),['id0','id1','id3']);
  assert.deepEqual(flags,[]);
});

test('ambiguous match flags',()=>{
  const {chords,flags}=C.carry(prog('C','C','G'),fresh('C','G'));
  assert.ok(flags.length>=1);
  assert.ok(flags.every(f=>f.reason==='uncertain-match' && chords.some(c=>C.of(c)===f.cid)));
  assert.ok(['id0','id1'].includes(C.of(chords[0])));
  assert.equal(C.of(chords[1]),'id2');
});

test('a position match with a moved tick is flagged',()=>{
  const next=fresh('C','Dm','G');
  next[1].startTick=2400;
  const {chords,flags}=C.carry(prog('C','F','G'),next);
  assert.deepEqual(cids(chords),['id0','id1','id2']);
  assert.deepEqual(flags,[{cid:'id1',reason:'uncertain-match'}]);
});

test('chords that carry a cid keep it, and it is not reused',()=>{
  const next=fresh('C','F');
  next[1].extensions={harmonia:{cid:'id0',fingered:{v:1}}};
  const {chords}=C.carry(prog('C','F'),next);
  assert.equal(C.of(chords[1]),'id0');
  assert.notEqual(C.of(chords[0]),'id0');
  assert.deepEqual(chords[1].extensions.harmonia.fingered,{v:1});
});

test('a cid sits beside the fingering and does not change the digest',()=>{
  const mse={sections:[],noteEvents:[],extensions:{harmonia:{capo:3}},chords:[{...chord('C',0),resolvedMidiNotes:[60,64,67],
    extensions:{harmonia:{fingered:{v:1,midis:[60],frets:null,key:'0/0'}}}}]};
  const {chords}=C.carry([],mse.chords);
  assert.deepEqual(chords[0].extensions.harmonia.fingered,mse.chords[0].extensions.harmonia.fingered);
  assert.ok(C.of(chords[0]));
  const D=Harmonia.harmonySync.create({}).digest;
  assert.equal(D({...mse,chords}),D(mse));
});

test('a tracker re-attaches the cids it imported, by chord id, and after a native restore',()=>{
  const t=C.track();
  t.remember({chords:prog('C','F','G')});
  const edited=prog('C','F','G').map(({extensions,...c})=>c);
  edited[1]={...edited[1],symbol:'Dm',rootPitchClass:2,quality:'min'};
  edited[2]={...edited[2],startTick:5000};
  const out=t.stamp({chords:edited});
  assert.deepEqual(cids(out.chords),['id0','id1','id2']);
  assert.deepEqual(t.flags,[]);
  const again=C.track();
  again.restore(JSON.parse(JSON.stringify(t.save())));
  assert.deepEqual(cids(again.stamp({chords:edited}).chords),['id0','id1','id2']);
});

test('a tracker does not hand a cid to a different chord that took over its positional id',()=>{
  const t=C.track(), at=(name,i,id,cid)=>({...chord(name,i*1920,cid),id});
  t.remember({chords:[at('C',0,'ch_1','A'),at('F',1,'ch_2','B')]});
  const first=cids(t.stamp({chords:[at('C',0,'ch_1'),at('F',1,'ch_2'),at('G',2,'ch_3'),at('Am',3,'ch_4')]}).chords);
  assert.deepEqual(first.slice(0,2),['A','B']);
  // Deleting the first chord shifts every positional id down by one.
  const next=cids(t.stamp({chords:[at('F',0,'ch_1'),at('G',1,'ch_2'),at('Am',2,'ch_3')]}).chords);
  assert.deepEqual(next,first.slice(1));
  assert.deepEqual(t.flags,[]);
});

test('a tracker keeps a duplicate chord by its own id with no flag',()=>{
  const t=C.track();
  t.remember({chords:prog('C','C','G')});
  const next=prog('C','C','G').map(({extensions,...c})=>c).filter((_,i)=>i!==0);
  assert.deepEqual(cids(t.stamp({chords:next}).chords),['id1','id2']);
  assert.deepEqual(t.flags,[]);
});

test('restoring nothing clears a tracker',()=>{
  const t=C.track();
  t.remember({chords:prog('C','F')});
  t.restore(undefined);
  assert.deepEqual(t.save(),[]);
});

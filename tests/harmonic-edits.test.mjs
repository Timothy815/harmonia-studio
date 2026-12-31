import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {challengingHarmony} from './harmony-fixture.mjs';

const H={};
for(const path of ['shared/exchange/validate','adapters/cube-runtime','shell/harmonic-edits','shell/harmony'])
  runInNewContext(readFileSync('site/'+path+'.js','utf8'),{Harmonia:H,structuredClone,crypto});
const snapshot=v=>JSON.stringify(v);
function setup() {
  const store=H.harmony.store('test');
  const initial=store.add(H.harmony.create('test',challengingHarmony(H.cube.reference())));
  const id=initial.id;
  const head=()=>store.read(id);
  const change=(intent,baseRevision=head().revision,editor='tonnetz')=>
    store.accept({id,baseRevision,transaction:crypto.randomUUID(),editor,change:intent});
  return {store,initial,head,change};
}
test('literal pitch edits preserve extensional notes, related IDs and untouched chord spelling',()=>{
  const {initial,change,head}=setup();
  const chord=initial.music.chords[0];
  const after=change({type:'transpose',chordId:chord.id,semitones:12});
  assert.equal(after.music.chords[0].symbol,'D♭maj9/F');
  const untouched=initial.music.noteEvents.filter(e=>e.chordId!==chord.id);
  assert.equal(snapshot(after.music.noteEvents.filter(e=>e.chordId!==chord.id)),snapshot(untouched));
  const expected=initial.music.noteEvents.map(e=>e.chordId===chord.id?{...e,midi:e.midi+12}:e);
  assert.equal(snapshot(after.music.noteEvents),snapshot(expected));
  assert.equal(snapshot(after.music.extensions),snapshot(initial.music.extensions));
  change({type:'undo'},1,'cube');
  assert.equal(snapshot(head().music),snapshot(initial.music));
  change({type:'redo'},2,'tonnetz');
  assert.equal(snapshot(head().music),snapshot(after.music));
  assert.equal(head().revision,3);
});
test('stale, out-of-range and unsupported edits leave the head intact',()=>{
  const {initial,change,head}=setup();
  const chordId=initial.music.chords[0].id;
  const next=change({type:'transpose',chordId,semitones:1});
  assert.throws(()=>change({type:'transpose',chordId,semitones:1},0),/stale/);
  change({type:'transpose',chordId,semitones:36});
  const before=head();
  assert.throws(()=>change({type:'transpose',chordId,semitones:36}),/MIDI pitch range/);
  assert.throws(()=>change({type:'geometry',chordId,root:1,quality:'min',voicing:[61,64,68]}),/supported/);
  assert.equal(head(),before);
  assert.equal(next.music.chords[0].quality,'maj9');
});
test('portable history retains undo and redo and restores exact event IDs',()=>{
  const {initial,change,head}=setup();
  const chordId=initial.music.chords[1].id;
  change({type:'delete',chordId});
  const store=H.harmony.store('another');
  const loaded=store.reopen(JSON.parse(snapshot(head())));
  const restored=store.accept({id:loaded.id,baseRevision:loaded.revision,transaction:'undo',editor:'cube',change:{type:'undo'}});
  assert.equal(snapshot(restored.music),snapshot(initial.music));
  const removed=store.accept({id:loaded.id,baseRevision:restored.revision,transaction:'redo',editor:'tonnetz',change:{type:'redo'}});
  assert.equal(removed.music.noteEvents.length,initial.music.noteEvents.length-3);
});
test('preparing and discarding a candidate never advances the published revision',()=>{
  const {initial,store,head,change}=setup();
  const proposal=store.prepare({id:initial.id,baseRevision:0,transaction:'prepare',editor:'cube',
    change:{type:'transpose',chordId:initial.music.chords[1].id,semitones:1}});
  assert.equal(head(),initial);
  assert.equal(proposal.next.revision,1);
  change({type:'rename',title:'Alternate'});
  assert.throws(()=>store.publish(proposal),/outdated/);
  assert.equal(head().title,'Alternate');
});

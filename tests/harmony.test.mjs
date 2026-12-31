import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {host} from './host.mjs';
import {challengingHarmony} from './harmony-fixture.mjs';

const H={};
for(const path of ['shared/exchange/validate','adapters/cube-runtime','shell/harmony'])
  runInNewContext(readFileSync('site/'+path+'.js','utf8'),{Harmonia:H,structuredClone,crypto});
const {create,duplicate,store,projection,adapter,exchange}=H.harmony;
const ref=H.cube.reference();
const fixture=challengingHarmony(ref);
const make=input=>create('project',input??fixture);
const doc=make();
const copy=x=>JSON.parse(JSON.stringify(x));
const plan=projection(doc);
const transport=(h,app)=>({
  app,identity:{version:app==='cube'?'1.2.1':'3.0.1'},
  call:async(op,payload)=>h.call(op,payload),dispose:()=>h.close()
});
for(const [id,app] of [['01','cube'],['02','tonnetz']])
  test('HD'+id+' captures real '+app+' musical and native exports',async()=>{
    const h=await host(app);
    try {
      h.call('activate');
      h.click(app==='cube'?'#btnAddCurrent':'#addCustomToProgBtn');
      const capture=await adapter(app).read(transport(h,app),'project');
      assert.equal(capture.source.provenance.app,app);
      const ids=snapshot=>Object.values(snapshot.sections).flat().map(c=>c.id);
      assert.deepEqual(ids(capture.source.native),ids(h.call('snapshot')));
      assert.ok(capture.music.chords.length);
      assert.ok(capture.music.noteEvents.length);
    } finally {h.close()}
  });
test('HD03 ref performance and HD04–06 original counts',()=>{
  const reference=make(ref);
  assert.deepEqual(copy(reference.music.noteEvents),copy(ref.noteEvents));
  assert.equal(reference.music.sections.length,3);
  assert.equal(reference.music.chords.length,12);
  assert.equal(reference.music.noteEvents.length,36);
});
test('HD07–11 exact octave, voicing, inversion, spelling and stable IDs',()=>{
  assert.deepEqual(copy(doc.music.chords),fixture.chords);
  assert.deepEqual(copy(doc.music.noteEvents),fixture.noteEvents);
  assert.equal(doc.music.chords[0].bassSpelling,'F');
  assert.equal(projection(doc).mse.chords[0].rootSpelling,'D♭');
  assert.equal(projection(doc).performance[0].id,plan.performance[0].id);
});
test('HD12–15 explicit events only, unisons, uneven gates and conductor maps',()=>{
  assert.equal(plan.performance.length,fixture.noteEvents.length);
  const [a,b]=[plan.performance.find(n=>n.id===fixture.noteEvents[0].id),
    plan.performance.find(n=>n.id==='unison-with-identical-gate')];
  assert.notEqual(a.id,b.id);
  assert.equal(a.attack,b.attack);
  assert.equal(a.release,b.release);
  assert.equal(a.velocity,b.velocity);
  const expected=577*60/(84*960)+(1091-577)*60/(113*960);
  assert.ok(Math.abs(a.release-expected)<1e-12);
  assert.deepEqual(copy(doc.music.tempoMap),fixture.tempoMap);
  assert.deepEqual(copy(doc.music.timeSignatureMap),fixture.timeSignatureMap);
});
test('HD16–21 both real adapters retain the extended slash chord, authored extensions and notes',async()=>{
  for(const app of ['cube','tonnetz']) {
    const h=await host(app);
    try {
      const before=JSON.stringify(doc);
      const view=await adapter(app).stage(transport(h,app),doc,()=>doc);
      const read=h.call('harmonicRead');
      assert.equal(read.mse.chords[0].symbol,'D♭maj9/F');
      assert.equal(read.mse.chords[0].bassPitchClass,5);
      assert.deepEqual(read.mse.extensions,fixture.extensions);
      assert.ok(Object.values(view.geometry).some(g=>g.available),JSON.stringify(view));
      if(app==='cube') assert.equal(view.geometry[fixture.chords[0].id].available,false);
      h.call('harmonicSelect',{selection:{sectionId:fixture.chords[0].sectionId,chordId:fixture.chords[0].id}});
      const canvas=h.w.document.getElementById(app==='cube'?'graphCanvas':'tonnetzCanvas');
      assert.equal(h.w.getComputedStyle(canvas).visibility,'visible');
      h.call('activate');
      h.click('#sharedPlay');
      assert.deepEqual(h.call('harmonicStatus').events,copy(plan.performance));
      h.call('deactivate');
      assert.equal(h.call('harmonicStatus').timers,0);
      assert.equal(h.call('harmonicStatus').playing,false);
      assert.equal(JSON.stringify(doc),before);
    } finally {h.close()}
  }
});
test('HD19 authored Tonnetz geometry survives capture and projection',async()=>{
  const h=await host('tonnetz'), target=await host('tonnetz');
  try {
    h.call('activate');
    h.click('#addCustomToProgBtn');
    const d=await adapter('tonnetz').read(transport(h,'tonnetz'),'project');
    const step=d.music.extensions.tonnetz.steps[0];
    const view=await adapter('tonnetz').stage(transport(target,'tonnetz'),d,()=>d);
    assert.equal(view.geometry[step.chordId].q,step.q);
    assert.equal(view.geometry[step.chordId].r,step.r);
  } finally {h.close();target.close()}
});
test('HD22–24 named state, independent duplication, portable reopen and atomic rename',()=>{
  const s=store('project');
  const source=s.add(doc);
  const fork=s.add(duplicate(source));
  assert.notEqual(source.id,fork.id);
  for(const key of ['sections','tracks','chords','noteEvents'])
    assert.ok(fork.music[key].every((x,i)=>x.id!==doc.music[key][i].id));
  assert.equal(fork.fork.id,source.id);
  assert.equal(fork.music.noteEvents[0].chordId,fork.music.chords[0].id);
  assert.deepEqual(copy(fork.music.extensions),fixture.extensions);
  const loaded=s.reopen(copy(source));
  assert.notEqual(loaded.id,source.id);
  assert.deepEqual(copy(loaded.music),copy(source.music));
  const proposal={id:source.id,baseRevision:0,transaction:'test',editor:'workspace',change:{type:'rename',title:'Verse'}};
  const next=s.accept(proposal);
  assert.equal(next.title,'Verse');
  assert.equal(next.revision,1);
  assert.equal(next.music,source.music);
  assert.throws(()=>s.accept(proposal));
  assert.equal(s.read(source.id),next);
  assert.throws(()=>s.reopen({...copy(source),schemaVersion:2}));
  assert.equal(s.list().length,3);
  s.rollback(source,next);
  assert.equal(s.read(source.id),source);
});
test('HD25, HD29 divergent and stale projections are disposed',async()=>{
  for(const stale of [false,true]) {
    let disposed=0;
    const channel={app:'cube',dispose:()=>disposed++,async call(op){
      if(op==='harmonicRead') return stale?plan:{...plan,end:-1};
    }};
    await assert.rejects(adapter('cube').stage(channel,doc,()=>stale?null:doc),/Stale or divergent/);
    assert.equal(disposed,1);
  }
});
test('exact alternative resolutions are converted once and unsupported ratios are rejected',()=>{
  const scaled=copy(ref);
  scaled.metadata.ticksPerQuarter=480;
  scaled.metadata.totalDurationTicks/=2;
  for(const list of [scaled.sections,scaled.chords,scaled.noteEvents]) for(const item of list) {
    item.startTick/=2;
    item.durationTicks/=2;
  }
  assert.deepEqual(copy(exchange(make(scaled)).noteEvents),copy(ref.noteEvents));
  scaled.metadata.ticksPerQuarter=481;
  assert.throws(()=>make(scaled),/exactly/);
});
test('repeated section references and intentional silence cannot generate performance',()=>{
  const extended=copy(doc);
  extended.music.arrangement.push({id:'repeat-first',sectionId:doc.music.sections[0].id,startTick:doc.music.endTick});
  extended.music.endTick+=960;
  const loaded=store('project').reopen(extended);
  assert.equal(loaded.music.arrangement.at(-1).sectionId,loaded.music.sections[0].id);
  assert.equal(projection(loaded).performance.length,plan.performance.length);
  assert.ok(projection(loaded).end>plan.end);
});

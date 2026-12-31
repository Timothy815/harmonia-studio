import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {alter,asFile,baseline,genuineExport} from './fixtures.mjs';

const files=[...readFileSync('site/index.html','utf8').matchAll(/script defer src="\.\/(.*?)"/g)].map(m=>m[1].split('?')[0]);
const sources=files.map(file=>readFileSync('site/'+file,'utf8'));
for (const file of files.slice(0,-1)) await import('../site/'+file);
const {createSession,compare,compareNotes,validate,cube}=Harmonia;
const session=()=>createSession('cube','tonnetz');
const {left,right,report}=await session().load();
const ref=cube.reference();
const values=(v,k)=>v.notes.map(n=>n[k]);
const changed=edit=>compare(left,alter(right,edit));
const check=(r,name)=>r.checks.find(c=>c.name===name).status;

test('EX01 reference validation and shared file path',async()=>{
  validate(ref);
  assert.equal(left.ppq,960);
  assert.equal(right.ppq,960);
  const loaded=await session().load(asFile(ref));
  assert.deepEqual(loaded.right,right);
});
test('EX02 ordered sections',()=>{
  assert.equal(right.sections.length,3);
  assert.equal(check(report,'Section order and timing'),'preserved');
});
test('EX03 twelve chord steps',()=>{
  assert.equal(report.chords.length,12);
  for(const row of report.chords) {
    assert.equal(row.status,'reconstructed');
    assert.deepEqual(row.a.resolvedMidiNotes,row.b.resolvedMidiNotes);
  }
});
test('EX04 36 explicit notes',()=>{
  assert.equal(right.notes.length,36);
  assert.ok(report.notes.every(r=>r.status==='preserved'));
});
test('EX05 literal MIDI',()=>assert.deepEqual(values(left,'midi'),values(right,'midi')));
test('EX06 octaves',()=>{
  const oct=v=>values(v,'midi').map(m=>Math.floor(m/12)-1);
  assert.deepEqual(oct(left),oct(right));
  assert.match(changed(v=>v.notes[0].midi+=12).notes[0].detail,/octave/);
});
test('EX07 ticks, length and velocity',()=>{
  for(const field of ['startTick','durationTicks','velocity']) {
    assert.deepEqual(values(left,field),values(right,field));
    assert.match(changed(v=>v.notes[0][field]++).notes[0].detail,new RegExp(field));
  }
});
test('EX08 simultaneous unisons retain multiplicity',async()=>{
  const doc=alter(ref,d=>d.noteEvents.push({...d.noteEvents[0],id:'unison'}));
  const loaded=await session().load(asFile(doc));
  assert.equal(loaded.right.notes.length,37);
  assert.ok(loaded.report.notes.every(r=>r.status==='preserved'));
  assert.equal(compareNotes(loaded.left.notes,right.notes).filter(r=>r.status==='missing').length,1);
});
test('EX09 linked chords do not add playback voices',()=>{
  assert.equal(left.chords.flatMap(c=>c.noteEventIds).length,36);
  assert.equal(report.notes.length,36);
  assert.equal(new Set(report.notes.map(r=>r.b.id)).size,36);
});
test('EX10 extension and source-byte retention',async()=>{
  const s=session(), file=new Blob(['  '+JSON.stringify(ref)+'\n']);
  const loaded=await s.load(file);
  assert.deepEqual(loaded.right.extensions.cubeDance,ref.extensions.cubeDance);
  assert.deepEqual(s.originalBytes(),new Uint8Array(await file.arrayBuffer()));
  assert.equal(check(changed(v=>delete v.extensions.cubeDance),'Extensions'),'altered');
});
test('EX11 invalid documents',async()=>{
  for (const doc of [{},alter(ref,d=>d.noteEvents[0].midi=128),alter(ref,d=>d.noteEvents[0].id=d.noteEvents[1].id)])
    await assert.rejects(session().load(asFile(doc)));
  await assert.rejects(session().load(new Blob(['{'])));
});
test('EX12 unsupported major',()=>assert.throws(()=>validate({...ref,schemaVersion:'2.0.0'}),/Unsupported/));
test('EX13 dangling links',()=>{
  for(const edit of [d=>d.chords[0].noteEventIds.push('lost'),d=>d.noteEvents[0].trackId='lost',d=>d.noteEvents[1].chordId='lost'])
    assert.throws(()=>validate(alter(ref,edit)),/Dangling/);
});
test('EX14 tempo discrepancy',()=>assert.equal(check(changed(v=>v.tempo[0].bpm++),'Tempo map'),'altered'));
test('EX15 intentional pitch change',()=>assert.match(changed(v=>v.notes[0].midi++).notes[0].detail,/pitch change/));
test('EX16 extra occurrence',()=>{
  const rows=changed(v=>v.notes.push({...v.notes[0],id:'duplicate'})).notes;
  assert.equal(rows.filter(r=>r.status==='duplicated').length,1);
});
test('EX17 cancellation invalidates pending reads without mutation',async()=>{
  const s=session(), previous=await s.load(), before=structuredClone(previous);
  const pending=s.load(asFile(ref));
  s.cancel();
  assert.equal(await pending,null);
  assert.equal(s.originalBytes(),undefined);
  assert.deepEqual(previous,before);
});
test('EX18 storage and device access guards in isolated context',()=>{
  const context={TextDecoder,TextEncoder};
  for (const key of ['localStorage','sessionStorage','indexedDB','navigator','AudioContext'])
    Object.defineProperty(context,key,{get(){throw Error('Forbidden '+key)}});
  return runInNewContext(sources.slice(0,-1).join('\n')+"\nHarmonia.createSession('cube','tonnetz').load()",context);
});
test('EX19 geometry inference',()=>{
  assert.equal(report.geometry.length,12);
  assert.ok(report.geometry.every(g=>g.status==='inferred' && Number.isFinite(g.b.q)));
});
test('EX20 original Cube Dance complete performance export',async()=>{
  const doc=genuineExport();
  const loaded=await session().load(asFile(doc));
  assert.equal(loaded.right.title,'Two graph vertices');
  assert.equal(loaded.right.notes.length,6);
  assert.deepEqual(loaded.right.extensions.cubeDance,doc.extensions.cubeDance);
  assert.ok(loaded.report.notes.every(r=>r.status==='preserved'));
});
test('runtime excerpts match pinned HTML lines',()=>{
  for(const source of sources.slice(1,3)) {
    for(const {0:header,1:name,2:a,3:b,index} of source.matchAll(/\/\/ baseline (\w+) (\d+)-(\d+)\n/g)) {
      const lines=baseline(name).slice(a-1,b).map(l=>l.trimEnd()).join('\n').trimEnd();
      assert.ok(source.startsWith(lines,index+header.length),header);
    }
  }
});
test('PPQ conversion and default map disclosed',async()=>{
  const {report}=await session().load(asFile(alter(ref,d=>{
    d.metadata.ticksPerQuarter=480;
    delete d.tempoMap;
  })));
  assert.equal(check(report,'Tempo map'),'inferred');
  assert.equal(check(report,'Ticks per quarter'),'altered');
  assert.equal(report.notes[3].b.startTick,2*report.notes[3].a.startTick);
});

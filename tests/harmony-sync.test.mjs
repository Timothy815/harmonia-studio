import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../site/shared/exchange/session.js';
import '../site/shell/harmony-sync.js';
import '../site/shell/meter.js';
import '../site/shell/fingering.js';

const store=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v))}};
const chord=(start,midi)=>({id:'c'+Math.random(),startTick:start,durationTicks:960,symbol:'C',resolvedMidiNotes:midi});
const note=(start,midi)=>({id:'n'+Math.random(),midi,startTick:start,durationTicks:960,velocity:90,trackId:'t',channel:0});
const mse=(roots=[60],meta={})=>({metadata:{title:'x',...meta},sections:[{id:'s'+Math.random(),name:'A',startTick:0,durationTicks:3840}],
  chords:roots.map((r,i)=>chord(i*960,[r,r+4,r+7])),noteEvents:roots.map((r,i)=>note(i*960,r))});
// A fake editor: export and snapshot return its current document; importHarmony records and adopts text.
function editor(doc) {
  const imports=[];
  const call=async(op,payload)=>{
    if(op==='export') return structuredClone(doc);
    if(op==='snapshot') return {native:true,doc:structuredClone(doc)};
    if(op==='importHarmony') { imports.push(JSON.parse(payload.text)); return {}; }
    throw Error(op);
  };
  return {call,imports,set:d=>{doc=d}};
}
const create=(storage=store())=>Harmonia.harmonySync.create({storage});

test('leave publishes only on musical change',async()=>{
  const sync=create(), cube=editor(mse([60]));
  assert.deepEqual(await sync.leave('cube',cube.call),{published:true,revision:1});
  cube.set(mse([60],{title:'renamed'}));
  assert.deepEqual(await sync.leave('cube',cube.call),{published:false,revision:1});
  cube.set(mse([62]));
  assert.deepEqual(await sync.leave('cube',cube.call),{published:true,revision:2});
});

test('leave with empty export at revision 0 publishes nothing',async()=>{
  const sync=create(), cube=editor({...mse(),chords:[],noteEvents:[]});
  assert.deepEqual(await sync.leave('cube',cube.call),{published:false,revision:0});
  assert.equal(sync.head(),null);
});

test('enter loads mse into the other app',async()=>{
  const sync=create(), cube=editor(mse([60,65])), tonnetz=editor(mse());
  await sync.leave('cube',cube.call);
  assert.deepEqual(await sync.enter('tonnetz',tonnetz.call),{loaded:'mse',revision:1});
  assert.equal(tonnetz.imports[0].chords.length,2);
  assert.equal(sync.seen('tonnetz'),1);
});

test('an editor re-rendering the loaded head does not publish',async()=>{
  const sync=create(), cube=editor(mse([60])), tonnetz=editor(mse());
  await sync.leave('cube',cube.call);
  const rendered=mse([60]);
  rendered.noteEvents[0].velocity=64;
  tonnetz.set(rendered);
  await sync.enter('tonnetz',tonnetz.call);
  assert.deepEqual(await sync.leave('tonnetz',tonnetz.call),{published:false,revision:1});
  rendered.noteEvents[0].midi=61;
  assert.equal((await sync.leave('tonnetz',tonnetz.call)).published,true);
});

test('enter skips an app that saw the head',async()=>{
  const sync=create(), cube=editor(mse([60]));
  await sync.leave('cube',cube.call);
  assert.deepEqual(await sync.enter('cube',cube.call),{loaded:'none',revision:1});
  assert.equal(cube.imports.length,0);
});

test('enter loads native when the head came from that app',async()=>{
  const storage=store(), sync=create(storage), cube=editor(mse([60])), tonnetz=editor(mse());
  await sync.leave('cube',cube.call);
  await sync.enter('tonnetz',tonnetz.call);
  tonnetz.set(tonnetz.imports[0]);
  assert.equal((await sync.leave('tonnetz',tonnetz.call)).published,false);
  const fresh=editor(mse()), reloaded=create(storage);
  assert.deepEqual(await reloaded.enter('cube',fresh.call),{loaded:'native',revision:1});
  assert.equal(fresh.imports[0].native,true);
});

test('history keeps 20 revisions and restore republishes one',async()=>{
  const sync=create(), cube=editor(mse()), tonnetz=editor(mse());
  for(let i=0;i<25;i++) { cube.set(mse([40+i])); await sync.leave('cube',cube.call); }
  const history=sync.history();
  assert.equal(history.length,20);
  assert.deepEqual(history.map(h=>h.revision).slice(0,2),[25,24]);
  assert.equal(history.at(-1).revision,6);
  assert.ok(history.every(h=>h.origin==='cube' && typeof h.at==='string'));
  assert.deepEqual(await sync.restore(10,'tonnetz',tonnetz.call),{loaded:'mse',revision:26});
  assert.equal(tonnetz.imports[0].chords[0].resolvedMidiNotes[0],49);
  assert.equal(sync.head().origin,'cube');
  const fresh=editor(mse());
  assert.equal((await sync.enter('cube',fresh.call)).loaded,'native');
  await assert.rejects(sync.restore(1,'cube',cube.call),/Unknown revision 1/);
});

test('adopt publishes a file progression and loads it',async()=>{
  const sync=create(), cube=editor(mse([60]));
  await sync.leave('cube',cube.call);
  assert.deepEqual(await sync.adopt(mse([50]),'cube',cube.call),{loaded:'mse',revision:2});
  assert.equal(cube.imports[0].chords[0].resolvedMidiNotes[0],50);
  assert.equal(sync.head().origin,'file');
});

test('state survives a new instance on the same storage',async()=>{
  const storage=store(), sync=create(storage), cube=editor(mse([60]));
  await sync.leave('cube',cube.call);
  cube.set(mse([62]));
  await sync.leave('cube',cube.call);
  const again=create(storage);
  assert.equal(again.head().revision,2);
  assert.equal(again.head().digest,sync.head().digest);
  assert.deepEqual(again.history().map(h=>h.revision),[2,1]);
  assert.equal(again.seen('cube'),undefined);
});

test('digest ignores ids, titles and order of equal-time events',()=>{
  const {digest}=create(), a=mse([60,64]), b=structuredClone(a);
  b.metadata.title='other';
  b.chords.reverse();
  b.noteEvents.reverse();
  for(const x of [...b.chords,...b.noteEvents,...b.sections]) x.id='changed';
  assert.equal(digest(a),digest(b));
  b.noteEvents[0].velocity=10;
  assert.notEqual(digest(a),digest(b));
});

test('sync carries the progression, not notes rendered from its chords',async()=>{
  const doc=mse([60,65]);
  doc.chords[0].noteEventIds=[doc.noteEvents[0].id];
  doc.noteEvents[1].chordId=doc.chords[1].id;
  doc.noteEvents.push({...note(0,48),id:'bass'});
  const sync=create(), cube=editor(doc), tonnetz=editor(mse());
  await sync.leave('cube',cube.call);
  await sync.enter('tonnetz',tonnetz.call);
  const sent=tonnetz.imports[0];
  assert.deepEqual(sent.noteEvents.map(n=>n.id),['bass']);
  assert.ok(sent.chords.every(c=>!c.noteEventIds));
  assert.deepEqual(sent.chords.map(c=>c.resolvedMidiNotes),[[60,64,67],[65,69,72]]);
  doc.noteEvents[0].velocity=10;
  assert.equal((await sync.leave('cube',cube.call)).published,false,'a groove change alone is not a new progression');
});

const withPatterns=(m,patterns)=>({...m,extensions:{harmonia:{patterns}}});

test('digest changes when only a pattern or lock changes',()=>{
  const base=mse([60]);
  const a=create().digest(withPatterns(base,{v:1,chords:[{startTick:0,pattern:{id:'x'},locked:false}]}));
  const b=create().digest(withPatterns(base,{v:1,chords:[{startTick:0,pattern:{id:'y'},locked:false}]}));
  const c=create().digest(withPatterns(base,{v:1,chords:[{startTick:0,pattern:{id:'x'},locked:true}]}));
  assert.notEqual(a,b);
  assert.notEqual(a,c);
  assert.notEqual(a,create().digest(base));
});

test('progression keeps extensions.harmonia',()=>{
  const m=withPatterns(mse([60]),{v:1});
  assert.deepEqual(Harmonia.harmonySync.progression(m).extensions.harmonia,{patterns:{v:1}});
});

test('leave publishes a pattern-only change',async()=>{
  let ext={v:1,chords:[{startTick:0,pattern:{id:'x'}}]};
  const sync=Harmonia.harmonySync.create({storage:store(),decorate:m=>withPatterns(m,ext)});
  const cube=editor(mse([60]));
  assert.deepEqual(await sync.leave('cube',cube.call),{published:true,revision:1});
  assert.deepEqual(await sync.leave('cube',cube.call),{published:false,revision:1});
  ext={v:1,chords:[{startTick:0,pattern:{id:'y'}}]};
  assert.deepEqual(await sync.leave('cube',cube.call),{published:true,revision:2});
  assert.equal(sync.head().mse.extensions.harmonia.patterns.chords[0].pattern.id,'y');
});

test('a run of pattern edits replaces its own head and keeps earlier revisions',async()=>{
  let ext={v:1,chords:[{startTick:0,pattern:{id:'p0'}}]};
  const sync=Harmonia.harmonySync.create({storage:store(),decorate:m=>withPatterns(m,ext)});
  const cube=editor(mse([60])), tonnetz=editor(mse());
  for(const r of [60,62,64]) { cube.set(mse([r])); await sync.leave('cube',cube.call); }
  const musical=sync.history().map(h=>h.revision);
  for(let i=1;i<=25;i++) {
    ext={v:1,chords:[{startTick:0,pattern:{id:'p'+i}}]};
    assert.equal((await sync.leave('cube',cube.call)).published,true);
  }
  const history=sync.history();
  assert.equal(history.length,4);
  assert.deepEqual(history.slice(1).map(h=>h.revision),musical);
  assert.equal(sync.head().mse.extensions.harmonia.patterns.chords[0].pattern.id,'p25');
  // Another editor still loads the replaced head.
  assert.equal((await sync.enter('tonnetz',tonnetz.call)).loaded,'mse');
  // A pattern edit from another app, or a musical edit, appends again.
  ext={v:1,chords:[{startTick:0,pattern:{id:'t1'}}]};
  tonnetz.set(mse([64]));
  await sync.leave('tonnetz',tonnetz.call);
  assert.equal(sync.history().length,5);
  cube.set(mse([65]));
  await sync.leave('cube',cube.call);
  assert.equal(sync.history().length,6);
});

test('a replaced pattern-only head keeps the other editor native snapshot',async()=>{
  let ext={v:1,chords:[{startTick:0,pattern:{id:'p0'}}]};
  const sync=Harmonia.harmonySync.create({storage:store(),decorate:m=>withPatterns(m,ext)});
  const cube=editor(mse([60])), tonnetz=editor(mse());
  await sync.leave('cube',cube.call);
  await sync.enter('tonnetz',tonnetz.call);
  await sync.leave('tonnetz',tonnetz.call);
  assert.ok(sync.head().natives.tonnetz);
  ext={v:1,chords:[{startTick:0,pattern:{id:'p1'}}]};
  await sync.leave('cube',cube.call);
  await sync.enter('tonnetz',tonnetz.call);
  await sync.leave('tonnetz',tonnetz.call);
  assert.ok(sync.head().natives.tonnetz);
  ext={v:1,chords:[{startTick:0,pattern:{id:'p2'}}]};
  const before=sync.head().revision;
  await sync.leave('cube',cube.call);
  const head=sync.head();
  assert.equal(head.revision,before+1);
  assert.ok(head.natives.cube && head.natives.tonnetz);
  assert.equal(head.natives.tonnetz.revision,head.revision);
});

test('a fingering-only change publishes a revision',async()=>{
  const plain={sections:[{id:'s1',name:'A',startTick:0,durationTicks:3840}],
    chords:[{id:'c1',startTick:0,durationTicks:1920,symbol:'C',resolvedMidiNotes:[48,55,64]},{id:'c2',startTick:1920,durationTicks:1920,symbol:'G',resolvedMidiNotes:[43,50,59]}],
    noteEvents:[{id:'n1',midi:48,startTick:0,durationTicks:960,velocity:90,trackId:'t',channel:0}],extensions:{harmonia:{patterns:null}}};
  // The digest of a progression without fingerings is unchanged from before fingerings existed (1b0e0c3).
  assert.equal(create().digest(plain),'[[["A",0,3840]],[[0,48,1920,"C","48,55,64"],[1920,43,1920,"G","43,50,59"]],[[0,48,960,90,"t",0]],"null"]');
  const sync=create(), cube=editor(plain);
  await sync.leave('cube',cube.call);
  // Same sounding notes, now fingered on the fretboard: a new revision.
  const fingered=structuredClone(plain);
  fingered.chords[0].extensions={harmonia:{fingered:{v:1,midis:[48,55,64],frets:[null,3,5,null,5,null],key:'0,4,7/0'}}};
  cube.set(fingered);
  assert.deepEqual(await sync.leave('cube',cube.call),{published:true,revision:2});
  assert.equal(sync.head().patternOnly,undefined);
  // Only the frets change: still a new revision.
  fingered.chords[0].extensions.harmonia.fingered.frets=[8,7,5,null,null,null];
  assert.deepEqual(await sync.leave('cube',cube.call),{published:true,revision:3});
  assert.deepEqual(await sync.leave('cube',cube.call),{published:false,revision:3});
});

test('digest changes when only the meter changes',()=>{
  const four=mse([60]), three={...structuredClone(four),timeSignatureMap:[{tick:0,numerator:3,denominator:4}]};
  const {digest}=create();
  assert.notEqual(digest(four),digest(three));
  assert.equal(digest(four),digest({...structuredClone(four),timeSignatureMap:[{tick:0,numerator:4,denominator:4}]}));
});

test('leave publishes a meter-only change as music',async()=>{
  const sync=create(), doc=mse([60]), cube=editor(doc);
  await sync.leave('cube',cube.call);
  cube.set({...structuredClone(doc),timeSignatureMap:[{tick:0,numerator:3,denominator:4}]});
  await sync.leave('cube',cube.call);
  assert.equal(sync.head().revision,2);
  assert.ok(!sync.head().patternOnly);
});

test('digest carries the capo only when it is not 0',()=>{
  const {digest}=create(), base=mse([60,64]);
  const capo=n=>Harmonia.fingering.withCapo(base,n);
  assert.equal(digest(capo(0)),digest(base));
  assert.notEqual(digest(capo(2)),digest(base));
  assert.notEqual(digest(capo(2)),digest(capo(3)));
});
test('an older document carrying only a native capo digests as that capo',()=>{
  const {digest}=create(), base=mse([60,64]);
  const native={...base,extensions:{...base.extensions,circleOfFifths:{capo:2}}};
  assert.equal(digest(native),digest(Harmonia.fingering.withCapo(base,2)));
});

test('a publish from one editor keeps the other editors\' snapshots at their older revisions',async()=>{
  const sync=create(), cube=editor(mse([60])), tab=editor(mse());
  await sync.leave('cube',cube.call);
  await sync.enter('tab',tab.call);
  tab.set(tab.imports[0]);
  await sync.leave('tab',tab.call);
  assert.equal(sync.head().natives.tab.revision,1);
  cube.set(mse([62]));
  await sync.leave('cube',cube.call);
  const head=sync.head();
  assert.equal(head.revision,2);
  assert.equal(head.natives.cube.revision,2);
  assert.equal(head.natives.tab?.revision,1,'carried forward, still at its own revision');
  assert.equal(head.natives.tab.snapshot.native,true);
});

test('an editor with owned tracks loads its older snapshot, then the new progression',async()=>{
  const storage=store(), sync=Harmonia.harmonySync.create({storage,owned:['tab']});
  const cube=editor(mse([60])), tab=editor(mse()), tonnetz=editor(mse());
  await sync.leave('cube',cube.call);
  await sync.enter('tab',tab.call);
  await sync.enter('tonnetz',tonnetz.call);
  tab.set(tab.imports[0]);
  await sync.leave('tab',tab.call);
  tonnetz.set(tonnetz.imports[0]);
  await sync.leave('tonnetz',tonnetz.call);
  cube.set(mse([62]));
  await sync.leave('cube',cube.call);
  const reloaded=Harmonia.harmonySync.create({storage,owned:['tab']}), fresh=editor(mse()), other=editor(mse());
  assert.deepEqual(await reloaded.enter('tab',fresh.call),{loaded:'mse',revision:2});
  assert.equal(fresh.imports.length,2);
  assert.equal(fresh.imports[0].native,true,'its own tracks first');
  assert.equal(fresh.imports[1].chords[0].resolvedMidiNotes[0],62,'then the progression they slide with');
  await reloaded.enter('tonnetz',other.call);
  assert.equal(other.imports.length,1,'an editor without owned tracks ignores its older snapshot');
  assert.equal(other.imports[0].chords[0].resolvedMidiNotes[0],62);
});

test('restore keeps a carried-forward snapshot at its older revision',async()=>{
  const sync=create(), cube=editor(mse([60])), tab=editor(mse());
  await sync.leave('cube',cube.call);
  await sync.enter('tab',tab.call);
  tab.set(tab.imports[0]);
  await sync.leave('tab',tab.call);
  cube.set(mse([62]));
  await sync.leave('cube',cube.call);
  await sync.restore(2,'cube',cube.call);
  const head=sync.head();
  assert.equal(head.revision,3);
  assert.equal(head.natives.cube.revision,3);
  assert.equal(head.natives.tab.revision,1);
});

test('adopt keeps a file\'s native snapshots, never current, for the owned editor alone',async()=>{
  const sync=Harmonia.harmonySync.create({storage:store(),owned:['tab']}), tab=editor(mse()), cube=editor(mse());
  const natives={tab:{revision:4,snapshot:{native:true}},cube:{revision:4,snapshot:{native:true}},bad:null,worse:{revision:4}};
  assert.deepEqual(await sync.adopt(mse([50]),'cube',cube.call,undefined,natives),{loaded:'mse',revision:1});
  assert.equal(cube.imports.length,1,'a non-owned editor loads only the progression');
  assert.equal(cube.imports[0].chords[0].resolvedMidiNotes[0],50);
  assert.deepEqual(Object.keys(sync.head().natives).sort(),['cube','tab'],'malformed entries are dropped');
  assert.equal(sync.head().natives.tab.revision,0,'not current for the new head');
  await sync.enter('tab',tab.call);
  assert.equal(tab.imports.length,2);
  assert.equal(tab.imports[0].native,true,'its own tracks first');
  assert.equal(tab.imports[1].chords[0].resolvedMidiNotes[0],50,'then the file progression');
});

test('an owned editor with no chords leaves the head alone; another editor can still clear it',async()=>{
  const sync=Harmonia.harmonySync.create({storage:store(),owned:['tab']});
  const cube=editor(mse([60,62,64,65,67,69])), tab=editor({...mse(),chords:[],noteEvents:[]});
  await sync.leave('cube',cube.call);
  await sync.enter('tab',tab.call);
  assert.deepEqual(await sync.leave('tab',tab.call),{published:false,revision:1});
  assert.equal(sync.head().mse.chords.length,6);
  assert.equal(sync.head().natives.tab.revision,0,'its snapshot is never current');
  cube.set({...mse(),chords:[],noteEvents:[]});
  assert.deepEqual(await sync.leave('cube',cube.call),{published:true,revision:2});
  assert.equal(sync.head().mse.chords.length,0);
});

test('an owned editor with no head publishes an empty progression once, its snapshot current',async()=>{
  const sync=Harmonia.harmonySync.create({storage:store(),owned:['tab']}), tab=editor({...mse(),chords:[],noteEvents:[]});
  assert.deepEqual(await sync.leave('tab',tab.call),{published:true,revision:1});
  assert.equal(sync.head().natives.tab.revision,1);
  assert.deepEqual(await sync.leave('tab',tab.call),{published:false,revision:1},'a revisit publishes nothing');
  assert.equal(sync.head().natives.tab.revision,1);
});

test('an owned editor with no head and no tracks of its own publishes nothing',async()=>{
  const sync=Harmonia.harmonySync.create({storage:store(),owned:['tab']}), tab=editor({...mse(),chords:[],noteEvents:[]});
  const call=async op=>op==='snapshot' ? {owned:false} : tab.call(op);
  assert.deepEqual(await sync.leave('tab',call),{published:false,revision:0});
  assert.equal(sync.head(),null,'the next editor keeps its own starting progression');
});

test('a file with no snapshot for an owned editor leaves it blank before the progression',async()=>{
  const sync=Harmonia.harmonySync.create({storage:store(),owned:['tab']}), tab=editor(mse([60]));
  await sync.adopt(mse([62]),'tab',tab.call);
  assert.deepEqual(tab.imports[0],{blank:true});
  assert.equal(tab.imports[1].chords[0].resolvedMidiNotes[0],62);
  const again=editor(mse([60]));
  await sync.adopt(mse([64]),'tab',again.call,null,{tab:{revision:3,snapshot:{native:true}}});
  assert.deepEqual(again.imports[0],{native:true},'a file\'s own snapshot still comes first');
});

test('an as-played chord keeps its notes through the progression',()=>{
  const doc=mse([60,62]);
  doc.chords[0]={...doc.chords[0],asPlayed:true,noteEventIds:[doc.noteEvents[0].id]};
  doc.noteEvents[0].chordId=doc.chords[0].id;
  doc.chords[1].noteEventIds=[doc.noteEvents[1].id];
  doc.noteEvents[1].chordId=doc.chords[1].id;
  const out=Harmonia.harmonySync.progression(doc);
  assert.deepEqual(out.chords[0].noteEventIds,[doc.noteEvents[0].id]);
  assert.equal(out.chords[1].noteEventIds,undefined,'a rendered chord drops its notes');
  assert.deepEqual(out.noteEvents.map(n=>n.id),[doc.noteEvents[0].id]);
});

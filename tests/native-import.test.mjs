import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {host} from './host.mjs';
import '../site/shared/exchange/session.js';
import '../site/adapters/cube-runtime.js';
import '../site/shared/exchange/compare.js';
import '../site/shell/harmony-sync.js';

const controls={cube:'#btnAddCurrent',tonnetz:'#addCustomToProgBtn'};
const editors=[];
async function open(app) {
  const editor=await host(app);
  editors.push(editor);
  editor.call('activate');
  return editor;
}
after(()=>{
  for(const h of editors) h.close();
  assert.deepEqual(editors.flatMap(h=>h.errors),[]);
});
const load=(h,doc)=>h.call('importHarmony',{text:JSON.stringify(doc)});
// Tonnetz's importer materializes note ids and resolved MIDI on each step; both are derived.
const authored=sections=>JSON.parse(JSON.stringify(sections,(k,v)=>k==='noteEventIds'||k==='resolvedMidiNotes'?undefined:v));
const sounding=notes=>notes.map(n=>[n.midi,n.startTick,n.durationTicks].join()).sort();

for(const app of ['cube','tonnetz']) test(app+' native snapshot round-trips',async()=>{
  const source=await open(app);
  for(let i=0;i<3;i++) source.click(controls[app]);
  const snap=source.call('snapshot');
  const target=await open(app);
  load(target,snap);
  assert.deepEqual(authored(target.call('snapshot').sections),authored(snap.sections));
  assert.deepEqual(target.call('export').chords.map(c=>c.resolvedMidiNotes),
    source.call('export').chords.map(c=>c.resolvedMidiNotes));
});

for(const [from,to] of [['cube','tonnetz'],['tonnetz','cube']]) test(from+' mse enters '+to+' with notes preserved',async()=>{
  const source=await open(from);
  load(source,Harmonia.cube.reference());
  const mse=source.call('export'), target=await open(to);
  load(target,mse);
  const statuses=Harmonia.compareNotes(mse.noteEvents,target.call('export').noteEvents).map(r=>r.status);
  assert.ok(statuses.length>0);
  assert.deepEqual([...new Set(statuses)],['preserved']);
});

test('tonnetz seventh chord survives import into cube',async()=>{
  const ref=Harmonia.cube.reference(), first=ref.chords[0];
  Object.assign(first,{symbol:'C7',quality:'dom7',pitchClasses:[0,4,7,10],resolvedMidiNotes:[60,64,67,70]});
  ref.noteEvents.find(n=>n.id==='ref_ev_2').midi=64;
  ref.noteEvents.push({...ref.noteEvents[0],id:'ref_ev_7th',midi:70});
  first.noteEventIds.push('ref_ev_7th');
  const tonnetz=await open('tonnetz');
  load(tonnetz,ref);
  const mse=tonnetz.call('export'), cube=await open('cube');
  assert.ok(mse.noteEvents.some(n=>n.midi===70));
  load(cube,mse);
  assert.deepEqual(sounding(cube.call('export').noteEvents),sounding(mse.noteEvents));
  assert.deepEqual([...tonnetz.errors,...cube.errors],[]);
});

test('empty mse imports without error',async()=>{
  const empty={...Harmonia.cube.reference(),chords:[],noteEvents:[]};
  for(const app of ['cube','tonnetz']) {
    const h=await open(app);
    load(h,empty);
    assert.equal(h.call('export').chords.length,0,app);
  }
});

test('tonnetz literal octave shift survives import into cube',async()=>{
  const tonnetz=await open('tonnetz');
  load(tonnetz,Harmonia.cube.reference());
  tonnetz.click('#modeLiteralBtn');
  tonnetz.click('[data-td-shift="12"]');
  const mse=tonnetz.call('export'), cube=await open('cube');
  assert.deepEqual(mse.chords[0].resolvedMidiNotes,[72,75,79]);
  load(cube,mse);
  assert.deepEqual(cube.call('export').chords[0].resolvedMidiNotes,[72,75,79]);
  assert.deepEqual(sounding(cube.call('export').noteEvents),sounding(mse.noteEvents));
});

test('a chord progression without rendered notes keeps the literal octave',async()=>{
  const tonnetz=await open('tonnetz');
  load(tonnetz,Harmonia.cube.reference());
  tonnetz.click('#modeLiteralBtn');
  tonnetz.click('[data-td-shift="12"]');
  const cube=await open('cube');
  load(cube,Harmonia.harmonySync.progression(tonnetz.call('export')));
  assert.deepEqual(cube.call('export').chords[0].resolvedMidiNotes,[72,75,79]);
  const back=await open('tonnetz');
  load(back,Harmonia.harmonySync.progression(cube.call('export')));
  assert.deepEqual(back.call('export').chords[0].resolvedMidiNotes,[72,75,79]);
});

for(const [app,select,value] of [['cube','#selInstrument','guitar'],['tonnetz','#instrumentSelect','guitar']]) test(app+' instrument select switches instrument',async()=>{
  const h=await open(app), node=h.w.document.querySelector(select);
  node.value=value;
  node.dispatchEvent(new h.w.Event('change'));
  assert.deepEqual(h.errors,[]);
  if(app==='cube') assert.notEqual(h.w.document.querySelector('#sampleStatusBadge').textContent,'Web Audio Synth','guitar has a sample bank');
});

test('cube arpeggio options stagger the chord notes',async()=>{
  const h=await open('cube');
  h.click('#btnAddCurrent');
  const node=h.w.document.querySelector('#selArp');
  const chords=h.w.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance').chords.length;
  const starts=()=>new Set(h.w.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance').noteEvents.map(n=>n.startTick)).size;
  assert.equal(starts(),chords,'block');
  for(const option of [...node.options].slice(1)) {
    node.value=option.value;
    node.dispatchEvent(new h.w.Event('change'));
    assert.ok(starts()>chords,option.textContent);
  }
});

test('fifths imports cube voicings exactly',async()=>{
  const cube=await open('cube');
  load(cube,Harmonia.cube.reference());
  for(let i=0;i<2;i++) cube.click(controls.cube);
  const before=cube.call('export').chords.map(c=>c.resolvedMidiNotes);
  assert.ok(before.length>=3);
  const fifths=await open('fifths');
  load(fifths,Harmonia.harmonySync.progression(cube.call('export')));
  const mse=fifths.call('export');
  assert.deepEqual(mse.chords.map(c=>c.resolvedMidiNotes),before);
  const slots=Object.values(fifths.w.eval('state').sections).flat();
  assert.equal(slots.length,before.length);
  assert.ok(slots.every(s=>!s.literalPitchLocked && s.hostVoiced && s.performanceSource==='native'));
  // A round trip back through Cube Dance keeps every voicing.
  const back=await open('cube');
  load(back,Harmonia.harmonySync.progression(mse));
  assert.deepEqual(back.call('export').chords.map(c=>c.resolvedMidiNotes),before);
});

test('fifths keeps host voicings until the user changes the chord',async()=>{
  const cube=await open('cube');
  load(cube,Harmonia.cube.reference());
  const before=cube.call('export').chords.map(c=>c.resolvedMidiNotes);
  const fifths=await open('fifths'), state=()=>fifths.w.eval('state');
  load(fifths,Harmonia.harmonySync.progression(cube.call('export')));
  fifths.click('#voiceLeadBtn');
  assert.deepEqual(fifths.call('export').chords.map(c=>c.resolvedMidiNotes),before);
  // A native snapshot reload keeps the flag.
  const copy=await open('fifths');
  load(copy,fifths.call('snapshot'));
  assert.ok(copy.w.eval('state').sections.A.every(s=>s.hostVoiced));
  state().activeSlotIndex=1;
  const root=fifths.w.document.getElementById('rootSelect');
  root.value=String((state().sections.A[1].rootPc+2)%12);
  root.dispatchEvent(new fifths.w.Event('change'));
  assert.equal(state().sections.A[1].hostVoiced,false);
  assert.ok(state().sections.A[0].hostVoiced);
});

test('a fifths variant chip re-voices a host chord like a native one',async()=>{
  const cube=await open('cube');
  load(cube,Harmonia.cube.reference());
  const shared=Harmonia.harmonySync.progression(cube.call('export'));
  const chip=await open('fifths'), native=await open('fifths');
  for (const e of [chip,native]) {
    load(e,shared);
    const capo=e.w.document.getElementById('capoSelect');
    capo.value='2'; capo.dispatchEvent(new e.w.Event('change'));
    Object.assign(e.w.eval('state'),{activeSlotIndex:1,showHarmonicInspector:true});
    e.w.eval('renderAll()');
  }
  const slot=()=>chip.w.eval('state').sections.A[1];
  assert.ok(slot().hostVoiced);
  const btn=[...chip.w.document.querySelectorAll('.variant-opt-btn')].find(b=>b.dataset.q!==slot().quality);
  assert.ok(btn,'a variant chip is offered');
  btn.click();
  // The native path: the same quality chosen from the quality menu on a chord that was never host-voiced.
  native.w.eval('syncSlotAfterPitchEdit(state.sections.A[1])');
  const q=native.w.document.getElementById('qualitySelect');
  q.value=btn.dataset.q; q.dispatchEvent(new native.w.Event('change'));
  const pick=e=>JSON.parse(JSON.stringify(e.call('export').chords[1]));
  const a=pick(chip), b=pick(native);
  assert.deepEqual(a.resolvedMidiNotes,b.resolvedMidiNotes);
  assert.deepEqual(a.pitchClasses,b.pitchClasses);
  assert.equal(a.symbol,b.symbol);
  const s=slot();
  assert.equal(s.capoBakedIn,false);
  assert.equal(s.voicingMode,'caged');
  assert.equal(s.hostVoiced,false);
});

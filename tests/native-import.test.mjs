import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {host} from './host.mjs';
import '../site/shared/exchange/session.js';
import '../site/adapters/cube-runtime.js';
import '../site/shared/exchange/compare.js';
import '../site/shell/harmony-sync.js';
import '../site/shell/chord-ids.js';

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

// A shared progression built by hand: each section lists [symbol, midis, beats] chords, packed end to end.
function shared(spec) {
  const sections=[], chords=[];
  let tick=0;
  spec.forEach((sec,si)=>{
    const id='sec_'+si, startTick=tick;
    sec.chords.forEach(([symbol,midi,beats],ci)=>{
      chords.push({id:`ch_${si}_${ci}`,trackId:'trk_chords',sectionId:id,role:'authored',startTick:tick,durationTicks:beats*960,
        symbol,rootPitchClass:midi[0]%12,quality:symbol.endsWith('m')?'min':'maj',bassPitchClass:midi[0]%12,
        pitchClasses:[...new Set(midi.map(m=>m%12))].sort((a,b)=>a-b),resolvedMidiNotes:midi});
      tick+=beats*960;
    });
    sections.push({id,name:sec.name,startTick,durationTicks:tick-startTick});
  });
  return {format:'MusicStudioExchange',schemaVersion:'1.0.0',
    metadata:{title:'Shared',ticksPerQuarter:960,bpm:96,timeSignature:{numerator:4,denominator:4}},
    tempoMap:[{tick:0,bpm:96}],timeSignatureMap:[{tick:0,numerator:4,denominator:4}],sections,
    tracks:[{id:'trk_chords',name:'Chords',role:'chords',channel:0}],chords,noteEvents:[],automation:[],markers:[],extensions:{}};
}
const C=['C',[48,52,55,60,64],4], F=['F',[53,57,60,65],4], G=['G',[43,47,50,55,59,67],4], Am=['Am',[45,52,57,60,64],4];
const beats=(chord,n)=>[chord[0],chord[1],n];
const shape=mse=>mse.chords.map(c=>[c.startTick,c.durationTicks,c.rootPitchClass,c.resolvedMidiNotes]);

test('fifths keeps 1, 3 and 6 beat chords through a round trip',async()=>{
  const doc=shared([{name:'Verse',chords:[beats(C,1),beats(F,3),beats(G,6)]}]);
  assert.deepEqual(doc.chords.map(c=>c.durationTicks),[960,2880,5760]);
  const fifths=await open('fifths');
  load(fifths,doc);
  assert.deepEqual(shape(fifths.call('export')),shape(doc));
  // Each slot holds its length in bars of 4/4, so beat lengths survive edits that rebuild the slot.
  const bars=e=>[...e.w.eval('state').sections.A.map(s=>s.bars)];
  assert.deepEqual(bars(fifths),[0.25,0.75,1.5]);
  // A native snapshot reload keeps the beat lengths.
  const copy=await open('fifths');
  load(copy,fifths.call('snapshot'));
  assert.deepEqual(bars(copy),[0.25,0.75,1.5]);
  assert.deepEqual(copy.call('export').chords.map(c=>c.durationTicks),[960,2880,5760]);
  const back=await open('cube');
  load(back,Harmonia.harmonySync.progression(copy.call('export')));
  assert.deepEqual(back.call('export').chords.map(c=>c.durationTicks),[960,2880,5760]);
});

test('sections beyond D survive a Circle of Fifths edit',async()=>{
  const doc=shared(['Intro','Verse','Pre','Hook','Bridge','Tag'].map((name,i)=>({name,chords:[[C,F,G,Am][i%4],beats([F,G,Am,C][i%4],2)]})));
  const fifths=await open('fifths'), state=()=>fifths.w.eval('state');
  load(fifths,doc);
  Object.assign(state(),{activeSection:'B',activeSlotIndex:0});
  const root=fifths.w.document.getElementById('rootSelect');
  root.value=String((state().sections.B[0].rootPc+2)%12);
  root.dispatchEvent(new fifths.w.Event('change'));
  const mse=fifths.call('export');
  assert.notDeepEqual(mse.chords.find(c=>c.startTick===doc.chords[2].startTick).resolvedMidiNotes,doc.chords[2].resolvedMidiNotes);
  const extra=new Set(['sec_4','sec_5']);
  // Every export gives its chords a stable id (site/shell/chord-ids.js); the chords are otherwise untouched.
  const bare=({extensions,...c})=>{const {cid,...harmonia}=extensions?.harmonia||{}, rest={...extensions,harmonia};
    if(!Object.keys(harmonia).length) delete rest.harmonia;
    return Object.keys(rest).length?{...c,extensions:rest}:c;};
  const pick=m=>JSON.parse(JSON.stringify({sections:m.sections.filter(s=>extra.has(s.id)),chords:m.chords.filter(c=>extra.has(c.sectionId)).map(bare)}));
  assert.equal(mse.sections.length,6);
  assert.deepEqual(pick(mse),pick(doc));
});

test('section names round-trip through fifths',async()=>{
  const names=['Intro','Verse','Hook','Tag'];
  const doc=shared(names.map((name,i)=>({name,chords:[[C,F,G,Am][i]]})));
  const fifths=await open('fifths');
  load(fifths,doc);
  assert.deepEqual(fifths.call('export').sections.map(s=>s.name),names);
  // Circle of Fifths keeps its own labels on screen.
  assert.equal(fifths.w.document.getElementById('secABtn').textContent,'Verse (A)');
  const copy=await open('fifths');
  load(copy,fifths.call('snapshot'));
  assert.deepEqual(copy.call('export').sections.map(s=>s.name),names);
});

// A fingered chord (Task 6) lives on its step, so the native snapshot carries it and plays it exactly.
for(const app of ['cube','tonnetz']) test(app+' native snapshot keeps a fingered chord',async()=>{
  const doc=Harmonia.cube.reference();
  const first=doc.chords.slice().sort((a,b)=>a.startTick-b.startTick)[0];
  const midis=[...first.resolvedMidiNotes].sort((a,b)=>a-b).slice(0,2);
  const fingered={v:1,midis,frets:null,key:'fixture'};
  first.extensions={...first.extensions,harmonia:{...first.extensions?.harmonia,fingered}};
  const source=await open(app);
  load(source,doc);
  const snap=source.call('snapshot');
  const target=await open(app);
  load(target,snap);
  const out=target.call('export').chords.find(c=>c.startTick===first.startTick);
  assert.deepEqual(out.extensions?.harmonia?.fingered,fingered);
  assert.deepEqual(out.resolvedMidiNotes,midis);
  assert.deepEqual(target.call('chords').find(c=>c.startTick===first.startTick).midi,midis);
});

const cidsOf=mse=>mse.chords.map(c=>c.extensions?.harmonia?.cid??null);
test('fifths chords added natively keep their own cids when a chord before them is deleted',async()=>{
  const fifths=await open('fifths');
  load(fifths,shared([{name:'Verse',chords:[C,F]}]));
  const [a,b]=cidsOf(fifths.call('export'));
  fifths.w.eval("addChordFromCircle(7,'maj'); addChordFromCircle(9,'min')");
  const [,,x,y]=cidsOf(fifths.call('export'));
  assert.equal(new Set([a,b,x,y]).size,4);
  fifths.w.eval('state.sections.A.splice(0,1); renderAll()');
  assert.deepEqual(cidsOf(fifths.call('export')),[b,x,y]);
});

test('a fifths chord inserted natively before an imported ch_1 gets a new cid',async()=>{
  const doc=shared([{name:'Verse',chords:[C,F]}]);
  doc.chords.forEach((c,i)=>c.id='ch_'+(i+1));
  const fifths=await open('fifths');
  load(fifths,doc);
  const before=cidsOf(fifths.call('export'));
  fifths.w.eval("state.sections.A.unshift(createSlot(7,'maj')); renderAll()");
  const after=cidsOf(fifths.call('export'));
  assert.deepEqual(after.slice(1),before);
  assert.ok(after[0] && !before.includes(after[0]));
});

test('a legacy head without cids gains one shared set before any editor enters',async()=>{
  const cube=await open('cube');
  load(cube,Harmonia.cube.reference());
  const strip=m=>JSON.parse(JSON.stringify(m,(k,v)=>k==='cid'||k==='hostCids'?undefined:v));
  const mse=strip(Harmonia.harmonySync.progression(cube.call('export')));
  const legacy={entries:[{revision:1,origin:'cube',mse,digest:Harmonia.harmonySync.create({}).digest(mse),at:'2026-01-01T00:00:00Z',
    natives:{cube:{revision:1,snapshot:strip(cube.call('snapshot'))}}}]};
  const m=new Map([['harmonia.harmony.head',JSON.stringify(legacy)]]);
  const sync=Harmonia.harmonySync.create({storage:{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v))}});
  const head=cidsOf(sync.head().mse);
  assert.equal(new Set(head.filter(Boolean)).size,mse.chords.length);
  const editors={cube:await open('cube'),tonnetz:await open('tonnetz')};
  for(const app of ['cube','tonnetz']) {
    const h=editors[app], call=async(op,payload)=>h.call(op,payload);
    assert.equal((await sync.enter(app,call)).loaded,app==='cube'?'native':'mse');
    assert.deepEqual(cidsOf(h.call('export')),head,app+' exports the head cids');
    assert.deepEqual(await sync.leave(app,call),{published:false,revision:1});
  }
  assert.deepEqual(cidsOf(JSON.parse(m.get('harmonia.harmony.head')).entries[0].mse),head);
});

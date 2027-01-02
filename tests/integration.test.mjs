import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {host} from './host.mjs';
import {runtime} from '../scripts/runtime.mjs';
import {readMidi} from './smf.mjs';
import '../site/shared/exchange/session.js';
import '../site/adapters/cube-runtime.js';
import '../site/adapters/tonnetz-runtime.js';
import '../site/adapters/route.js';
import '../site/shared/exchange/validate.js';
import '../site/shared/exchange/compare.js';
import '../site/shell/transfer.js';
import '../site/shell/harmony-sync.js';

const editors=[];
async function open(app='tonnetz') {
  const editor=await host(app);
  editors.push(editor);
  return editor;
}
after(()=>{
  for(const h of editors) h.close();
  assert.deepEqual(editors.flatMap(h=>h.errors),[]);
});
const cube=await open('cube'), target=await open();
const ref=Harmonia.cube.reference();
const encode=doc=>new TextEncoder().encode(JSON.stringify(doc));
const preview=doc=>Harmonia.createSession('cube','tonnetz').load(new Blob([encode(doc)]));
const live=h=>h.call('export');
const notes=h=>live(h).noteEvents;
const snapshot=h=>h.call('snapshot');
const stage=(h,doc)=>Harmonia.transfer.stage({call:h.call,dispose:h.close},{bytes:encode(doc),transaction:'test'});
const imported=async doc=>{
  const h=await open();
  await stage(h,doc);
  h.call('activate');
  return h;
};

function unusual() {
  const doc=Harmonia.cube.reference();
  doc.metadata.title='Doubled high voices';
  doc.tempoMap.push({tick:1440,bpm:129});
  doc.automation=[{trackId:'trk_chords',tick:30,parameter:'cc64',value:127}];
  const pitches=[72,87,87];
  doc.chords[0].resolvedMidiNotes=pitches;
  doc.chords[0].durationTicks=1440;
  doc.chords[1].startTick=1440;
  doc.chords[1].durationTicks=2400;
  doc.noteEvents.slice(0,3).forEach((n,i)=>{
    n.midi=pitches[i];
    n.durationTicks=1200+i*95;
    n.velocity=43+i*20;
  });
  doc.noteEvents.slice(3,6).forEach(n=>{n.startTick=1440;n.durationTicks=2400});
  return doc;
}

test('IT01 Cube Dance boot and seeded graph',()=>{
  assert.equal(cube.w.__CUBEDANCE_STUDIO__.APP_VERSION,'1.2.1');
  assert.equal(live(cube).chords.length,4);
});
test('IT02 Tonnetz boot',()=>assert.equal(target.w.TonnetzFileExchange.PPQ,960));
test('IT03 ready and capabilities',()=>{
  for(const h of [cube,target]) {
    const ready=h.messages.find(m=>m.type==='ready');
    assert.equal(ready.protocol,'harmonia/1');
    assert.ok(ready.value.capabilities.includes('snapshot'));
    assert.equal(ready.value.playing,false);
  }
});
test('IT04 compose and export using Cube Dance',()=>{
  cube.call('activate');
  cube.click('#btnAddCurrent');
  assert.equal(snapshot(cube).format,'CubeDanceNativeProject');
  assert.equal(live(cube).metadata.exportProfile,'complete_performance');
  assert.equal(live(cube).chords.length,5);
});
test('IT05 in-memory Cube export through preview and Tonnetz',async()=>{
  const original=live(cube);
  assert.deepEqual(Harmonia.transfer.preflight(await preview(original)),[]);
  const h=await imported(original);
  assert.equal(notes(h).length,original.noteEvents.length);
});
test('IT06 cancel leaves both unchanged',()=>{
  const before=[notes(cube),notes(target)];
  target.call('preview',{transaction:'a',text:JSON.stringify(ref)});
  target.call('cancel');
  assert.throws(()=>target.call('accept',{transaction:'a'}));
  assert.deepEqual([notes(cube),notes(target)],before);
});
test('IT07 explicit matching acceptance required',()=>{
  target.call('preview',{transaction:'ref',text:JSON.stringify(ref)});
  assert.throws(()=>target.call('accept',{transaction:'wrong'}));
  assert.notEqual(notes(target).length,36);
  assert.equal(target.call('accept',{transaction:'ref'}).completed,true);
});
test('IT08 committed native state owns performance',()=>{
  assert.equal(snapshot(target).projectModel.noteEvents.length,36);
  assert.deepEqual(snapshot(target).preservedExtensions.cubeDance,ref.extensions.cubeDance);
});
test('IT09 section names and order',()=>assert.deepEqual(live(target).sections,ref.sections));
test('IT10 literal chord sequence',()=>assert.deepEqual(live(target).chords.map(c=>c.resolvedMidiNotes),ref.chords.map(c=>c.resolvedMidiNotes)));
test('IT11 exact note multiset',()=>assert.ok(Harmonia.compareNotes(ref.noteEvents,notes(target)).every(r=>r.status==='preserved')));
test('IT12 actual re-export audit',()=>assert.deepEqual(Harmonia.transfer.verify(ref,live(target)),{sections:3,chords:12,notes:36}));
test('IT13 octave, unisons, tempo, automation and irregular durations',async()=>{
  const fixture=unusual(), h=await imported(fixture);
  assert.deepEqual(live(h).tempoMap,fixture.tempoMap);
  assert.deepEqual(live(h).automation,fixture.automation);
  assert.deepEqual(notes(h).slice(0,3).map(n=>n.midi),[72,87,87]);
  for(const delta of [12,-12]) {
    h.click('[data-td-shift="'+delta+'"]');
    assert.equal(notes(h)[0].midi,delta===12?84:72);
    assert.deepEqual(notes(h).slice(3).map(n=>n.midi),fixture.noteEvents.slice(3).map(n=>n.midi));
  }
});
test('IT14 positive and negative pitch edits',()=>{
  target.call('activate');
  target.click('.prog-pill');
  assert.deepEqual([...target.w.__TONNETZ_LAST_AUDITION_MIDI__],[60,63,67]);
  for (const n of [2,-2]) {
    target.click('[data-td-shift="'+n+'"]');
    assert.equal(notes(target)[0].midi,n===2?62:60);
  }
});
test('IT15 geometric and duration changes update only owned notes',()=>{
  const before=notes(target);
  target.click('[data-td-op="P"]');
  assert.deepEqual(notes(target).slice(0,3).map(n=>n.midi),[60,64,67]);
  target.click('.prog-beats');
  assert.equal(notes(target)[0].durationTicks,3840);
  assert.deepEqual(notes(target).slice(3),before.slice(3));
});
test('IT16 undo and redo restore stored events',()=>{
  const edited=notes(target);
  target.click('#undoProgBtn');
  assert.equal(notes(target)[0].durationTicks,1920);
  target.click('#redoProgBtn');
  assert.deepEqual(notes(target),edited);
});
test('IT17 independent documents, add and delete',()=>{
  const original=notes(cube);
  target.click('#addCustomToProgBtn');
  assert.equal(live(target).chords.length,13);
  target.click('.prog-del');
  assert.equal(live(target).chords.length,12);
  assert.ok(!notes(target).some(n=>n.chordId==='ref_ch_1'));
  assert.deepEqual(notes(cube),original);
});
test('IT18 switching preserves live working state',()=>{
  const original=notes(target);
  assert.ok(target.call('deactivate').dirty);
  cube.call('activate');
  cube.call('deactivate');
  target.call('activate');
  assert.deepEqual(notes(target),original);
});
test('IT19 edited destination rejects replacement',()=>{
  const original=notes(target);
  target.call('deactivate');
  assert.throws(()=>target.call('preview',{transaction:'b',text:JSON.stringify(ref)}),/staging/);
  assert.deepEqual(notes(target),original);
});
test('IT20 re-export discrepancy disposes staging and keeps previous destination',async()=>{
  const original=notes(target), h=await open();
  let discarded=false;
  const candidate={dispose(){discarded=true;h.close()},call(op,payload){
    const result=h.call(op,payload);
    if(op==='export') result.noteEvents[0].midi++;
    return result;
  }};
  await assert.rejects(Harmonia.transfer.stage(candidate,{transaction:'bad',bytes:encode(ref)}),/note events/);
  assert.ok(discarded);
  assert.deepEqual(notes(target),original);
});
test('IT21 playback resolver counts explicit voices once',async()=>{
  const h=await imported(ref);
  assert.equal(h.w.TonnetzPerformanceModel.resolveProjectPerformanceEvents({scope:'complete'}).length,36);
});
test('IT22 transport starts, stops and releases timers',async()=>{
  const h=await imported(ref);
  h.click('#playSongBtn');
  assert.ok(h.call('summary').playing);
  assert.equal(h.call('panic').playing,false);
  assert.equal(h.w.__TONNETZ_PLAYBACK_DEBUG__.pendingTimerCount,0);
  cube.call('activate');
  cube.click('#btnPlaySong');
  assert.ok(cube.call('summary').playing);
  assert.equal(cube.call('deactivate').playing,false);
});
test('IT23 malformed, foreign and unexpected bridge messages',()=>{
  for(const override of [{origin:'https://invalid.test'},{source:null},{data:{protocol:'harmonia/2'}}])
    assert.equal(cube.dispatch('export',{},override),undefined);
  assert.equal(cube.dispatch('unknown'),undefined);
  assert.throws(()=>cube.call('export',{script:'invalid'}),/payload/);
});
test('IT24 native save and reload in another Tonnetz instance',async()=>{
  const h=await imported(unusual());
  h.click('[data-td-shift="-12"]');
  const fresh=await open(), api=fresh.w.TonnetzFileExchange;
  const parsed=api.parseJsonExchange(JSON.stringify(snapshot(h)));
  assert.ok(api.commitImportTransaction(parsed,{mode:'replace'}).ok);
  assert.deepEqual(notes(fresh),notes(h));
  assert.deepEqual(live(fresh).tempoMap,live(h).tempoMap);
  assert.deepEqual(live(fresh).extensions.cubeDance,live(h).extensions.cubeDance);
});
test('IT25 standalone baseline',()=>{
  const checks=execFileSync('shasum',['-a','256','-c','SHA256SUMS'],{encoding:'utf8'});
  assert.equal(checks.match(/: OK/g)?.length,8);
});

test('IT26 runtime inlines the pattern renderer once per editor',()=>{
  for(const app of ['cube','tonnetz']) {
    const html=execFileSync('node',['-e',`import('./scripts/runtime.mjs').then(m=>process.stdout.write(m.runtime('${app}')))`],{maxBuffer:1<<28}).toString();
    assert.equal(html.split('function renderChord(').length-1,1,app);
    assert.equal(html.split('H.patterns = {').length-1,1,app);
  }
  assert.equal(typeof cube.w.Harmonia.patterns.renderChord,'function');
  assert.equal(typeof target.w.Harmonia.patterns.renderChord,'function');
});
test('IT27 bridge exposes chords, setPatterns and auditionChord',async()=>{
  for(const app of ['cube','tonnetz']) {
    const h=await open(app);
    const caps=h.messages.find(m=>m.type==='ready').value.capabilities;
    for(const op of ['chords','setPatterns','auditionChord']) assert.ok(caps.includes(op),app+op);
    const chords=h.call('chords');
    assert.ok(chords.length>0,app);
    for(const c of chords) {
      assert.equal(typeof c.id,'string');
      assert.ok(Number.isInteger(c.startTick) && Number.isInteger(c.durationTicks) && c.durationTicks>0);
      assert.ok(Array.isArray(c.midi) && c.midi.length>0);
      assert.equal(typeof c.asPlayed,'boolean');
      assert.equal(typeof c.style,'string');
    }
    assert.equal(new Set(chords.map(c=>c.id)).size,chords.length);
    assert.deepEqual(h.call('chords').map(c=>c.id),chords.map(c=>c.id));
    const before=h.call('summary').revision;
    h.call('setPatterns',{byChord:{[chords[0].id]:{v:1,steps:[]}},swing:20});
    assert.ok(h.call('summary').revision>before);
    h.call('auditionChord',{id:chords[0].id});
    assert.throws(()=>h.call('auditionChord',{id:'missing'}),/chord/i);
  }
});
test('IT29 cube export and playback render chord patterns',async()=>{
  const h=await open('cube');
  const P=h.w.Harmonia.patterns, chords=h.call('chords');
  h.call('setPatterns',{byChord:{[chords[0].id]:P.preset('travis'),[chords[1].id]:P.preset('rock-drive')},swing:30});
  const want=(c,p)=>JSON.parse(JSON.stringify(P.renderChord(c,p,30))).map(e=>[e.startTick,e.durationTicks,e.midi,e.velocity]).sort((a,b)=>a[0]-b[0]||a[2]-b[2]);
  const got=id=>live(h).noteEvents.filter(n=>n.chordId===id).map(n=>[n.startTick,n.durationTicks,n.midi,n.velocity]).sort((a,b)=>a[0]-b[0]||a[2]-b[2]);
  assert.deepEqual(got(chords[0].id),want(chords[0],P.preset('travis')));
  assert.deepEqual(got(chords[1].id),want(chords[1],P.preset('rock-drive')));
  assert.ok(got(chords[2].id).length>0,'chords without a pattern keep the block voicing');
  // Live playback builds its events from the same plan the export uses.
  const plan=h.w.__CUBEDANCE_STUDIO__.resolveProjectPerformanceEvents({scope:'song',mode:'performance'});
  assert.deepEqual(JSON.parse(JSON.stringify(plan.events.filter(e=>e.chordId===chords[0].id).map(e=>[e.startTick,e.durationTicks,e.midi,e.velocity]).sort((a,b)=>a[0]-b[0]||a[2]-b[2]))),want(chords[0],P.preset('travis')));
});
test('IT30 patterned chords keep pedal bass and melody',async()=>{
  const h=await open('cube');
  const P=h.w.Harmonia.patterns, chords=h.call('chords');
  const set=(id,v)=>{const el=h.w.document.getElementById(id);el.value=v;el.dispatchEvent(new h.w.Event('change',{bubbles:true}));};
  set('selPedalBass','root');
  h.call('setPatterns',{byChord:{[chords[0].id]:P.preset('travis')},swing:0});
  const plan=h.w.__CUBEDANCE_STUDIO__.resolveProjectPerformanceEvents({scope:'song',mode:'performance'});
  const ev=id=>JSON.parse(JSON.stringify(plan.events.filter(e=>e.chordId===id)));
  assert.ok(ev(chords[0].id).some(e=>e.trackId==='trk_bass'),'bass for patterned chord');
  assert.ok(ev(chords[1].id).some(e=>e.trackId==='trk_bass'),'bass for unpatterned chord');
  const want=JSON.parse(JSON.stringify(P.renderChord(chords[0],P.preset('travis'),0))).map(e=>[e.startTick,e.durationTicks,e.midi,e.velocity]).sort((a,b)=>a[0]-b[0]||a[2]-b[2]);
  assert.deepEqual(ev(chords[0].id).filter(e=>e.role==='performance').map(e=>[e.startTick,e.durationTicks,e.midi,e.velocity]).sort((a,b)=>a[0]-b[0]||a[2]-b[2]),want);
  assert.ok(live(h).noteEvents.some(n=>n.chordId===chords[0].id&&n.trackId==='trk_bass'),'bass in export');
});
test('IT31 tonnetz audition and MIDI export render chord patterns',async()=>{
  const bare=JSON.parse(JSON.stringify(ref));
  bare.noteEvents=[];
  for(const c of bare.chords) for(const k of Object.keys(c)) if(/noteEventIds/i.test(k)) c[k]=[];
  const h=await open();
  h.call('importHarmony',{text:JSON.stringify(bare)});
  h.call('activate');
  const P=h.w.Harmonia.patterns, chords=h.call('chords');
  assert.equal(chords[0].asPlayed,false);
  const sel=h.w.document.getElementById('pedalBassSelect'); sel.value='7'; sel.dispatchEvent(new h.w.Event('change',{bubbles:true}));
  const bassMidi=43;
  assert.ok(!chords[0].midi.includes(bassMidi),'chords() reports chord notes only');
  h.call('setPatterns',{byChord:{[chords[0].id]:P.preset('travis')},swing:30});
  const want=JSON.parse(JSON.stringify(P.renderChord(chords[0],P.preset('travis'),30).map(e=>[e.startTick/960,e.midi,e.velocity])));
  const heard=[];
  h.w.__TONNETZ_AUDITION_CAPTURE__=(sorted,info)=>heard.push([sorted,info]);
  h.w.dispatchEvent(new h.w.Event('click'));
  h.call('auditionChord',{id:chords[0].id});
  await new Promise(r=>setTimeout(r,2500));
  assert.ok(heard.length>=want.length+1,'audition played the rendered events '+heard.length+'/'+want.length+' '+JSON.stringify([heard,want,chords[0].durationTicks]));
  const flat=JSON.parse(JSON.stringify(heard.map(x=>x[0][0]))).sort((a,b)=>a-b);
  assert.deepEqual(flat,[...want.map(w=>w[1]),bassMidi].sort((a,b)=>a-b),'pitches are renderChord(notes only) plus a separate bass');
  // MIDI export: capture the blob.
  let blob=null;
  h.w.URL.createObjectURL=b=>{blob=b;return 'blob:x';}; h.w.URL.revokeObjectURL=()=>{};
  h.w.HTMLAnchorElement.prototype.click=function(){};
  const exported=async()=>{
    h.click('#exportMidiBtn');
    const bytes=new Uint8Array(await blob.arrayBuffer());
    const ons=[]; let i=22, tick=0;
    const vlq=()=>{let v=0,b;do{b=bytes[i++];v=v*128+(b&127);}while(b&128);return v;};
    while(i<bytes.length){tick+=vlq();const st=bytes[i];if(st===0xFF){i+=3+bytes[i+2];continue;}
      if(st===0xC0){i+=2;continue;}
      if(st===0x90)ons.push([tick/480,bytes[i+1],bytes[i+2]]);
      i+=3;}
    return ons.filter(o=>o[0]<chords[0].durationTicks/960).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  };
  assert.deepEqual(await exported(),[...want,[0,bassMidi,90]].sort((a,b)=>a[0]-b[0]||a[1]-b[1]),'pedal bass on: patterned notes plus a held bass');
  // With the pedal bass off (and a chord slash bass or normal bass in play) a patterned chord has no extra bass.
  sel.value='none'; sel.dispatchEvent(new h.w.Event('change',{bubbles:true}));
  assert.deepEqual(await exported(),[...want].sort((a,b)=>a[0]-b[0]||a[1]-b[1]),'pedal bass off: patterned notes only');
});
test('IT31b slash voicing leaves as-played chords exactly as played',async()=>{
  const played=await open();
  played.call('importHarmony',{text:JSON.stringify(ref)}); played.call('activate');
  const snap=JSON.parse(JSON.stringify(played.call('snapshot')));
  let forced=0;
  const force=o=>{ if(!o||typeof o!=='object') return; if(Array.isArray(o)) return o.forEach(force);
    if('bassPc' in o && 'beats' in o) { o.bassPc=1; forced++; } Object.values(o).forEach(force); };
  force(snap);
  assert.ok(forced>0,'snapshot carries steps');
  const slashed=await open();
  slashed.call('importHarmony',{text:JSON.stringify(snap)}); slashed.call('activate');
  const own=slashed.call('chords'), base=played.call('chords');
  assert.ok(base[0].asPlayed);
  assert.deepEqual(JSON.parse(JSON.stringify(own.map(c=>c.midi))),JSON.parse(JSON.stringify(base.map(c=>c.midi))),'as-played notes are untouched by a slash bass');
});
test('IT28 setPatterns rejects unknown payload keys',async()=>{
  const h=await open('cube');
  assert.throws(()=>h.call('setPatterns',{byChord:{},swing:0,extra:1}),/payload/);
  assert.throws(()=>h.call('setPatterns',{byChord:{}}),/payload/);
  assert.throws(()=>h.call('setPatterns',{byChord:[],swing:0}),/Invalid/);
  assert.throws(()=>h.call('setPatterns',{byChord:{a:5},swing:0}),/Invalid/);
  assert.throws(()=>h.call('setPatterns',{byChord:{a:{}},swing:0}),/Invalid/);
  assert.throws(()=>h.call('setPatterns',{byChord:{'':{steps:[]}},swing:0}),/Invalid/);
  assert.throws(()=>h.call('setPatterns',{byChord:{},swing:101}),/Invalid/);
  assert.throws(()=>h.call('setPatterns',{byChord:{},swing:-1}),/Invalid/);
  assert.equal(h.call('summary').dirty,false);
  assert.throws(()=>h.call('auditionChord',{id:1}),/Invalid/);
});

test('layout op makes room for the drawer and reports the dock',async()=>{
  for(const app of ['cube','tonnetz','fifths']) {
    const h=await open(app);
    assert.ok(h.messages.find(m=>m.type==='ready').value.capabilities.includes('layout'),app);
    const {reserve,dock}=h.call('layout',{drawer:120});
    assert.ok(Number.isInteger(reserve) && reserve>=0,app+' reserve '+reserve);
    assert.equal(dock,app==='fifths' ? null : true,app+' dock');
    assert.equal(h.w.document.getElementById('hostDrawerSpace').style.height,'120px',app);
    h.call('layout',{drawer:0});
    assert.equal(h.w.document.getElementById('hostDrawerSpace'),null,app);
    assert.throws(()=>h.call('layout',{}),/Invalid/);
    assert.throws(()=>h.call('layout',{drawer:-1}),/Invalid/);
    if(app==='fifths') assert.throws(()=>h.call('dock',{open:false}),/Invalid/);
    else {
      assert.deepEqual(h.call('dock',{open:false}),{dock:false},app);
      assert.deepEqual(h.call('dock',{open:false}),{dock:false},app);
      assert.deepEqual(h.call('dock',{open:true}),{dock:true},app);
    }
  }
});
test('fifths bridge answers summary, snapshot and export',async()=>{
  const h=await open('fifths');
  h.call('activate');
  const summary=h.call('summary');
  assert.equal(typeof summary.title,'string');
  assert.equal(summary.playing,false);
  assert.equal(h.call('snapshot').type,'cof_studio_project');
  const exported=h.call('export');
  assert.equal(typeof exported.format,'string');
  assert.equal(exported.metadata.ticksPerQuarter,960);
  assert.ok(Array.isArray(exported.chords) && exported.chords.length>0);
  for(const c of exported.chords) assert.equal(c.startTick%2,0,'even startTick');
  assert.ok(h.call('chords').length>0);
});
test('fifths export resolves chord ids once, not once per patterned chord',async()=>{
  const h=await open('fifths');
  h.call('activate');
  const R=h.w.eval('CanonicalTimelineResolver'), resolve=R.resolveProjectTimeline;
  let calls=0;
  R.resolveProjectTimeline=(...a)=>{calls++;return resolve.apply(R,a)};
  const count=()=>{calls=0;h.call('export');return calls};
  const plain=count(), chords=h.call('chords'), P=h.w.Harmonia.patterns;
  assert.ok(chords.length>=3);
  h.call('setPatterns',{byChord:Object.fromEntries(chords.map(c=>[c.id,P.preset('travis')])),swing:0});
  assert.ok(count()<=plain+1,'resolves per export, not per chord');
  R.resolveProjectTimeline=resolve;
});
test('fifths stores under harmonia.fifths keys',async()=>{
  const h=await open('fifths'), d=h.w.document;
  h.call('activate');
  d.getElementById('projectNameInput').value='Stored';
  h.click('#confirmSaveProjectBtn');
  d.getElementById('customRhythmNameInput').value='Stored rhythm';
  h.click('#confirmSaveRhythmBtn');
  const keys=Object.keys(h.w.localStorage);
  assert.deepEqual(keys.filter(k=>k.startsWith('cof_studio_')),[]);
  assert.ok(JSON.parse(h.w.localStorage.getItem('harmonia.fifths.projects')).length>0);
  assert.ok(h.w.localStorage.getItem('harmonia.fifths.rhythms'));
});
test('fifths runtime CSP allows Tailwind and Tone',async()=>{
  const h=await open('fifths');
  const csp=h.w.document.querySelector('meta[http-equiv="Content-Security-Policy"]').content;
  const script=csp.split(';').map(s=>s.trim()).find(s=>s.startsWith('script-src ')).split(' ');
  assert.ok(script.includes('https://cdn.tailwindcss.com'));
  assert.ok(script.includes('https://cdnjs.cloudflare.com/ajax/libs/tone/14.8.49/Tone.js'));
  assert.match(csp,/style-src https:\/\/fonts\.googleapis\.com 'unsafe-inline'/);
  assert.match(csp,/font-src https:\/\/fonts\.gstatic\.com/);
});
// Tone's clock runs in a blob worker; blocked, PolySynth releases never fire and the fallback synth drones.
test('Tone editors allow the blob clock worker',async()=>{
  for (const app of ['tonnetz','fifths']) {
    const h=await open(app);
    const csp=h.w.document.querySelector('meta[http-equiv="Content-Security-Policy"]').content;
    assert.ok(csp.split(';').map(s=>s.trim()).includes('worker-src blob:'),app);
  }
});

const byStart=(a,b)=>a[0]-b[0]||a[2]-b[2]||a[1]-b[1]||a[3]-b[3];
test('fifths chords() matches its export',async()=>{
  const h=await open('fifths');
  h.call('activate');
  const chords=h.call('chords'), exported=live(h).chords.slice().sort((a,b)=>a.startTick-b.startTick);
  assert.ok(chords.length>0);
  assert.equal(chords.length,exported.length);
  chords.forEach((c,i)=>{
    const e=exported[i];
    assert.deepEqual([c.startTick,c.durationTicks],[e.startTick,e.durationTicks]);
    assert.deepEqual(c.midi,[...new Set(e.resolvedMidiNotes)].sort((a,b)=>a-b));
    assert.equal(c.style,'fifths');
    assert.equal(c.asPlayed,false);
    assert.equal(typeof c.symbol,'string');
  });
  assert.equal(new Set(chords.map(c=>c.id)).size,chords.length);
  h.call('auditionChord',{id:chords[0].id});
  assert.throws(()=>h.call('auditionChord',{id:'missing'}),/chord/i);
});
test('fifths MIDI equals renderChord output',async()=>{
  const h=await open('fifths');
  h.call('activate');
  const P=h.w.Harmonia.patterns, [c1,c2]=h.call('chords');
  h.call('setPatterns',{byChord:{[c1.id]:P.preset('campfire'),[c2.id]:P.preset('arp-up')},swing:30});
  let blob=null;
  h.w.URL.createObjectURL=b=>{blob=b;return 'blob:x';}; h.w.URL.revokeObjectURL=()=>{};
  h.w.HTMLAnchorElement.prototype.click=function(){};
  h.click('#exportMidiBtn');
  assert.ok(blob,'MIDI exported');
  const end=(c2.startTick+c2.durationTicks)/960;
  const got=readMidi(new Uint8Array(await blob.arrayBuffer())).filter(n=>n[0]<end);
  const want=[...P.renderChord(c1,P.preset('campfire'),30),...P.renderChord(c2,P.preset('arp-up'),30)]
    .map(e=>[e.startTick/960,e.durationTicks/960,e.midi,e.velocity]).sort(byStart);
  assert.deepEqual(got,JSON.parse(JSON.stringify(want)));
});
test('fifths hides its rhythm controls when hosted',async()=>{
  const h=await open('fifths'), d=h.w.document;
  h.call('activate');
  const shown=el=>{for(let n=el;n&&n.nodeType===1;n=n.parentElement) if(h.w.getComputedStyle(n).display==='none') return false; return true;};
  const others=()=>[...d.querySelectorAll('button,input,select,textarea')]
    .filter(el=>!el.closest('#rhythmCard,#rhythmModal') && shown(el)).length;
  const style=d.getElementById('hostRhythmStyle');
  assert.ok(style,'hosted rhythm style');
  style.remove();
  const baseline=others();
  assert.ok(shown(d.getElementById('rhythmCard')));
  d.head.appendChild(style);
  assert.equal(shown(d.getElementById('rhythmCard')),false,'rhythm card hidden');
  assert.equal(shown(d.getElementById('rhythmModal')),false,'rhythm modal hidden');
  assert.equal(others(),baseline,'every other control stays visible');
});
test('slot rhythms survive hosting untouched',async()=>{
  const h=await open('fifths');
  h.call('activate');
  const snap=JSON.parse(JSON.stringify(h.call('snapshot')));
  const slots=snap=>Object.values(snap.sections).flat();
  const custom=['D','-','A1','A2','U','-','B','X'];
  slots(snap)[0].rhythm=custom; slots(snap)[0].rhythmPresetId='custom';
  h.call('importHarmony',{text:JSON.stringify(snap)});
  const rhythms=()=>slots(JSON.parse(JSON.stringify(h.call('snapshot')))).map(s=>[s.rhythm,s.rhythmPresetId]);
  const before=rhythms();
  assert.deepEqual(before[0],[custom,'custom']);
  const P=h.w.Harmonia.patterns, chords=h.call('chords');
  h.call('setPatterns',{byChord:{[chords[0].id]:P.preset('campfire')},swing:10});
  // Resizing a chord while hosted keeps its native rhythm as it was.
  h.click('.dur-btn[data-idx="0"][data-bars="2"]');
  assert.deepEqual(rhythms(),before);
});
test('setPatterns during fifths playback does not throw',async()=>{
  const h=await open('fifths');
  h.call('activate');
  const P=h.w.Harmonia.patterns, chords=h.call('chords');
  h.call('setPatterns',{byChord:{[chords[0].id]:P.preset('campfire')},swing:0});
  h.click('#playProgBtn');
  await new Promise(r=>setTimeout(r,150));
  assert.equal(h.call('summary').playing,true);
  h.call('setPatterns',{byChord:{[chords[0].id]:P.preset('arp-up'),[chords[1].id]:P.preset('campfire')},swing:40});
  await new Promise(r=>setTimeout(r,300));
  // The next cycle's plan plays the new pattern.
  const c=chords[0], plan=h.w.buildTimelineEvents().filter(e=>e.kind==='note' && e.tick<c.durationTicks)
    .map(e=>[e.tick,e.durationTicks,e.midi,e.velocity]);
  const want=P.renderChord({...c,startTick:0},P.preset('arp-up'),40).map(e=>[e.startTick,e.durationTicks,e.midi,e.velocity]);
  assert.deepEqual(JSON.parse(JSON.stringify(plan)),JSON.parse(JSON.stringify(want)));
  h.call('stop');
  assert.deepEqual(h.errors,[]);
});
test('fifths MusicXML plays the drawer pattern',async()=>{
  const h=await open('fifths');
  h.call('activate');
  const P=h.w.Harmonia.patterns, [c1]=h.call('chords');
  let blob=null;
  h.w.URL.createObjectURL=b=>{blob=b;return 'blob:x';}; h.w.URL.revokeObjectURL=()=>{};
  h.w.HTMLAnchorElement.prototype.click=function(){};
  const firstMeasure=async()=>{blob=null; h.click('#feExportMusicXmlBtn'); assert.ok(blob,'MusicXML exported');
    const m=(await blob.text()).match(/<measure number="1"[\s\S]*?<\/measure>/)[0];
    return m.split('<note').slice(1).filter(n=>!n.includes('<rest')).map(n=>({chord:n.includes('<chord/>'),step:n.match(/<step>(\w)/)[1]}));};
  const native=await firstMeasure();
  h.call('setPatterns',{byChord:{[c1.id]:P.preset('arp-up')},swing:0});
  const hosted=await firstMeasure();
  const want=P.renderChord({...c1,startTick:0},P.preset('arp-up'),0).filter(e=>e.startTick<3840);
  assert.notDeepEqual(hosted,native);
  assert.equal(hosted.filter(n=>!n.chord).length,new Set(want.map(e=>e.startTick)).size,'one onset per rendered onset');
  assert.deepEqual(h.errors,[]);
});

// Staff-1 notes of each measure as {bar,midi,start,dur,tieStart,tieStop} in ticks (PPQ 960), internal ties merged.
function xmlNotes(xml,range=[0,Infinity]) {
  const STEP={C:0,D:2,E:4,F:5,G:7,A:9,B:11}, raw=[];
  const div=Number(xml.match(/<divisions>(\d+)<\/divisions>/)[1]), ticks=d=>d*960/div;
  for (const [,num,body] of xml.matchAll(/<measure number="(\d+)"[^>]*>([\s\S]*?)<\/measure>/g)) {
    const bar=(Number(num)-1)*3840;
    let cursor=0, last=0;
    for (const [tok,back,fwd,n] of body.matchAll(/<backup>\s*<duration>(\d+)<\/duration>|<forward>\s*<duration>(\d+)<\/duration>|<note[ >]([\s\S]*?)<\/note>/g)) {
      if (back) {cursor-=ticks(Number(back));continue}
      if (fwd) {cursor+=ticks(Number(fwd));continue}
      const dur=ticks(Number(n.match(/<duration>(\d+)/)[1]));
      if (n.includes('<chord/>')) cursor=last; else last=cursor;
      if (!n.includes('<rest') && !n.includes('<staff>2</staff>')) raw.push({bar:Number(num),midi:12*(Number(n.match(/<octave>(-?\d+)/)[1])+1)+STEP[n.match(/<step>(\w)/)[1]]+Number(n.match(/<alter>(-?\d+)/)?.[1]||0),
        start:bar+cursor,dur,tieStart:n.includes('<tie type="start"/>'),tieStop:n.includes('<tie type="stop"/>')});
      cursor=last+dur;
    }
  }
  // Every tie start in the checked range is stopped by the same pitch where it ends.
  for (const r of raw.filter(r=>r.tieStart && r.start>=range[0] && r.start<range[1]))
    assert.ok(raw.some(o=>o.midi===r.midi && o.tieStop && o.start===r.start+r.dur),'tie start '+JSON.stringify(r)+' is stopped');
  const out=[];
  for (const r of raw.sort((a,b)=>a.start-b.start||a.midi-b.midi)) {
    const prev=out.find(o=>o.bar===r.bar && o.midi===r.midi && o.tieStart && o.start+o.dur===r.start);
    if (prev && r.tieStop) Object.assign(prev,{dur:prev.dur+r.dur,tieStart:r.tieStart}); else out.push({...r});
  }
  return out;
}
// renderChord notes in ticks, clipped per bar and tied only where a note really crosses the barline (as Tonnetz does).
function expectedBars(c,pattern,P) {
  const out=[];
  for (const e of P.renderChord({...c,startTick:0},pattern,0)) {
    const on=c.startTick+e.startTick, end=on+e.durationTicks;
    for (let s=on; s<end; s=Math.floor(s/3840)*3840+3840) {
      const e2=Math.min(end,Math.floor(s/3840)*3840+3840);
      out.push({bar:Math.floor(s/3840)+1,midi:e.midi,start:s,dur:e2-s,tieStart:e2<end,tieStop:s>on});
    }
  }
  return out.sort((a,b)=>a.start-b.start||a.midi-b.midi);
}
async function fifthsXml(h) {
  let blob=null;
  h.w.URL.createObjectURL=b=>{blob=b;return 'blob:x';}; h.w.URL.revokeObjectURL=()=>{};
  h.w.HTMLAnchorElement.prototype.click=function(){};
  h.click('#feExportMusicXmlBtn');
  assert.ok(blob,'MusicXML exported');
  return blob.text();
}
test('fifths patterned MusicXML keeps the fretboard strings and frets',async()=>{
  const h=await open('fifths');
  h.call('activate');
  const P=h.w.Harmonia.patterns, [c1]=h.call('chords');
  // A C voiced high on the neck: fret 5 on the D, G and B strings, low strings muted.
  Object.assign(h.w.eval('getProg')()[0],{rootPc:0,quality:'maj',frets:[null,null,5,5,5,null],midis:[55,60,64],customVoicing:true,cagedShape:null});
  h.call('setPatterns',{byChord:{[c1.id]:P.preset('arp-up')},swing:0});
  const m=h.w.eval('generateMusicXml')('all','sustain','standard_tab').match(/<measure number="1"[\s\S]*?<\/measure>/)[0];
  const tech=[...m.matchAll(/<string>(\d+)<\/string><fret>(\d+)<\/fret>/g)].map(x=>x[1]+'/'+x[2]);
  assert.ok(tech.length,'tab notes written');
  assert.deepEqual([...new Set(tech)].sort(),['2/5','3/5','4/5']);
  assert.deepEqual(h.errors,[]);
});
// The patterned chord's notes; native chords keep native CoF notation.
const within=(c,xml)=>{const range=[c.startTick,c.startTick+c.durationTicks];
  return xmlNotes(xml,range).filter(n=>n.start>=range[0] && n.start<range[1]);};
test('fifths MusicXML bars follow a 2-bar pattern',async()=>{
  const h=await open('fifths');
  h.call('activate');
  h.click('.dur-btn[data-idx="0"][data-bars="2"]');
  const P=h.w.Harmonia.patterns, [c]=h.call('chords');
  assert.equal(c.durationTicks,7680);
  h.call('setPatterns',{byChord:{[c.id]:P.preset('campfire')},swing:0});
  const got=within(c,await fifthsXml(h));
  assert.deepEqual(got.filter(n=>n.bar===2),expectedBars(c,P.preset('campfire'),P).filter(n=>n.bar===2),'bar 2 re-strikes, untied');
  assert.deepEqual(got,expectedBars(c,P.preset('campfire'),P));
  assert.deepEqual(h.errors,[]);
});
test('fifths MusicXML ties a mid-bar sustained chord and never adds native notes',async()=>{
  const h=await open('fifths');
  h.call('activate');
  h.click('.dur-btn[data-idx="0"][data-bars="0.5"]');
  h.click('.dur-btn[data-idx="1"][data-bars="1"]');
  const P=h.w.Harmonia.patterns, [,c]=h.call('chords');
  assert.deepEqual([c.startTick,c.durationTicks],[1920,3840]);
  h.call('setPatterns',{byChord:{[c.id]:P.preset('ballad-pad')},swing:0});
  const got=within(c,await fifthsXml(h)), want=expectedBars(c,P.preset('ballad-pad'),P);
  assert.deepEqual(got.filter(n=>n.bar===2),want.filter(n=>n.bar===2),'bar 2 holds the tied ring only');
  assert.deepEqual(got,want);
  assert.deepEqual(h.errors,[]);
});
test('fifths exports and receives a fingering',async()=>{
  const h=await open('fifths');
  h.call('activate');
  const slot=h=>Object.values(JSON.parse(JSON.stringify(h.call('snapshot'))).sections).flat()[0];
  const before=slot(h);
  assert.equal(before.customVoicing,false);
  // Finger chord 1 on the fretboard: add a note on the high E string and drop the lowest fretted string.
  const fret=async(s,f)=>{
    const cell=h.w.document.querySelector(`#fretboardSvg .fret-hit[data-s="${s}"][data-f="${f}"]`);
    assert.ok(cell,`fret cell ${s}:${f}`);
    cell.dispatchEvent(new h.w.MouseEvent('click',{bubbles:true}));
    await new Promise(r=>setTimeout(r,0));
  };
  const low=before.frets.findIndex(f=>f!==null);
  await fret(low,before.frets[low]);
  await fret(5,before.frets[5]===8?7:8);
  const mine=slot(h);
  assert.equal(mine.customVoicing,true);
  assert.notDeepEqual(mine.frets,before.frets);
  const exported=h.call('export');
  const first=exported.chords.slice().sort((a,b)=>a.startTick-b.startTick)[0];
  const fingered=first.extensions?.harmonia?.fingered;
  assert.deepEqual(fingered,{v:1,midis:mine.midis,frets:mine.frets,key:fingered.key});
  assert.deepEqual(first.resolvedMidiNotes,mine.midis);
  assert.match(fingered.key,/^[0-9,]+\/\d+$/);
  // Only the fingered chord carries a fingering.
  assert.equal(exported.chords.filter(c=>c.extensions?.harmonia?.fingered).length,1);
  const fresh=await open('fifths');
  fresh.call('activate');
  fresh.call('importHarmony',{text:JSON.stringify(Harmonia.harmonySync.progression(exported))});
  const got=slot(fresh);
  assert.deepEqual([got.customVoicing,got.midis,got.frets],[true,mine.midis,mine.frets]);
  assert.equal(got.hostVoiced,false);
  // It plays, patterns and exports over the fingered notes.
  const [c]=fresh.call('chords');
  assert.deepEqual(c.midi,mine.midis);
  const P=fresh.w.Harmonia.patterns;
  fresh.call('setPatterns',{byChord:{[c.id]:P.preset('arp-up')},swing:0});
  const plan=fresh.w.buildTimelineEvents().filter(e=>e.kind==='note' && e.tick<c.durationTicks).map(e=>[e.tick,e.durationTicks,e.midi,e.velocity]);
  const want=P.renderChord({...c,startTick:0},P.preset('arp-up'),0).map(e=>[e.startTick,e.durationTicks,e.midi,e.velocity]);
  assert.deepEqual(JSON.parse(JSON.stringify(plan)),JSON.parse(JSON.stringify(want)));
  const again=fresh.call('export').chords.slice().sort((a,b)=>a.startTick-b.startTick)[0];
  assert.deepEqual(again.extensions?.harmonia?.fingered,fingered);
  // A keyboard fingering has no frets: the receiver maps the notes onto the fretboard.
  const keyboard=Harmonia.harmonySync.progression(exported);
  const kc=keyboard.chords.find(ch=>ch.id===first.id);
  kc.extensions.harmonia.fingered={...fingered,frets:null};
  const third=await open('fifths');
  third.call('activate');
  third.call('importHarmony',{text:JSON.stringify(keyboard)});
  const k=slot(third);
  assert.deepEqual([k.customVoicing,k.midis],[true,mine.midis]);
  assert.equal(k.frets.length,6);
  // It stays keyboard-only: the mapped frets are for the fretboard, and the record goes back out without frets.
  assert.equal(third.call('export').chords.slice().sort((a,b)=>a.startTick-b.startTick)[0].extensions.harmonia.fingered.frets,null);
});

// Every Circle of Fifths path that sounds a chord: chords(), the native resolver, the fretboard and tab
// notes, the performance (MIDI) events and the shared export.
function fifthsSounds(h) {
  const w=h.w, st=w.eval('state'), uniq=a=>[...new Set(a)].sort((x,y)=>x-y);
  const cp=w.eval('CanonicalTimelineResolver').resolveProjectTimeline(st,'all').chordPlacements[0];
  const events=w.eval('PerformanceEventResolver').resolveProjectPerformanceEvents({scope:'all'}).noteEvents
    .filter(e=>e.startTick>=cp.startTick && e.startTick<cp.startTick+cp.durationTicks);
  const first=h.call('export').chords.slice().sort((a,b)=>a.startTick-b.startTick)[0];
  return {capo:st.capo,
    chords:uniq(h.call('chords')[0].midi),
    resolver:uniq(w.eval('PerformanceEventResolver').resolveSlotSoundingMidis(cp.slot,st.capo)),
    fretboard:uniq(w.eval('getSlotFretNotes')(cp.slot).map(n=>n.soundingMidi)),
    events:uniq(events.map(e=>e.midi)),
    shared:uniq(first.resolvedMidiNotes),
    fingered:first.extensions?.harmonia?.fingered};
}

test('a fingering sounds the same notes on every path at any capo',async()=>{
  const h=await open('fifths');
  h.call('activate');
  const capo=(x,n)=>{const s=x.w.document.getElementById('capoSelect');s.value=String(n);s.dispatchEvent(new x.w.Event('change'));};
  capo(h,2);
  const slot=x=>JSON.parse(JSON.stringify(x.w.eval('CanonicalTimelineResolver').resolveProjectTimeline(x.w.eval('state'),'all').chordPlacements[0].slot));
  const before=slot(h);
  const fret=async(s,f)=>{
    h.w.document.querySelector(`#fretboardSvg .fret-hit[data-s="${s}"][data-f="${f}"]`).dispatchEvent(new h.w.MouseEvent('click',{bubbles:true}));
    await new Promise(r=>setTimeout(r,0));
  };
  const low=before.frets.findIndex(f=>f!==null);
  await fret(low,before.frets[low]);
  await fret(5,before.frets[5]===8?7:8);
  const mine=slot(h);
  assert.equal(mine.customVoicing,true);
  const exported=h.call('export');
  const record=fifthsSounds(h).fingered;
  // The record sounds the capo and its frets are absolute, as if played without one.
  assert.deepEqual(record.midis,mine.midis.map(m=>m+2));
  assert.deepEqual(record.frets,mine.frets.map(f=>f===null ? null : f+2));
  assert.equal(record.key.split('/')[1],String(record.midis[0]%12));
  const every=(x,want)=>{
    const got=fifthsSounds(x);
    for (const path of ['chords','resolver','fretboard','events','shared']) assert.deepEqual(got[path],want,path+' at capo '+got.capo);
    assert.deepEqual(got.fingered,record,'record at capo '+got.capo);
  };
  every(h,record.midis);
  const sendTo=async(n,doc=exported)=>{
    const shared=JSON.parse(JSON.stringify(Harmonia.harmonySync.progression(doc)));
    // The capo is shared: the progression carries the receiver's capo (extensions.harmonia.capo).
    shared.extensions.circleOfFifths.capo=n;
    shared.extensions.harmonia={...shared.extensions.harmonia,capo:n};
    const x=await open('fifths');
    x.call('activate');
    x.call('importHarmony',{text:JSON.stringify(shared)});
    assert.equal(x.w.eval('state').capo,n);
    return x;
  };
  // At the same capo the receiver holds the chord exactly as it was fingered.
  const same=await sendTo(2);
  assert.deepEqual([slot(same).midis,slot(same).frets,slot(same).capoBakedIn],[mine.midis,mine.frets,false]);
  every(same,record.midis);
  // Without a capo the same strings are fretted two higher.
  const none=await sendTo(0);
  assert.deepEqual([slot(none).midis,slot(none).frets,slot(none).capoBakedIn],[record.midis,record.frets,false]);
  every(none,record.midis);
  // A deliberate edit moves one note, not the chord.
  const s5=slot(none).frets[5];
  none.w.document.querySelector(`#fretboardSvg .fret-hit[data-s="5"][data-f="${s5+1}"]`).dispatchEvent(new none.w.MouseEvent('click',{bubbles:true}));
  await new Promise(r=>setTimeout(r,0));
  assert.deepEqual(fifthsSounds(none).chords,[...record.midis.slice(0,-1),record.midis.at(-1)+1].sort((a,b)=>a-b));
  // Above a string's absolute fret the capo cannot be written, so the capo is baked in and the notes stay exact.
  const high=Math.max(...record.frets.filter(f=>f!==null))>=9 ? Math.min(...record.frets.filter(f=>f!==null))+1 : 9;
  const above=await sendTo(Math.min(7,high));
  assert.deepEqual([slot(above).midis,slot(above).frets,slot(above).capoBakedIn],[record.midis,record.frets,true]);
  every(above,record.midis);
});

test('receiving a fingering then re-importing the head changes nothing',async()=>{
  const h=await open('fifths');
  h.call('activate');
  const s=h.w.document.getElementById('capoSelect');
  s.value='3';
  s.dispatchEvent(new h.w.Event('change'));
  const cell=h.w.document.querySelector('#fretboardSvg .fret-hit[data-s="5"][data-f="10"]');
  cell.dispatchEvent(new h.w.MouseEvent('click',{bubbles:true}));
  await new Promise(r=>setTimeout(r,0));
  // What the shared head's digest covers: sections, each chord's timing, symbol, notes and fingering, and the notes.
  const music=x=>{
    const doc=Harmonia.harmonySync.progression(x.call('export'));
    return JSON.stringify([doc.sections.map(q=>[q.name,q.startTick,q.durationTicks]),
      doc.chords.map(c=>[c.startTick,c.durationTicks,c.symbol,c.resolvedMidiNotes,c.extensions?.harmonia?.fingered??null]),doc.noteEvents]);
  };
  const text=JSON.stringify(Harmonia.harmonySync.progression(h.call('export'))), head=music(h);
  assert.ok(JSON.parse(text).chords.some(c=>c.extensions?.harmonia?.fingered));
  const x=await open('fifths');
  x.call('activate');
  x.call('importHarmony',{text});
  assert.equal(music(x),head);
  // Another editor publishing the same head re-imports it here.
  x.call('importHarmony',{text:JSON.stringify(Harmonia.harmonySync.progression(x.call('export')))});
  assert.equal(music(x),head);
});

test('under a capo the shared progression carries the sounding chord',async()=>{
  const h=await open('fifths');
  h.call('activate');
  const capo=(x,n)=>{const s=x.w.document.getElementById('capoSelect');s.value=String(n);s.dispatchEvent(new x.w.Event('change'));};
  capo(h,2);
  const shared=x=>Harmonia.harmonySync.progression(x.call('export'));
  const music=x=>{
    const doc=shared(x);
    return JSON.stringify([doc.sections.map(q=>[q.name,q.startTick,q.durationTicks]),
      doc.chords.map(c=>[c.startTick,c.durationTicks,c.symbol,c.rootPitchClass,c.bassPitchClass,c.pitchClasses,c.resolvedMidiNotes,c.extensions?.harmonia?.fingered??null]),doc.noteEvents]);
  };
  const names=x=>x.call('chords').map(c=>c.symbol);
  // C, G, Am and F shapes at capo 2 sound D, A, Bm and G; Circle of Fifths still names the shapes.
  assert.deepEqual(names(h),['C','G','Am','F']);
  const doc=shared(h);
  assert.deepEqual(doc.chords.map(c=>[c.symbol,c.rootPitchClass,c.bassPitchClass]),[['D',2,2],['A',9,9],['Bm',11,11],['G',7,7]]);
  assert.deepEqual(doc.chords.map(c=>c.pitchClasses.slice().sort((a,b)=>a-b)),[[2,6,9],[1,4,9],[2,6,11],[2,7,11]]);
  const text=JSON.stringify(doc), midis=h.call('chords').map(c=>c.midi);
  // Tonnetz and Cube Dance name and play the chord that sounds.
  for (const app of ['tonnetz','cube']) {
    const x=await open(app);
    x.call('activate');
    x.call('importHarmony',{text});
    assert.deepEqual(x.call('chords').map(c=>[c.symbol,c.midi]),[['D',midis[0]],['A',midis[1]],['Bm',midis[2]],['G',midis[3]]],app);
  }
  // An unfingered head received here, then re-imported, changes nothing.
  const plain=await open('fifths');
  plain.call('activate');
  plain.call('importHarmony',{text});
  assert.equal(music(plain),music(h));
  plain.call('importHarmony',{text:JSON.stringify(shared(plain))});
  assert.equal(music(plain),music(h));
  // A fingered chord's key is in the sounding frame too.
  const before=JSON.parse(JSON.stringify(h.w.eval('CanonicalTimelineResolver').resolveProjectTimeline(h.w.eval('state'),'all').chordPlacements[0].slot));
  const fret=async(s,f)=>{
    h.w.document.querySelector(`#fretboardSvg .fret-hit[data-s="${s}"][data-f="${f}"]`).dispatchEvent(new h.w.MouseEvent('click',{bubbles:true}));
    await new Promise(r=>setTimeout(r,0));
  };
  const low=before.frets.findIndex(f=>f!==null);
  await fret(low,before.frets[low]);
  await fret(5,before.frets[5]===8?7:8);
  const first=shared(h).chords[0], record=first.extensions.harmonia.fingered;
  assert.equal(record.key,h.w.Harmonia.fingering.chordKey([2,6,9],record.midis[0]));
  assert.equal(first.rootPitchClass,2);
  assert.match(first.symbol,/^D(\/|$)/);
  assert.match(names(h)[0],/^C(\/|$)/);
  // Received at the same capo it is written again and named by its shape; re-importing changes nothing.
  const fingered=JSON.stringify(shared(h)), head=music(h);
  const x=await open('fifths');
  x.call('activate');
  x.call('importHarmony',{text:fingered});
  assert.equal(names(x)[0],names(h)[0]);
  assert.equal(music(x),head);
  x.call('importHarmony',{text:JSON.stringify(shared(x))});
  assert.equal(music(x),head);
  assert.equal(shared(x).chords[0].extensions.harmonia.fingered.key,record.key);
});

// Cube Dance and Tonnetz hold a chord fingered in Circle of Fifths exactly (Task 6).
const firstChord=doc=>doc.chords.slice().sort((a,b)=>a.startTick-b.startTick)[0];
const uniqSorted=a=>[...new Set(a)].sort((x,y)=>x-y);
const soundingAt=(h,c)=>uniqSorted(h.call('export').noteEvents.filter(n=>n.startTick>=c.startTick && n.startTick<c.startTick+c.durationTicks).map(n=>n.midi));
const settle=()=>new Promise(r=>setTimeout(r,0));
// Chord 1 fingered on the Circle of Fifths fretboard, and the shared progression that carries it.
async function fingeredShared() {
  const f=await open('fifths');
  f.call('activate');
  const before=Object.values(JSON.parse(JSON.stringify(f.call('snapshot'))).sections).flat()[0];
  const fret=async(s,n)=>{
    f.w.document.querySelector(`#fretboardSvg .fret-hit[data-s="${s}"][data-f="${n}"]`).dispatchEvent(new f.w.MouseEvent('click',{bubbles:true}));
    await settle();
  };
  const low=before.frets.findIndex(x=>x!==null);
  await fret(low,before.frets[low]);
  await fret(5,before.frets[5]===8?7:8);
  const doc=Harmonia.harmonySync.progression(f.call('export'));
  const record=firstChord(doc).extensions.harmonia.fingered;
  assert.ok(record);
  return {f,doc,record};
}
async function receive(app,doc) {
  const h=await open(app);
  h.call('activate');
  h.call('importHarmony',{text:JSON.stringify(doc)});
  return h;
}
const fingeredOut=h=>firstChord(h.call('export')).extensions?.harmonia?.fingered;

for (const app of ['cube','tonnetz']) test(`${app} plays fingered midis exactly`,async()=>{
  const {doc,record}=await fingeredShared();
  const h=await receive(app,doc);
  const check=label=>{
    const [c]=h.call('chords');
    assert.deepEqual(c.midi,record.midis,label);
    assert.equal(c.asPlayed,false,label);
    const out=firstChord(h.call('export'));
    assert.deepEqual(out.extensions?.harmonia?.fingered,record,label);
    assert.deepEqual(out.resolvedMidiNotes,record.midis,label);
    assert.deepEqual(soundingAt(h,out),record.midis,label);
  };
  check('received');
  // The editor's own voicing and inversion controls leave a fingered chord alone.
  if (app==='tonnetz') {
    const sel=h.w.document.getElementById('voicingSelect');
    for (const v of ['inv1','drop2','spread']) {
      sel.value=v;
      sel.dispatchEvent(new h.w.Event('change'));
      check('voicing '+v);
    }
  } else {
    const S=h.w.__CUBEDANCE_STUDIO__;
    S.selectArrangementStep('A',0,{audition:false});
    S.returnSelectedStepToAutoVoicing();
    await settle();
    check('auto voicing');
    const sel=h.w.document.getElementById('selVoicing');
    sel.value=[...sel.options].map(o=>o.value).find(v=>v!==sel.value);
    sel.dispatchEvent(new h.w.Event('change'));
    await settle();
    check('voicing mode');
  }
  // It lives on the step, so a native snapshot keeps it.
  const copy=await receive(app,h.call('snapshot'));
  assert.deepEqual(fingeredOut(copy),record);
  assert.deepEqual(copy.call('chords')[0].midi,record.midis);
});

// The shared progression with chord 1 (C) fingered as exactly these notes, lowest note E.
async function fingeredC(midis) {
  const f=await open('fifths');
  f.call('activate');
  const doc=Harmonia.harmonySync.progression(f.call('export'));
  const c=firstChord(doc);
  assert.equal(c.rootPitchClass,0);
  const record={v:1,midis,frets:null,key:f.w.Harmonia.fingering.chordKey([0,4,7],4)};
  c.extensions={...c.extensions,harmonia:{...c.extensions?.harmonia,fingered:record}};
  c.resolvedMidiNotes=[...midis];
  return {doc,c,record};
}
test('a two-string C stays C and plays only its fingered notes',async()=>{
  const {doc,c,record}=await fingeredC([64,67]);
  for (const app of ['cube','tonnetz']) {
    const h=await receive(app,doc);
    const [got]=h.call('chords');
    // The symbol comes from the shared chord, not from the reduced note set.
    assert.equal(got.symbol,'C',app);
    assert.deepEqual(got.midi,[64,67],app);
    const out=firstChord(h.call('export'));
    assert.equal(out.rootPitchClass,0,app);
    assert.equal(out.bassPitchClass??null,c.bassPitchClass??null,app);
    assert.deepEqual(out.extensions?.harmonia?.fingered,record,app);
    // No slash bass or added voice: only the two fingered notes sound.
    assert.deepEqual(soundingAt(h,out),[64,67],app);
  }
});

test('fingered chord shows the Fingered tag',async()=>{
  const {doc}=await fingeredShared();
  for (const [app,list] of [['cube','#arrTrack'],['tonnetz','#progStrip']]) {
    const h=await receive(app,doc);
    const tags=[...h.w.document.querySelectorAll(list+' .host-fingered')];
    assert.equal(tags.length,1,app);
    assert.equal(tags[0].textContent,'Fingered',app);
    assert.doesNotMatch(tags[0].closest('div').textContent,/\p{Extended_Pictographic}/u,app);
  }
});

test('a Cube move drops the fingering in the next revision and Circle of Fifths shows the new chord unfingered',async()=>{
  const m=new Map(), storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v))};
  const sync=Harmonia.harmonySync.create({storage});
  const via=h=>async(op,payload)=>h.call(op,payload);
  const {f,record}=await fingeredShared();
  const first=await sync.leave('fifths',via(f));
  assert.equal(first.published,true);
  const cube=await open('cube');
  cube.call('activate');
  await sync.enter('cube',via(cube));
  assert.deepEqual(fingeredOut(cube),record);
  const root=firstChord(cube.call('export')).rootPitchClass;
  const S=cube.w.__CUBEDANCE_STUDIO__;
  S.selectArrangementStep('A',0,{audition:false});
  cube.click('#transformScopeSwitch [data-tscope="chord"]');
  // An axis inversion makes it a different chord (a transpose would move the fingering instead).
  cube.click('#btnApplyInvert');
  await settle();
  const moved=firstChord(cube.call('export'));
  assert.notEqual(moved.rootPitchClass,root);
  assert.equal(moved.extensions?.harmonia?.fingered,undefined);
  assert.equal(cube.w.document.querySelectorAll('.host-fingered').length,0);
  const next=await sync.leave('cube',via(cube));
  assert.deepEqual(next,{published:true,revision:first.revision+1});
  assert.equal((await sync.enter('fifths',via(f))).loaded,'mse');
  const slot=Object.values(JSON.parse(JSON.stringify(f.call('snapshot'))).sections).flat()[0];
  // Unfingered, so Circle of Fifths holds the shared chord's notes as a host voicing it may re-voice.
  assert.equal(slot.customVoicing,false);
  assert.equal(slot.hostVoiced,true);
  assert.deepEqual(slot.midis,moved.resolvedMidiNotes);
  assert.notDeepEqual(slot.midis,record.midis);
  assert.equal(fingeredOut(f),undefined);
});

test('undo restores the fingering',async()=>{
  const {doc,record}=await fingeredShared();
  const cube=await receive('cube',doc), S=cube.w.__CUBEDANCE_STUDIO__;
  S.selectArrangementStep('A',0,{audition:false});
  cube.click('#transformScopeSwitch [data-tscope="chord"]');
  cube.click('#btnApplyInvert');
  await settle();
  assert.equal(fingeredOut(cube),undefined);
  S.undo();
  await settle();
  assert.deepEqual(fingeredOut(cube),record);
  assert.deepEqual(cube.call('chords')[0].midi,record.midis);
  assert.equal(cube.w.document.querySelectorAll('.host-fingered').length,1);
  S.redo();
  await settle();
  assert.equal(fingeredOut(cube),undefined);
  const tonnetz=await receive('tonnetz',doc);
  tonnetz.w.document.querySelector('#progStrip .prog-pill').click();
  tonnetz.w.document.querySelector('[data-td-op="P"]').click();
  await settle();
  assert.equal(fingeredOut(tonnetz),undefined);
  tonnetz.w.document.getElementById('undoProgBtn').click();
  await settle();
  assert.deepEqual(fingeredOut(tonnetz),record);
  assert.deepEqual(tonnetz.call('chords')[0].midi,record.midis);
  assert.equal(tonnetz.w.document.querySelectorAll('#progStrip .host-fingered').length,1);
});

// The editor's own Harmonia.fingering.transpose, returning plain objects for deep comparison.
const realmTranspose=h=>({transpose:(r,n)=>JSON.parse(JSON.stringify(h.w.Harmonia.fingering.transpose(r,n)))});
test('a Tonnetz transpose moves the fingering with the chord, octaves included, and undo restores it',async()=>{
  const {doc,record}=await fingeredShared();
  const h=await receive('tonnetz',doc), T=realmTranspose(h);
  const shift=async n=>{ h.w.document.querySelector(`[data-td-shift="${n}"]`).click(); await settle(); };
  h.w.document.getElementById('scopeSectionBtn').click();
  await shift(2);
  const up=T.transpose(record,2);
  assert.notDeepEqual(up,record);
  assert.deepEqual(fingeredOut(h),up);
  assert.deepEqual(h.call('chords')[0].midi,up.midis);
  await shift(12);
  assert.deepEqual(fingeredOut(h),T.transpose(up,12));
  assert.deepEqual(h.call('chords')[0].midi,up.midis.map(m=>m+12));
  await shift(-12);
  assert.deepEqual(h.call('chords')[0].midi,up.midis);
  // Undo steps back to the original fingering.
  h.w.document.getElementById('undoProgBtn').click();
  h.w.document.getElementById('undoProgBtn').click();
  h.w.document.getElementById('undoProgBtn').click();
  await settle();
  assert.deepEqual(fingeredOut(h),record);
  assert.deepEqual(h.call('chords')[0].midi,record.midis);
});

test('a Tonnetz single-chord shift moves only that chord\'s fingering',async()=>{
  const {doc,record}=await fingeredShared();
  const h=await receive('tonnetz',doc), T=realmTranspose(h), d=h.w.document;
  d.getElementById('scopeChordBtn').click();
  const pills=()=>d.querySelectorAll('.prog-pill');
  assert.ok(pills().length>1);
  // Shifting the second chord leaves the fingered first chord as it was.
  pills()[1].click();
  d.querySelector('[data-td-shift="2"]').click();
  await settle();
  assert.deepEqual(fingeredOut(h),record);
  assert.deepEqual(h.call('chords')[0].midi,record.midis);
  pills()[0].click();
  d.querySelector('[data-td-shift="2"]').click();
  await settle();
  assert.deepEqual(fingeredOut(h),T.transpose(record,2));
});

test('a Tonnetz previewed shift moves the fingering only when applied',async()=>{
  const {doc,record}=await fingeredShared();
  const h=await receive('tonnetz',doc), T=realmTranspose(h), d=h.w.document;
  d.getElementById('scopeSectionBtn').click();
  d.getElementById('previewModeBtn').click();
  d.querySelector('[data-td-shift="3"]').click();
  await settle();
  assert.deepEqual(fingeredOut(h),record,'a preview changes nothing');
  d.getElementById('tdCancelPrevBtn').click();
  await settle();
  assert.deepEqual(fingeredOut(h),record,'cancel keeps it');
  d.querySelector('[data-td-shift="3"]').click();
  d.getElementById('tdApplyPrevBtn').click();
  await settle();
  assert.deepEqual(fingeredOut(h),T.transpose(record,3));
  assert.deepEqual(h.call('chords')[0].midi,T.transpose(record,3).midis);
});

for (const [label,midis] of [['two-string',[64,67]],['inverted',[52,60,64,67]]]) test(`tonnetz sounds a ${label} fingered chord with no added bass`,async()=>{
  const {doc,record}=await fingeredC(midis);
  const h=await receive('tonnetz',doc);
  const heard=[];
  h.w.__TONNETZ_AUDITION_CAPTURE__=sorted=>heard.push(sorted);
  h.w.dispatchEvent(new h.w.Event('click'));
  const [c]=h.call('chords');
  h.call('auditionChord',{id:c.id});
  await new Promise(r=>setTimeout(r,60));
  assert.deepEqual(JSON.parse(JSON.stringify(uniqSorted(heard.flat()))),record.midis,'audition');
  heard.length=0;
  h.click('#playProgBtn');
  await new Promise(r=>setTimeout(r,60));
  h.call('stop');
  assert.ok(heard.length>0);
  assert.deepEqual(JSON.parse(JSON.stringify(heard[0])),record.midis,'playback');
  // A pedal bass the player turned on still sounds under it.
  const pedal=await receive('tonnetz',doc), got=[];
  pedal.w.__TONNETZ_AUDITION_CAPTURE__=sorted=>got.push(sorted);
  pedal.w.dispatchEvent(new pedal.w.Event('click'));
  const sel=pedal.w.document.getElementById('pedalBassSelect'); sel.value='7'; sel.dispatchEvent(new pedal.w.Event('change',{bubbles:true}));
  got.length=0;
  pedal.call('auditionChord',{id:pedal.call('chords')[0].id});
  await new Promise(r=>setTimeout(r,60));
  assert.deepEqual(JSON.parse(JSON.stringify(uniqSorted(got.flat()))),[43,...record.midis],'pedal');
});

test('a Cube reduction change keeps an inverted fingering',async()=>{
  const {doc,record}=await fingeredC([52,60,64,67]);
  const cube=await receive('cube',doc), S=cube.w.__CUBEDANCE_STUDIO__;
  assert.deepEqual(fingeredOut(cube),record);
  S.selectArrangementStep('A',0,{audition:false});
  const sel=cube.w.document.getElementById('selReductionChoice');
  const current=S.getStateSnapshot().sections.A[0].vertexId;
  assert.ok(current);
  const other=S.GRAPH.vertices.find(v=>v.id!==current).id;
  sel.append(Object.assign(cube.w.document.createElement('option'),{value:other,textContent:other}));
  sel.value=other;
  sel.dispatchEvent(new cube.w.Event('change'));
  await settle();
  assert.deepEqual(fingeredOut(cube),record);
  assert.deepEqual(cube.call('chords')[0].midi,record.midis);
  assert.equal(cube.w.document.querySelectorAll('.host-fingered').length,1);
});

test('a Cube section shift transposes the fingering, and undo restores it',async()=>{
  const {doc,record}=await fingeredShared();
  const cube=await receive('cube',doc), S=cube.w.__CUBEDANCE_STUDIO__, T=realmTranspose(cube);
  S.selectArrangementStep('A',0,{audition:false});
  cube.click('#transformScopeSwitch [data-tscope="section"]');
  assert.notEqual(S.requestSemitoneTransform(2,{forceImmediate:true})?.ok,false);
  await settle();
  const up=T.transpose(record,2);
  assert.notDeepEqual(up,record);
  assert.deepEqual(fingeredOut(cube),up);
  assert.deepEqual(cube.call('chords')[0].midi,up.midis);
  // Through the preview too.
  cube.click('#btnPreviewFirstToggle');
  assert.equal(S.requestSemitoneTransform(3)?.preview,true);
  assert.deepEqual(fingeredOut(cube),up);
  assert.equal(S.applyPendingPreview(),true);
  await settle();
  assert.deepEqual(fingeredOut(cube),T.transpose(up,3));
  // Undo steps back through each transpose to the original fingering.
  S.undo();
  await settle();
  assert.deepEqual(fingeredOut(cube),up);
  S.undo();
  await settle();
  assert.deepEqual(fingeredOut(cube),record);
  assert.deepEqual(cube.call('chords')[0].midi,record.midis);
  // A single-chord shift is a transpose too: the shape moves.
  cube.click('#btnPreviewFirstToggle');
  cube.click('#transformScopeSwitch [data-tscope="chord"]');
  S.selectArrangementStep('A',0,{audition:false});
  assert.notEqual(S.requestSemitoneTransform(2,{forceImmediate:true})?.ok,false);
  await settle();
  assert.deepEqual(fingeredOut(cube),up);
  assert.deepEqual(cube.call('chords')[0].midi,up.midis);
  S.undo();
  await settle();
  assert.deepEqual(fingeredOut(cube),record);
});

// Circle of Fifths with chord 1 received as the open C shape [x,3,2,0,1,0] at this capo.
async function fifthsOpenC(capo=0,shape={midis:[48,52,55,60,64],frets:[null,3,2,0,1,0]}) {
  const src=await open('fifths');
  src.call('activate');
  // The shared progression carries the capo; Circle of Fifths takes it on import.
  const capoSel=src.w.document.getElementById('capoSelect');
  capoSel.value=String(capo);
  capoSel.dispatchEvent(new src.w.Event('change'));
  const doc=Harmonia.harmonySync.progression(src.call('export'));
  const c=firstChord(doc);
  const record={v:1,...shape,key:src.w.Harmonia.fingering.chordKey([0,4,7],0)};
  Object.assign(c,{symbol:'C',rootPitchClass:0,bassPitchClass:0,pitchClasses:[0,4,7],resolvedMidiNotes:[...record.midis],
    extensions:{...c.extensions,harmonia:{...c.extensions?.harmonia,fingered:record}}});
  const f=await open('fifths');
  f.call('activate');
  f.call('importHarmony',{text:JSON.stringify(doc)});
  assert.equal(f.w.eval('state').capo,capo);
  assert.deepEqual(fingeredOut(f),record);
  return {f,record,doc};
}
const transposeCard=(f,pc)=>{
  f.w.document.getElementById('transposeTargetTonic').value=String(pc);
  f.w.document.getElementById('applyTransposeBtn').click();
};
const firstSlot=f=>JSON.parse(JSON.stringify(f.w.eval('CanonicalTimelineResolver').resolveProjectTimeline(f.w.eval('state'),'all').chordPlacements[0].slot));

test('without a capo a received fingering keeps its typed chord name',async()=>{
  const src=await open('fifths');
  src.call('activate');
  const doc=Harmonia.harmonySync.progression(src.call('export'));
  const c=firstChord(doc);
  const record={v:1,midis:[48,52,55,60,64],frets:[null,3,2,0,1,0],key:src.w.Harmonia.fingering.chordKey([0,4,7],0)};
  Object.assign(c,{symbol:'Cmaj',rootPitchClass:0,bassPitchClass:0,pitchClasses:[0,4,7],resolvedMidiNotes:[...record.midis],
    extensions:{...c.extensions,harmonia:{...c.extensions?.harmonia,fingered:record}}});
  const f=await open('fifths');
  f.call('activate');
  f.call('importHarmony',{text:JSON.stringify(doc)});
  assert.equal(f.w.eval('state').capo,0);
  assert.deepEqual(fingeredOut(f),record);
  assert.equal(firstSlot(f).customSymbol,'Cmaj');
  assert.equal(f.call('chords')[0].symbol,'Cmaj');
});

test('hosted fifths transpose keeps the fingered shape',async()=>{
  const {f,record}=await fifthsOpenC();
  transposeCard(f,2);
  await settle();
  assert.deepEqual(firstSlot(f).frets,[null,5,4,2,3,2]);
  assert.deepEqual(fingeredOut(f),{v:1,midis:[50,54,57,62,66],frets:[null,5,4,2,3,2],key:'2,6,9/2'});
  assert.match(f.call('chords')[0].symbol,/^D(\/|$)/);
  // Undo restores the open C.
  f.w.document.getElementById('undoBtn').click();
  await settle();
  assert.deepEqual(fingeredOut(f),record);
  assert.deepEqual(firstSlot(f).frets,[null,3,2,0,1,0]);
});

test('under a capo a hosted fifths transpose moves the fingering in the sounding frame',async()=>{
  // Below the capo the open C is held with its absolute frets; up a fourth it fits above the capo again.
  const {f,record}=await fifthsOpenC(3);
  const T=realmTranspose(f);
  assert.equal(firstSlot(f).capoBakedIn,true);
  transposeCard(f,(f.w.eval('state').tonicPc+5)%12);
  await settle();
  const up=T.transpose(record,5);
  assert.deepEqual(up.frets,[null,8,7,5,6,5]);
  assert.deepEqual(fingeredOut(f),up);
  assert.deepEqual(f.call('chords')[0].midi,up.midis);
  const slot=firstSlot(f);
  assert.equal(slot.capoBakedIn,false);
  assert.deepEqual(slot.frets,[null,5,4,2,3,2]);
  assert.match(f.call('chords')[0].symbol,/^D(\/|$)/);
  // Back down a fourth it is below the capo once more and sounds the open C.
  transposeCard(f,(f.w.eval('state').tonicPc+7)%12);
  await settle();
  assert.deepEqual(fingeredOut(f),record);
  assert.equal(firstSlot(f).capoBakedIn,true);
});

test('past the last fret Tonnetz and Circle of Fifths re-finger a shape alike',async()=>{
  // C and E at the 15th and 14th frets, up a tone: past the last fret, so both re-finger D and F# at the 7th.
  const {f,doc}=await fifthsOpenC(0,{midis:[60,64],frets:[null,15,14,null,null,null]});
  const want={v:1,midis:[62,66],frets:[null,null,null,7,7,null],key:'2,6,9/2'};
  transposeCard(f,(f.w.eval('state').tonicPc+2)%12);
  await settle();
  assert.deepEqual(fingeredOut(f),want,'fifths');
  assert.deepEqual(firstSlot(f).frets,want.frets);
  const t=await receive('tonnetz',doc);
  t.w.document.querySelector('[data-td-shift="2"]').click();
  await settle();
  assert.deepEqual(fingeredOut(t),want,'tonnetz');
});

test('a keyboard-only fingering moves by semitones in all three editors, with no octave jump',async()=>{
  // Keyboard-only C: its frets are null, so down 1 is exactly its notes down 1 (as a shape it would go below the nut).
  const src=await open('fifths');
  src.call('activate');
  const doc=Harmonia.harmonySync.progression(src.call('export'));
  const c=firstChord(doc);
  const record={v:1,midis:[48,52,55,60,64],frets:null,key:src.w.Harmonia.fingering.chordKey([0,4,7],0)};
  Object.assign(c,{symbol:'C',rootPitchClass:0,bassPitchClass:0,pitchClasses:[0,4,7],resolvedMidiNotes:[...record.midis],
    extensions:{...c.extensions,harmonia:{...c.extensions?.harmonia,fingered:record}}});
  const want={v:1,midis:[47,51,54,59,63],frets:null,key:'3,6,11/11'};
  const f=await receive('fifths',doc);
  assert.deepEqual(fingeredOut(f),record,'fifths keeps it keyboard-only');
  transposeCard(f,11);
  await settle();
  assert.deepEqual(fingeredOut(f),want,'fifths');
  assert.deepEqual(f.call('chords')[0].midi,want.midis,'fifths sounds');
  const t=await receive('tonnetz',doc);
  t.w.document.querySelector('[data-td-shift="-1"]').click();
  await settle();
  assert.deepEqual(fingeredOut(t),want,'tonnetz');
  assert.deepEqual(t.call('chords')[0].midi,want.midis,'tonnetz sounds');
  const cube=await receive('cube',doc), S=cube.w.__CUBEDANCE_STUDIO__;
  S.selectArrangementStep('A',0,{audition:false});
  assert.notEqual(S.requestSemitoneTransform(-1,{forceImmediate:true})?.ok,false);
  await settle();
  assert.deepEqual(fingeredOut(cube),want,'cube');
  assert.deepEqual(cube.call('chords')[0].midi,want.midis,'cube sounds');
});

test('patterns play over fingered notes',async()=>{
  const {doc,record}=await fingeredShared();
  for (const app of ['cube','tonnetz']) {
    const h=await receive(app,doc);
    const [c]=h.call('chords');
    const P=h.w.Harmonia.patterns;
    h.call('setPatterns',{byChord:{[c.id]:P.preset('arp-up')},swing:0});
    const rendered=P.renderChord({...c,startTick:0},P.preset('arp-up'),0);
    assert.ok(rendered.length>0,app);
    assert.ok(rendered.every(e=>record.midis.includes(e.midi)),app);
    const out=firstChord(h.call('export'));
    const played=soundingAt(h,out);
    assert.ok(played.length>0 && played.every(m=>record.midis.includes(m)),app+' '+played);
    assert.deepEqual(out.extensions?.harmonia?.fingered,record,app);
  }
});

test('a keyboard-only fingering survives a fifths native reload and still moves by semitones',async()=>{
  const src=await open('fifths');
  src.call('activate');
  const doc=Harmonia.harmonySync.progression(src.call('export'));
  const c=firstChord(doc);
  const record={v:1,midis:[48,52,55,60,64],frets:null,key:src.w.Harmonia.fingering.chordKey([0,4,7],0)};
  Object.assign(c,{symbol:'C',rootPitchClass:0,bassPitchClass:0,pitchClasses:[0,4,7],resolvedMidiNotes:[...record.midis],
    extensions:{...c.extensions,harmonia:{...c.extensions?.harmonia,fingered:record}}});
  const f=await receive('fifths',doc);
  assert.equal(typeof firstSlot(f).hostKeyboardFrets,'string');
  const copy=await open('fifths');
  copy.call('activate');
  copy.call('importHarmony',{text:JSON.stringify(f.call('snapshot'))});
  assert.equal(firstSlot(copy).hostKeyboardFrets,firstSlot(f).hostKeyboardFrets,'the marker reloads');
  assert.deepEqual(fingeredOut(copy),record,'still keyboard-only');
  transposeCard(copy,11);
  await settle();
  assert.deepEqual(fingeredOut(copy).midis,record.midis.map(m=>m-1),'down 1, not up 11');
  assert.equal(fingeredOut(copy).frets,null);
});

test('fifths has a Reverb slider that sets the native reverb wet and round-trips',async()=>{
  const f=await open('fifths'), d=f.w.document, slider=d.getElementById('reverbSlider');
  assert.ok(slider,'slider exists');
  assert.deepEqual([slider.min,slider.max,slider.value],['0','75','16']);
  assert.match(slider.closest('div').textContent,/Reverb/);
  const node={wet:{value:0.16}};
  f.w.nodeStub=node;
  f.w.eval('hostReverbNode=window.nodeStub');
  slider.value='40';
  slider.dispatchEvent(new f.w.Event('input',{bubbles:true}));
  assert.equal(node.wet.value,0.4);
  assert.equal(f.w.eval('state').reverb,40);
  const snap=JSON.parse(JSON.stringify(f.call('snapshot')));
  assert.equal(snap.reverb,40);
  const g=await open('fifths');
  g.call('activate');
  g.call('importHarmony',{text:JSON.stringify(snap)});
  assert.equal(g.w.document.getElementById('reverbSlider').value,'40');
  assert.equal(g.w.eval('state').reverb,40);
  // A local setting: the shared export carries no trace of it.
  assert.equal(JSON.stringify(f.call('export')).includes('reverb'),false);
});

// A chord fingered in the 4th section or later must survive Tonnetz (sections past C are extraSections).
test('tonnetz keeps a fingering in a 4th section through Circle of Fifths and back',async()=>{
  const f=await open('fifths');
  f.call('activate');
  const doc=Harmonia.harmonySync.progression(f.call('export'));
  const chords=doc.chords.slice().sort((a,b)=>a.startTick-b.startTick);
  assert.equal(chords.length,4);
  doc.sections=chords.map((c,i)=>({...(doc.sections[0]||{}),id:'sec'+i,name:'ABCD'[i],startTick:c.startTick,durationTicks:c.durationTicks}));
  const last=chords[3], midis=[53,57,60,65];
  const record={v:1,midis,frets:null,key:f.w.Harmonia.fingering.chordKey([5,9,0],5)};
  last.extensions={...last.extensions,harmonia:{...last.extensions?.harmonia,fingered:record}};
  last.resolvedMidiNotes=[...midis];
  const t=await receive('tonnetz',doc);
  const tc=t.call('chords');
  assert.equal(tc.length,4,'tonnetz lists the 4th-section chord');
  assert.deepEqual(tc[3].midi,midis);
  const out=t.call('export').chords.find(c=>c.startTick===last.startTick);
  assert.deepEqual(out.extensions?.harmonia?.fingered,record);
  // Back to Circle of Fifths from what Tonnetz publishes.
  const back=await receive('fifths',Harmonia.harmonySync.progression(t.call('export')));
  const slots=Object.values(JSON.parse(JSON.stringify(back.call('snapshot'))).sections).flat();
  const s=slots[3];
  assert.equal(s.customVoicing,true);
  assert.deepEqual(s.midis,midis);
  assert.equal(back.call('export').chords.find(c=>c.startTick===last.startTick).extensions?.harmonia?.fingered?.midis.join(),midis.join());
});

// A Circle of Fifths chord keeps its shared id when chords are deleted or inserted, so its pattern stays with it.
test('fifths chord ids follow the chord, not its position',async()=>{
  const h=await open('fifths');
  h.call('activate');
  const P=h.w.Harmonia.patterns;
  const click=sel=>h.w.document.querySelector(sel).dispatchEvent(new h.w.MouseEvent('click',{bubbles:true}));
  const symbols=()=>h.call('chords').map(c=>c.symbol);
  const [c1,c2]=h.call('chords');
  assert.deepEqual(symbols(),['C','G','Am','F']);
  h.call('setPatterns',{byChord:{[c2.id]:P.preset('arp-up')},swing:0});
  // Delete chord 1: the pattern is still on G.
  click('.del-btn[data-idx="0"]');
  await settle();
  assert.deepEqual(symbols(),['G','Am','F']);
  const after=h.call('chords');
  assert.equal(after[0].id,c2.id);
  assert.ok(!after.some(c=>c.id===c1.id));
  const notesAt=c=>h.w.buildTimelineEvents().filter(e=>e.kind==='note' && e.tick>=c.startTick && e.tick<c.startTick+c.durationTicks).length;
  const patterned=P.renderChord({...after[0],startTick:0},P.preset('arp-up'),0).length;
  assert.equal(notesAt(after[0]),patterned);
  assert.notEqual(notesAt(after[1]),patterned);
  // Insert a chord before G: every chord keeps its id and the new one gets its own.
  click('.dup-btn[data-idx="0"]');
  await settle();
  const ids=h.call('chords').map(c=>c.id);
  assert.equal(ids.length,4);
  assert.equal(new Set(ids).size,4);
  assert.equal(ids[0],c2.id);
  assert.deepEqual(ids.slice(2),after.slice(1).map(c=>c.id));
  // The ids are saved with the slots and survive a native reload.
  const saved=JSON.parse(JSON.stringify(h.call('snapshot')));
  assert.deepEqual(Object.values(saved.sections).flat().map(s=>s.exchangeId),ids);
  const fresh=await open('fifths');
  fresh.call('activate');
  fresh.call('importHarmony',{text:JSON.stringify(saved)});
  assert.deepEqual(fresh.call('chords').map(c=>c.id),ids);
});

// Time signatures: the drawer's meter reaches each editor's native export.
async function midiBytes(h,button) {
  let blob=null;
  h.w.URL.createObjectURL=b=>{blob=b;return 'blob:x';}; h.w.URL.revokeObjectURL=()=>{};
  h.w.HTMLAnchorElement.prototype.click=function(){};
  h.click(button);
  return [...new Uint8Array(await blob.arrayBuffer())];
}
const hasMeta=(bytes,seq)=>bytes.some((_,i)=>seq.every((b,k)=>bytes[i+k]===b));
const inThree=h=>h.call('chords').map(c=>({id:c.id,beats:3}));
const stable=doc=>{const d=JSON.parse(JSON.stringify(doc)); delete d.metadata.exportedAt; return d;};

for (const [app,button] of [['cube','#btnExportMidi'],['tonnetz','#exportMidiBtn']]) {
  test(`IT-M${app==='cube'?1:2} ${app} setMeter exports 3/4 with converted lengths`,async()=>{
    const h=await open(app);
    if (app==='tonnetz') { await stage(h,ref); h.call('activate'); }
    const lengths=inThree(h);
    h.call('setMeter',{meter:[3,4],lengths});
    const doc=live(h);
    assert.equal(doc.timeSignatureMap[0].numerator,3);
    assert.equal(doc.metadata.timeSignature.numerator,3);
    assert.deepEqual(doc.chords.map(c=>c.durationTicks),lengths.map(()=>2880));
    const starts=doc.chords.map(c=>c.startTick);
    assert.deepEqual(starts,starts.map((_,i)=>i*2880),'chords follow one another');
    assert.ok(hasMeta(await midiBytes(h,button),[0xFF,0x58,0x04,3,2]),'MIDI carries a 3/4 time signature');
  });
}

test('IT-M3 the Cube beat cycle in 3/4 runs 3, 6, 1',async()=>{
  const h=await open('cube');
  const [first]=h.call('chords');
  h.call('setMeter',{meter:[3,4],lengths:[{id:first.id,beats:3}]});
  h.click('.chip-dur');
  assert.equal(h.call('chords')[0].durationTicks,6*960);
  h.click('.chip-dur');
  assert.equal(h.call('chords')[0].durationTicks,960);
});

test('IT-M4 a 4/4 setMeter with no lengths leaves both exports unchanged',async()=>{
  for (const app of ['cube','tonnetz']) {
    const h=await open(app);
    const before=stable(live(h));
    assert.equal(before.timeSignatureMap[0].numerator,4);
    h.call('setMeter',{meter:[4,4],lengths:null});
    assert.deepEqual(stable(live(h)),before);
  }
});

// Each measure's length in ticks: the first voice's note and forward durations, chord notes counted once.
function measureLengths(xml) {
  const div=Number(xml.match(/<divisions>(\d+)<\/divisions>/)[1]);
  return [...xml.matchAll(/<measure number="\d+"[^>]*>([\s\S]*?)<\/measure>/g)].map(([,body])=>{
    let t=0;
    for (const [,fwd,n] of body.split('<backup>')[0].matchAll(/<forward>\s*<duration>(\d+)<\/duration>|<note[ >]([\s\S]*?)<\/note>/g))
      if (fwd) t+=Number(fwd); else if (!n.includes('<chord/>')) t+=Number(n.match(/<duration>(\d+)/)[1]);
    return t*960/div;
  });
}
test('IT-M5 fifths setMeter exports 3/4 exchange, MusicXML and MIDI',async()=>{
  for (const patterned of [false,true]) {
    const h=await open('fifths');
    h.call('activate');
    h.call('setMeter',{meter:[3,4],lengths:null});
    const chords=h.call('chords');
    assert.ok(chords.length>=2);
    if (patterned) h.call('setPatterns',{byChord:{[chords[0].id]:h.w.Harmonia.patterns.preset('w-waltz')},swing:0});
    const doc=live(h);
    assert.equal(doc.timeSignatureMap[0].numerator,3);
    assert.deepEqual(doc.chords.map(c=>c.durationTicks),chords.map(()=>2880));
    const xml=await fifthsXml(h);
    assert.match(xml,/<beats>3<\/beats>/);
    assert.deepEqual(measureLengths(xml),chords.map(()=>2880),'one 3-beat measure per chord'+(patterned?' (patterned)':''));
    assert.ok(hasMeta(await midiBytes(h,'#exportMidiBtn'),[0xFF,0x58,0x04,3,2]),'MIDI carries a 3/4 time signature');
    assert.deepEqual(h.errors,[]);
  }
});
test('IT-M6 fifths patterned playback in 3/4 keeps each chord inside its bar',async()=>{
  const h=await open('fifths');
  h.call('activate');
  h.call('setMeter',{meter:[3,4],lengths:null});
  const P=h.w.Harmonia.patterns, chords=h.call('chords');
  assert.deepEqual(chords.map(c=>[c.startTick,c.durationTicks]),chords.map((_,i)=>[i*2880,2880]),'chords are one 3/4 bar each');
  h.call('setPatterns',{byChord:Object.fromEntries(chords.map(c=>[c.id,P.preset('w-waltz')])),swing:0});
  const notes=h.w.buildTimelineEvents().filter(e=>e.kind==='note');
  chords.forEach((c,i)=>{
    const lo=i*2880, hi=lo+2880, mine=notes.filter(e=>e.tick>=lo && e.tick<hi);
    assert.ok(mine.some(e=>e.tick===lo),'chord '+i+' starts at '+lo);
    assert.deepEqual([...new Set(mine.map(e=>e.tick-lo))].sort((a,b)=>a-b),[0,960,1920],'waltz onsets in bar '+i);
    for (const e of mine) assert.ok(e.tick+e.durationTicks<=hi,'note at '+e.tick+' ends by '+hi);
  });
  assert.deepEqual(h.errors,[]);
});
// The sheet and tab previews draw each measure from these events (PPQ 960 from the barline).
const previewOf=(h,m)=>[...h.w.hostPreviewEvents(m,h.w.buildMeasureEvents(m,'sustain'))];
test('IT-M7 fifths previews place a triplet pattern where the MusicXML does',async()=>{
  const h=await open('fifths');
  h.call('activate');
  const P=h.w.Harmonia.patterns, [c]=h.call('chords');
  const triplets={...P.resize(P.preset('campfire'),{subdiv:'3'}),steps:Array(12).fill('H'),accents:Array(12).fill(1)};
  h.call('setPatterns',{byChord:{[c.id]:triplets},swing:0});
  const xmlOnsets=[...new Set(within(c,await fifthsXml(h)).map(n=>n.start-c.startTick))];
  assert.deepEqual(xmlOnsets,Array.from({length:12},(_,i)=>i*320),'MusicXML writes eighth triplets');
  const m=h.w.collectExportMeasures('active')[0], evs=previewOf(h,m);
  assert.deepEqual(evs.filter(e=>e.kind==='note' && !e.tieStop).map(e=>e.startTick),xmlOnsets,'the preview strikes at the exported onsets');
  assert.ok(evs.filter(e=>e.kind==='note').every(e=>e.triplet && e.xmlType==='eighth'),'each strike is an eighth triplet');
  assert.match(h.w.renderScoreSheetSvg('active','sustain'),/class="tuplet"[^>]*>3<\/text>/,'the sheet marks the triplets');
  assert.deepEqual(h.errors,[]);
});
test('IT-M8 fifths previews draw 3/4 measures with three beats',async()=>{
  const h=await open('fifths');
  h.call('activate');
  h.call('setMeter',{meter:[3,4],lengths:null});
  const chords=h.call('chords');
  h.call('setPatterns',{byChord:{[chords[0].id]:h.w.Harmonia.patterns.preset('w-waltz')},swing:0});
  const measures=h.w.collectExportMeasures('active');
  assert.equal(measures.length,chords.length);
  measures.forEach((m,i)=>{
    const evs=previewOf(h,m);
    assert.equal(evs.reduce((s,e)=>s+e.ticks,0),2880,'measure '+i+' holds three beats');
    assert.ok(evs.every(e=>e.startTick+e.ticks<=2880),'measure '+i+' stays inside its bar');
  });
  assert.deepEqual(previewOf(h,measures[0]).filter(e=>e.kind==='note').map(e=>e.startTick),[0,960,1920],'the waltz strikes each beat');
  const svg=h.w.renderScoreSheetSvg('active','sustain');
  assert.match(svg,/· 3\/4/,'the sheet header says 3/4');
  assert.doesNotMatch(svg,/· 4\/4/);
  assert.ok(h.w.generateAsciiTab('active','sustain').length>0);
  assert.deepEqual(h.errors,[]);
});

test('tonnetz Analyze opens and names the chords on the P/L/R path',async()=>{
  const h=await open('tonnetz'), d=h.w.document;
  d.getElementById('analyzerBtn').click();
  assert.ok(d.getElementById('analyzerModal').classList.contains('open'));
  assert.match(d.getElementById('anPathStrip').textContent,/[A-G]/);
  d.getElementById('anQualB').value='min';
  d.getElementById('anQualB').dispatchEvent(new h.w.Event('change'));
  assert.ok(d.querySelectorAll('#anPathStrip .path-chip').length>=2);
});

test('tab runtime is hosted and isolated',async()=>{
  const html=runtime('tab');
  assert.ok(html.includes('harmonia.tab.projects'));
  assert.ok(!html.includes("'tablature_studio_v3'"));
  assert.ok(!html.includes("'TablatureStudioDB'"));
  assert.ok(html.split('if (!hostAudio.allowed) return;').length-1>=2);
  assert.match(html,/<meta http-equiv="Content-Security-Policy"[^>]*worker-src blob:/);
  const h=await open('tab');
  const ready=h.messages.find(m=>m.type==='ready');
  assert.equal(ready.app,'tab');
  assert.equal(ready.value.version,'3.3.0');
  assert.equal(h.call('summary').playing,false);
  assert.equal(typeof h.call('snapshot').native.schemaVersion,'string');
  assert.equal(Object.keys(h.w.localStorage).filter(k=>k.startsWith('tablature_')).length,0);
});

test('a hosted load that only changes the capo redraws Circle of Fifths at that capo',async()=>{
  const h=await open('fifths');
  h.call('activate');
  const shared=JSON.parse(JSON.stringify(Harmonia.harmonySync.progression(h.call('export'))));
  assert.ok(shared.chords.length);
  // As played chords keep their recorded notes, so hostVoice changes no slot; the native capo stays 0.
  shared.chords=shared.chords.map(c=>({...c,asPlayed:true}));
  shared.extensions.circleOfFifths.capo=0;
  shared.extensions.harmonia={...shared.extensions.harmonia,capo:2};
  const x=await open('fifths');
  x.call('activate');
  x.call('importHarmony',{text:JSON.stringify(shared)});
  assert.equal(x.w.eval('state').capo,2);
  const badge=x.w.document.getElementById('capoReadoutBadge');
  assert.ok(!badge.classList.contains('hidden'));
  assert.match(badge.textContent,/Sounding/);
});

// Optional real-browser gate: Cube and Tonnetz export identical notes for the same per-chord patterns.
// Run after starting the workspace server: node tests/patterns-browser.mjs <playwright> [chromium]
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.argv[2] || 'playwright');
const base='http://127.0.0.1:8732/';
// Small SMF reader: returns sorted [startBeat, durBeat, midi, velocity] for every note.
function readMidi(bytes) {
  const u16=o=>bytes[o]<<8|bytes[o+1], u32=o=>(bytes[o]*16777216)+(bytes[o+1]<<16|bytes[o+2]<<8|bytes[o+3]);
  assert.equal(String.fromCharCode(...bytes.slice(0,4)),'MThd');
  const ppq=u16(12), tracks=u16(10), notes=[];
  let p=14;
  for(let t=0;t<tracks;t++) {
    assert.equal(String.fromCharCode(...bytes.slice(p,p+4)),'MTrk');
    const end=p+8+u32(p+4); p+=8;
    let tick=0, running=0;
    const open=new Map();
    const vlq=()=>{let v=0,b;do{b=bytes[p++];v=v*128+(b&127)}while(b&128);return v};
    while(p<end) {
      tick+=vlq();
      let st=bytes[p];
      if(st===0xFF) {p+=2;const n=vlq();p+=n;continue}
      if(st===0xF0||st===0xF7) {p++;const n=vlq();p+=n;continue}
      if(st&128) {running=st;p++} else st=running;
      const kind=st&0xF0, ch=st&15;
      const a=bytes[p++], b=kind===0xC0||kind===0xD0?0:bytes[p++];
      if(kind===0x90&&b>0) {const k=ch+':'+a;(open.get(k)||open.set(k,[]).get(k)).push([tick,b])}
      else if(kind===0x80||(kind===0x90&&b===0)) {
        const q=open.get(ch+':'+a);
        if(q&&q.length) {const [s,v]=q.shift();notes.push([s/ppq,(tick-s)/ppq,a,v])}
      }
    }
    p=end;
  }
  return notes.sort((x,y)=>x[0]-y[0]||x[2]-y[2]||x[1]-y[1]||x[3]-y[3]);
}
const browser=await chromium.launch({executablePath:process.argv[3]});
try {
  const page=await browser.newPage({viewport:{width:1500,height:950}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(25000);
  await page.goto(base+'?workspace');
  const frame=()=>page.frameLocator('#editors iframe:not([hidden])');
  const go=async id=>{await page.click('#'+id);await page.waitForTimeout(1000)};
  await page.locator('#patterns .pstep').first().waitFor();
  // Four or more chords; pedal bass and melody off so only patterned chord voicing is exported.
  const cubeIds=()=>frame().locator('body').evaluate(()=>window.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance').chords.map(c=>c.id));
  while((await cubeIds()).length<5) await frame().locator('#btnAddCurrent').click();
  await frame().locator('body').evaluate(()=>{
    for(const [id,v] of [['selPedalBass','off'],['selMelody','off'],['selMidiMode','performance'],['selMidiScope','song']]) {
      const el=document.getElementById(id); el.value=v; el.dispatchEvent(new Event('change',{bubbles:true}));
    }
  });
  await page.waitForTimeout(800);
  const list=await frame().locator('body').evaluate(()=>window.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance').chords.map(c=>({id:c.id,startTick:c.startTick,durationTicks:c.durationTicks,low:Math.min(...c.resolvedMidiNotes),asPlayed:!!c.asPlayed})));
  const ids=list.map(c=>c.id);
  for(let i=0;i<40&&!await page.evaluate(id=>!!Harmonia.patternStore.entry(id),ids[ids.length-1]);i++) await page.waitForTimeout(250);
  assert.ok(ids.length>=5);
  const state=()=>page.evaluate(ch=>JSON.parse(JSON.stringify(Harmonia.patternStore.toMse(ch))),list);
  const applied=await page.evaluate(ids=>{
    const S=Harmonia.patternStore, P=Harmonia.patterns, clone=o=>JSON.parse(JSON.stringify(o));
    const last=ids[ids.length-1];
        // 1: a custom saved preset, 2: accents (locked), 3: triplet, 4: two bars.
    const saved=clone(P.preset('travis')); saved.steps=['B','3','2','4','B','3','H','4'];
    const pid=S.savePreset('Probe Pluck',saved);
    const lib=S.library().find(x=>x.id===pid);
    const accent=clone(P.preset('rock-drive')); accent.accents=[2,0,1,2,0,1,2,1]; accent.presetId=null; accent.name='Accents';
    const trip=P.resize(P.preset('quarter'),{subdiv:'3'}); trip.steps=['D','-','U','B','-','H','D','-','U','B','-','H'];
    const two=P.resize(P.preset('travis'),{bars:2}); two.steps[9]='H'; two.steps[12]='X';
    S.setPattern(ids[0],lib.pattern); S.setPattern(ids[1],accent,{lock:true}); S.setPattern(ids[2],trip); S.setPattern(ids[3],two);
    S.setPattern(last,P.preset('campfire'));
    S.swing=30;
    const before=ids.map(id=>JSON.stringify(S.entry(id).pattern));
    const res=S.applyAll(last);
    const after=ids.map(id=>JSON.stringify(S.entry(id).pattern));
    return {before,after,locked:ids.map(id=>S.entry(id).locked),res,campfire:JSON.stringify(P.preset('campfire')),n:ids.length};
  },ids);
  for(const i of [0,2,3]) {assert.notEqual(applied.after[i],applied.before[i],'unlocked chord '+i+' changed');assert.equal(applied.after[i],applied.campfire)}
  assert.equal(applied.after[1],applied.before[1],'locked chord unchanged');
  assert.deepEqual(applied.locked.slice(0,4),[false,true,false,false]);
  // Wait until the editor and the shared head carry the patterns.
  for(let i=0;i<30;i++) {
    const ext=await page.evaluate(()=>Harmonia.sync.head()?.mse.extensions?.harmonia?.patterns);
    if(ext&&ext.swing===30&&ext.chords[0].pattern.name==='Campfire Strum') break;
    await page.waitForTimeout(300);
  }
  const before=await state();
  assert.equal(before.swing,30);
  assert.equal(before.library.length,1);
  const save=async(selector)=>{
    const dl=page.waitForEvent('download');
    await frame().locator(selector).dispatchEvent('click');
    const d=await dl;
    const chunks=[];for await(const c of await d.createReadStream()) chunks.push(c);
    return new Uint8Array(Buffer.concat(chunks));
  };
  const cubeBytes=await save('#btnExportMidi');
  await go('tonnetz');
  const tonnetzBytes=await save('#exportMidiBtn');
  const cubeNotes=readMidi(cubeBytes);
  // Patterns own only the chord voicing. Tonnetz also holds a separate root bass under each chord (Cube's pedal bass
  // is off here), always below the chord's lowest note; remove exactly those notes, and check they are the held bass.
  const tonnetzAll=readMidi(tonnetzBytes), tonnetzNotes=[];
  let heldBass=0;
  for(const n of tonnetzAll) {
    const c=list.find(c=>Math.abs(n[0]-c.startTick/960)<1e-9);
    if(c&&n[2]<c.low) {
      assert.ok(Math.abs(n[1]-c.durationTicks/960)<1e-9&&n[3]===90,'held bass spans its chord: '+JSON.stringify(n));
      heldBass++;
    } else tonnetzNotes.push(n);
  }
  assert.ok(tonnetzAll.every(n=>n[2]>=Math.min(...list.map(c=>c.low))-24),'no stray low notes');
  assert.ok(heldBass<=list.length);
  assert.ok(cubeNotes.length>20,'cube exported pattern notes: '+cubeNotes.length);
  assert.deepEqual(tonnetzNotes,cubeNotes,'Cube and Tonnetz MIDI notes are identical');
  assert.ok(new Set(cubeNotes.map(n=>n[3])).size>=3,'velocities carry accents');
  assert.deepEqual(await state(),before,'patterns, locks and library survive the switch');
  await go('cube');
  assert.deepEqual(await state(),before,'and the return');
  // Save the shared harmony file and reopen it in a fresh page.
  await page.click('#fileMenu');
  await page.evaluate(()=>{document.getElementById('harmonyFiles').open=true});
  const dl=page.waitForEvent('download');
  await page.click('#saveHarmony');
  const file=await dl;
  const path=await file.path();
  assert.match(file.suggestedFilename(),/\.harmony\.json$/);
  const reopened=await browser.newPage({viewport:{width:1500,height:950}});
  reopened.on('pageerror',e=>errors.push(e.message));
  reopened.setDefaultTimeout(25000);
  await reopened.addInitScript(()=>{try{sessionStorage.clear();localStorage.clear()}catch{}});
  await reopened.goto(base+'?workspace');
  await reopened.locator('#patterns .pstep').first().waitFor();
  await reopened.click('#fileMenu');
  await reopened.evaluate(()=>{document.getElementById('harmonyFiles').open=true});
  await reopened.setInputFiles('#harmonyFile',path);
  await reopened.waitForTimeout(2500);
  const again=await reopened.evaluate(()=>{
    const ch=Harmonia.sync.head().mse.chords.map(c=>({id:c.id,startTick:c.startTick,asPlayed:!!c.asPlayed}));
    return JSON.parse(JSON.stringify(Harmonia.patternStore.toMse(ch)));
  });
  assert.deepEqual(again.chords.map(c=>[c.startTick,c.pattern,c.locked,c.asPlayed]),before.chords.map(c=>[c.startTick,c.pattern,c.locked,c.asPlayed]),'reopened chord patterns and locks');
  assert.deepEqual(again.library,before.library,'reopened library');
  assert.equal(again.swing,30);
  assert.deepEqual(errors,[]);
  console.log('patterns-browser: ok ('+cubeNotes.length+' identical notes)');
} finally {
  await browser.close();
}

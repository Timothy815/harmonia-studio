// Optional real-browser gate: Cube, Tonnetz and Circle of Fifths export identical notes for the same per-chord patterns.
// Run after starting the workspace server: node tests/patterns-browser.mjs <playwright> [chromium]
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {readMidi} from './smf.mjs';
const {chromium}=createRequire(import.meta.url)(process.argv[2] || 'playwright');
const base='http://127.0.0.1:8732/';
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
  while((await cubeIds()).length<6) await frame().locator('#btnAddCurrent').click();
  await frame().locator('body').evaluate(()=>{
    for(const [id,v] of [['selPedalBass','off'],['selMelody','off'],['selMidiMode','performance'],['selMidiScope','song']]) {
      const el=document.getElementById(id); el.value=v; el.dispatchEvent(new Event('change',{bubbles:true}));
    }
  });
  await page.waitForTimeout(800);
  const list=await frame().locator('body').evaluate(()=>window.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance').chords.map(c=>({id:c.id,startTick:c.startTick,durationTicks:c.durationTicks,low:Math.min(...c.resolvedMidiNotes),asPlayed:!!c.asPlayed})));
  const ids=list.map(c=>c.id);
  for(let i=0;i<40&&!await page.evaluate(id=>!!Harmonia.patternStore.entry(id),ids[ids.length-1]);i++) await page.waitForTimeout(250);
  assert.ok(ids.length>=6);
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
    // The Campfire source is the last chord; the chord before it holds a different pattern that Apply All must replace.
    S.setPattern(ids[ids.length-2],P.preset('arp-up'));
    S.setPattern(last,P.preset('campfire'));
    S.swing=30;
    const before=ids.map(id=>JSON.stringify(S.entry(id).pattern));
    const res=S.applyAll(last);
    const after=ids.map(id=>JSON.stringify(S.entry(id).pattern));
    return {before,after,locked:ids.map(id=>S.entry(id).locked),res,campfire:JSON.stringify(P.preset('campfire')),n:ids.length};
  },ids);
  for(const i of ids.map((_,i)=>i).filter(i=>i!==1&&i!==ids.length-1)) {assert.notEqual(applied.after[i],applied.before[i],'unlocked chord '+i+' changed');assert.equal(applied.after[i],applied.campfire)}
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
  await frame().locator('#pedalBassSelect').selectOption('none');
  const tonnetzBytes=await save('#exportMidiBtn');
  const cubeNotes=readMidi(cubeBytes);
  const tonnetzNotes=readMidi(tonnetzBytes);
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
  // A slash chord progression: both editors sound each slash bass inside the patterned voicing, and the
  // workspace Export, MIDI and MusicXML from Tonnetz carry the pattern, not block chords.
  page.on('dialog',d=>d.accept());
  await go('tonnetz');
  await frame().locator('#presetSelect').selectOption('lineCliche');
  await frame().locator('#loadPresetBtn').dispatchEvent('click');
  await page.waitForTimeout(1200);
  const tonnetzExport=()=>frame().locator('body').evaluate(()=>window.TonnetzFileExchange.buildMusicStudioExchange());
  const slashIds=(await tonnetzExport()).chords.map(c=>c.id);
  assert.equal(slashIds.length,8);
  for(let i=0;i<40&&!await page.evaluate(id=>!!Harmonia.patternStore.entry(id),slashIds[7]);i++) await page.waitForTimeout(250);
  await page.evaluate(ids=>{
    const S=Harmonia.patternStore, P=Harmonia.patterns;
    ids.forEach((id,i)=>S.setPattern(id,P.preset(i%2?'campfire':'travis')));
    S.swing=0;
  },slashIds);
  const linked=mse=>{
    const index=new Map([...mse.chords].sort((a,b)=>a.startTick-b.startTick).map((c,i)=>[c.id,i]));
    return mse.noteEvents.filter(n=>index.has(n.chordId)).map(n=>[index.get(n.chordId),n.startTick,n.durationTicks,n.midi,n.velocity])
      .sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[3]-b[3]||a[2]-b[2]||a[4]-b[4]);
  };
  let tonnetzEvents=[];
  for(let i=0;i<40;i++) {
    tonnetzEvents=linked(await tonnetzExport());
    if(tonnetzEvents.length>8*4) break;
    await page.waitForTimeout(250);
  }
  assert.ok(tonnetzEvents.length>8*4,'Tonnetz workspace Export renders the patterns: '+tonnetzEvents.length);
  const xml=await frame().locator('body').evaluate(()=>window.TonnetzFileExchange.exportMusicXmlString(null,'standard',{scope:'complete'}));
  const firstPart=xml.slice(xml.indexOf('<part id='),xml.indexOf('</part>'));
  const onsets=firstPart.split(/<note[ >]/).slice(1).filter(n=>n.includes('<pitch>')&&!n.startsWith('<chord/>')&&!n.includes('<tie type="stop"/>')).length;
  assert.ok(onsets>8*2,'MusicXML notes follow the pattern: '+onsets+' onsets');
  const slashMidi=await save('#exportMidiBtn');
  const tonnetzChords=(await tonnetzExport()).chords.map(c=>c.resolvedMidiNotes);
  await go('cube');
  await frame().locator('body').evaluate(()=>{
    for(const [id,v] of [['selPedalBass','off'],['selMelody','off']]) {
      const el=document.getElementById(id); el.value=v; el.dispatchEvent(new Event('change',{bubbles:true}));
    }
  });
  await page.waitForTimeout(500);
  const cubeExport=await frame().locator('body').evaluate(()=>window.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance'));
  assert.equal(cubeExport.chords.length,8);
  assert.deepEqual(linked(cubeExport),tonnetzEvents,'Cube and Tonnetz workspace Export chord notes are identical');
  assert.deepEqual(readMidi(await save('#btnExportMidi')),readMidi(slashMidi),'slash chord MIDI is identical');
  // G/B, C/G, C/E: the slash bass is the lowest sounding note of its chord in both editors.
  for(const [i,pc] of [[1,11],[3,7],[5,4]]) {
    assert.equal(Math.min(...tonnetzEvents.filter(e=>e[0]===i).map(e=>e[3]))%12,pc,'chord '+i+' sounds its slash bass');
    assert.equal(Math.min(...tonnetzChords[i])%12,pc,'chord '+i+' voicing holds its slash bass');
  }
  // Circle of Fifths joins: two fingered chords (a 3-string shape and a keyboard voicing) under varied patterns
  // sound the same notes from every editor's MIDI, the workspace Export, MusicXML, a reopened file and a transpose.
  const cmp=(a,b)=>{for(let i=0;i<a.length;i++) if(a[i]!==b[i]) return a[i]<b[i]?-1:1; return 0};
  const midiRows=bytes=>readMidi(bytes).map(([s,d,m,v])=>[Math.round(s*960),Math.round(d*960),m,v]).sort(cmp);
  const mseRows=mse=>mse.noteEvents.map(n=>[n.startTick,n.durationTicks,n.midi,n.velocity]).sort(cmp);
  const open=async()=>{
    const p=await browser.newPage({viewport:{width:1500,height:950}});
    p.on('pageerror',e=>errors.push(e.message));
    p.on('dialog',d=>d.accept());
    p.setDefaultTimeout(25000);
    await p.addInitScript(()=>{try{sessionStorage.clear();localStorage.clear()}catch{}});
    await p.goto(base+'?workspace');
    await p.locator('#patterns .pstep').first().waitFor();
    return p;
  };
  const tools=p=>{
    const frame=()=>p.frameLocator('#editors iframe:not([hidden])');
    const inFrame=fn=>frame().locator('body').evaluate(fn);
    const download=async(selector,where=frame())=>{
      const dl=p.waitForEvent('download');
      await where.locator(selector).dispatchEvent('click');
      const d=await dl;
      const chunks=[];for await(const c of await d.createReadStream()) chunks.push(c);
      return new Uint8Array(Buffer.concat(chunks));
    };
    const show=async(page,id)=>{
      // Editors outside the current workspace group are hidden, so switch group first.
      const group=id==='tab'?'Compose':'Harmony';
      if(await page.evaluate(g=>document.body.dataset.group!==g,group)) {
        if(await page.isVisible('#workspaceMenu')) await page.click('#workspaceMenu');
        await page.click('#group-'+group);
        await page.waitForTimeout(1500);
      }
      await page.click('#'+id);
    };
    const to=async id=>{
      await show(p,id);
      await p.waitForTimeout(1500);
      if(id==='fifths') await frame().locator('#fretboardSvg').waitFor({state:'attached'});
      if(id==='cube') await inFrame(()=>{
        for(const [k,v] of [['selPedalBass','off'],['selMelody','off'],['selMidiMode','performance'],['selMidiScope','song']]) {
          const el=document.getElementById(k); el.value=v; el.dispatchEvent(new Event('change',{bubbles:true}));
        }
      });
      if(id==='tonnetz') await frame().locator('#pedalBassSelect').selectOption('none');
      await p.waitForTimeout(500);
    };
    // Every editor's MIDI and the workspace Export of the active editor, as tick rows.
    const exports=async()=>{
      const out={};
      await to('fifths');
      out.fifths=midiRows(await download('#exportMidiBtn'));
      out.workspace=mseRows(JSON.parse(new TextDecoder().decode(await download('#export',p))));
      await to('cube');
      out.cube=midiRows(await download('#btnExportMidi'));
      await to('tonnetz');
      out.tonnetz=midiRows(await download('#exportMidiBtn'));
      await to('tab');
      out.tab=midiRows(await download('#exportMidiBtn'));
      return out;
    };
    const slots=()=>inFrame(()=>CanonicalTimelineResolver.resolveProjectTimeline(state,'all').chordPlacements
      .map(cp=>({id:cp.slot.id,startTick:cp.startTick,durationTicks:cp.durationTicks,frets:cp.slot.frets,midis:cp.slot.midis.slice()})));
    const fingered=()=>p.evaluate(()=>Harmonia.sync.head().mse.chords.filter(c=>c.extensions?.harmonia?.fingered)
      .map(c=>({startTick:c.startTick,...c.extensions.harmonia.fingered})));
    const patterns=()=>p.evaluate(()=>{
      const ch=Harmonia.sync.head().mse.chords.map(c=>({id:c.id,startTick:c.startTick,asPlayed:!!c.asPlayed}));
      const m=Harmonia.patternStore.toMse(ch);
      return {swing:m.swing,chords:m.chords.map(c=>[c.startTick,c.pattern,c.locked,c.asPlayed])};
    });
    const settle=async()=>{await p.waitForTimeout(1200)};
    return {frame,inFrame,download,to,exports,slots,fingered,patterns,settle};
  };
  const same=(out,label)=>{
    assert.ok(out.fifths.length>20,label+': Circle of Fifths exported pattern notes: '+out.fifths.length);
    assert.deepEqual(out.cube,out.fifths,label+': Cube and Circle of Fifths MIDI are identical');
    assert.deepEqual(out.tonnetz,out.fifths,label+': Tonnetz and Circle of Fifths MIDI are identical');
    assert.deepEqual(out.workspace,out.fifths,label+': the workspace Export carries the same notes');
    assert.deepEqual(out.tab,out.cube,label+': Tablature and Cube MIDI are identical');
  };
  // Chords at these starts sound only their fingered notes.
  const soundsFingered=(rows,records,label)=>{
    for(const f of records) {
      const span=rows.filter(r=>r[0]>=f.startTick && r[0]<f.startTick+1920).map(r=>r[2]);
      assert.ok(span.length,label+': fingered chord at '+f.startTick+' sounds');
      assert.deepEqual([...new Set(span)].filter(m=>!f.midis.includes(m)),[],label+': chord at '+f.startTick+' sounds only '+f.midis);
    }
  };
  {
    const q=await open(), t=tools(q);
    const cubeCount=()=>t.inFrame(()=>window.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance').chords.length);
    while(await cubeCount()<6) await t.frame().locator('#btnAddCurrent').click();
    await t.to('fifths');
    const click=async sel=>{await t.frame().locator(sel).first().dispatchEvent('click');await q.waitForTimeout(300)};
    // Chord 2: the E shape, stripped on the fretboard to its top three strings.
    await click('.prog-card[data-idx="1"]');
    await click('.caged-btn[data-caged="E"]');
    const shape=await t.inFrame(()=>getActiveSlot().frets);
    const played=shape.map((f,s)=>[s,f]).filter(([,f])=>f!==null);
    assert.ok(played.length>3,'the E shape spans more than three strings');
    for(const [s,f] of played.slice(0,played.length-3)) await click(`#fretboardSvg .fret-hit[data-s="${s}"][data-f="${f}"]`);
    // Chord 4: one key added on the keyboard.
    await click('.prog-card[data-idx="3"]');
    const low=await t.inFrame(()=>Math.min(...getActiveSlot().midis)-7);
    await click(`#pianoKeyboard [data-midi="${low}"]`);
    const placed=await t.slots();
    assert.equal(placed.length,6);
    assert.equal(placed[1].frets.filter(f=>f!==null).length,3,'chord 2 is fingered on three strings');
    // The drawer's ids: the chord ids the editor shares (its exported chords, in time order).
    const ids=await t.inFrame(()=>CircleOfFifthsFileExchange.buildMusicStudioExchange().chords.slice().sort((a,b)=>a.startTick-b.startTick).map(c=>c.id));
    assert.deepEqual(await q.evaluate(()=>Object.keys(Harmonia.patternStore.byChord()).sort()),ids.slice().sort(),'the drawer keys Circle of Fifths chords by their shared ids');
    // A strum, an arpeggio, a triplet, two bars, then chord 5 locked and Campfire applied to the rest.
    await q.evaluate(ids=>{
      const S=Harmonia.patternStore, P=Harmonia.patterns;
      const trip=P.resize(P.preset('quarter'),{subdiv:'3'}); trip.steps=['D','-','U','B','-','H','D','-','U','B','-','H'];
      const two=P.resize(P.preset('travis'),{bars:2}); two.steps[9]='H'; two.steps[12]='X';
      S.setPattern(ids[0],P.preset('rock-drive')); S.setPattern(ids[1],P.preset('arp-up')); S.setPattern(ids[2],trip);
      S.setPattern(ids[3],two); S.setPattern(ids[4],P.preset('travis')); S.setPattern(ids[5],P.preset('campfire'));
    },ids);
    await t.settle();
    const records=await t.fingered();
    assert.deepEqual(records.map(r=>r.startTick),[placed[1].startTick,placed[3].startTick],'chords 2 and 4 carry fingered records');
    assert.deepEqual(records[0].midis,[...placed[1].midis].sort((a,b)=>a-b),'chord 2 record sounds its three strings');
    assert.equal(records[1].frets,null,'chord 4 is fingered on the keyboard only');
    assert.ok(records[1].midis.includes(low),'chord 4 record holds the added key');
    const varied=await t.exports();
    same(varied,'varied patterns');
    soundsFingered(varied.fifths,records,'varied patterns');
    await t.to('fifths');
    await q.evaluate(ids=>{
      const S=Harmonia.patternStore;
      S.toggleLock(ids[4]);
      S.applyAll(ids[5]);
      S.swing=30;
    },ids);
    await t.settle();
    const applied=await t.patterns();
    assert.equal(applied.swing,30);
    assert.deepEqual(applied.chords.map(c=>c[2]),[false,false,false,false,true,false],'chord 5 is locked');
    assert.equal(applied.chords[4][1].name,'Travis Pick');
    for(const i of [0,1,2,3]) assert.deepEqual(applied.chords[i][1],applied.chords[5][1],'Campfire reached chord '+(i+1));
    const swung=await t.exports();
    same(swung,'Campfire with swing');
    soundsFingered(swung.fifths,records,'Campfire with swing');
    assert.notDeepEqual(swung.fifths,varied.fifths,'swing and Campfire change the notes');
    // MusicXML from Circle of Fifths and Tonnetz: the same pitches and durations, and no fingering marks.
    // Sounding notes of the first part as [startTick,durationTicks,midi], with tied segments merged.
    const xmlNotes=text=>{
      const part=text.slice(text.indexOf('<part id='),text.indexOf('</part>'));
      const divisions=[...part.matchAll(/<divisions>(\d+)<\/divisions>/g)].map(m=>+m[1]);
      assert.ok(divisions.length,'MusicXML declares divisions');
      const step={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
      let div=divisions[0], time=0, last=0;
      const notes=[], open=new Map();
      for(const m of part.matchAll(/<divisions>(\d+)<\/divisions>|<backup>\s*<duration>(\d+)<\/duration>|<forward>\s*<duration>(\d+)<\/duration>|<note[ >]([\s\S]*?)<\/note>/g)) {
        if(m[1]) {div=+m[1];continue}
        if(m[2]) {time-=+m[2]/div;continue}
        if(m[3]) {time+=+m[3]/div;continue}
        const n=m[4], dur=+(/<duration>(\d+)<\/duration>/.exec(n)?.[1]||0)/div, chord=n.includes('<chord/>');
        const at=chord?last:time;
        if(!chord) {last=time;time+=dur}
        const pitch=/<step>([A-G])<\/step>(?:\s*<alter>(-?\d+)<\/alter>)?\s*<octave>(\d+)<\/octave>/.exec(n);
        if(!pitch || n.includes('<grace')) continue;
        const midi=12*(+pitch[3]+1)+step[pitch[1]]+(+pitch[2]||0);
        const start=Math.round(at*960), ticks=Math.round(dur*960);
        let note=n.includes('<tie type="stop"/>') && open.get(midi);
        if(note && note[0]+note[1]===start) note[1]+=ticks;
        else notes.push(note=[start,ticks,midi]);
        if(n.includes('<tie type="start"/>')) open.set(midi,note); else open.delete(midi);
      }
      return notes.sort(cmp);
    };
    await t.to('fifths');
    const cofXml=new TextDecoder().decode(await t.download('#feExportMusicXmlBtn'));
    await t.to('tonnetz');
    await t.inFrame(()=>{const el=document.getElementById('fxXmlModeSelect'); el.value='standard'; el.dispatchEvent(new Event('change',{bubbles:true}))});
    const tonnetzXml=new TextDecoder().decode(await t.download('#fxExpXmlBtn'));
    for(const [name,x] of [['Circle of Fifths',cofXml],['Tonnetz',tonnetzXml]]) assert.doesNotMatch(x,/<fingering|<technical/,name+' MusicXML has no fingering marks');
    const cofSeq=xmlNotes(cofXml);
    assert.deepEqual(cofSeq,swung.fifths.map(([s,d,m])=>[s,d,m]).sort(cmp),'Circle of Fifths MusicXML writes the notes the MIDI plays');
    assert.deepEqual(xmlNotes(tonnetzXml),cofSeq,'Circle of Fifths and Tonnetz MusicXML pitches and durations are identical');
    // Save the harmony file and reopen it in a fresh page.
    const beforeSave={fingered:await t.fingered(),patterns:await t.patterns()};
    await q.click('#fileMenu');
    await q.evaluate(()=>{document.getElementById('harmonyFiles').open=true});
    const dl=q.waitForEvent('download');
    await q.click('#saveHarmony');
    const harmonyPath=await (await dl).path();
    const r=await open(), u=tools(r);
    await r.click('#fileMenu');
    await r.evaluate(()=>{document.getElementById('harmonyFiles').open=true});
    await r.setInputFiles('#harmonyFile',harmonyPath);
    await r.waitForTimeout(2500);
    assert.deepEqual(await u.fingered(),beforeSave.fingered,'reopened fingerings');
    assert.deepEqual(await u.patterns(),beforeSave.patterns,'reopened patterns and locks');
    const reopened=await u.exports();
    same(reopened,'reopened');
    assert.deepEqual(reopened.fifths,swung.fifths,'the reopened file sounds the same notes');
    assert.deepEqual(await u.fingered(),beforeSave.fingered,'fingerings survive every editor');
    await r.close();
    // Transpose up 2 in Circle of Fifths: the fingered shapes move with the chords.
    await t.to('fifths');
    await t.inFrame(()=>{
      document.getElementById('transposeTargetTonic').value=String((state.tonicPc+2)%12);
      document.getElementById('transposeAllSections').checked=true;
    });
    await click('#applyTransposeBtn');
    await t.settle();
    const shifted=await t.slots();
    assert.deepEqual(shifted[1].midis,placed[1].midis.map(m=>m+2),'Circle of Fifths moves the three-string shape');
    const up=await t.exports();
    const moved=await t.fingered();
    assert.deepEqual(moved.map(m=>m.startTick),records.map(m=>m.startTick));
    assert.deepEqual(moved[0].midis,records[0].midis.map(m=>m+2),'the three-string shape sounds 2 semitones up');
    assert.deepEqual(moved[0].frets,records[0].frets.map(f=>f===null?null:f+2),'the three-string shape slides 2 frets');
    assert.deepEqual(moved[1].midis,records[1].midis.map(m=>m+2),'the keyboard voicing moves 2 semitones');
    assert.equal(moved[1].frets,null,'the keyboard voicing stays keyboard-only');
    same(up,'transposed');
    soundsFingered(up.fifths,moved,'transposed');
    assert.deepEqual(up.fifths,swung.fifths.map(([s,d,m,v])=>[s,d,m+2,v]).sort(cmp),'every note moves up 2');
    await q.close();
  }
  // The Quarter chip keeps the on-beat steps of the selected 8th pattern and says how many it dropped.
  await page.bringToFront();
  await page.locator('#patterns .pcard .ppick').first().click();
  const stepsNow=()=>page.locator('#patterns .pstep').evaluateAll(b=>b.map(x=>x.title.split(' ').pop()));
  const eighth=await stepsNow();
  assert.equal(eighth.length,8,'the first chord holds a one-bar 8th pattern');
  await page.locator('#patterns .chip[title="Subdivision Quarter"]').click();
  assert.deepEqual(await stepsNow(),eighth.filter((_,i)=>i%2===0),'quarter grid keeps one step per beat');
  const dropped=eighth.filter((a,i)=>i%2&&a!=='-').length;
  assert.ok(dropped>0);
  assert.equal(await page.locator('#patterns .pnote').innerText(),dropped+' steps between the new grid\'s steps dropped');
  // The drawer's 3/4 control cuts the selected Campfire Strum to three beats and lists only 3/4 presets; 4/4 restores it.
  const firstId=await page.locator('#patterns .pcard').first().getAttribute('data-id');
  await page.evaluate(id=>Harmonia.patternStore.setPattern(id,Harmonia.patterns.preset('campfire')),firstId);
  await page.locator('#patterns .pcard .ppick').first().click();
  const chipName=()=>page.locator('#patterns .pcard').first().locator('small').textContent();
  const menu=()=>page.locator('#patterns select[aria-label="Pattern"] option').allInnerTexts();
  await page.locator('#patterns .chip[title="Time signature 3/4"]').click();
  await page.waitForTimeout(500);
  assert.equal((await stepsNow()).length,6,'an 8th pattern has six steps in 3/4');
  assert.ok((await menu()).includes('Waltz arpeggio'));
  assert.ok(!(await menu()).includes('Travis Pick'));
  assert.equal(await chipName(),'Campfire Strum (cut)');
  assert.equal(await page.locator('#patterns .chip[title="Time signature 3/4"]').getAttribute('aria-pressed'),'true');
  await page.locator('#patterns .chip[title="Time signature 4/4"]').click();
  await page.waitForTimeout(500);
  assert.equal((await stepsNow()).length,8,'4/4 restores eight steps');
  assert.equal(await chipName(),'Campfire Strum');
  // The Circle of Fifths sheet preview draws a 3/4 meter.
  await page.locator('#patterns .chip[title="Time signature 3/4"]').click();
  await go('fifths');
  await frame().locator('#scoreExportBtn').click();
  const sheet=frame().locator('#scoreSheetSvgContainer svg');
  await sheet.waitFor();
  assert.match(await sheet.evaluate(s=>s.outerHTML),/3\/4/,'the sheet preview is in 3/4');
  await frame().locator('#closeScoreExportBtn').click();
  await page.locator('#patterns .chip[title="Time signature 4/4"]').click();
  await page.waitForTimeout(500);
  // Count follows each editor's transport: the highlighted beat moves while it plays. Tonnetz gives up its own click button.
  const counted=async(play,stop)=>{
    await frame().locator(play).dispatchEvent('click');
    const seen=new Set();
    for(let i=0;i<30;i++) {seen.add(await page.locator('#patterns .pcount .on').textContent().catch(()=>''));await page.waitForTimeout(100)}
    await frame().locator(stop).dispatchEvent('click');
    await page.waitForTimeout(300);
    seen.delete('');
    return seen.size;
  };
  assert.equal(await page.locator('#patterns button[title="Count beats"]').getAttribute('aria-pressed'),'false','Count is off by default');
  assert.equal(await page.locator('#patterns button[title="Click"]').getAttribute('aria-pressed'),'false','Click is off by default');
  await page.locator('#patterns button[title="Count beats"]').click();
  assert.equal(await page.locator('#patterns .pcount span').count(),4,'4/4 counts four beats');
  await go('cube');
  assert.ok(await counted('#btnPlaySec','#btnStopPlay')>=2,'Cube Dance moves the counter');
  await go('fifths');
  assert.ok(await counted('#playProgBtn','#stopBtn')>=2,'Circle of Fifths moves the counter');
  await go('tonnetz');
  assert.ok(await counted('#playProgBtn','#playProgBtn')>=2,'Tonnetz moves the counter');
  assert.ok(await frame().locator('#clickToggleBtn').isHidden(),'Tonnetz hides its own click button');
  await page.locator('#patterns button[title="Count beats"]').click();
  assert.deepEqual(errors,[]);
  console.log('patterns-browser: ok ('+cubeNotes.length+' identical notes)');
} finally {
  await browser.close();
}

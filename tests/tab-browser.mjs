// Optional real-browser gate: Tablature's linked chord track in the workspace.
// Run after starting the workspace server: node tests/tab-browser.mjs <playwright> [chromium]
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readMidi} from './smf.mjs';
const {chromium}=createRequire(import.meta.url)(process.argv[2] || 'playwright');
const browser=await chromium.launch({executablePath:process.argv[3]});
try {
  const page=await browser.newPage({viewport:{width:1500,height:950}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>d.accept());
  page.setDefaultTimeout(25000);
  // Fresh storage once: a reload keeps the workspace it saved.
  await page.addInitScript(()=>{try{if(!sessionStorage.getItem('tabFresh')){sessionStorage.clear();localStorage.clear();sessionStorage.setItem('tabFresh','1')}}catch{}});
  await page.goto('http://127.0.0.1:8732/?workspace');
  await page.locator('#patterns .pstep').first().waitFor();
  const frame=()=>page.frameLocator('#editors iframe:not([hidden])');
  const tabFrame=()=>page.frames().find(f=>f.url().includes('/editors/tab.html'));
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
  const to=async id=>{await show(page,id);await page.waitForTimeout(1500)};
  // The fixture: six chords built in Cube Dance.
  const cubeCount=()=>frame().locator('body').evaluate(()=>window.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance').chords.length);
  while(await cubeCount()<6) await frame().locator('#btnAddCurrent').click();
  await page.waitForTimeout(800);

  // playing then switching leaves nothing sounding
  await to('tab');
  const linked=await tabFrame().evaluate(()=>window.__HARMONIA_TAB__.editor.chords().length);
  assert.equal(linked,6,'the chord track carries the six shared chords');

  // a host load is not an undoable step: undo leaves the chord track drawn as it sounds
  const agree=()=>tabFrame().evaluate(()=>{
    const t=window.__HARMONIA_TAB__, tracks=t.state.tracks.filter(x=>x.id==='harmonia-chords');
    const drawn=tracks.flatMap(tr=>tr.measures.flatMap(m=>m.beats.flatMap(b=>b.notes.filter(n=>n?.chordId).map(n=>n.chordId))));
    return {tracks:tracks.length,drawn:[...new Set(drawn)].sort(),sounding:[...new Set(t.editor.performance().noteEvents.map(n=>n.chordId))].sort(),
      picture:JSON.stringify(tracks[0]?.measures)};
  });
  const loadedPicture=await agree();
  assert.equal(loadedPicture.tracks,1,'one chord track');
  assert.deepEqual(loadedPicture.drawn,loadedPicture.sounding,'the chord track draws the chords it sounds');
  await tabFrame().evaluate(()=>document.getElementById('undoBtn').click());
  await page.waitForTimeout(300);
  assert.deepEqual(await agree(),loadedPicture,'undo after a host load leaves the picture and the sound together');

  // revisit x3 is stable
  const snap=()=>tabFrame().evaluate(()=>JSON.stringify(window.__HARMONIA_TAB__.editor.snapshot()));
  const chordTracks=()=>tabFrame().evaluate(()=>window.__HARMONIA_TAB__.state.tracks.filter(x=>x.id==='harmonia-chords').length);
  const first=await snap();
  for (let i=0;i<3;i++) {
    await to('tonnetz');
    await to('tab');
    assert.equal(await snap(),first,'revisit '+(i+1)+' keeps the snapshot');
    assert.equal(await chordTracks(),1,'revisit '+(i+1)+' keeps one chord track');
  }
  await frame().locator('#playBtn').click();
  await page.waitForTimeout(800);
  assert.equal(await tabFrame().evaluate(()=>window.__HARMONIA_TAB__.editor.playing()),true,'Tablature plays the chord track');
  await to('tonnetz');
  const after=await tabFrame().evaluate(()=>{
    const t=window.__HARMONIA_TAB__;
    return {timers:t.hostAudio.timers.size,playing:t.editor.playing(),sched:t.playback.schedTimer};
  });
  assert.equal(after.timers,0,'no host timers remain');
  assert.equal(after.playing,false,'Tablature stopped playing');
  assert.equal(after.sched,null,'the scheduler interval is cleared');

  // Fingerings and the shared capo. Helpers read the chord track's picture and sound for one chord.
  const cof=fn=>frame().locator('body').evaluate(fn);
  const toFifths=async()=>{await to('fifths');await frame().locator('#fretboardSvg').waitFor({state:'attached'})};
  // A shape written on Circle of Fifths' fretboard under its current capo, low E to high E.
  const finger=(i,written)=>frame().locator('body').evaluate((_,{i,written})=>{
    const slot=CanonicalTimelineResolver.resolveProjectTimeline(state,'all').chordPlacements[i].slot;
    slot.frets=[...written]; slot.midis=fretsToMidis(slot.frets); slot.customVoicing=true;
    syncSlotAfterPitchEdit(slot,{voicingMode:'exact_midi'});
    renderAll();
  },{i,written});
  const record=i=>page.evaluate(i=>[...Harmonia.sync.head().mse.chords].sort((a,b)=>a.startTick-b.startTick)[i].extensions?.harmonia?.fingered,i);
  // The frets the chord track shows for chord i, low E to high E, and the notes it sounds.
  const tabChord=i=>tabFrame().evaluate(i=>{
    const t=window.__HARMONIA_TAB__, id=t.editor.chords()[i].id, shape=Array(6).fill(null);
    for (const m of t.chordTrack().measures) for (const b of m.beats) b.notes.forEach((n,s)=>{if (n && n.chordId===id) shape[s]=n.fret});
    return {frets:shape.reverse(),midis:[...new Set(t.chordPart.filter(r=>r.cid===id).map(r=>r.midi))].sort((a,b)=>a-b),
      capo:Number(document.getElementById('capoSelect').value),flag:document.getElementById('hostCapoFlag')?.textContent||''};
  },i);
  const MARK='Capo above this shape; fingering changed to keep the sound';

  // A plain CAGED shape arrives as the fretboard shows it, not re-fingered from its notes
  await toFifths();
  const caged=await cof(()=>{
    const slot=CanonicalTimelineResolver.resolveProjectTimeline(state,'all').chordPlacements[1].slot;
    const k=['C','A','G','E','D'].find(k=>{
      const f=computeCagedFrets(slot.rootPc,slot.quality,k);
      return JSON.stringify(f)!==JSON.stringify(Harmonia.fingering.mapFrets(fretsToMidis(f)));
    });
    Object.assign(slot,{cagedShape:k,customVoicing:false,frets:computeCagedFrets(slot.rootPc,slot.quality,k)});
    slot.midis=fretsToMidis(slot.frets);
    syncSlotAfterPitchEdit(slot,{voicingMode:'caged'});
    renderAll();
    return {k,frets:[...slot.frets],midis:[...slot.midis].sort((a,b)=>a-b)};
  });
  assert.ok(caged.k,'a CAGED shape that differs from the lowest shape');
  await to('tab');
  const cagedTab=await tabChord(1);
  assert.deepEqual(cagedTab.frets,caged.frets,'chord 2 shows the '+caged.k+' shape');
  assert.deepEqual(cagedTab.midis,caged.midis,'and sounds its notes');
  // The same shape with its two bass strings cut keeps the upper strings where they were
  await toFifths();
  const trimmed=[null,null,...caged.frets.slice(2)];
  await finger(1,trimmed);
  await to('tab');
  assert.deepEqual((await tabChord(1)).frets,trimmed,'the trimmed shape arrives as cut');
  // A note added on the chord track that keeps the chord's notes reshapes it in Circle of Fifths too:
  // a C on the A string makes the augmented chord fatter
  const edited=await tabFrame().evaluate(()=>{
    const t=window.__HARMONIA_TAB__, id=t.editor.chords()[1].id;
    for (const [mi,m] of t.chordTrack().measures.entries()) for (const [bi,b] of m.beats.entries())
      if (b.notes.some(n=>n && n.chordId===id)) return {mi,bi,s:4,fret:3};
  });
  await tabFrame().locator(`.tab-cell[data-m="${edited.mi}"][data-b="${edited.bi}"][data-s="${edited.s}"]`).click();
  await page.keyboard.press(String(edited.fret));
  await page.waitForTimeout(500);
  const reshaped=[...trimmed];
  reshaped[5-edited.s]=edited.fret;
  assert.deepEqual((await tabChord(1)).frets,reshaped,'the chord track shows the edit');
  assert.deepEqual(Object.keys(await tabFrame().evaluate(()=>window.__HARMONIA_TAB__.handEdits)),[],'the edit reshaped the chord, not a hand edit');
  await toFifths();
  const slot1=await cof(()=>{
    const s=CanonicalTimelineResolver.resolveProjectTimeline(state,'all').chordPlacements[1].slot;
    return {frets:[...s.frets],midis:[...s.midis].sort((a,b)=>a-b),custom:s.customVoicing,locked:Boolean(s.literalPitchLocked)};
  });
  const strings6=[40,45,50,55,59,64];
  assert.deepEqual(slot1.frets,reshaped,'Circle of Fifths shows the shape written in Tablature');
  assert.deepEqual(slot1.midis,reshaped.flatMap((f,s)=>f===null?[]:[strings6[s]+f]).sort((a,b)=>a-b),'and plays its notes');
  assert.deepEqual([slot1.custom,slot1.locked],[true,false],'as an editable custom voicing, not locked as played');
  await to('tab');
  assert.deepEqual((await tabChord(1)).frets,reshaped,'and Tablature keeps it');

  // CoF fingering arrives fret-for-fret under capo 2
  await toFifths();
  await frame().locator('#capoSelect').selectOption('2');
  // Absolute [3,5,5,4,3,3] is written [1,3,3,2,1,1] under capo 2.
  await finger(1,[1,3,3,2,1,1]);
  await to('tab');
  const g=await record(1);
  assert.deepEqual(g.frets,[3,5,5,4,3,3],'the record is capo-free');
  assert.equal(await page.evaluate(()=>Harmonia.fingering.capoOf(Harmonia.sync.head().mse)),2,'the head carries the capo');
  const gTab=await tabChord(1);
  assert.equal(gTab.capo,2,'Tablature follows the shared capo');
  assert.deepEqual(gTab.frets,[1,3,3,2,1,1],'chord 2 shows the fingered shape under the capo');
  assert.deepEqual(gTab.midis,g.midis,'chord 2 sounds the record');
  assert.equal(gTab.flag,'','no capo marker');

  // changing capo in tab moves CoF
  await frame().locator('#capoSelect').selectOption('1');
  await page.waitForTimeout(300);
  assert.deepEqual((await tabChord(1)).frets,[2,4,4,3,2,2],'the shape moves under the new capo');
  assert.deepEqual((await tabChord(1)).midis,g.midis,'and sounds the same');
  await toFifths();
  assert.equal(await frame().locator('#capoSelect').inputValue(),'1','Circle of Fifths follows the capo set in Tablature');
  assert.equal(await cof(()=>state.capo),1);

  // capo above a fret flags, keeps notes
  await frame().locator('#capoSelect').selectOption('0');
  await finger(1,[null,3,2,0,1,0]);
  await to('tab');
  const c=await record(1);
  assert.deepEqual(c.frets,[null,3,2,0,1,0]);
  const open=await tabChord(1);
  assert.deepEqual([open.capo,open.frets,open.flag],[0,[null,3,2,0,1,0],''],'open C at capo 0');
  await frame().locator('#capoSelect').selectOption('2');
  await page.waitForTimeout(300);
  const moved=await tabChord(1);
  assert.ok(moved.flag.includes(MARK),'the chord is flagged: '+moved.flag);
  const capoMarks=await tabFrame().evaluate(()=>{
    const t=window.__HARMONIA_TAB__, c=[...t.editor.performance().chords].sort((a,b)=>a.startTick-b.startTick)[1];
    return {marks:t.markers(),cid:Harmonia.chordIds.of(c)||c.id};
  });
  assert.ok(capoMarks.marks.some(m=>m.text===MARK && m.cid===capoMarks.cid),'markers() carries the capo marker on chord 2');
  assert.deepEqual(moved.midis,c.midis,'the chord keeps its notes');
  assert.ok(moved.frets.every(f=>f===null || f>=0),'every fret is playable above the capo');
  const strings=[40,45,50,55,59,64];
  assert.deepEqual(moved.frets.flatMap((f,s)=>f===null?[]:[strings[s]+2+f]).sort((a,b)=>a-b),c.midis,'the new shape sounds the record');
  assert.equal(await tabFrame().evaluate(()=>JSON.stringify(window.__HARMONIA_TAB__.editor.fingerings().find(f=>f.fingered.frets?.[3]===0)?.fingered.frets)),
    JSON.stringify([null,3,2,0,1,0]),'the record itself is not re-fingered');

  // lead slides in the workspace
  await frame().locator('#capoSelect').selectOption('0');
  await page.waitForTimeout(300);
  const chord2=()=>tabFrame().evaluate(()=>window.__HARMONIA_TAB__.editor.chords()[1].startTick);
  const leadStart=()=>tabFrame().evaluate(()=>window.__HARMONIA_TAB__.performanceEvents().filter(e=>e.trackId==='lead_t5').map(e=>e.startTick));
  const before2=await chord2();
  await tabFrame().evaluate(start=>{
    const t=window.__HARMONIA_TAB__, tr=t.makeTrack('lead_t5','Lead','guitar','electric');
    t.state.tracks.push(tr);
    // An eighth-note beat 480 ticks (960 PPQ) into chord 2; the track's own grid is in 48 PPQ eighths.
    const beat=(start+480)/480, m=Math.floor(beat/8);
    tr.measures[m].beats[beat%8].notes[0]={fret:5,tech:'',ghost:false};
  },before2);
  const [lead0]=await leadStart();
  assert.equal(lead0,before2+480,'the lead note sits inside chord 2');
  await to('cube');
  await frame().locator('.arr-chip .chip-dur').first().click();
  await page.waitForTimeout(500);
  await to('tab');
  const delta=(await chord2())-before2;
  assert.notEqual(delta,0,'chord 1 changed length');
  assert.deepEqual(await leadStart(),[lead0+delta],'the lead note moved by exactly the delta');

  // drum grooves stay on the bar grid; imported drum hits slide with their chords
  // A drum track's shape, its hits as tick|midi, and the bars the shared chords now reach.
  const drumTrack=id=>tabFrame().evaluate(id=>{
    const t=window.__HARMONIA_TAB__, tr=t.state.tracks.find(x=>x.id===id);
    const bars=(tr.arrangement||[]).reduce((a,s)=>a+(s.bars||1)*(s.repeat||1),0);
    const chordEnd=Math.max(...t.editor.chords().map(c=>c.startTick+c.durationTicks));
    return {mode:tr.percussionSourceMode,bank:(tr.patternBank||[]).length,layers:(tr.layers||[]).length,bars,
      region:tr.generatedRegion?{...tr.generatedRegion}:null,chordBars:Math.ceil(chordEnd/t.barTicks()),barTicks:t.barTicks(),
      hits:t.ownedEvents().filter(e=>e.trackId===id).map(e=>e.startTick+'|'+e.midi)};
  },id);
  // Where the slide itself puts a track's hits, read before the chords change: each must sound there.
  const slideFrom=id=>tabFrame().evaluate(id=>{
    const t=window.__HARMONIA_TAB__, ids=Harmonia.chordIds;
    return {hits:t.ownedEvents().filter(e=>e.trackId===id),chords:t.editor.performance().chords.map(c=>({cid:ids.of(c)||c.id,startTick:c.startTick,durationTicks:c.durationTicks}))};
  },id);
  const slidTo=from=>tabFrame().evaluate(from=>{
    const ids=Harmonia.chordIds, now=window.__HARMONIA_TAB__.editor.performance().chords.map(c=>({cid:ids.of(c)||c.id,startTick:c.startTick,durationTicks:c.durationTicks}));
    return Harmonia.tabSlide.apply(from.chords,now,from.hits,{barTicks:3840}).notes.map(e=>e.startTick+'|'+e.midi);
  },from);
  const within=(want,have,msg)=>{
    const left=new Map();
    for (const k of have) left.set(k,(left.get(k)||0)+1);
    for (const k of want) { assert.ok(left.get(k)>0,msg+': '+k); left.set(k,left.get(k)-1); }
  };
  // Each bar's hits as position-in-bar|midi: a groove on the bar grid plays the same bar throughout.
  const perBar=hits=>[...new Set(hits.map(k=>{const [t,m]=k.split('|');return (t%3840)+'|'+m}))].sort();
  await tabFrame().evaluate(()=>{
    const t=window.__HARMONIA_TAB__, tr=t.makePercussionTrack('Groove','rock');
    tr.id='drums_t5';
    t.state.tracks.push(tr);
    const imp=t.makePercussionTrack('Played','rock');
    Object.assign(imp,{id:'drums_imp',percussionSourceMode:'imported_events',importedTotalMeasures:2,
      importedPercussionEvents:[0,1920,3840,5760].map((s,i)=>({id:'imp_hit_'+i,startTick:s,durationTicks:120,midi:38,velocity:100,origin:'imported_events'}))});
    t.state.tracks.push(imp);
  });
  const groove=await drumTrack('drums_t5');
  assert.equal(groove.mode,'generated','the groove is pattern-generated');
  assert.ok(groove.bank>0 && groove.hits.length>0,'the groove has a pattern and hits');
  const snare=perBar(groove.hits).filter(k=>k.endsWith('|38'));
  assert.ok(snare.includes('960|38') && snare.includes('2880|38'),'the backbeat is on beats 2 and 4: '+snare);
  const fromImp=await slideFrom('drums_imp');
  // Chord 1 grows by a beat in Cube.
  await to('cube');
  await frame().locator('.arr-chip .chip-dur').first().click();
  await page.waitForTimeout(500);
  await to('tab');
  const beatSlid=await drumTrack('drums_t5');
  assert.equal(beatSlid.mode,'generated','the groove stays generated when a chord moves');
  assert.equal(beatSlid.bank,groove.bank,'the pattern bank survives');
  assert.equal(beatSlid.layers,groove.layers,'the pattern lanes survive');
  assert.ok(beatSlid.bars>=beatSlid.chordBars,'the arrangement covers the new length: '+beatSlid.bars+' of '+beatSlid.chordBars);
  assert.ok(!beatSlid.region || beatSlid.region.endMeasure>=beatSlid.chordBars,'the groove plays to the new end');
  assert.deepEqual(perBar(beatSlid.hits),perBar(groove.hits),'the groove stays on the bar grid, backbeat on 2 and 4');
  assert.ok(beatSlid.hits.length>=groove.hits.length,'no groove bar goes silent');
  within(await slidTo(fromImp),(await drumTrack('drums_imp')).hits,'an imported hit slides with its chord');

  // A shorter song keeps the groove's arrangement as written; it plays again when the song grows back.
  const reload=grow=>tabFrame().evaluate(grow=>{
    const t=window.__HARMONIA_TAB__, mse=t.editor.performance();
    const last=[...mse.chords].sort((a,b)=>b.startTick-a.startTick)[0];
    last.durationTicks+=grow;
    t.editor.load(JSON.stringify(mse));
  },grow);
  const written=await tabFrame().evaluate(()=>{
    const t=window.__HARMONIA_TAB__, tr=t.state.tracks.find(x=>x.id==='drums_t5');
    const bars=tr.arrangement.reduce((a,s)=>a+(s.bars||1)*(s.repeat||1),0);
    tr.patternBank.push({...JSON.parse(JSON.stringify(tr.patternBank[0])),id:'pat_t5_chorus',name:'Chorus'});
    tr.arrangement=[{...tr.arrangement[0],bars,repeat:1},{id:'arr_t5_chorus',name:'Chorus',bars:2,patternId:'pat_t5_chorus',repeat:1,phaseMode:'continue'}];
    return {verse:bars,arrangement:JSON.parse(JSON.stringify(tr.arrangement))};
  });
  await reload(-960);
  const shortSong=await tabFrame().evaluate(()=>window.__HARMONIA_TAB__.state.tracks.find(x=>x.id==='drums_t5').arrangement.map(s=>s.id+'|'+s.patternId));
  assert.ok(shortSong.includes('arr_t5_chorus|pat_t5_chorus'),'a shorter song keeps the chorus segment: '+shortSong);
  await reload(960+4*3840);
  const grown=await drumTrack('drums_t5');
  const segs=await tabFrame().evaluate(()=>window.__HARMONIA_TAB__.state.tracks.find(x=>x.id==='drums_t5').arrangement.map(s=>({id:s.id,patternId:s.patternId,bars:s.bars})));
  assert.deepEqual(segs.map(s=>s.id+'|'+s.patternId),written.arrangement.map(s=>s.id+'|'+s.patternId),'the written arrangement comes back as it was');
  assert.equal(segs[0].bars,written.arrangement[0].bars,'the verse keeps its length');
  assert.ok(segs[1].bars>=2,'the chorus keeps at least its written bars');
  assert.ok(grown.hits.some(k=>+k.split('|')[0]>=written.verse*3840),'the chorus plays again when the song grows back');
  assert.ok(grown.bars>=grown.chordBars,'the grown song is covered');

  // meter change slides owned notes
  const {drumIds,meterDrum}=await tabFrame().evaluate(()=>{
    const t=window.__HARMONIA_TAB__, tr=t.makePercussionTrack('Drums','rock');
    t.state.tracks.push(tr);
    return {drumIds:t.ownedEvents().filter(e=>e.kind==='drum' && e.eventSource).map(e=>e.id),meterDrum:tr.id};
  });
  const meterBefore=await drumTrack(meterDrum);
  assert.ok(drumIds.length>0,'the imported drum track has notes');
  const offset=(await leadStart())[0]-(await chord2());
  await page.locator('#patterns .chip[title="Time signature 3/4"]').click();
  await page.waitForTimeout(1500);
  const meter=await tabFrame().evaluate(()=>{
    const t=window.__HARMONIA_TAB__;
    return {ids:t.ownedEvents().filter(e=>e.kind==='drum').map(e=>e.id),flagged:t.slideFlags.map(f=>f.id)};
  });
  assert.equal((await leadStart())[0]-(await chord2()),offset,"the lead note follows chord 2's new start");
  for (const id of drumIds) assert.ok(meter.ids.includes(id) || meter.flagged.includes(id),'drum note '+id+' is kept or flagged');
  const meterAfter=await drumTrack(meterDrum);
  assert.equal(meterAfter.mode,'generated','the groove stays generated through the meter change');
  assert.equal(meterAfter.bank,meterBefore.bank,'the pattern bank survives the meter change');
  assert.ok(meterAfter.bars>=meterAfter.chordBars,'the groove covers the new length: '+meterAfter.bars+' of '+meterAfter.chordBars);

  // save and reopen keeps drums, bass and lead
  await tabFrame().evaluate(()=>document.getElementById('autoBassTrackBtn').click());
  const project=()=>tabFrame().evaluate(()=>{
    const t=window.__HARMONIA_TAB__;
    return {tracks:JSON.parse(JSON.stringify(t.state.tracks)),notes:t.performanceEvents(),export:t.editor.performance(),
      midi:Array.from(TablatureFileExchange.buildMidiFromProject({scope:'all'}))};
  });
  const saved=await project();
  assert.ok(saved.tracks.some(x=>x.type==='bass'),'an auto-bass track');
  assert.ok(saved.tracks.some(x=>x.id==='lead_t5') && saved.tracks.some(x=>x.id==='drums_t5'),'the lead and the groove');
  await page.click('#fileMenu');
  await page.evaluate(()=>{document.getElementById('harmonyFiles').open=true});
  const dl=page.waitForEvent('download');
  await page.click('#saveHarmony');
  const file=JSON.parse(readFileSync(await (await dl).path(),'utf8'));
  assert.equal(file.head.natives.tab.snapshot.v,1,'the project file carries Tablature\'s snapshot');
  await page.reload();
  await page.locator('#patterns .pstep').first().waitFor();
  await page.waitForTimeout(1000);
  await to('tab');
  const reopened=await project();
  assert.deepEqual(reopened.tracks.map(x=>x.id),saved.tracks.map(x=>x.id),'the track list comes back');
  assert.deepEqual(reopened.tracks,saved.tracks,'every track comes back as it was');
  assert.deepEqual(reopened.notes,saved.notes,'every note comes back');
  assert.deepEqual(reopened.export,saved.export,'the chord track exports the same');
  assert.deepEqual(reopened.midi,saved.midi,'the MIDI export is the same');
  assert.equal(await chordTracks(),1,'one chord track after the reload');

  // tab tracks survive an edit and save from another editor
  const chordBefore=await chord2(), [leadBefore]=await leadStart(), ids=reopened.tracks.map(x=>x.id);
  await to('cube');
  await frame().locator('.arr-chip .chip-dur').first().click();
  await page.waitForTimeout(500);
  await page.click('#fileMenu');
  await page.evaluate(()=>{document.getElementById('harmonyFiles').open=true});
  const dlCube=page.waitForEvent('download');
  await page.click('#saveHarmony');
  const fromCube=JSON.parse(readFileSync(await (await dlCube).path(),'utf8'));
  assert.equal(fromCube.head.origin,'cube','saved from Cube with its chord change');
  assert.equal(fromCube.head.natives.tab?.snapshot?.v,1,'the file saved from Cube still carries Tablature\'s snapshot');
  await page.reload();
  await page.locator('#patterns .pstep').first().waitFor();
  await page.waitForTimeout(1000);
  await to('tab');
  assert.deepEqual((await project()).tracks.map(x=>x.id),ids,'Tablature\'s own tracks come back');
  const moved2=(await chord2())-chordBefore;
  assert.notEqual(moved2,0,'chord 1 changed length in Cube');
  assert.deepEqual(await leadStart(),[leadBefore+moved2],'the lead note slid by the chord change');
  assert.equal(await chordTracks(),1,'one chord track');

  // tab tracks survive Save and Open of the shared file
  const kept=(await project()).tracks.map(x=>x.id), leadKept=await leadStart();
  await page.click('#fileMenu');
  await page.evaluate(()=>{document.getElementById('harmonyFiles').open=true});
  const dlTab=page.waitForEvent('download');
  await page.click('#saveHarmony');
  const sharedFile=await (await dlTab).path();
  // A fresh workspace: no head, no snapshots.
  await page.evaluate(()=>sessionStorage.clear());
  await page.reload();
  await page.locator('#patterns .pstep').first().waitFor();
  await page.waitForTimeout(1000);
  while(await cubeCount()<1) await frame().locator('#btnAddCurrent').click();
  await page.click('#fileMenu');
  await page.evaluate(()=>{document.getElementById('harmonyFiles').open=true});
  await page.setInputFiles('#harmonyFile',sharedFile);
  await page.waitForFunction(()=>Harmonia.sync.head()?.origin==='file');
  await to('tab');
  assert.deepEqual((await project()).tracks.map(x=>x.id),kept,'Tablature\'s own tracks come back from the opened file');
  assert.deepEqual(await leadStart(),leadKept,'the lead note is where it was saved');
  assert.equal(await chordTracks(),1,'one chord track');

  // A fresh workspace, with its own page and no head.
  const fresh=async()=>{
    const p=await browser.newPage({viewport:{width:1500,height:950}});
    p.on('pageerror',e=>errors.push(e.message));
    p.on('dialog',d=>d.accept());
    p.setDefaultTimeout(25000);
    await p.addInitScript(()=>{try{if(!sessionStorage.getItem('tabFresh')){sessionStorage.clear();localStorage.clear();sessionStorage.setItem('tabFresh','1')}}catch{}});
    await p.goto('http://127.0.0.1:8732/?workspace');
    await p.locator('#patterns .pstep').first().waitFor();
    await p.waitForTimeout(800);
    const fr=()=>p.frameLocator('#editors iframe:not([hidden])');
    return {p,fr,tf:()=>p.frames().find(f=>f.url().includes('/editors/tab.html')),go:async id=>{await show(p,id);await p.waitForTimeout(1500)}};
  };
  const cmp=(a,b)=>{for(let i=0;i<a.length;i++) if(a[i]!==b[i]) return a[i]<b[i]?-1:1; return 0};
  const midiRows=bytes=>readMidi(bytes).map(([s,d,m,v])=>[Math.round(s*960),Math.round(d*960),m,v]).sort(cmp);
  const download=async(p,where,button='#exportMidiBtn')=>{
    const dl=p.waitForEvent('download');
    await where.locator(button).dispatchEvent('click');
    const chunks=[];for await(const c of await (await dl).createReadStream()) chunks.push(c);
    return new Uint8Array(Buffer.concat(chunks));
  };

  // Writes C, Am, F and G on the chord track, strummed in different rhythms, and marks each; string 0 is high E.
  const writeChords=async(p,tab,tf)=>{
    await tab.locator('[data-tr-sel="0"]').click();
    assert.equal(await tf().evaluate(()=>window.__HARMONIA_TAB__.state.tracks[window.__HARMONIA_TAB__.state.activeTrackIdx].id),'harmonia-chords','the chord track is there to write on');
    const shapes=[{4:3,3:2,2:0,1:1,0:0},{4:0,3:2,2:2,1:1,0:0},{3:3,2:2,1:1,0:1},{5:3,4:2,3:0,2:0,1:0,0:3}];
    const beats=[[0,4],[0,2,4,6],[0],[0,6]];
    for (const [m,shape] of shapes.entries()) {
      for (const b of beats[m]) for (const [s,f] of Object.entries(shape)) {
        await tab.locator(`.tab-cell[data-m="${m}"][data-b="${b}"][data-s="${s}"]`).click();
        await p.keyboard.press(String(f));
      }
      await tab.locator(`.tab-cell[data-m="${m}"][data-b="0"][data-s="0"]`).click();
      await tab.locator('#markChordBtn').click();
    }
  };

  // from-scratch progression arrives in Tonnetz MIDI-equal
  {
    const {p,fr,tf,go}=await fresh();
    await fr().locator('#btnClearSec').click();
    await p.waitForTimeout(500);
    await go('tab');
    assert.equal(await p.evaluate(()=>Harmonia.sync.head()),null,'no head yet');
    const tab=p.frameLocator('#editors iframe:not([hidden])');
    await writeChords(p,tab,tf);
    const stamps=await tf().evaluate(()=>window.__HARMONIA_TAB__.editor.stamps());
    assert.deepEqual(stamps.map(s=>s.symbol),['C','Am','F','G'],'each stamp is recognized');
    assert.equal(await tab.locator('.stamp-symbol').count(),4,'each stamp shows its symbol');
    assert.ok(await tab.locator('.tab-stamped').count()>0,'stamped notes are outlined');
    const tabRows=midiRows(await download(p,tab));
    await go('tonnetz');
    await fr().locator('#pedalBassSelect').selectOption('none');
    await p.waitForTimeout(500);
    const roots=await fr().locator('body').evaluate(()=>window.TonnetzFileExchange.buildMusicStudioExchange().chords.map(c=>c.rootPitchClass));
    assert.deepEqual(roots,[0,9,5,7],'Tonnetz shows the four chords with their roots');
    assert.deepEqual(midiRows(await download(p,fr())),tabRows,'Tonnetz MIDI equals the chord track as written');
    const ids=await p.evaluate(()=>Harmonia.sync.head().mse.chords.map(c=>c.id));
    for (const id of ids) {
      for(let i=0;i<40&&!await p.evaluate(id=>!!Harmonia.patternStore.entry(id),id);i++) await p.waitForTimeout(250);
      const e=await p.evaluate(id=>Harmonia.patternStore.entry(id),id);
      assert.equal(e.asPlayed,true,'the drawer shows the chord as played');
      assert.equal(e.locked,true,'an as-played chord is locked');
    }
    await p.close();
  }

  // stamps survive an edit in another editor; in Cube too, whose own MIDI plays them as written
  for (const [app,edit,midiButton] of [
    ['tonnetz',async fr=>{ await fr().locator('.prog-pill').nth(1).dispatchEvent('click'); await fr().locator('#scopeChordBtn').dispatchEvent('click'); await fr().locator('[data-td-op="R"]').dispatchEvent('click'); }],
    ['cube',async fr=>{ await fr().locator('.arr-chip').nth(1).dispatchEvent('click'); await fr().locator('[data-tscope="chord"]').dispatchEvent('click'); await fr().locator('.iv-btn[data-iv="2"]').dispatchEvent('click'); },'#btnExportMidi'],
  ]) {
    const {p,fr,tf,go}=await fresh();
    await fr().locator('#btnClearSec').click();
    await p.waitForTimeout(500);
    await go('tab');
    const tab=p.frameLocator('#editors iframe:not([hidden])');
    await writeChords(p,tab,tf);
    const before=await tf().evaluate(()=>window.__HARMONIA_TAB__.editor.stamps());
    const spans=before.map(s=>[s.startTick,s.startTick+s.durationTicks]);
    const inSpan=(rows,i)=>rows.filter(r=>r[0]>=spans[i][0] && r[0]<spans[i][1]);
    const rowsBefore=midiRows(await download(p,tab));
    await go(app);
    await edit(fr);
    await p.waitForTimeout(500);
    if (midiButton) {
      // Cube's rendered performance MIDI is what it plays; its progression MIDI is block chords by design.
      await fr().locator('#selMidiMode').evaluate(el=>{el.value='performance';el.dispatchEvent(new Event('change',{bubbles:true}));});
      const own=midiRows(await download(p,fr(),midiButton));
      for (const i of [0,2,3]) {
        assert.ok(inSpan(own,i).length,app+': its own MIDI sounds chord '+i);
        assert.deepEqual(inSpan(own,i),inSpan(rowsBefore,i),app+': its own MIDI plays chord '+i+' as written');
      }
    }
    await go('tab');
    assert.equal((await p.evaluate(()=>Harmonia.sync.head())).origin,app,app+' published its edit');
    const after=await tf().evaluate(()=>window.__HARMONIA_TAB__.editor.stamps());
    const rowsAfter=midiRows(await download(p,tab));
    const ids=await p.evaluate(()=>Harmonia.sync.head().mse.chords.map(c=>c.id));
    assert.equal(ids.length,4);
    for (const i of [0,2,3]) {
      const was=before[i], now=after.find(s=>s.cid===was.cid);
      assert.ok(now,app+': chord '+i+' is still written in Tablature');
      assert.deepEqual([now.startTick,now.durationTicks,now.midis],[was.startTick,was.durationTicks,was.midis],app+': chord '+i+' keeps its notes');
      assert.ok(inSpan(rowsAfter,i).length,app+': chord '+i+' sounds');
      assert.deepEqual(inSpan(rowsAfter,i),inSpan(rowsBefore,i),app+': chord '+i+' sounds as written');
      for(let k=0;k<40&&!await p.evaluate(id=>!!Harmonia.patternStore.entry(id),ids[i]);k++) await p.waitForTimeout(250);
      const e=await p.evaluate(id=>Harmonia.patternStore.entry(id),ids[i]);
      assert.equal(e.asPlayed,true,app+': the drawer still shows chord '+i+' as played');
      assert.equal(e.locked,true,app+': chord '+i+' stays locked');
    }
    await p.close();
  }

  // hand-edited bar plays note for note in Cube
  {
    const {p,fr,tf,go}=await fresh();
    const cubeOff=()=>fr().locator('body').evaluate(()=>{
      for (const [id,v] of [['selPedalBass','off'],['selMelody','off'],['selMidiMode','performance']]) {
        const el=document.getElementById(id); el.value=v; el.dispatchEvent(new Event('change',{bubbles:true}));
      }
    });
    await cubeOff();
    await p.waitForTimeout(800);
    await go('tab');
    const tab=p.frameLocator('#editors iframe:not([hidden])');
    const three=await tf().evaluate(()=>window.__HARMONIA_TAB__.editor.chords()[2]);
    const span=[three.startTick,three.startTick+three.durationTicks];
    const inSpan=rows=>rows.filter(r=>r[0]>=span[0] && r[0]<span[1]);
    const part=()=>tf().evaluate(id=>window.__HARMONIA_TAB__.chordPart.filter(r=>r.cid===id).map(r=>({...r})),three.id);
    const entry=async(id,ok)=>{
      for (let i=0;i<40&&!await p.evaluate(({id,ok})=>{const e=Harmonia.patternStore.entry(id);return !!e && (ok==='played'?e.asPlayed:!e.asPlayed)},{id,ok});i++) await p.waitForTimeout(250);
      return p.evaluate(id=>Harmonia.patternStore.entry(id),id);
    };
    await tab.locator('[data-tr-sel="0"]').click();
    const cell=s=>tab.locator(`.tab-cell[data-m="1"][data-b="0"][data-s="${s}"]`);
    // The B string's G sharp moves to the high E string, with a hammer-on.
    await cell(1).click(); await p.keyboard.press('Backspace');
    await cell(0).click(); await p.keyboard.press('4');
    await p.waitForTimeout(300);
    await tab.locator('#modifierBtnsRow [data-tech="h"]').click();
    await p.waitForTimeout(500);
    // And an F, in neither E nor the chord it becomes, on the A string.
    await cell(4).click(); await p.keyboard.press('8');
    await p.waitForTimeout(500);
    const edited=await part();
    assert.ok(edited.some(r=>r.midi===68 && r.string===1),'the moved note plays on the high E string');
    assert.ok(!edited.some(r=>r.string===2),'nothing plays on the B string');
    assert.ok(edited.some(r=>r.midi===53 && r.string===5),'the F plays on the A string');
    assert.equal(await tab.locator('.hand-mark').first().textContent(),'Edited in tab','the edited chord is marked');
    const handMarks=await tf().evaluate(()=>window.__HARMONIA_TAB__.markers());
    assert.ok(handMarks.some(m=>m.text==='Edited in tab' && m.cid),'markers() names the hand-edited chord');
    assert.ok((await tab.locator('#hostMarkers').textContent()).includes('Edited in tab'),'the marker shows above the chord track');
    const tabRows=midiRows(await download(p,tab));
    assert.ok(inSpan(tabRows).length,'Tablature sounds chord 3');
    await go('cube');
    await cubeOff();
    await p.waitForTimeout(500);
    const cube=midiRows(await download(p,fr(),'#btnExportMidi'));
    assert.ok(inSpan(cube).length,'Cube sounds chord 3');
    assert.deepEqual(inSpan(cube),inSpan(tabRows),'Cube plays the hand-edited chord note for note');
    const e=await entry(three.id,'played');
    assert.equal(e.asPlayed,true,'the drawer shows the hand-edited chord as played');
    assert.equal(e.locked,true,'a hand-edited chord is locked');
    const ids=await p.evaluate(()=>Harmonia.sync.head().mse.chords.map(c=>c.id));
    await p.evaluate(id=>{const S=Harmonia.patternStore;S.setPattern(id,Harmonia.patterns.preset('campfire'));S.applyAll(id)},ids[0]);
    await p.waitForTimeout(1500);
    assert.equal((await p.evaluate(id=>Harmonia.patternStore.entry(id),three.id)).asPlayed,true,'Apply All leaves the hand-edited chord as played');
    const applied=midiRows(await download(p,fr(),'#btnExportMidi'));
    assert.deepEqual(inSpan(applied),inSpan(tabRows),'Apply All leaves the hand-edited chord unchanged');

    // chord change keeps hand-edit rhythm
    const onsets=rows=>[...new Set(rows.map(r=>r.startTick))].sort((a,b)=>a-b);
    await go('tonnetz');
    await fr().locator('.prog-pill').nth(2).dispatchEvent('click');
    await fr().locator('#scopeChordBtn').dispatchEvent('click');
    await fr().locator('[data-td-op="R"]').dispatchEvent('click');
    await p.waitForTimeout(500);
    await go('tab');
    const now=await tf().evaluate(()=>window.__HARMONIA_TAB__.editor.chords()[2]);
    assert.notDeepEqual(now.midi,three.midi,'Tonnetz changed chord 3');
    const moved=await tf().evaluate(id=>window.__HARMONIA_TAB__.chordPart.filter(r=>r.cid===id).map(r=>({...r})),now.id);
    assert.deepEqual(onsets(moved),onsets(edited),'the hand edit keeps its onsets');
    const pcs=new Set(now.midi.map(m=>m%12));
    for (const r of moved) assert.ok(pcs.has(r.midi%12) || r.flag==='Not in new chord','each note takes the new chord or is marked');
    assert.ok(moved.some(r=>r.midi===53 && r.flag==='Not in new chord'),'the F keeps its pitch and is marked');
    assert.ok(await tab.locator('.hand-unmatched').count()>0,'an unmatched note is marked in the tab');
    assert.ok((await tab.locator('body').textContent()).includes('Not in new chord'),'the mark reads Not in new chord');
    assert.ok((await tf().evaluate(()=>window.__HARMONIA_TAB__.markers())).some(m=>m.text==='Not in new chord'),'markers() carries Not in new chord');
    assert.ok(moved.some(r=>r.tech==='h'),'the hammer-on stays');
    assert.equal(await tf().evaluate(()=>window.__HARMONIA_TAB__.editor.chords()[2].asPlayed),true,'the retargeted edit still plays as edited');

    // Send to pattern returns it to a pattern
    await tab.locator('[data-tr-sel="0"]').click();
    await cell(0).click();
    await tab.locator('#sendPatternBtn').click();
    assert.ok((await tab.locator('#sendPatternReport').textContent()).includes('Kept in tab: hammer-on'),'the report names the technique kept in the tab');
    const techs=()=>tf().evaluate(span=>window.__HARMONIA_TAB__.state.tracks.find(t=>t.id==='harmonia-chords').measures
      .flatMap(m=>m.beats).flatMap(b=>b.notes||[]).filter(n=>n && n.exactStartTick>=span[0] && n.exactStartTick<span[1]).map(n=>n.tech),span);
    assert.ok((await techs()).includes('h'),'the hammer-on is still in the tab');
    const back=await entry(now.id,'pattern');
    assert.equal(back.asPlayed,false,'the drawer shows the chord with a pattern');
    assert.equal(back.locked,false,'a chord sent to pattern is not locked');
    assert.ok(back.pattern.steps.some(s=>s!=='-' && s!=='.'),'the pattern plays');
    assert.equal(await tf().evaluate(()=>window.__HARMONIA_TAB__.editor.chords()[2].asPlayed),false,'Tablature plays it from the pattern');
    await p.close();
  }

  // an edit to a stamped chord is kept, published and played, and survives a redraw
  {
    const {p,fr,tf,go}=await fresh();
    await fr().locator('#btnClearSec').click();
    await p.waitForTimeout(500);
    await go('tab');
    const tab=p.frameLocator('#editors iframe:not([hidden])');
    await writeChords(p,tab,tf);
    // C's B string, fret 1 to fret 3, on its first strum only.
    await tab.locator('.tab-cell[data-m="0"][data-b="0"][data-s="1"]').click();
    await p.keyboard.press('3');
    await p.waitForTimeout(500);
    const at=(rows,t,m)=>rows.some(r=>r[0]===t && r[2]===m);
    const check=(rows,who)=>{
      assert.ok(at(rows,0,62) && !at(rows,0,60),who+' plays the edited note');
      assert.ok(at(rows,1920,60),who+' keeps the unedited strum');
    };
    check(midiRows(await download(p,tab)),'Tablature');
    await go('tonnetz');
    await fr().locator('#pedalBassSelect').selectOption('none');
    await p.waitForTimeout(500);
    check(midiRows(await download(p,fr())),'Tonnetz');
    assert.ok((await p.evaluate(()=>Harmonia.sync.head().mse.noteEvents.map(n=>[n.startTick,n.midi]))).some(([t,m])=>t===0 && m===62),'the head carries the edit');
    await go('tab');
    check(midiRows(await download(p,tab)),'Tablature after a redraw');
    // A chord written inside it ends the edited chord there, and its edit with it.
    const c0=await tf().evaluate(()=>window.__HARMONIA_TAB__.editor.stamps()[0].cid);
    await tf().evaluate(()=>window.__HARMONIA_TAB__.stamp({mIdx:0,from:1}));
    const trimmed=await tf().evaluate(k=>window.__HARMONIA_TAB__.handEdits[k]?.rows,c0);
    assert.ok(trimmed?.length,'the edit stays on the trimmed chord');
    assert.ok(trimmed.every(r=>r.startTick+r.durationTicks<=1920),'the edit ends where the new chord begins');
    await p.close();
  }

  // empty tab does not clear head
  {
    const {p,fr,go}=await fresh();
    const count=()=>fr().locator('body').evaluate(()=>window.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance').chords.length);
    while(await count()<6) await fr().locator('#btnAddCurrent').click();
    await p.waitForTimeout(800);
    await go('tab');
    await go('cube');
    assert.equal(await p.evaluate(()=>Harmonia.sync.head().mse.chords.length),6,'the head keeps its six chords');
    await p.close();
  }

  // 3/4 in Cube is 3/4 in tab
  {
    const {p,fr,tf,go}=await fresh();
    const cubeOff=()=>fr().locator('body').evaluate(()=>{
      for (const [id,v] of [['selPedalBass','off'],['selMelody','off'],['selMidiMode','performance']]) {
        const el=document.getElementById(id); el.value=v; el.dispatchEvent(new Event('change',{bubbles:true}));
      }
    });
    await cubeOff();
    await p.waitForTimeout(500);
    await p.locator('#patterns .chip[title="Time signature 3/4"]').click();
    await p.waitForTimeout(1500);
    await cubeOff();
    await p.waitForTimeout(500);
    const cube=midiRows(await download(p,fr(),'#btnExportMidi'));
    await go('tab');
    const tab=p.frameLocator('#editors iframe:not([hidden])');
    // Every measure of every track is three quarter notes long, on 2880-tick bars.
    const layout=()=>tf().evaluate(()=>{
      const t=window.__HARMONIA_TAB__;
      return {ts:t.state.timeSig,bar:t.barTicks(),bpm:t.state.bpm,
        sums:t.state.tracks.filter(x=>x.type!=='percussion').map(x=>x.measures.map(m=>m.beats.reduce((a,b)=>a+t.beatTicks(b),0)))};
    });
    const l34=await layout();
    assert.equal(l34.ts,'3/4','Tablature follows the shared 3/4');
    assert.equal(l34.bar,2880,'3/4 bars are 2880 ticks');
    for (const sums of l34.sums) assert.ok(sums.length && sums.every(s=>s===144),'each measure is 3 beats long: '+sums);
    const head=await p.evaluate(()=>Harmonia.sync.head().mse);
    assert.equal(Number(l34.bpm),Number(head.tempoMap?.[0]?.bpm||120),'the tempo comes from the shared progression');
    assert.equal(await tf().evaluate(()=>getComputedStyle(document.getElementById('timeSigSelect')).display),'none','the meter control is hidden');
    assert.equal(await tf().evaluate(()=>getComputedStyle(document.querySelector('.bpm-wrap')).display),'none','the tempo control is hidden');
    assert.deepEqual(midiRows(await download(p,tab)),cube,'Tablature MIDI equals Cube MIDI in 3/4');

    // setMeter re-lays owned tracks and regenerates a groove under the new meter, with no undo across it.
    await p.locator('#patterns .chip[title="Time signature 4/4"]').click();
    await p.waitForTimeout(1500);
    assert.equal((await layout()).ts,'4/4','back to 4/4 from the drawer while in Tablature');
    const drum=await tf().evaluate(()=>{
      const t=window.__HARMONIA_TAB__, tr=t.makePercussionTrack('Groove','rock');
      tr.id='drums_m34';
      t.state.tracks.push(tr);
      const lead=t.makeTrack('lead_m34','Lead','guitar','electric');
      t.state.tracks.push(lead);
      lead.measures[1].beats[0].notes[0]={fret:5,tech:'',ghost:false};
      return tr.id;
    });
    await p.locator('#patterns .chip[title="Time signature 3/4"]').click();
    await p.waitForTimeout(1500);
    const after=await layout();
    assert.equal(after.ts,'3/4');
    for (const sums of after.sums) assert.ok(sums.every(s=>s===144),'each re-laid measure is 3 beats long: '+sums);
    const g=await tf().evaluate(id=>{
      const t=window.__HARMONIA_TAB__, tr=t.state.tracks.find(x=>x.id===id);
      const chordEnd=Math.max(...t.editor.chords().map(c=>c.startTick+c.durationTicks));
      return {mode:tr.percussionSourceMode||'generated',bars:(tr.arrangement||[]).reduce((a,s)=>a+(s.bars||1)*(s.repeat||1),0),
        region:tr.generatedRegion,chordBars:Math.ceil(chordEnd/2880),hits:t.ownedEvents().filter(e=>e.trackId===id).map(e=>e.startTick),
        undo:document.getElementById('undoBtn').disabled};
    },drum);
    assert.equal(g.mode,'generated','the groove stays generated');
    assert.ok(g.bars>=g.chordBars,'the groove covers the new length: '+g.bars+' of '+g.chordBars);
    assert.ok(!g.region || g.region.endMeasure>=g.chordBars,'the groove plays to the new end');
    assert.ok(g.hits.some(h=>h>=(g.chordBars-1)*2880),'the last 3/4 bar has hits');
    assert.equal(g.undo,true,'a meter change is not an undoable step');
    assert.equal(await tf().evaluate(()=>window.__HARMONIA_TAB__.performanceEvents().filter(e=>e.trackId==='lead_m34').map(e=>e.startTick)[0]>0),true,'the lead note is kept');

    // Tablature's own meter change keeps a chord-track edit not yet read, and the shared 3/4 wins.
    const edit=await tf().evaluate(()=>{
      const t=window.__HARMONIA_TAB__, track=t.chordTrack();
      const b=track.measures[0].beats.find(x=>x.notes.some(Boolean)), s=b.notes.findIndex(Boolean);
      b.notes[s]={...b.notes[s],fret:Number(b.notes[s].fret)+1};
      return s;
    });
    await tf().evaluate(()=>{
      const sel=document.getElementById('timeSigSelect');
      sel.value='4/4'; sel.dispatchEvent(new Event('change',{bubbles:true}));
      if (document.getElementById('meterChangeModal').classList.contains('open')) document.getElementById('meterKeepBtn').click();
    });
    await p.waitForTimeout(300);
    const own=await tf().evaluate(()=>{
      const t=window.__HARMONIA_TAB__;
      return {ts:t.state.timeSig,edits:Object.keys(t.handEdits).length,
        sums:t.state.tracks.filter(x=>x.type!=='percussion').map(x=>x.measures.map(m=>m.beats.reduce((a,b)=>a+t.beatTicks(b),0)))};
    });
    assert.equal(own.ts,'3/4','the shared 3/4 wins over Tablature\'s own meter change');
    assert.ok(edit>=0 && own.edits>0,'the edit made before the meter change is kept');
    for (const sums of own.sums) assert.ok(sums.every(s=>s===144),'bars stay 3 beats long: '+sums);

    // A preset sets its own meter and tempo; the shared 3/4 and tempo win, and the chord track is unchanged.
    const chordRows=()=>tf().evaluate(()=>{
      const t=window.__HARMONIA_TAB__, id=t.chordTrack().id;
      return t.performanceEvents().filter(e=>e.trackId===id).map(e=>[e.startTick,e.midi,e.durationTicks]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    });
    const beforePreset=await chordRows(), sharedBpm=Number(head.tempoMap?.[0]?.bpm||120);
    await tab.locator('#presetSelect').selectOption('smoke');
    if (await tab.locator('#presetConfirmModal.open').count()) await tab.locator('#presetProceedBtn').click();
    await p.waitForTimeout(300);
    const preset=await tf().evaluate(()=>({ts:window.__HARMONIA_TAB__.state.timeSig,bpm:Number(window.__HARMONIA_TAB__.state.bpm)}));
    assert.deepEqual(preset,{ts:'3/4',bpm:sharedBpm},'a preset keeps the shared meter and tempo');
    assert.deepEqual(await chordRows(),beforePreset,'a preset leaves the chord track as it was');
    await p.close();
  }

  // locked controls on chord track; seven-note voicing sounds and is marked; what the tab cannot show is marked
  {
    const {p,tf,go}=await fresh();
    await go('tab');
    const tab=p.frameLocator('#editors iframe:not([hidden])');
    const LOCK='Set in the pattern drawer.';
    await tab.locator('[data-tr-sel="0"]').click();
    const lock=()=>tf().evaluate(()=>['humanizeBtn','beatStrumSelect'].map(id=>{const el=document.getElementById(id);return [el.disabled,el.title]}));
    for (const [disabled,title] of await lock()) assert.deepEqual([disabled,title],[true,LOCK],'a chord-feel control is locked on the chord track');
    await tf().evaluate(()=>{const t=window.__HARMONIA_TAB__;t.state.tracks.push(t.makeTrack('lead_lock','Lead','guitar','electric'));t.render()});
    const leadIdx=await tf().evaluate(()=>window.__HARMONIA_TAB__.state.tracks.findIndex(x=>x.id==='lead_lock'));
    await tab.locator(`[data-tr-sel="${leadIdx}"]`).click();
    for (const [disabled,title] of await lock()) { assert.equal(disabled,false,'enabled on a lead track'); assert.notEqual(title,LOCK); }
    await tab.locator('[data-tr-sel="0"]').click();

    // A fixture: seven notes; one below the guitar; a strum, an off-grid onset and a drone, as played; a gap.
    const SEVEN=[40,47,52,55,59,64,67];
    const fixture=short=>tf().evaluate(({SEVEN,short})=>{
      const t=window.__HARMONIA_TAB__, mse=t.editor.performance(), base=mse.chords[0];
      const mk=(id,startTick,durationTicks,midis,extra={})=>{const {noteEventIds,derivedFromNoteEventIds,...c}=base;
        return {...c,id,startTick,durationTicks,resolvedMidiNotes:midis,symbol:'',extensions:{},asPlayed:false,...extra}};
      const ne=(chordId,startTick,durationTicks,midi,i)=>({id:'fx_'+chordId+'_'+i,trackId:base.trackId,chordId,startTick,durationTicks,midi,velocity:90,channel:0,role:'performance'});
      mse.chords=[mk('x1',0,short?960:3840,SEVEN),mk('x2',3840,3840,[30,43,47]),mk('x3',7680,3840,[48,52,55,60],{asPlayed:true}),mk('x4',11520,1920,[48],{asPlayed:true})];
      mse.noteEvents=[...[48,52,55,60].map((m,i)=>ne('x3',7680+i*10,960,m,i)),ne('x3',7680+1930,480,60,9),ne('x4',11520,2880,48,0)];
      t.editor.load(JSON.stringify(mse));
      return mse.chords.map(c=>Harmonia.chordIds.of(c)||c.id);
    },{SEVEN,short});
    const cids=await fixture(false);
    const rows=midiRows(await download(p,tab));
    assert.deepEqual([...new Set(rows.filter(r=>r[0]<3840).map(r=>r[2]))].sort((a,b)=>a-b),SEVEN,'the seven-note chord sounds all seven');
    assert.ok(rows.some(r=>r[2]===30),'the note below the guitar sounds');
    // A note written on the chord track in the gap after the last chord.
    await tf().evaluate(()=>{
      const t=window.__HARMONIA_TAB__, b=t.trackBeats().find(x=>x.startTick>=13440);
      if (!b) return false;
      b.beat.notes[0]={fret:3,tech:'',ghost:false};
      t.render();
      return true;
    }).then(b=>assert.ok(b,'a beat in the gap after the last chord'));
    const marks=await tf().evaluate(()=>window.__HARMONIA_TAB__.markers());
    const has=(cid,text)=>assert.ok(marks.some(m=>m.cid===cid && m.text===text),text+' on '+cid+': '+JSON.stringify(marks));
    has(cids[0],'More than six notes; extra notes sound, not shown');
    has(cids[1],'Outside guitar range; sounds, not shown');
    has(cids[2],'Strum spread not shown');
    has(cids[2],'Starts off the tab grid');
    has(cids[3],'Drone held across chords');
    has(null,'Not shared with other editors');
    const shown=await tab.locator('#hostMarkers').textContent();
    for (const text of ['More than six notes; extra notes sound, not shown','Drone held across chords','Not shared with other editors'])
      assert.ok(shown.includes(text),'the marker shows above the chord track: '+text);
    assert.equal(await tab.locator('#hostMarkers .host-marker').count(),marks.length,'one label per marker');
    // A slide flag: a lead note 1920 ticks into chord 1, which is cut to 960.
    await tf().evaluate(()=>{
      const t=window.__HARMONIA_TAB__, tr=t.makeTrack('lead_fx','Lead','guitar','electric');
      t.state.tracks.push(tr);
      tr.measures[0].beats[4].notes[0]={fret:5,tech:'',ghost:false};
    });
    await fixture(true);
    const slid=await tf().evaluate(()=>({flags:window.__HARMONIA_TAB__.slideFlags,marks:window.__HARMONIA_TAB__.markers()}));
    assert.ok(slid.flags.some(f=>f.reason==='past-chord-end'),'the lead note is flagged');
    assert.ok(slid.marks.some(m=>m.cid===cids[0] && m.text==='Past the end of its chord; kept where it was'),'markers() names the slide flag: '+JSON.stringify(slid.marks));
    await tab.locator(`[data-tr-sel="${await tf().evaluate(()=>window.__HARMONIA_TAB__.state.tracks.findIndex(x=>x.id==='lead_fx'))}"]`).click();
    assert.equal(await tab.locator('#hostMarkers').isVisible(),false,'markers show only over the chord track');
    await p.close();
  }

  // the playhead steps through every note of an arpeggio, not only each chord
  {
    const {p,tf,go}=await fresh();
    await go('tab');
    const ids=await p.evaluate(()=>Harmonia.sync.head().mse.chords.map(c=>c.id));
    await p.evaluate(id=>{const S=Harmonia.patternStore;S.setPattern(id,Harmonia.patterns.preset('travis'));S.applyAll(id)},ids[0]);
    await p.waitForTimeout(1500);
    const res=await tf().evaluate(()=>{
      const t=window.__HARMONIA_TAB__, beats=t.trackBeats();
      const evs=MasterTransport.buildMasterTimeline().events.filter(e=>e.trackId==='harmonia-chords');
      const at=new Map(beats.map(b=>[b.mi+':'+b.bi,b]));
      return {n:evs.length,
        misplaced:evs.filter(e=>{const b=at.get(e.measureIndex+':'+e.beatIndex);return !b || e.startTick<b.startTick || e.startTick>=b.startTick+b.durationTicks}).length,
        firstBar:new Set(evs.filter(e=>e.measureIndex===0).map(e=>e.beatIndex)).size};
    });
    assert.ok(res.n>0,'the chord track sounds');
    assert.equal(res.misplaced,0,'every chord-track note lights the beat it sounds in');
    assert.ok(res.firstBar>1,'an arpeggio lights more than one beat in a bar: '+res.firstBar);
    await p.close();
  }

  // clicking a note in the score selects its beat, and Play and Space start there
  {
    const {p,tf,go}=await fresh();
    await go('tab');
    const tab=p.frameLocator('#editors iframe:not([hidden])');
    // a notehead or tab number drawn over a later beat's hit area, in page coordinates
    const glyph=await tf().evaluate(()=>{
      const hits=[...document.querySelectorAll('#mainScoreSvg rect[data-score-m]')].map(r=>({r:r.getBoundingClientRect(),m:+r.dataset.scoreM,b:+r.dataset.scoreB}));
      for (const g of document.querySelectorAll('#mainScoreSvg ellipse, #mainScoreSvg text.tab-num')) {
        const box=g.getBoundingClientRect(), x=box.x+box.width/2, y=box.y+box.height/2;
        const h=hits.find(h=>(h.m>0||h.b>0) && x>=h.r.left && x<=h.r.right && y>=h.r.top && y<=h.r.bottom);
        if (h) return {x,y,m:h.m,b:h.b,tag:g.tagName};
      }
    });
    assert.ok(glyph,'the score draws a note past the first beat');
    const off=await p.evaluate(()=>{const r=[...document.querySelectorAll('iframe')].find(f=>f.src.includes('tab.html')).getBoundingClientRect();return {x:r.x,y:r.y}});
    await p.mouse.click(off.x+glyph.x,off.y+glyph.y);
    await p.waitForTimeout(300);
    assert.deepEqual(await tf().evaluate(()=>{const s=window.__HARMONIA_TAB__.state.selected;return [s.mIdx,s.bIdx]}),[glyph.m,glyph.b],'clicking a '+glyph.tag+' selects its beat');
    const want=await tf().evaluate(()=>MasterTransport.selectedBeatStartTick());
    assert.ok(want>0,'the selected beat starts after the top of the song');
    const startTick=()=>tf().evaluate(()=>MasterTransport.transportStartTick);
    const stop=async()=>{if(await tf().evaluate(()=>window.__HARMONIA_TAB__.editor.playing())) await tab.locator('#playBtn').click(); await p.waitForTimeout(200)};
    await p.keyboard.press('Space'); await p.waitForTimeout(400);
    assert.equal(await startTick(),want,'Space starts at the selected beat');
    await stop();
    await tab.locator('#playBtn').click(); await p.waitForTimeout(400);
    assert.equal(await startTick(),want,'Play starts at the selected beat');
    await stop();
    await tab.locator('#playBtn').click(); await p.waitForTimeout(400);
    assert.equal(await startTick(),want,'after Stop, Play starts at the same beat again');
    await stop();
    await tab.locator('#rewindBtn').click();
    await tab.locator('#playBtn').click(); await p.waitForTimeout(400);
    assert.equal(await startTick(),0,'after |<, Play starts at the top');
    await stop();
    await p.close();
  }

  // swing offsets are marked
  {
    const {p,tf,go}=await fresh();
    await go('tab');
    const ids=await p.evaluate(()=>Harmonia.sync.head().mse.chords.map(c=>c.id));
    await p.evaluate(id=>{const S=Harmonia.patternStore;S.setPattern(id,Harmonia.patterns.preset('travis'));S.applyAll(id);S.swing=60},ids[0]);
    await p.waitForTimeout(1500);
    const res=await tf().evaluate(()=>{
      const t=window.__HARMONIA_TAB__;
      return {marks:t.markers(),cids:t.editor.performance().chords.map(c=>Harmonia.chordIds.of(c)||c.id)};
    });
    assert.ok(res.cids.length>0,'chords to swing: '+ids.length);
    for (const cid of res.cids) assert.ok(res.marks.some(m=>m.cid===cid && m.text==='Swing offset not shown'),'chord '+cid+' is marked swung: '+JSON.stringify(res.marks));
    await p.evaluate(()=>{Harmonia.patternStore.swing=0});
    await p.waitForTimeout(1500);
    assert.ok(!(await tf().evaluate(()=>window.__HARMONIA_TAB__.markers())).some(m=>m.text==='Swing offset not shown'),'no swing, no swing marker');
    await p.close();
  }

  // The shared file, saved from the File menu of page p.
  const saveShared=async p=>{
    await p.click('#fileMenu');
    await p.evaluate(()=>{document.getElementById('harmonyFiles').open=true});
    const dl=p.waitForEvent('download');
    await p.click('#saveHarmony');
    return (await dl).path();
  };
  const openShared=async(p,path)=>{
    await p.click('#fileMenu');
    await p.evaluate(()=>{document.getElementById('harmonyFiles').open=true});
    await p.setInputFiles('#harmonyFile',path);
    await p.waitForFunction(()=>Harmonia.sync.head()?.origin==='file');
  };
  const trackIds=tf=>tf().evaluate(()=>window.__HARMONIA_TAB__.state.tracks.map(x=>x.id));

  // an untouched Tablature with no head leaves none, so the next editor keeps its own starter
  {
    const {p,fr,go}=await fresh();
    await fr().locator('#btnClearSec').click();
    await p.waitForTimeout(500);
    await go('tab');
    await go('tonnetz');
    assert.equal(await p.evaluate(()=>Harmonia.sync.head()),null,'Tablature published nothing');
    const chords=await fr().locator('body').evaluate(()=>window.TonnetzFileExchange.buildMusicStudioExchange().chords.length);
    assert.ok(chords>0,'Tonnetz keeps its starting progression');
    await p.close();
  };
  // a lead written before any chord survives a reload, and a saved file brings it back
  {
    const {p,fr,tf,go}=await fresh();
    await fr().locator('#btnClearSec').click();
    await p.waitForTimeout(500);
    await go('tab');
    assert.equal(await p.evaluate(()=>Harmonia.sync.head()),null,'no head yet');
    await tf().evaluate(()=>{
      const t=window.__HARMONIA_TAB__, tr=t.makeTrack('lead_nc','Lead','guitar','electric');
      t.state.tracks.push(tr);
      tr.measures[0].beats[2].notes[0]={fret:7,tech:'',ghost:false};
    });
    const lead=()=>tf().evaluate(()=>window.__HARMONIA_TAB__.performanceEvents().filter(e=>e.trackId==='lead_nc').map(e=>[e.startTick,e.midi]));
    const written=await lead();
    assert.equal(written.length,1,'one lead note');
    await go('cube');
    const revision=await p.evaluate(()=>Harmonia.sync.head()?.revision);
    for (let i=0;i<2;i++) { await go('tab'); await go('cube'); }
    assert.equal(await p.evaluate(()=>Harmonia.sync.head()?.revision),revision,'revisits publish nothing');
    await p.reload();
    await p.locator('#editors iframe:not([hidden])').waitFor();
    await p.waitForTimeout(1500);
    await go('tab');
    assert.deepEqual(await lead(),written,'the lead survives a reload');
    const path=await saveShared(p);
    assert.ok(JSON.parse(readFileSync(path,'utf8')).head.natives.tab?.snapshot,'the file carries Tablature\'s snapshot');
    const q=await fresh();
    await openShared(q.p,path);
    await q.go('tab');
    assert.deepEqual(await q.tf().evaluate(()=>window.__HARMONIA_TAB__.performanceEvents().filter(e=>e.trackId==='lead_nc').map(e=>[e.startTick,e.midi])),
      written,'the opened file brings the lead back');
    await p.close();
    await q.p.close();
  }

  // a file without Tablature's tracks leaves Tablature only its chord track
  {
    const {p,tf,go}=await fresh();
    const path=await saveShared(p);
    assert.equal(JSON.parse(readFileSync(path,'utf8')).head.natives.tab,undefined,'the file has no Tablature snapshot');
    await go('tab');
    await tf().evaluate(()=>{
      const t=window.__HARMONIA_TAB__, tr=t.makeTrack('lead_m2','Lead','guitar','electric');
      t.state.tracks.push(tr);
      tr.measures[0].beats[2].notes[0]={fret:7,tech:'',ghost:false};
    });
    await go('cube');
    await openShared(p,path);
    await go('tab');
    assert.deepEqual(await trackIds(tf),['harmonia-chords'],'only the chord track');
    assert.ok((await tf().evaluate(()=>window.__HARMONIA_TAB__.editor.chords().length))>0,'the file\'s chords arrive');
    await p.close();
  }

  // an as-played chord keeps its strings and techniques through an edit elsewhere
  {
    const {p,fr,tf,go}=await fresh();
    await fr().locator('#btnClearSec').click();
    await p.waitForTimeout(500);
    await go('tab');
    const tab=p.frameLocator('#editors iframe:not([hidden])');
    await tab.locator('[data-tr-sel="0"]').click();
    const cell=(m,b,s)=>tab.locator(`.tab-cell[data-m="${m}"][data-b="${b}"][data-s="${s}"]`);
    // E with its top E on both the B and high E strings, then 5h7 on the B string.
    for (const [b,s,f] of [[0,3,2],[0,2,1],[0,1,5],[0,0,0],[2,1,5],[3,1,7]]) { await cell(0,b,s).click(); await p.keyboard.press(String(f)); }
    await cell(0,2,1).click();
    await tab.locator('#modifierBtnsRow [data-tech="h"]').click();
    await p.waitForTimeout(300);
    await cell(0,0,0).click();
    await tab.locator('#markChordBtn').click();
    for (const [s,f] of Object.entries({4:0,3:2,2:2,1:2,0:0})) { await cell(1,0,s).click(); await p.keyboard.press(String(f)); }
    await cell(1,0,0).click();
    await tab.locator('#markChordBtn').click();
    const picture=()=>tf().evaluate(()=>window.__HARMONIA_TAB__.trackBeats().filter(b=>b.mi===0)
      .flatMap(b=>(b.beat.notes||[]).map((n,s)=>n && [b.startTick,s,Number(n.fret),n.tech||'']).filter(Boolean)));
    const before=await picture();
    assert.ok(before.some(r=>r[1]===0 && r[2]===0) && before.some(r=>r[0]===0 && r[1]===1 && r[2]===5),'both E strings are written');
    assert.ok(before.some(r=>r[3]==='h'),'the hammer-on is written');
    await go('tonnetz');
    await fr().locator('.prog-pill').nth(1).dispatchEvent('click');
    await fr().locator('#scopeChordBtn').dispatchEvent('click');
    await fr().locator('[data-td-op="R"]').dispatchEvent('click');
    await p.waitForTimeout(500);
    await go('tab');
    assert.equal((await p.evaluate(()=>Harmonia.sync.head())).origin,'tonnetz','Tonnetz published its edit');
    assert.deepEqual(await picture(),before,'the stamped chord looks exactly as before');
    await p.close();
  }

  assert.deepEqual(errors,[]);
  console.log('tab-browser: ok');
} finally {
  await browser.close();
}

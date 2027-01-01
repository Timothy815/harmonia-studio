// Optional real-browser gate: Tablature's linked chord track in the workspace.
// Run after starting the workspace server: node tests/tab-browser.mjs <playwright> [chromium]
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.argv[2] || 'playwright');
const browser=await chromium.launch({executablePath:process.argv[3]});
try {
  const page=await browser.newPage({viewport:{width:1500,height:950}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>d.accept());
  page.setDefaultTimeout(25000);
  await page.addInitScript(()=>{try{sessionStorage.clear();localStorage.clear()}catch{}});
  await page.goto('http://127.0.0.1:8732/?workspace');
  await page.locator('#patterns .pstep').first().waitFor();
  const frame=()=>page.frameLocator('#editors iframe:not([hidden])');
  const tabFrame=()=>page.frames().find(f=>f.url().includes('/editors/tab.html'));
  const to=async id=>{await page.click('#'+id);await page.waitForTimeout(1500)};
  // The fixture: six chords built in Cube Dance.
  const cubeCount=()=>frame().locator('body').evaluate(()=>window.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance').chords.length);
  while(await cubeCount()<6) await frame().locator('#btnAddCurrent').click();
  await page.waitForTimeout(800);

  // playing then switching leaves nothing sounding
  await to('tab');
  const linked=await tabFrame().evaluate(()=>window.__HARMONIA_TAB__.editor.chords().length);
  assert.equal(linked,6,'the chord track carries the six shared chords');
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

  // drum patterns survive a chord slide
  // A drum track's shape, its hits as tick|midi, and its slide flags.
  const drumTrack=id=>tabFrame().evaluate(id=>{
    const t=window.__HARMONIA_TAB__, tr=t.state.tracks.find(x=>x.id===id);
    const bars=tr.arrangement.reduce((a,s)=>a+(s.bars||1)*(s.repeat||1),0);
    return {mode:tr.percussionSourceMode,bank:tr.patternBank.length,layers:tr.layers.length,segments:tr.arrangement.length,bars,
      hits:t.ownedEvents().filter(e=>e.trackId===id).map(e=>e.startTick+'|'+e.midi),
      flags:t.slideFlags.filter(f=>f.trackId===id).map(f=>f.reason)};
  },id);
  // Where the slide itself puts a track's hits, read before the chords change: each must still sound there.
  const slideFrom=id=>tabFrame().evaluate(id=>{
    const t=window.__HARMONIA_TAB__, ids=Harmonia.chordIds;
    return {hits:t.ownedEvents().filter(e=>e.trackId===id),chords:t.editor.performance().chords.map(c=>({cid:ids.of(c)||c.id,startTick:c.startTick,durationTicks:c.durationTicks}))};
  },id);
  const slidTo=(from)=>tabFrame().evaluate(from=>{
    const ids=Harmonia.chordIds, now=window.__HARMONIA_TAB__.editor.performance().chords.map(c=>({cid:ids.of(c)||c.id,startTick:c.startTick,durationTicks:c.durationTicks}));
    return Harmonia.tabSlide.apply(from.chords,now,from.hits,{barTicks:3840}).notes.map(e=>e.startTick+'|'+e.midi);
  },from);
  const within=(want,have,msg)=>{
    const left=new Map();
    for (const k of have) left.set(k,(left.get(k)||0)+1);
    for (const k of want) { assert.ok(left.get(k)>0,msg+': '+k); left.set(k,left.get(k)-1); }
  };
  // Chord 1 is one bar long: its duration chip cycles 1 to 4 beats.
  await to('cube');
  const cubeFirst=()=>frame().locator('body').evaluate(()=>[...window.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance').chords].sort((a,b)=>a.startTick-b.startTick)[0].durationTicks);
  for (let i=0;i<4 && await cubeFirst()!==3840;i++) { await frame().locator('.arr-chip .chip-dur').first().click(); await page.waitForTimeout(200); }
  assert.equal(await cubeFirst(),3840,'chord 1 is a bar long');
  await to('tab');
  await tabFrame().evaluate(()=>{
    const t=window.__HARMONIA_TAB__, tr=t.makePercussionTrack('Groove','rock');
    tr.id='drums_t5';
    t.state.tracks.push(tr);
  });
  const groove=await drumTrack('drums_t5');
  assert.equal(groove.mode,'generated','the groove is pattern-generated');
  assert.ok(groove.bank>0 && groove.hits.length>0,'the groove has a pattern and hits');
  // Chord 1 grows by a whole bar: the pattern keeps running, one bar longer.
  const fromBar=await slideFrom('drums_t5');
  await tabFrame().evaluate(()=>{
    const t=window.__HARMONIA_TAB__, mse=t.editor.performance();
    const first=[...mse.chords].sort((a,b)=>a.startTick-b.startTick)[0], end=first.startTick+first.durationTicks;
    for (const c of mse.chords) if (c.startTick>=end) c.startTick+=3840;
    for (const n of mse.noteEvents||[]) if (n.startTick>=end) n.startTick+=3840;
    first.durationTicks+=3840;
    t.editor.load(JSON.stringify(mse));
  });
  const barSlid=await drumTrack('drums_t5');
  assert.equal(barSlid.mode,'generated','a whole-bar slide keeps the groove generated');
  assert.equal(barSlid.bank,groove.bank,'the pattern bank survives');
  assert.equal(barSlid.layers,groove.layers,'the pattern lanes survive');
  assert.equal(barSlid.bars,groove.bars+1,'the arrangement grows by the bar');
  assert.deepEqual(barSlid.flags.filter(f=>f==='drum-flattened'),[],'nothing is flattened');
  const onGrid=hits=>[...new Set(hits.map(k=>{const [t,m]=k.split('|');return (t%3840)+'|'+m}))].sort();
  assert.deepEqual(onGrid(barSlid.hits),onGrid(groove.hits),'the hits still sit on the bar grid');
  within(await slidTo(fromBar),barSlid.hits,'a slid hit sounds');
  // Chord 2 grows by a beat in Cube: the groove's hits slide, and its patterns stay editable.
  const fromBeat=await slideFrom('drums_t5');
  await to('cube');
  await frame().locator('.arr-chip .chip-dur').nth(1).click();
  await page.waitForTimeout(500);
  await to('tab');
  const beatSlid=await drumTrack('drums_t5');
  assert.equal(beatSlid.bank,groove.bank,'the pattern bank survives a beat slide');
  assert.equal(beatSlid.layers,groove.layers,'the pattern lanes survive a beat slide');
  assert.equal(beatSlid.segments,groove.segments,'the arrangement survives a beat slide');
  assert.ok(beatSlid.mode==='generated' || beatSlid.flags.includes('drum-flattened'),'the groove stays generated or is flagged: '+beatSlid.mode);
  within(await slidTo(fromBeat),beatSlid.hits,'a beat-slid hit sounds');

  // meter change slides owned notes
  const {drumIds,meterDrum}=await tabFrame().evaluate(()=>{
    const t=window.__HARMONIA_TAB__, tr=t.makePercussionTrack('Drums','rock');
    t.state.tracks.push(tr);
    return {drumIds:t.ownedEvents().filter(e=>e.kind==='drum').map(e=>e.id),meterDrum:tr.id};
  });
  const meterBefore=await drumTrack(meterDrum);
  assert.ok(drumIds.length>0,'the drum track has notes');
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
  assert.equal(meterAfter.bank,meterBefore.bank,'the pattern bank survives the meter change');
  assert.equal(meterAfter.layers,meterBefore.layers,'the pattern lanes survive the meter change');
  assert.ok(meterAfter.mode==='generated' || meterAfter.flags.includes('drum-flattened'),'the meter groove stays generated or is flagged: '+meterAfter.mode);

  assert.deepEqual(errors,[]);
  console.log('tab-browser: ok');
} finally {
  await browser.close();
}

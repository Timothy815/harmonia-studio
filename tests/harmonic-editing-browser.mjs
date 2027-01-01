// Optional real-browser gate for native harmony sync (docs/NATIVE_SYNC.md). Run after starting the workspace server.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.argv[2] || 'playwright');
const base=process.argv[4] || 'http://127.0.0.1:8732/';
const browser=await chromium.launch({executablePath:process.argv[3]});
try {
  const page=await browser.newPage({viewport:{width:1500,height:950}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(25000);
  // Count scheduled audio sources in every frame.
  await page.addInitScript(()=>{
    window.startedAudioSources=0;
    for(const type of ['AudioBufferSourceNode','OscillatorNode']) {
      const start=window[type]?.prototype.start;
      if(start) window[type].prototype.start=function(...a){ window.startedAudioSources++; return start.apply(this,a); };
    }
  });
  await page.goto(base+'?workspace');
  const frame=()=>page.frameLocator('#editors iframe:not([hidden])');
  const head=()=>page.evaluate(()=>{const h=Harmonia.sync.head(); return h&&{revision:h.revision,origin:h.origin,chords:h.mse.chords.length};});
  const sources=()=>frame().locator('body').evaluate(()=>window.startedAudioSources);
  const play=async selector=>{
    const before=await sources();
    await frame().locator(selector).dispatchEvent('click');
    for(let i=0;i<30&&await sources()<=before;i++) await page.waitForTimeout(200);
    assert.ok(await sources()>before,'native play schedules audio: '+selector);
  };
  const go=async id=>{ await page.click('#'+id); await page.waitForTimeout(800); };
  const cubeChords=()=>frame().locator('body').evaluate(()=>window.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance').chords.length);
  assert.equal(await frame().locator('#selArp').isVisible(),false,'patterns replace the arp select');
  const initial=await cubeChords();
  for(let i=0;i<4;i++) await frame().locator('#btnAddCurrent').click();
  const chords=initial+4;
  assert.equal(await cubeChords(),chords);
  await play('#btnPlaySong');
  await frame().locator('#btnStopPlay').dispatchEvent('click');
  await go('tonnetz');
  assert.deepEqual(await head(),{revision:1,origin:'cube',chords});
  assert.equal(await frame().locator('body').evaluate(()=>window.TonnetzFileExchange.buildMusicStudioExchange().chords.length),chords);
  assert.equal(await page.evaluate(()=>Harmonia.sync.head().mse.noteEvents.length),0,'sync carries chords, not rendered notes');
  assert.equal(await frame().locator('#grooveSelect').isVisible(),false,'patterns replace the groove select');
  await frame().locator('#instrumentSelect').selectOption('guitar');
  await play('#playSongBtn');
  assert.equal(await frame().locator('body').evaluate(()=>window.__TONNETZ_PLAYBACK_DEBUG__.mode),null,'tonnetz plays through its own groove');
  await frame().locator('#audioStatusText').filter({hasText:/Ready|unavailable/}).waitFor();
  assert.match(await frame().locator('#audioStatusText').textContent(),/Guitar.*Ready/,'instrument chosen before play loads its samples');
  await frame().locator('[data-td-shift="12"]').dispatchEvent('click');
  await go('cube');
  assert.deepEqual(await head(),{revision:2,origin:'tonnetz',chords});
  const cubeChord=()=>frame().locator('body').evaluate(()=>window.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance').chords[0].resolvedMidiNotes);
  const shifted=await cubeChord();
  assert.ok(shifted.every(n=>n>=72),'tonnetz octave shift reached cube: '+shifted);
  await play('#btnPlaySong');
  for(let i=0;i<6;i++) await go(i%2?'cube':'tonnetz');
  assert.equal((await head()).revision,2,'switching alone adds no revision');
  await page.reload();
  await page.waitForTimeout(1500);
  assert.deepEqual(await head(),{revision:2,origin:'tonnetz',chords});
  assert.deepEqual(await cubeChord(),shifted,'refresh restores the shared progression');
  // cid survives trio round trip: Cube to Tonnetz to Circle of Fifths and back, each editing, and a native reload.
  const cids=()=>page.evaluate(()=>Harmonia.sync.head().mse.chords.map(c=>c.extensions?.harmonia?.cid??null));
  const ids=await cids();
  assert.equal(new Set(ids.filter(Boolean)).size,chords,'every shared chord has its own cid: '+ids);
  await go('tonnetz');
  await frame().locator('[data-td-shift="-12"]').dispatchEvent('click');
  await go('fifths');
  assert.equal((await head()).origin,'tonnetz');
  assert.deepEqual(await cids(),ids,'Tonnetz keeps every cid');
  const fifths=page.frameLocator('iframe[title="Circle of Fifths Studio"]:not([hidden])');
  await page.waitForFunction(()=>Harmonia.sync.seen('fifths')===Harmonia.sync.head().revision);
  await fifths.locator('body').evaluate(()=>{
    Object.assign(state,{activeSection:'A',activeSlotIndex:0});
    const root=document.getElementById('rootSelect');
    root.value=String((state.sections.A[0].rootPc+2)%12);
    root.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await go('cube');
  assert.equal((await head()).origin,'fifths');
  assert.deepEqual(await cids(),ids,'Circle of Fifths keeps every cid, the edited chord too');
  await frame().locator('#btnAddCurrent').click();
  await go('tonnetz');
  const added=await cids();
  assert.equal((await head()).origin,'cube');
  assert.deepEqual(added.slice(0,chords),ids,'Cube keeps every cid');
  assert.ok(added[chords] && !ids.includes(added[chords]),'an added chord gets a new cid');
  await go('cube');
  await frame().locator('#btnAddCurrent').click();
  await go('tonnetz');
  assert.deepEqual((await cids()).slice(0,chords+1),added,'Cube keeps every cid');
  await page.reload();
  await page.waitForTimeout(1500);
  await go('cube');
  await go('tonnetz');
  await go('cube');
  await frame().locator('#btnAddCurrent').click();
  await go('tonnetz');
  assert.deepEqual((await cids()).slice(0,chords+1),added,'Cube keeps every cid after a native reload');
  assert.deepEqual(errors,[]);
  console.log('harmonic-editing-browser: ok');
} finally {
  await browser.close();
}

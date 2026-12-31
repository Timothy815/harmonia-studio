import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {measure} from './navigation-browser.mjs';
import {challengingHarmony} from './harmony-fixture.mjs';

const {chromium}=createRequire(import.meta.url)(process.argv[2]||'playwright');
const browser=await chromium.launch({executablePath:process.argv[3]});
try {
  const page=await browser.newPage({viewport:{width:1440,height:850}});
  page.setDefaultTimeout(20000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:8732/?workspace');
  const visible=()=>page.frameLocator('#editors iframe:not([hidden])');
  const head=()=>page.evaluate(()=>Harmonia.progressions.read(Harmonia.project.view.documentId));
  async function editor(app) {
    await page.click('#'+app);
    await page.waitForSelector('#workspace:not(.busy) #'+app+'[aria-pressed=true]');
    await visible().locator('#harmonicAdd').waitFor();
  }
  async function edit(id) {
    const before=(await head()).revision;
    await visible().locator(id).click();
    await page.waitForFunction(revision=>Harmonia.progressions.read(Harmonia.project.view.documentId)?.revision===revision &&
      !document.getElementById('workspace').classList.contains('busy'),before+1);
  }
  await editor('tonnetz');
  await edit('#addCustomToProgBtn');
  const first=(await head()).music.chords[0];
  await editor('cube');
  assert.equal(await visible().locator('#sharedChord').inputValue(),first.id);
  await visible().locator('#harmonicRoot').selectOption('7');
  await edit('#btnAddCurrent');
  await editor('tonnetz');
  assert.equal((await head()).music.chords.length,2);
  await visible().locator('#sharedChord').selectOption(first.id);
  await visible().locator('#harmonicEdit summary').click();
  await edit('#harmonicOctave12');
  await editor('cube');
  assert.deepEqual((await head()).music.chords[0].resolvedMidiNotes,first.resolvedMidiNotes.map(n=>n+12));
  await edit('#btnUndo');
  await edit('#btnRedo');
  await edit('#btnUndo');
  await editor('tonnetz');
  assert.deepEqual((await head()).music.chords[0].resolvedMidiNotes,first.resolvedMidiNotes);
  assert.equal(await measure(page),40);

  const mse=challengingHarmony(await page.evaluate(()=>Harmonia.cube.reference()));
  const fixture=await page.evaluate(exchange=>Harmonia.harmony.create(Harmonia.project.identity.id,exchange),mse);
  await page.locator('#harmonyFile').setInputFiles({
    name:'fixture.harmonic-v1.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))
  });
  await page.waitForFunction(id=>Harmonia.project.view.documentId===id &&
    !document.getElementById('workspace').classList.contains('busy'),fixture.id);
  const untouched=fixture.music.chords[0];
  const edited=fixture.music.chords[1];
  for(let i=0;i<100;i++) {
    const before=await head();
    await editor(i%2?'tonnetz':'cube');
    assert.deepEqual(await head(),before);
    if(i%25===0) {
      await visible().locator('#sharedChord').selectOption(edited.id);
      await visible().locator('#harmonicEdit summary').click();
      await edit('#harmonicTranspose');
      assert.equal((await head()).revision,before.revision+1);
    }
    assert.ok(await page.locator('#editors iframe').count()<=2);
  }
  const result=await head();
  assert.equal(result.revision,4);
  assert.deepEqual(result.music.chords[0],untouched);
  const expected=fixture.music.noteEvents.map(n=>n.chordId===edited.id?{...n,midi:n.midi+4}:n);
  assert.deepEqual(result.music.noteEvents,expected);
  assert.deepEqual(result.music.extensions,fixture.music.extensions);
  await visible().locator('#sharedPlay').click();
  await page.click('#panic');
  await page.locator('#transferStatus').filter({hasText:'All editors stopped'}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('Chromium: bidirectional editing, cross-editor undo, 100 switches and exact MIDI event preservation');
} finally {await browser.close()}

import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {challengingHarmony} from './harmony-fixture.mjs';
import {measure} from './navigation-browser.mjs';

const {chromium}=createRequire(import.meta.url)(process.argv[2]||'playwright');
const browser=await chromium.launch({executablePath:process.argv[3]});
try {
  const page=await browser.newPage({viewport:{width:1440,height:850}});
  page.setDefaultTimeout(20000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:8732/?workspace&independent');
  const visible=()=>page.frameLocator('#editors iframe:not([hidden])');
  await visible().locator('#btnAddCurrent').click();
  const cubeNotes=await visible().locator('body').evaluate(()=>window.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance').noteEvents);
  const reference=await page.evaluate(()=>Harmonia.cube.reference());
  const mse=challengingHarmony(reference);
  const doc=await page.evaluate(input=>Harmonia.harmony.create(Harmonia.project.identity.id,input),mse);
  await page.locator('#harmonyFile').setInputFiles({
    name:'integrity.harmonic-v1.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))
  });
  const committed=()=>page.evaluate(()=>JSON.stringify(Harmonia.progressions.list()[0]));
  await visible().locator('#harmonicTools > summary').click();
  await visible().locator('#sharedChord').selectOption(doc.music.chords[1].id);
  const initial=await committed();
  await visible().locator('#sharedPlay').click();
  for(let i=0;i<100;i++) {
    const app=i%2?'cube':'tonnetz';
    await page.click('#'+app);
    await page.waitForSelector('#workspace:not(.busy) #'+app+'[aria-pressed=true]');
    assert.equal(await visible().locator('#sharedChord').inputValue(),doc.music.chords[1].id);
  }
  assert.equal(await committed(),initial);
  assert.equal(await page.locator('#editors iframe').count(),3);
  assert.equal(await measure(page),40);
  await page.click('#panic');
  await page.click('#fileMenu');
  await page.locator('#harmonyFiles summary').click();
  await page.locator('#progressions').selectOption('');
  await visible().locator('#btnAddCurrent').waitFor();
  assert.deepEqual(await visible().locator('body').evaluate(()=>window.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance').noteEvents),cubeNotes);
  assert.equal(await page.locator('#editors iframe').count(),1);
  assert.deepEqual(errors,[]);
  console.log('Shared harmony: 100 Chromium switches, stable selection and isolated source');
} finally {await browser.close()}

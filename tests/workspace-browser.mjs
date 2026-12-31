// Optional real-browser gate. Run after starting the workspace server.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.argv[2] || 'playwright');
const browser=await chromium.launch({executablePath:process.argv[3]});
try {
  const page=await browser.newPage({viewport:{width:1500,height:950}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(25000);
  await page.goto('http://127.0.0.1:8732/?workspace');
  const cube=page.frameLocator('iframe[title="Cube Dance Composer Studio"]');
  await cube.locator('#btnAddCurrent').click();
  const original=()=>cube.locator('body').evaluate(()=>window.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance').noteEvents);
  const notes=await original();
  await page.focus('#group-Compose');
  await page.keyboard.press('Enter');
  await page.locator('#tab').waitFor();
  await page.locator('#tab').press('Space');
  await page.waitForSelector('#tab[aria-pressed=true]');
  await page.click('#group-Sound');
  await page.locator('#forge').waitFor();
  await page.click('#group-Compose');
  await page.waitForSelector('#tab[aria-pressed=true]');
  await page.click('#group-Harmony');
  await page.waitForSelector('#cube[aria-pressed=true]');
  assert.equal(await page.locator('iframe').count(),1);
  assert.deepEqual(await original(),notes);
  for(const width of [320,390,768,1024,1280,1500]) {
    await page.setViewportSize({width,height:850});
    const dimensions=await page.locator('#workspace nav').evaluate(node=>({
      fits:node.scrollWidth<=node.clientWidth,height:node.offsetHeight
    }));
    assert.ok(dimensions.fits,'overflow at '+width);
    if(width>=1280) assert.ok(dimensions.height<=48,'desktop toolbar at '+width);
    assert.ok(await page.locator('#panic').isVisible());
  }
  await page.click('#expand');
  assert.ok(!(await page.locator('#groups').isVisible()));
  await page.click('#expand');
  await page.click('#fileMenu');
  await page.fill('#projectName','Study');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#projectTitle').innerText(),'Study');
  await page.click('#send');
  await page.locator('#approval').waitFor();
  assert.ok(await page.isDisabled('#accept'));
  await page.click('#reject');
  assert.deepEqual(await original(),notes);
  await page.click('#send');
  await page.check('#ack');
  await page.click('#accept');
  await page.locator('#transferStatus').filter({hasText:/Committed and verified/}).waitFor();
  const tonnetz=page.frameLocator('iframe[title="Tonnetz Composer Studio"]');
  const exported=()=>tonnetz.locator('body').evaluate(()=>window.TonnetzFileExchange.buildMusicStudioExchange());
  assert.equal((await exported()).noteEvents.length,notes.length);
  await tonnetz.locator('.prog-pill').first().click();
  await tonnetz.locator('#transformDrawerBtn').click();
  await tonnetz.locator('[data-td-shift="12"]').click();
  assert.equal((await exported()).noteEvents[0].midi,notes[0].midi+12);
  await tonnetz.locator('#undoProgBtn').click();
  assert.equal((await exported()).noteEvents[0].midi,notes[0].midi);
  await tonnetz.locator('#redoProgBtn').click();
  await tonnetz.locator('#playSongBtn').click();
  await page.click('#panic');
  await page.locator('#transferStatus').filter({hasText:'All editors stopped'}).waitFor();
  const download=page.waitForEvent('download');
  await page.click('#fileMenu');
  await page.click('#native');
  assert.match((await download).suggestedFilename(),/\.tonnetz\.json$/);
  await page.click('#back');
  await cube.locator('#btnAddCurrent').waitFor();
  assert.deepEqual(await original(),notes);
  await page.click('#tonnetz');
  await tonnetz.locator('.prog-pill').first().waitFor();
  assert.equal((await exported()).noteEvents[0].midi,notes[0].midi+12);
  assert.deepEqual(errors,[]);
  console.log('Chromium transfer, edit, download and return passed');
} finally {await browser.close()}

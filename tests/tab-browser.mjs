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

  assert.deepEqual(errors,[]);
  console.log('tab-browser: ok');
} finally {
  await browser.close();
}

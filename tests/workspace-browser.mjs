// Optional real-browser gate. Run after starting the workspace server.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {layouts,warmCache,measure,threeEditors} from './navigation-browser.mjs';
const {chromium}=createRequire(import.meta.url)(process.argv[2] || 'playwright');
const browser=await chromium.launch({executablePath:process.argv[3]});
try {
  const page=await browser.newPage({viewport:{width:1500,height:950}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(25000);
  const assets=[];
  page.on('response',response=>{
    const url=new URL(response.url());
    if(url.origin==='http://127.0.0.1:8732') assets.push({url,cache:response.headers()['cache-control']});
  });
  await page.goto('http://127.0.0.1:8732/?workspace&independent');
  await layouts(page,'initial');
  const resources=assets.filter(a=>a.url.pathname!=='/');
  assert.ok(resources.some(a=>a.url.pathname.endsWith('cube.html')));
  assert.ok(assets.every(a=>a.cache?.includes('no-store')));
  assert.ok(resources.every(a=>a.url.searchParams.has('v')));
  assert.equal(new Set(resources.map(a=>a.url.search)).size,1);
  const cube=page.frameLocator('iframe[title="Cube Dance Composer Studio"]');
  await cube.locator('#btnAddCurrent').click();
  const original=()=>cube.locator('body').evaluate(()=>window.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance').noteEvents);
  const notes=await original();
  await page.focus('#workspaceMenu');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await page.locator('#tab').waitFor();
  await page.locator('#tab').press('Space');
  await page.waitForSelector('#tab[aria-pressed=true]');
  async function group(name) {
    await page.click('#workspaceMenu');
    await page.click('#group-'+name);
    await page.waitForSelector('body[data-group="'+name+'"] #workspace:not(.busy)');
  }
  for(const [name,label] of [['Rhythm','Euclidean Rhythm'],['Sound','Signal Forge'],['Explore','Circle of Intervals']]) {
    await group(name);
    assert.equal(await page.locator('#single').innerText(),label+' · Planned');
    assert.ok(!await page.isVisible('#tools') && !await page.isVisible('#editorMenu'));
  }
  await group('Compose');
  await page.waitForSelector('#tab[aria-pressed=true]');
  await group('Harmony');
  await page.waitForSelector('#cube[aria-pressed=true]');
  // The layout pass opened Circle of Fifths once; no other editor opens.
  assert.equal(await page.locator('iframe:not([title="Circle of Fifths Studio"])').count(),1);
  assert.deepEqual(await original(),notes);
  for(const width of [320,390,768,1024,1280,1500]) {
    await page.setViewportSize({width,height:850});
    await measure(page);
    const dimensions=await page.locator('#workspace nav').evaluate(node=>({
      fits:node.scrollWidth<=node.clientWidth,height:node.offsetHeight
    }));
    assert.ok(dimensions.fits,'overflow at '+width);
    if(width>=1280) assert.ok(dimensions.height<=44,'desktop toolbar at '+width);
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
  assert.equal(await measure(page),40);
  const tonnetz=page.frameLocator('iframe[title="Tonnetz Composer Studio"]:not([hidden])');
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
  assert.equal(await measure(page),40);
  assert.deepEqual(await original(),notes);
  await page.click('#tonnetz');
  await tonnetz.locator('.prog-pill').first().waitFor();
  // The Tonnetz tab opens the synced editor; the accepted copy stays independent.
  assert.equal((await exported()).noteEvents[0].midi,notes[0].midi);
  // setPatterns during playback does not throw.
  await page.click('#cube');
  await page.locator('#patterns .pstep').first().waitFor();
  // The open drawer covers the bottom of the editor without resizing it.
  const rect=()=>page.locator('#editors iframe:not([hidden])').evaluate(f=>{const r=f.getBoundingClientRect();return [r.x,r.y,r.width,r.height]});
  const headBox=()=>page.locator('#patterns .phead').boundingBox();
  assert.equal(await page.locator('.ptoggle').getAttribute('aria-expanded'),'true');
  const openRect=await rect(), openHead=await headBox();
  assert.ok(await page.locator('#patterns .pbody').isVisible());
  assert.ok(await page.evaluate(()=>{
    const b=document.querySelector('#patterns .pbody').getBoundingClientRect();
    const hit=document.elementFromPoint(b.x+b.width/2,b.y+Math.min(b.height-2,b.height/2));
    return !!hit && !!hit.closest('#patterns .pbody') && b.bottom<=document.querySelector('#patterns').getBoundingClientRect().top+1;
  }),'expanded drawer is visible, on top, and sits above the head bar');
  await page.click('.ptoggle');
  assert.ok(!await page.locator('#patterns .pbody').isVisible());
  assert.deepEqual(await rect(),openRect,'editor iframe rect is identical collapsed and expanded');
  assert.deepEqual(await headBox(),openHead,'head bar does not move');
  await page.click('.ptoggle');
  assert.ok(await page.locator('#patterns .pbody').isVisible());
  const consoleErrors=[];
  page.on('console',m=>{if(m.type()==='error') consoleErrors.push(m.text())});
  // The open drawer covers Cube's transport row, so start playback through the DOM.
  await cube.locator('#btnPlaySong').evaluate(b=>b.click());
  await page.locator('#patterns .pstep').first().click();
  await page.waitForTimeout(500);
  await page.locator('#patterns .pstep').nth(2).click();
  await page.waitForTimeout(500);
  assert.deepEqual(consoleErrors,[]);
  await page.click('#panic');
  assert.ok(await page.locator('#patterns').isVisible());
  assert.deepEqual(errors,[]);
  console.log('Chromium transfer, edit, download and return passed');
  await warmCache(browser);
  await threeEditors(browser);
} finally {await browser.close()}

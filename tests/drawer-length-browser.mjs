// Optional real-browser gate: the drawer's Bars chips set the selected chord's length in every editor and keep its pattern.
// Run after starting the workspace server: node tests/drawer-length-browser.mjs <playwright> [chromium]
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.argv[2] || 'playwright');
const base='http://127.0.0.1:8732/';
const browser=await chromium.launch({executablePath:process.argv[3]});
try {
  const page=await browser.newPage({viewport:{width:1500,height:950}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(25000);
  await page.goto(base+'?workspace');
  await page.locator('#patterns .pstep').first().waitFor();
  const open=async(group,id)=>{
    if(await page.isVisible('#workspaceMenu')) await page.click('#workspaceMenu');
    await page.click('#group-'+group);
    await page.waitForTimeout(800);
    if(await page.isVisible('#'+id)) await page.click('#'+id);
    await page.waitForTimeout(2000);
  };
  // The head is captured when the editor changes, so read it after a switch.
  const head=()=>page.evaluate(()=>Harmonia.sync.head().mse.chords.map(c=>[c.durationTicks,c.startTick]));
  const bars=t=>page.locator('#patterns .chip[title="Length in bars '+t+'"]');
  const pressed=async()=>{
    for(const t of ['½','1','2','4']) if(await bars(t).getAttribute('aria-pressed')==='true') return t;
    return null;
  };
  const chosen=()=>page.locator('#patterns .peditor select[aria-label="Pattern"] option:checked').textContent();
  const pick=async i=>{await page.locator('#patterns .pcard .ppick').nth(i).click();await page.waitForTimeout(200)};

  await open('Harmony','fifths');
  await pick(0);
  assert.equal(await pressed(),'½','the default Circle of Fifths chords are half a bar');
  const name=await chosen();
  const before=await head();
  await bars('2').click();
  await page.waitForTimeout(800);
  assert.equal(await pressed(),'2','the chip shows the chord is two bars');
  assert.equal(await chosen(),name,'the pattern keeps its name');
  assert.ok(!(await page.locator('#patterns .pcard').first().textContent()).includes('Custom'),'the chord card does not say Custom');

  await open('Compose','tab');
  const two=await head();
  assert.equal(two[0][0],7680,'Tablature gets a two-bar first chord');
  assert.equal(two[1][1],7680,'the next chord starts after it');
  assert.deepEqual(two.slice(1).map(c=>c[0]),before.slice(1).map(c=>c[0]),'the other chords keep their lengths');

  // Tablature takes the same chips; Circle of Fifths sees the new length.
  await pick(0);
  assert.equal(await pressed(),'2');
  await bars('1').click();
  await page.waitForTimeout(800);
  assert.equal(await pressed(),'1');
  await open('Harmony','fifths');
  assert.equal((await head())[0][0],3840,'Circle of Fifths gets the one-bar chord');
  await pick(0);
  assert.equal(await pressed(),'1');

  // Half a bar of 3/4 is a beat and a half.
  await page.locator('#patterns .chip[title="Time signature 3/4"]').click();
  await page.waitForTimeout(800);
  await pick(0);
  await bars('½').click();
  await page.waitForTimeout(800);
  assert.equal(await pressed(),'½');
  await open('Compose','tab');
  assert.equal((await head())[0][0],1440,'half a 3/4 bar is 1440 ticks');
  assert.deepEqual(errors,[]);
  console.log('drawer-length-browser: ok');
} finally {
  await browser.close();
}

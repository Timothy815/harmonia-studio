// Optional real-browser gate: the workspace Loop toggle makes section and song playback wrap in both editors.
// Run after starting the workspace server: node tests/loop-browser.mjs <playwright> [chromium]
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
  await page.goto('http://127.0.0.1:8732/?workspace');
  await page.locator('#patterns .pstep').first().waitFor();
  const frame=()=>page.frameLocator('#editors iframe:not([hidden])');
  const go=async id=>{await page.click('#'+id);await page.waitForTimeout(1000)};
  assert.equal(await page.locator('#loop').getAttribute('aria-pressed'),'true','Loop defaults on');
  const setLoop=async on=>{
    if((await page.locator('#loop').getAttribute('aria-pressed'))!==String(on)) await page.click('#loop');
    assert.equal(await page.locator('#loop').getAttribute('aria-pressed'),String(on));
    await page.waitForTimeout(300);
  };
  // Samples the playing chord index every 40 ms; -1 means nothing is playing.
  const observe=(chip,ms)=>frame().locator('body').evaluate((body,[chip,ms])=>new Promise(resolve=>{
    const seen=[], t0=performance.now();
    const tick=()=>{
      const all=[...document.querySelectorAll(chip.all)];
      seen.push(all.findIndex(e=>e.classList.contains('playing')));
      if(performance.now()-t0<ms) setTimeout(tick,40); else resolve(seen);
    };
    tick();
  }),[chip,ms]);
  const wrapped=seen=>{
    const played=seen.filter(i=>i>=0);
    return played.some((v,k)=>k>0 && v<played[k-1]) || (played.length>0 && new Set(played).size===1 && false);
  };
  async function probe(name,chip,start,loop,ms) {
    await setLoop(loop);
    await frame().locator(start).dispatchEvent('click');
    await page.waitForTimeout(500);
    if(!(await frame().locator(chip.all+'.playing').count())) await frame().locator(start).dispatchEvent('click');
    const seen=await observe(chip,ms);
    const played=seen.filter(i=>i>=0), last=seen.slice(-10), tail=seen.slice(-30);
    assert.ok(played.length>0,name+' started');
    if(loop) {
      assert.ok(wrapped(seen),name+' loop on wraps to the start: '+[...new Set(seen)].join());
      assert.ok(tail.filter(i=>i>=0).length>=20,name+' still playing (brief gap at the wrap allowed)');
    } else {
      assert.ok(last.every(i=>i<0),name+' loop off stops at the end: '+[...new Set(seen)].join());
      assert.ok(!wrapped(seen),name+' loop off does not wrap');
    }
    await page.click('#panic');
    await page.waitForTimeout(400);
  }
  // Cube: fast tempo and a short progression.
  await go('cube');
  while(await frame().locator('.arr-chip').count()<2) await frame().locator('#btnAddCurrent').dispatchEvent('click');
  await frame().locator('#numBpm').evaluate(el=>{el.value='260';el.dispatchEvent(new Event('change',{bubbles:true}))});
  const cubeChip={all:'.arr-chip'};
  const cubeChips=await frame().locator('.arr-chip').count();
  const cubeMs=Math.max(9000,cubeChips*1500);
  await probe('Cube section',cubeChip,'#btnPlaySec',true,cubeMs);
  await probe('Cube section',cubeChip,'#btnPlaySec',false,cubeMs);
  await probe('Cube song',cubeChip,'#btnPlaySong',true,cubeMs);
  await probe('Cube song',cubeChip,'#btnPlaySong',false,cubeMs);
  // Tonnetz: a short preset at the fastest tempo.
  await go('tonnetz');
  await frame().locator('#presetSelect').selectOption('lineCliche');
  await frame().locator('#loadPresetBtn').dispatchEvent('click');
  await page.waitForTimeout(1200);
  await frame().locator('#bpmSlider').evaluate(el=>{el.value='150';el.dispatchEvent(new Event('input',{bubbles:true}))});
  const tonnetzChip={all:'.prog-pill'};
  await probe('Tonnetz section',tonnetzChip,'#playProgBtn',true,12000);
  await probe('Tonnetz section',tonnetzChip,'#playProgBtn',false,12000);
  await probe('Tonnetz song',tonnetzChip,'#playSongBtn',true,12000);
  await probe('Tonnetz song',tonnetzChip,'#playSongBtn',false,12000);
  // The choice survives a reload.
  await setLoop(false);
  await page.reload();
  await page.locator('#patterns .pstep').first().waitFor();
  assert.equal(await page.locator('#loop').getAttribute('aria-pressed'),'false','Loop choice persists');
  assert.deepEqual(errors,[]);
  console.log('loop-browser: ok');
} finally {
  await browser.close();
}

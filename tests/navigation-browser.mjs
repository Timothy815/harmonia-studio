import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';

const base='http://127.0.0.1:8732';
const widths=[2048,1920,1440,1280,1024,768,390,320];
const ready=page=>page.waitForSelector('#workspace:not(.busy) + #editors iframe:not([hidden])');

async function stableLayout(page) {
  await page.evaluate(async()=>{
    const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    const signature=()=>JSON.stringify([innerWidth,innerHeight,
      ...[...document.querySelectorAll('#workspace nav, #workspace nav button, #editors')]
        .map(node=>[node.getBoundingClientRect().toJSON(),node.offsetWidth,node.offsetHeight])]);
    let previous,stable=0;
    for(let i=0;i<60;i++) {
      await frame();
      const current=signature();
      stable=current===previous?stable+1:0;
      if(stable===3) return;
      previous=current;
    }
    throw Error('Navigation did not settle');
  });
}

export async function measure(page) {
  await stableLayout(page);
  const result=await page.evaluate(()=>{
    const nav=document.querySelector('#workspace nav');
    const rect=el=>el.getBoundingClientRect();
    const bar=rect(nav);
    const controls=[...nav.querySelectorAll('button,#brand,#single,#projectTitle,#dirty')]
      .filter(el=>!el.closest('.popup') && el.getClientRects().length && rect(el).width);
    const errors=[];
    if(nav.scrollWidth>nav.clientWidth || nav.scrollHeight>nav.clientHeight) errors.push('scroll');
    for(const el of controls) {
      const b=rect(el);
      if(b.left<0 || b.right>innerWidth || b.top<bar.top || b.bottom>bar.bottom ||
         Math.abs(b.top+b.height/2-bar.height/2)>1) errors.push('row '+el.id);
      if(el.id!=='projectTitle' && (el.scrollWidth>el.clientWidth+1 || el.scrollHeight>el.clientHeight+1))
        errors.push('clipped '+el.id);
      for(const other of controls) {
        const r=rect(other);
        if(other!==el && b.left<r.right && b.right>r.left) errors.push(el.id+' overlaps '+other.id);
      }
    }
    for(const svg of nav.querySelectorAll('svg')) {
      const {width,height}=getComputedStyle(svg);
      if(![width,height].every(v=>parseFloat(v)>=16 && parseFloat(v)<=18)) errors.push('icon');
    }
    const frame=document.querySelector('#editors iframe:not([hidden])');
    if(frame) {
      const box=rect(frame), strip=document.getElementById('patterns');
      if(box.top!==bar.bottom || box.bottom!==(strip&&!strip.hidden?rect(strip).top:innerHeight) || box.width!==innerWidth) errors.push('canvas');
    }
    return {width:innerWidth,height:bar.height,errors,ids:controls.map(el=>el.id)};
  });
  assert.deepEqual(result.errors,[],JSON.stringify(result));
  assert.ok(result.height<=44);
  for(const id of ['workspaceMenu','fileMenu','panic','expand']) assert.ok(result.ids.includes(id),id);
  if(await page.isVisible('#editors')) {
    const expected=[result.width<720?'editorMenu':'cube',result.width<980?'more':'preview'];
    for(const id of expected)
      assert.ok(result.ids.includes(id),'missing '+id);
  }
  return result.height;
}

async function overlays(page) {
  const frame=page.locator('#editors iframe:not([hidden])');
  const before=await frame.boundingBox();
  for(const id of ['workspaceMenu','editorMenu','fileMenu','more']) {
    const trigger=page.locator('#'+id);
    if(!await trigger.isVisible()) continue;
    await trigger.click();
    const panel=page.locator('#'+await trigger.getAttribute('aria-controls'));
    await panel.waitFor();
    assert.ok(await panel.evaluate(el=>{
      const b=el.getBoundingClientRect();
      return b.top>=0 && b.left>=0 && b.bottom<=innerHeight && b.right<=innerWidth &&
        el.scrollWidth<=el.clientWidth && [...el.querySelectorAll('svg')].every(svg=>{
          const r=svg.getBoundingClientRect();
          return !r.width || (r.width>=16 && r.width<=18 && r.height===r.width);
        });
    }),id);
    assert.deepEqual(await frame.boundingBox(),before);
    await page.keyboard.press('Escape');
    await panel.waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>document.activeElement.id),id);
  }
}

export async function layouts(page,phase) {
  await ready(page);
  await page.click('#fileMenu');
  await page.fill('#projectName','W'.repeat(80));
  await page.keyboard.press('Escape');
  for(const width of widths) {
    await page.setViewportSize({width,height:width===1280?540:850});
    const height=await measure(page);
    assert.equal(height,40);
    await overlays(page);
    for(const id of ['fifths','cube']) {
      if(width<720) await page.click('#editorMenu');
      await page.click('#'+id);
      await page.waitForSelector('#workspace:not(.busy) #'+id+'[aria-pressed=true]',{state:'attached'});
      await ready(page);
      assert.equal(await measure(page),height);
    }
    await page.click('#expand');
    assert.ok(!await page.isVisible('#workspaceMenu') && await page.isVisible('#panic'));
    await page.click('#expand');
    assert.equal(await measure(page),height);
    console.log(phase,width,height);
  }
  await page.setViewportSize({width:1500,height:950});
}

// Use a real Chromium HTTP cache. Playwright request interception disables it.
// Seed the old unversioned stylesheet at the same origin as the upgraded site.
export async function warmCache(browser) {
  let staleHits=0, upgraded=false;
  const server=createServer(async(req,res)=>{
    if(req.url==='/shell/workspace.css') {
      staleHits++;
      res.writeHead(200,{'Content-Type':'text/css','Cache-Control':'public, max-age=86400'});
      return res.end('#workspace {height:46vh;overflow:auto} #workspace svg {width:100px}');
    }
    if(!upgraded) {
      res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});
      return res.end('<link rel="stylesheet" href="./shell/workspace.css"><div id="workspace"></div>');
    }
    try {
      const response=await fetch(base+req.url);
      res.writeHead(response.status,{'Content-Type':response.headers.get('content-type') || 'text/plain',
        'Cache-Control':response.headers.get('cache-control') || ''});
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch {res.writeHead(502);res.end()}
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const page=await browser.newPage();
  try {
    const url='http://127.0.0.1:'+server.address().port+'/?workspace&independent';
    await page.goto(url);
    assert.ok((await page.locator('#workspace').boundingBox()).height>200);
    await page.goto(url+'&seed');
    assert.equal(staleHits,1,'old CSS should have been served from cache');
    upgraded=true;
    await page.goto(url);
    await ready(page);
    assert.equal(await measure(page),40);
    await page.reload();
    await layouts(page,'warm reload');
    assert.equal(staleHits,1);
  } finally {
    await page.close();
    server.close();
  }
}

// navigation visits all three editors: every stop shows the same shared chord list.
export async function threeEditors(browser) {
  const page=await browser.newPage({viewport:{width:1500,height:950}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(25000);
  try {
    await page.goto(base+'/?workspace');
    await ready(page);
    const cube=page.frameLocator('iframe[title="Cube Dance Composer Studio"]');
    for(let i=0;i<3;i++) await cube.locator('#btnAddCurrent').click();
    const list=()=>page.frameLocator('#editors iframe:not([hidden])').locator('body').evaluate(()=>{
      const mse=window.__CUBEDANCE_STUDIO__?.buildMusicStudioExchange('performance') ??
        window.CircleOfFifthsFileExchange?.buildMusicStudioExchange({profile:'editable_progression'}) ??
        window.TonnetzFileExchange.buildMusicStudioExchange();
      // Each editor spells inversions its own way (E, E/B); the timing and pitches are shared exactly.
      return mse.chords.map(c=>[c.startTick,c.durationTicks,c.resolvedMidiNotes]);
    });
    const expected=await list();
    assert.ok(expected.length>=3);
    for(const id of ['cube','fifths','tonnetz','fifths']) {
      await page.click('#'+id);
      await page.waitForSelector('#workspace:not(.busy) #'+id+'[aria-pressed=true]',{state:'attached'});
      await ready(page);
      assert.deepEqual(await list(),expected,id);
    }
    assert.deepEqual(errors,[]);
    console.log('navigation visits all three editors');
  } finally {await page.close()}
}

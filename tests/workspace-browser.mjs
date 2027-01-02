// Optional real-browser gate. Run after starting the workspace server.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {layouts,warmCache,measure,threeEditors} from './navigation-browser.mjs';
// The open drawer stops above each editor's transport row, so its play button stays clickable.
async function transportsClear(browser) {
  const page=await browser.newPage({viewport:{width:1280,height:850}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(25000);
  const play={cube:'#btnPlaySec',tonnetz:'#playProgBtn',fifths:'#playProgBtn'}, seen=[];
  try {
    await page.goto('http://127.0.0.1:8732/?workspace');
    await page.waitForSelector('#workspace:not(.busy) + #editors iframe:not([hidden])');
    for(const id of ['cube','tonnetz','fifths']) {
      await page.setViewportSize({width:1280,height:850});
      await page.click('#'+id);
      await page.waitForSelector('#workspace:not(.busy) #'+id+'[aria-pressed=true]',{state:'attached'});
      await page.waitForSelector('#workspace:not(.busy) + #editors iframe:not([hidden])');
      await page.locator('#patterns .pbody').waitFor();
      for(const width of [1280,390]) {
        await page.setViewportSize({width,height:850});
        let result;
        for(let i=0;i<40;i++) {
          await page.waitForTimeout(100);
          result=await page.evaluate(selector=>{
            const frame=document.querySelector('#editors iframe:not([hidden])'), f=frame.getBoundingClientRect();
            const button=frame.contentDocument.querySelector(selector);
            // A user scrolls a panel until the row shows; Tonnetz keeps it below its piano dock.
            button.parentElement.scrollIntoView({block:'nearest'});
            const b=button.getBoundingClientRect();
            const row=button.parentElement.getBoundingClientRect();
            const drawer=document.querySelector('#patterns .pbody').getBoundingClientRect();
            const x=b.left+b.width/2, y=b.top+b.height/2;
            const outer=document.elementFromPoint(f.left+x,f.top+y);
            const inner=frame.contentDocument.elementFromPoint(x,y);
            // A row in the upper half sits above the drawer; one in the lower half has the drawer stop above it.
            const clear=drawer.bottom<=f.top+row.top+0.5 || drawer.top>=f.top+row.bottom-0.5;
            return {drawerTop:drawer.top,drawerBottom:drawer.bottom,drawerHeight:drawer.height,rowTop:f.top+row.top,rowBottom:f.top+row.bottom,
              clear,outer:outer===frame,inner:!!inner && (inner===button || button.contains(inner))};
          },play[id]);
          if(result.clear && result.outer && result.inner) break;
        }
        const where=id+' at '+width+' '+JSON.stringify(result);
        assert.ok(result.clear,'drawer leaves the transport row clear: '+where);
        assert.ok(result.drawerHeight>0,'drawer stays open: '+where);
        assert.ok(result.outer && result.inner,'play button is hit: '+where);
        seen.push(id+'@'+width+(result.drawerBottom<=result.rowTop+0.5?' drawer above':' row above'));
      }
    }
    assert.deepEqual(errors,[]);
    console.log('open drawer leaves every transport row clickable: '+seen.join(', '));
  } finally {await page.close()}
}
// Content, pattern drawer, dock and bar stack from the top with no gap, whichever panels are open.
async function bottomStack(browser) {
  const page=await browser.newPage({viewport:{width:1280,height:850}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(25000);
  const docks={cube:{dock:'#bottomDock',own:'#btnToggleDock',canvas:'#graphCanvas'},tonnetz:{dock:'footer.piano-dock',own:'#dockCollapseBtn',canvas:'#tonnetzCanvas'}}, seen=[];
  const measure=sel=>page.evaluate(({dock,own,canvas})=>{
    const frame=document.querySelector('#editors iframe:not([hidden])'), f=frame.getBoundingClientRect(), doc=frame.contentDocument;
    const root=document.querySelector('#patterns'), body=root.querySelector('.pbody');
    const bar=root.getBoundingClientRect().top, drawer=body.hidden ? null : body.getBoundingClientRect();
    const d=dock && doc.querySelector(dock).getBoundingClientRect();
    const content=dock && doc.querySelector('.workspace').getBoundingClientRect();
    const button=root.querySelector('.pdock');
    // The drawing's pixels keep its box's proportions, so nothing is stretched or squeezed.
    const c=canvas && doc.querySelector(canvas), cb=c?.getBoundingClientRect();
    // Below Cube's own minimum drawing size (300 by 240) its pixels cannot follow the box.
    const drawn=c ? {pixels:c.width/c.height,box:cb.width/cb.height,tall:cb.width>=300 && cb.height>=240} : null;
    return {bar,drawn,frameBottom:f.bottom,drawerTop:drawer?.top,drawerBottom:drawer?.bottom,
      dockTop:d && f.top+d.top,dockBottom:d && f.top+d.bottom,contentBottom:content && f.top+content.bottom,
      collapsed:dock && doc.querySelector(dock).classList.contains('collapsed'),
      button:!!button && !button.hidden && button.offsetParent!==null,expanded:button?.getAttribute('aria-expanded'),
      own:own ? doc.querySelector(own).offsetParent!==null : false};
  },sel);
  try {
    await page.goto('http://127.0.0.1:8732/?workspace');
    await page.waitForSelector('#workspace:not(.busy) + #editors iframe:not([hidden])');
    for(const id of ['cube','tonnetz','fifths']) {
      await page.setViewportSize({width:1280,height:850});
      await page.click('#'+id);
      await page.waitForSelector('#workspace:not(.busy) #'+id+'[aria-pressed=true]',{state:'attached'});
      await page.waitForSelector('#workspace:not(.busy) + #editors iframe:not([hidden])');
      await page.locator('#patterns .pbody').waitFor();
      const sel=docks[id]||{};
      for(const width of [1280,390]) {
        await page.setViewportSize({width,height:850});
        for(const [drawerOpen,dockOpen] of sel.dock ? [[true,true],[true,false],[false,true],[false,false],[true,true]] : [[true,null],[false,null],[true,null]]) {
          if((await page.locator('.ptoggle').getAttribute('aria-expanded')==='true')!==drawerOpen) await page.click('.ptoggle');
          if(dockOpen!==null && (await page.locator('.pdock').getAttribute('aria-expanded')==='true')!==dockOpen) await page.click('.pdock');
          let m, ok;
          const near=(a,b)=>Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b)<=1;
          for(let i=0;i<40;i++) {
            await page.waitForTimeout(100);
            m=await measure(sel);
            ok=near(m.frameBottom,m.bar) && !m.own && (drawerOpen ? Number.isFinite(m.drawerTop) : m.drawerTop===undefined);
            if(sel.dock) ok&&=m.button && m.expanded===String(dockOpen) && m.collapsed===!dockOpen && near(m.dockBottom,m.bar) &&
              (drawerOpen ? near(m.drawerBottom,m.dockTop) && near(m.contentBottom,m.drawerTop) : near(m.contentBottom,m.dockTop)) &&
              (!m.drawn.tall || Math.abs(m.drawn.pixels/m.drawn.box-1)<0.02);
            else ok&&=!m.button && (!drawerOpen || near(m.drawerBottom,m.bar));
            if(ok) break;
          }
          assert.ok(ok,'bottom stack for '+id+' at '+width+' drawer '+drawerOpen+' dock '+dockOpen+': '+JSON.stringify(m));
        }
        seen.push(id+'@'+width);
      }
    }
    assert.deepEqual(errors,[]);
    console.log('drawer and dock stack with no gap: '+seen.join(', '));
  } finally {await page.close()}
}
// An editor's dialog, such as Tonnetz Analyze, opens above the shared drawer and the drawer returns when it closes.
async function dialogsOverDrawer(browser) {
  const page=await browser.newPage({viewport:{width:1280,height:850}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(25000);
  // What the shell shows at the middle of the drawer: the editor frame or the drawer itself.
  const onTop=()=>page.evaluate(()=>{
    const r=document.querySelector('#patterns .pbody').getBoundingClientRect();
    return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.tagName==='IFRAME' ? 'editor' : 'drawer';
  });
  const settle=async want=>{let v; for(let i=0;i<30;i++){v=await onTop(); if(v===want) break; await page.waitForTimeout(100)} return v};
  try {
    await page.goto('http://127.0.0.1:8732/?workspace');
    await page.waitForSelector('#workspace:not(.busy) + #editors iframe:not([hidden])');
    await page.click('#tonnetz');
    await page.waitForSelector('#workspace:not(.busy) #tonnetz[aria-pressed=true]',{state:'attached'});
    await page.locator('#patterns .pbody').waitFor();
    if(await page.locator('.ptoggle').getAttribute('aria-expanded')!=='true') await page.click('.ptoggle');
    assert.equal(await settle('drawer'),'drawer','the drawer sits over the editor normally');
    const frame=page.frameLocator('#editors iframe:not([hidden])');
    await frame.locator('#analyzerBtn').click();
    await frame.locator('#analyzerModal.open').waitFor();
    assert.equal(await settle('editor'),'editor','Analyze opens above the drawer');
    await frame.locator('#closeAnalyzerModalBtn').click();
    assert.equal(await settle('drawer'),'drawer','the drawer returns when Analyze closes');
    assert.deepEqual(errors,[]);
    console.log('editor dialogs open above the drawer');
  } finally {await page.close()}
}
// The piece's meter follows every switch, a reload and a file open; the exchange's own meter wins.
async function meterTravels(browser) {
  const {writeFileSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const page=await browser.newPage({viewport:{width:1280,height:850}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(25000);
  const chip=m=>page.locator('#patterns .chip[title="Time signature '+m+'"]');
  const go=async id=>{
    await page.click('#'+id);
    await page.waitForSelector('#workspace:not(.busy) #'+id+'[aria-pressed=true]',{state:'attached'});
    await page.locator('#patterns .pbody').waitFor();
  };
  // The meter in the digest of what the editor rendered from the head it loaded.
  const loaded=id=>page.evaluate(id=>{const d=Harmonia.sync.head()?.loaded?.[id]; return d?(JSON.parse(d)[4]||[4,4]):null},id);
  const store=()=>page.evaluate(()=>Harmonia.patternStore.meter);
  try {
    await page.addInitScript(()=>{try{if(!sessionStorage.getItem('meterTravels')){sessionStorage.clear();sessionStorage.setItem('meterTravels','1')}}catch{}});
    await page.goto('http://127.0.0.1:8732/?workspace');
    await page.locator('#patterns .pstep').first().waitFor();
    await go('cube');
    await chip('3/4').click();
    await page.waitForTimeout(500);
    for(const id of ['tonnetz','fifths']) {
      await go(id);
      assert.deepEqual(await loaded(id),[3,4],id+' renders the piece in 3/4');
      assert.equal(await chip('3/4').getAttribute('aria-pressed'),'true',id+' drawer shows 3/4');
    }
    await page.reload();
    await page.locator('#patterns .pbody').waitFor();
    await page.waitForTimeout(1000);
    assert.deepEqual(await store(),[3,4],'3/4 survives a reload');
    assert.equal(await chip('3/4').getAttribute('aria-pressed'),'true','the drawer shows 3/4 after a reload');
    await go('fifths');
    // Files whose exchange meter disagrees with their pattern data: the exchange's meter wins.
    const open=async(meter,name)=>{
      const mse=await page.evaluate(m=>{
        const mse=structuredClone(Harmonia.sync.head().mse);
        mse.timeSignatureMap=[{tick:0,numerator:m[0],denominator:m[1]}];
        if(mse.metadata) delete mse.metadata.timeSignature;
        return mse;
      },meter);
      const path=tmpdir()+'/'+name+'.harmony.json';
      writeFileSync(path,JSON.stringify({format:'harmonia-harmony/1',head:{mse},history:[]}));
      await page.click('#fileMenu');
      await page.evaluate(()=>{document.getElementById('harmonyFiles').open=true});
      await page.setInputFiles('#harmonyFile',path);
      await page.waitForTimeout(2500);
      await page.waitForSelector('#workspace:not(.busy)',{state:'attached'});
    };
    await open([4,4],'meter-four');
    assert.deepEqual(await store(),[4,4],'a 4/4 file sets the piece to 4/4');
    assert.equal(await chip('4/4').getAttribute('aria-pressed'),'true','the drawer shows 4/4 after the file opens');
    assert.deepEqual(await loaded('fifths'),[4,4],'Circle of Fifths renders the 4/4 file in 4/4');
    await open([3,4],'meter-three');
    assert.deepEqual(await store(),[3,4],'a 3/4 file sets the piece back to 3/4');
    assert.deepEqual(await loaded('fifths'),[3,4],'Circle of Fifths renders the 3/4 file in 3/4');
    assert.deepEqual(errors,[]);
    console.log('the meter follows switches, a reload and file opens');
  } finally {await page.close()}
}
// Circle of Fifths carries its own Reverb slider among its transport controls.
async function reverbSlider(browser) {
  const page=await browser.newPage({viewport:{width:1280,height:850}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(25000);
  try {
    await page.goto('http://127.0.0.1:8732/?workspace');
    await page.waitForSelector('#workspace:not(.busy) + #editors iframe:not([hidden])');
    await page.click('#fifths');
    await page.waitForSelector('#workspace:not(.busy) #fifths[aria-pressed=true]',{state:'attached'});
    const frame=page.frameLocator('iframe[title="Circle of Fifths Studio"]:not([hidden])');
    const slider=frame.locator('#reverbSlider');
    await slider.waitFor({state:'visible'});
    assert.equal(await slider.inputValue(),'16');
    await slider.evaluate(e=>{e.value='40';e.dispatchEvent(new Event('input',{bubbles:true}))});
    assert.equal(await frame.locator('#reverbVal').textContent(),'40%');
    await page.waitForTimeout(300);
    assert.deepEqual(errors,[]);
    console.log('Circle of Fifths Reverb slider is visible and moves without errors');
  } finally {await page.close()}
}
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
    // Tone's clock worker is a blob: URL with this origin; only served files carry cache headers.
    if(url.protocol==='http:' && url.origin==='http://127.0.0.1:8732') assets.push({url,cache:response.headers()['cache-control']});
  });
  await page.goto('http://127.0.0.1:8732/?workspace&independent');
  await layouts(page,'initial');
  const resources=assets.filter(a=>a.url.pathname!=='/');
  assert.ok(resources.some(a=>a.url.pathname.endsWith('cube.html')));
  assert.ok(assets.every(a=>a.cache?.includes('no-store')));
  assert.ok(resources.every(a=>a.url.searchParams.has('v')));
  assert.equal(new Set(resources.map(a=>a.url.search)).size,1);
  const cube=page.frameLocator('iframe[title="Cube Dance Composer Studio"]');
  const original=()=>cube.locator('body').evaluate(()=>window.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance').noteEvents);
  const before=JSON.stringify(await original());
  await cube.locator('#btnAddCurrent').click();
  // The shell pushes the new chord's pattern a few messages after the click; read once the notes settle.
  let notes=await original();
  for(let settled=0;settled<3;) {
    await page.waitForTimeout(250);
    const next=await original();
    settled=JSON.stringify(next)===JSON.stringify(notes) && JSON.stringify(next)!==before ? settled+1 : 0;
    notes=next;
  }
  await page.focus('#workspaceMenu');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  // Compose opens on Tablature, the editor it can run, and lists Notation beside it.
  await page.waitForSelector('#tab[aria-pressed=true]');
  assert.ok(await page.isVisible('#notation'));
  await page.click('#notation');
  await page.waitForSelector('#notation[aria-pressed=true]');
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
  await page.waitForSelector('#notation[aria-pressed=true]',{state:'attached'});
  await group('Harmony');
  await page.waitForSelector('#cube[aria-pressed=true]');
  // The layout pass opened Circle of Fifths once and Compose opened Tablature; no other editor opens.
  assert.equal(await page.locator('iframe:not([title="Circle of Fifths Studio"]):not([title="Tablature Studio"])').count(),1);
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
  // The open drawer stops above Cube's transport row, so Play Song takes a real click.
  await cube.locator('#btnPlaySong').click();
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
  await transportsClear(browser);
  await bottomStack(browser);
  await dialogsOverDrawer(browser);
  await reverbSlider(browser);
  await meterTravels(browser);
} finally {await browser.close()}

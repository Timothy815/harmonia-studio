// Optional UI probes. Use a locally installed jsdom or Playwright.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {genuineExport} from './fixtures.mjs';
const require=createRequire(import.meta.url);
const doc=genuineExport();
const errors=[];
const mode=process.argv[2];
const engine=require(process.argv[3] || mode);

if (mode==='jsdom') {
  const dom=new engine.JSDOM(readFileSync('site/index.html','utf8'),{
    url:'http://127.0.0.1:8731/harmonia-studio/',runScripts:'outside-only'
  });
  const w=dom.window, $=id=>w.document.getElementById(id);
  Object.assign(w,{TextEncoder,TextDecoder});
  w.addEventListener('error',e=>errors.push(e.message));
  w.localStorage.setItem('tonnetz_composer_songs_v1','sentinel');
  const snapshot=()=>JSON.stringify([w.localStorage,w.sessionStorage]);
  const before=snapshot();
  for (const script of w.document.scripts) w.eval(readFileSync('site/'+script.getAttribute('src').split('?')[0],'utf8'));
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  $('reference').click();
  await settle();
  assert.equal($('rows').children.length,12);
  $('views').children[1].click();
  assert.equal($('rows').children.length,36);
  assert.match($('warnings').textContent,/inferred/);
  for(const input of [doc,doc,{...doc,schemaVersion:'2.0.0'}]) {
    const file=new Blob([JSON.stringify(input)]);
    file.name='test.mse.json';
    Object.defineProperty($('file'),'files',{value:[file],configurable:true});
    $('file').dispatchEvent(new w.Event('change'));
    await settle();
    if(input===doc) assert.match($('right').textContent,/Two graph vertices/);
    else assert.match($('message').textContent,/Unsupported/);
  }
  $('reference').click();
  await settle();
  $('cancel').click();
  assert.ok($('results').hidden && !$('rows').children.length);
  assert.equal(snapshot(),before);
  w.close();
} else if (mode==='playwright') {
  const browser=await engine.chromium.launch({executablePath:process.argv[4]});
  try {
    const page=await browser.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',entry=>{if(entry.type()==='error') errors.push(entry.text())});
    await page.addInitScript(()=>{
      localStorage.setItem('cube_dance_studio_v1_2','sentinel');
      sessionStorage.setItem('preview-test','sentinel');
    });
    await page.goto('http://127.0.0.1:8731/');
    await page.click('#reference');
    await page.waitForSelector('#rows tr:nth-child(12)');
    await page.getByRole('button',{name:'Notes',exact:true}).click();
    assert.equal(await page.locator('#rows tr').count(),36);
    assert.match(await page.innerText('#warnings'),/inferred/);
    for (const data of [doc,doc,{...doc,schemaVersion:'2.0.0'}]) {
      const chooser=page.waitForEvent('filechooser');
      await page.click('#import');
      await (await chooser).setFiles({name:'test.mse.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
      if (data===doc) await page.locator('#right').getByText('Two graph vertices').waitFor();
      else await page.locator('#message').getByText(/Unsupported/).waitFor();
    }
    await page.click('#reference');
    await page.click('#cancel');
    assert.ok(await page.isHidden('#results'));
    assert.deepEqual(await page.evaluate(async()=>[{...localStorage},{...sessionStorage},await indexedDB.databases()]),
      [{cube_dance_studio_v1_2:'sentinel'},{'preview-test':'sentinel'},[]]);
  } finally { await browser.close() }
} else throw Error('Use jsdom or playwright');
assert.deepEqual(errors,[]);
console.log(mode+' UI checks passed');

import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {host,JSDOM} from './host.mjs';

test('workspace routes actual editor messages and retains two independent transfers',async()=>{
  const url='http://127.0.0.1:8732/harmonia-studio/?workspace';
  const dom=new JSDOM(readFileSync('site/index.html','utf8'),{url,runScripts:'outside-only'});
  const w=dom.window, origin=w.location.origin;
  const byId=id=>w.document.getElementById(id);
  const errors=[], frames=[];
  Object.assign(w,{isSecureContext:true,TextEncoder,TextDecoder,File});
  w.addEventListener('error',e=>errors.push(e.error));
  const editors=byId('editors');
  const append=editors.append.bind(editors);
  // jsdom has no HTTP listener or cross-window source attribution here.
  // Simulate browser transport only. Both application scripts run in full.
  editors.append=frame=>{
    append(frame);
    const peer=frame.contentWindow;
    peer.focus=()=>{};
    const parent={postMessage(data,targetOrigin){
      assert.equal(targetOrigin,origin);
      setImmediate(()=>w.dispatchEvent(new w.MessageEvent('message',{origin,source:peer,data:structuredClone(data)})));
    }};
    const editor=host(frame.src.includes('cube.html')?'cube':'tonnetz',{url:frame.src,parent});
    frames.push(editor);
    peer.postMessage=async(data,targetOrigin)=>{
      assert.equal(targetOrigin,origin);
      const {w:child}=await editor;
      child.dispatchEvent(new child.MessageEvent('message',{origin,source:parent,data:structuredClone(data)}));
    };
  };
  async function settle() {
    for(let i=0;i<100;i++) {
      await new Promise(resolve=>setImmediate(resolve));
      if(!byId('workspace').classList.contains('busy')) return;
    }
    assert.fail(byId('transferStatus').textContent);
  }
  async function click(id) {
    byId(id).click();
    await settle();
  }
  try {
    for(const script of w.document.scripts) w.eval(readFileSync('site/'+script.getAttribute('src'),'utf8'));
    await settle();
    const cube=await frames[0];
    cube.click('#btnAddCurrent');
    const source=()=>JSON.stringify(cube.w.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance').noteEvents);
    const before=source();
    await click('send');
    assert.ok(byId('accept').disabled);
    await click('reject');
    assert.equal(frames.length,1);
    for(let i=0;i<2;i++) {
      await click('send');
      await click('ack');
      assert.ok(!byId('accept').disabled,byId('transferStatus').textContent);
      await click('accept');
      assert.match(byId('transferStatus').textContent,/Committed and verified/);
      const dest=await frames[i+1];
      dest.click('[data-td-shift="12"]');
      dest.click('#playSongBtn');
      await click('panic');
      await click('back');
      assert.equal(source(),before);
    }
    assert.equal(byId('documents').options.length,2);
    byId('documents').selectedIndex=0;
    byId('documents').dispatchEvent(new w.Event('change'));
    await settle();
    assert.equal(editors.querySelectorAll('iframe:not([hidden])').length,1);
    assert.ok(!editors.children[1].hidden);
    const first=await frames[1];
    assert.equal(first.w.TonnetzFileExchange.buildMusicStudioExchange().noteEvents[0].midi,72);
    assert.deepEqual(errors,[]);
  } finally {
    for(const editor of frames) (await editor).close();
    w.close();
  }
});

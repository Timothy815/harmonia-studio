import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {host,JSDOM} from './host.mjs';

const headKey='harmonia.harmony.head';
async function workspace(query,exercise,storage) {
  const url='http://127.0.0.1:8732/harmonia-studio/?workspace'+query;
  const dom=new JSDOM(readFileSync('site/index.html','utf8'),{url,runScripts:'outside-only'});
  const w=dom.window, origin=w.location.origin;
  const byId=id=>w.document.getElementById(id);
  const errors=[], frames=[], circles=[], tabs=[], playback=[], sent=[];
  const hostedFrames=new WeakMap();
  if(storage) w.sessionStorage.setItem(headKey,storage);
  Object.assign(w,{isSecureContext:true,TextEncoder,TextDecoder,File,structuredClone});
  w.addEventListener('error',e=>errors.push(e.error));
  const editors=byId('editors');
  const append=editors.append.bind(editors);
  // jsdom has no HTTP listener or cross-window source attribution here.
  // Simulate browser transport only. Both application scripts run in full.
  editors.append=frame=>{
    const key=new URL(w.document.querySelector('link[rel=stylesheet]').href).searchParams.get('v');
    assert.ok(key);
    assert.equal(new URL(frame.src).searchParams.get('v'),key);
    append(frame);
    const peer=frame.contentWindow;
    peer.focus=()=>{};
    const parent={Harmonia:w.Harmonia,postMessage(data,targetOrigin){
      assert.equal(targetOrigin,origin);
      if(data.type==='result'&&Array.isArray(data.value?.events)&&typeof data.value.timers==='number')
        playback.push(structuredClone(data.value));
      setImmediate(()=>w.dispatchEvent(new w.MessageEvent('message',{origin,source:peer,data:structuredClone(data)})));
    }};
    const app=['cube','fifths','tab'].find(a=>frame.src.includes(a+'.html')) || 'tonnetz';
    const editor=host(app,{url:frame.src,parent});
    hostedFrames.set(frame,editor);
    // Circle of Fifths and Tablature frames stay out of the Cube Dance and Tonnetz count.
    (app==='fifths'?circles:app==='tab'?tabs:frames).push(editor);
    peer.postMessage=async(data,targetOrigin)=>{
      assert.equal(targetOrigin,origin);
      if(data.type==='request') sent.push(structuredClone(data));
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
    for(const script of w.document.scripts) w.eval(readFileSync('site/'+script.getAttribute('src').split('?')[0],'utf8'));
    await settle();
    await exercise({w,frames,circles,tabs,byId,click,settle,editors,errors,playback,sent,
      visible:()=>hostedFrames.get(editors.querySelector('iframe:not([hidden])'))});
  } finally {
    for(const editor of [...frames,...circles,...tabs]) (await editor).close();
    w.close();
  }
}
test('workspace routes actual editor messages and retains two independent transfers',()=>workspace('&independent',
  async({w,frames,byId,click,settle,editors,errors})=>{
    const cube=await frames[0];
    cube.click('#btnAddCurrent');
    // Hosted patterns shape velocity, so the unchanged-document check compares which pitches each chord plays.
    const source=()=>JSON.stringify(cube.w.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance').noteEvents.map(n=>[n.chordId,n.midi]));
    const before=source();
    const project=w.Harmonia.project;
    assert.equal(project.view.editor,'cube');
    const sourceId=project.view.documentId;
    async function key(code,target=w.document,modifiers=true) {
      target.dispatchEvent(new w.KeyboardEvent('keydown',{bubbles:true,cancelable:true,
        code,key:code,ctrlKey:modifiers,shiftKey:modifiers}));
      await settle();
    }
    await key('Digit6');
    assert.ok(!byId('groups').hidden);
    assert.equal(w.document.activeElement.id,'group-Harmony');
    await key('ArrowDown',w.document.activeElement,false);
    assert.equal(w.document.activeElement.id,'group-Rhythm');
    await key('Escape',w.document.activeElement,false);
    assert.equal(w.document.activeElement.id,'workspaceMenu');
    // Compose opens on Tablature, the editor it can run, and the shortcuts cycle its two tools.
    await key('Digit1');
    assert.equal(project.view.editor,'tab');
    await key('Digit8');
    assert.equal(project.view.editor,'notation');
    await key('Digit7');
    assert.equal(project.view.editor,'tab');
    await key('Digit2');
    await key('Digit9');
    assert.ok(w.document.body.classList.contains('expanded'));
    await key('Digit9');
    assert.ok(!w.document.body.classList.contains('expanded'));
    await key('Digit0');
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(byId('transferStatus').textContent,'All editors stopped');
    await click('fileMenu');
    await key('Digit1',byId('projectName'));
    assert.equal(project.view.editor,'cube');
    await click('fileMenu');
    w.innerWidth=390;
    w.dispatchEvent(new w.Event('resize'));
    assert.ok(byId('tools').hidden && !byId('editorMenu').hidden);
    await click('editorMenu');
    assert.ok(!byId('tools').hidden);
    await click('cube');
    assert.ok(byId('tools').hidden);
    await click('more');
    assert.ok(!byId('actions').hidden);
    w.innerWidth=1440;
    w.dispatchEvent(new w.Event('resize'));
    assert.ok(!byId('tools').hidden && byId('editorMenu').hidden && byId('more').hidden);
    cube.click('#btnPlaySong');
    await click('group-Compose');
    assert.equal(project.view.editor,'tab');
    assert.ok(byId('cube').hidden && !byId('notation').hidden && !byId('tab').hidden);
    await click('notation');
    for(const group of ['Rhythm','Explore','Sound','Compose']) {
      await click('group-'+group);
      assert.equal(project.view.group,group);
      assert.equal(byId('planned').hidden,false);
      assert.ok(editors.hidden);
    }
    assert.equal(project.view.editor,'notation');
    assert.ok(project.read(sourceId).dirty);
    const unload=new w.Event('beforeunload',{cancelable:true});
    w.dispatchEvent(unload);
    assert.ok(unload.defaultPrevented);
    await click('fileMenu');
    byId('projectName').focus();
    w.document.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape'}));
    assert.ok(byId('info').hidden);
    assert.equal(w.document.activeElement,byId('fileMenu'));
    await click('group-Harmony');
    assert.equal(project.view.documentId,sourceId);
    assert.equal(source(),before);
    assert.equal(frames.length,1);
    await click('fifths');
    await click('preview');
    assert.ok(!w.document.querySelector('main').hidden && byId('planned').hidden);
    await click('cube');
    await click('send');
    await click('group-Sound');
    assert.ok(byId('approval').hidden);
    await click('group-Harmony');
    assert.ok(!byId('approval').hidden);
    assert.ok(byId('accept').disabled);
    await click('reject');
    assert.equal(frames.length,1);
    for(let i=0;i<2;i++) {
      await click('send');
      await click('ack');
      assert.ok(!byId('accept').disabled,byId('transferStatus').textContent);
      await click('accept');
      assert.match(byId('transferStatus').textContent,/Committed and verified/);
      const record=project.read(project.view.documentId);
      assert.equal(record.origin.relationship,'independent');
      assert.equal(record.origin.documentId,sourceId);
      assert.equal(project.documents().filter(d=>!['fifths','tab'].includes(d.app)).length,i+2);
      const dest=await frames[i+1];
      dest.click('[data-td-shift="12"]');
      dest.click('#playSongBtn');
      await click('group-Rhythm');
      assert.equal(dest.w.__TONNETZ_PLAYBACK_DEBUG__.pendingTimerCount,0);
      await click('group-Harmony');
      assert.equal(project.view.documentId,record.id);
      assert.equal(frames.length,i+2);
      await click('panic');
      await click('back');
      assert.equal(source(),before);
    }
    assert.equal(byId('documents').options.length,2);
    byId('documents').selectedIndex=0;
    byId('documents').dispatchEvent(new w.Event('change'));
    await settle();
    assert.equal(editors.querySelectorAll('iframe:not([hidden])').length,1);
    assert.ok(!editors.querySelectorAll('iframe[src*="tonnetz.html"]')[0].hidden);
    const first=await frames[1];
    assert.equal(first.w.TonnetzFileExchange.buildMusicStudioExchange().noteEvents[0].midi,72);
    assert.deepEqual(errors,[]);
}));

// Native harmony sync between Cube Dance and the linked Tonnetz (docs/NATIVE_SYNC.md).
const exported=editor=>editor.w.__CUBEDANCE_STUDIO__?.buildMusicStudioExchange('performance') ??
  editor.w.CircleOfFifthsFileExchange?.buildMusicStudioExchange({profile:'editable_progression'}) ??
  editor.w.TonnetzFileExchange.buildMusicStudioExchange();
const timeline=editor=>JSON.parse(JSON.stringify(exported(editor).chords.map(c=>[c.symbol,c.startTick])));
const chords=editor=>JSON.parse(JSON.stringify(exported(editor).chords.map(c=>c.resolvedMidiNotes)));
test('a progression built in cube appears in tonnetz',()=>workspace('',async({w,frames,click,errors})=>{
  const cube=await frames[0];
  for(let i=0;i<3;i++) cube.click('#btnAddCurrent');
  await click('tonnetz');
  const tonnetz=await frames[1];
  assert.equal(frames.length,2);
  assert.deepEqual(chords(tonnetz),chords(cube));
  assert.equal(w.Harmonia.sync.head().origin,'cube');
  assert.deepEqual(errors,[]);
}));

test('an edit in tonnetz returns to cube',()=>workspace('',async({w,frames,click,errors})=>{
  const cube=await frames[0];
  cube.click('#btnAddCurrent');
  await click('tonnetz');
  const tonnetz=await frames[1], before=chords(cube)[0];
  tonnetz.click('[data-td-shift="12"]');
  await click('cube');
  assert.deepEqual(chords(cube)[0],before.map(m=>m+12));
  assert.equal(w.Harmonia.sync.head().origin,'tonnetz');
  assert.deepEqual(errors,[]);
}));

test('fifths is synced and follows the head',()=>workspace('',async({w,frames,circles,click,errors})=>{
  const cube=await frames[0];
  for(let i=0;i<3;i++) cube.click('#btnAddCurrent');
  await click('fifths');
  const fifths=await circles[0];
  assert.equal(circles.length,1);
  assert.ok(timeline(cube).length>=3);
  assert.deepEqual(timeline(fifths),timeline(cube));
  assert.deepEqual(chords(fifths),chords(cube));
  assert.equal(w.Harmonia.project.view.editor,'fifths');
  assert.deepEqual(errors,[]);
}));

test('a fifths edit reaches cube and tonnetz',()=>workspace('',async({w,frames,circles,click,errors})=>{
  const cube=await frames[0];
  for(let i=0;i<3;i++) cube.click('#btnAddCurrent');
  await click('fifths');
  const fifths=await circles[0], state=fifths.w.eval('state');
  state.activeSlotIndex=1;
  const root=fifths.w.document.getElementById('rootSelect');
  const rootPc=(state.sections.A[1].rootPc+2)%12;
  root.value=String(rootPc);
  root.dispatchEvent(new fifths.w.Event('change'));
  const old=exported(cube).chords[1].symbol, edited=chords(fifths)[1];
  assert.notEqual(exported(fifths).chords[1].symbol,old);
  await click('cube');
  assert.equal(w.Harmonia.sync.head().origin,'fifths');
  // Editors spell the same chord their own way (Daug, D+); the root and the pitches travel exactly.
  assert.notEqual(exported(cube).chords[1].symbol,old);
  assert.equal(exported(cube).chords[1].rootPitchClass,rootPc);
  assert.deepEqual(chords(cube)[1],edited);
  await click('tonnetz');
  const tonnetz=await frames[1];
  assert.notEqual(exported(tonnetz).chords[1].symbol,old);
  assert.equal(exported(tonnetz).chords[1].rootPitchClass,rootPc);
  assert.deepEqual(chords(tonnetz)[1],edited);
  assert.deepEqual(errors,[]);
}));

test('switching without edits creates no revision',()=>workspace('',async({w,frames,click,errors})=>{
  (await frames[0]).click('#btnAddCurrent');
  await click('tonnetz');
  const revision=w.Harmonia.sync.head().revision;
  for(let i=0;i<100;i++) await click(i%2?'tonnetz':'cube');
  assert.equal(w.Harmonia.sync.head().revision,revision);
  assert.equal(frames.length,2);
  assert.deepEqual(errors,[]);
}));

test('digest is unchanged by a no-op fifths visit',()=>workspace('',async({w,frames,circles,click,errors})=>{
  const cube=await frames[0];
  for(let i=0;i<3;i++) cube.click('#btnAddCurrent');
  await click('fifths');
  const revision=w.Harmonia.sync.head().revision;
  for(const id of ['cube','fifths','cube','fifths']) await click(id);
  assert.equal(w.Harmonia.sync.head().revision,revision);
  assert.equal(circles.length,1);
  assert.deepEqual(errors,[]);
}));

test('switching while playing stops audio and still syncs',()=>workspace('',async({frames,click,errors})=>{
  const cube=await frames[0];
  cube.click('#btnAddCurrent');
  await click('tonnetz');
  const tonnetz=await frames[1];
  tonnetz.click('[data-td-shift="12"]');
  tonnetz.click('#playSongBtn');
  await click('cube');
  assert.equal(tonnetz.w.__TONNETZ_PLAYBACK_DEBUG__.pendingTimerCount,0);
  assert.deepEqual(chords(cube),chords(tonnetz));
  assert.deepEqual(errors,[]);
}));

test('refresh restores head and editors load it',async()=>{
  let saved, expected;
  await workspace('',async({w,frames,click})=>{
    const cube=await frames[0];
    cube.click('#btnAddCurrent');
    await click('tonnetz');
    (await frames[1]).click('[data-td-shift="12"]');
    await click('cube');
    expected=chords(cube);
    saved=w.sessionStorage.getItem(headKey);
  });
  await workspace('',async({w,frames,click,errors})=>{
    assert.equal(w.Harmonia.sync.head().origin,'tonnetz');
    assert.deepEqual(chords(await frames[0]),expected);
    await click('tonnetz');
    assert.deepEqual(chords(await frames[1]),expected);
    assert.deepEqual(errors,[]);
  },saved);
});

test('overlapping switch requests run in order',()=>workspace('',async({w,frames,byId,settle,errors})=>{
  const cube=await frames[0];
  cube.click('#btnAddCurrent');
  for(const id of ['tonnetz','cube','tonnetz']) byId(id).click();
  await settle();
  await settle();
  assert.equal(w.Harmonia.project.view.editor,'tonnetz');
  assert.deepEqual(chords(await frames[1]),chords(cube));
  assert.equal(w.Harmonia.sync.head().revision,1);
  assert.deepEqual(errors,[]);
}));

test('the project file carries Tablature\'s native snapshot once it has been opened',()=>workspace('',async({w,frames,tabs,click,errors})=>{
  const cube=await frames[0];
  for(let i=0;i<2;i++) cube.click('#btnAddCurrent');
  await click('tab');
  assert.equal(tabs.length,1);
  let saved;
  w.Blob=class{constructor(parts){saved=parts.join('')}};
  w.URL.createObjectURL=()=>'blob:x';
  w.URL.revokeObjectURL=()=>{};
  await click('saveHarmony');
  const snapshot=JSON.parse(saved).head.natives.tab?.snapshot;
  assert.equal(snapshot?.v,1,'a versioned Tablature snapshot');
  assert.deepEqual(Object.keys(snapshot).sort(),['cids','handEdits','keptTech','native','owned','v']);
  assert.equal(snapshot.native.tracks.filter(t=>t.id==='harmonia-chords').length,1,'with its one chord track');
  assert.deepEqual(errors,[]);
}));

test('saved harmony file restores patterns, locks and library',async()=>{
  let saved, id, pattern;
  await workspace('',async({w,frames,click,byId,errors})=>{
    const cube=await frames[0];
    cube.click('#btnAddCurrent');
    await click('tonnetz');
    const store=w.Harmonia.patternStore;
    const chords=w.Harmonia.sync.head().mse.chords;
    store.reconcile(chords.map(c=>({id:c.id,startTick:c.startTick})));
    id=chords[0].id;
    store.setPattern(id,w.Harmonia.patterns.preset('h-waltz'));
    store.toggleLock(id);
    pattern=JSON.parse(JSON.stringify(store.entry(id).pattern));
    w.Blob=class{constructor(parts){saved=parts.join('')}};
    w.URL.createObjectURL=()=>'blob:x';
    w.URL.revokeObjectURL=()=>{};
    await click('saveHarmony');
    assert.deepEqual(errors,[]);
  });
  const file=JSON.parse(saved);
  assert.equal(file.head.mse.extensions.harmonia.patterns.chords[0].locked,true);
  await workspace('',async({w,frames,click,byId,errors})=>{
    await frames[0];
    const input=byId('harmonyFile');
    Object.defineProperty(input,'files',{value:[new File([saved],'x.harmony.json')],configurable:true});
    input.dispatchEvent(new w.Event('change'));
    await new Promise(r=>setImmediate(r));
    for(let i=0;i<100&&byId('workspace').classList.contains('busy');i++) await new Promise(r=>setImmediate(r));
    const head=w.Harmonia.sync.head();
    const cid=head.mse.chords[0].id;
    const entry=w.Harmonia.patternStore.entry(cid);
    assert.equal(entry.locked,true);
    assert.deepEqual(JSON.parse(JSON.stringify(entry.pattern)),pattern);
    assert.deepEqual(errors,[]);
  });
});

async function strip(exercise) {
  await workspace('',async(ctx)=>{
    const {w,frames,click}=ctx;
    const cube=await frames[0];
    cube.click('#btnAddCurrent');
    cube.click('#btnAddCurrent');
    await click('tonnetz');
    const list=w.Harmonia.sync.head().mse.chords.map(c=>({id:c.id,startTick:c.startTick,symbol:'C'}));
    const store=w.Harmonia.patternState.create();
    store.reconcile(list);
    const root=w.document.createElement('section');
    w.document.body.append(root);
    const calls=[];
    const view=w.Harmonia.patternStrip.mount(root,{store,call:async(op,p)=>{calls.push([op,p]);}});
    view.refresh(list);
    view.select(list[0].id);
    const q=s=>[...root.querySelectorAll(s)];
    const button=text=>q('button').find(b=>b.textContent===text);
    await exercise({...ctx,store,root,view,list,q,button,calls});
    assert.deepEqual(ctx.errors,[]);
  });
}

test('strip has no emoji',()=>strip(async({root,q})=>{
  const pictographic=/\p{Extended_Pictographic}/u;
  assert.ok(!pictographic.test(root.textContent));
  for(const n of q('[title],[aria-label]')) {
    assert.ok(!pictographic.test(n.getAttribute('title')||''));
    assert.ok(!pictographic.test(n.getAttribute('aria-label')||''));
  }
  assert.ok(root.textContent.includes('Patterns') && root.textContent.includes('Apply All'));
  assert.ok(q('optgroup').length>1);
}));

test('painting a step locks the chord',()=>strip(async({store,list,q})=>{
  assert.equal(store.entry(list[0].id).locked,false);
  q('.pstep')[0].click();
  assert.equal(store.entry(list[0].id).locked,true);
}));

test('choosing a preset does not lock',()=>strip(async({store,list,q})=>{
  const sel=q('select')[0];
  const other=[...sel.querySelectorAll('option')].find(o=>o.value&&o.value!==sel.value);
  sel.value=other.value;
  sel.dispatchEvent(new sel.ownerDocument.defaultView.Event('change'));
  assert.equal(store.entry(list[0].id).pattern.presetId,other.value);
  assert.equal(store.entry(list[0].id).locked,false);
}));

test('apply all shows the kept count',()=>strip(async({store,list,q,button,root})=>{
  store.toggleLock(list[1].id);
  button('Apply All').click();
  assert.match(root.querySelector('.pnote').textContent,new RegExp('^Applied to '+(list.length-2)+' chords · 1 locked chords kept$'));
}));

test('an as played chord cannot take a preset, paint or paste',()=>strip(async({store,list,q,button,root,view})=>{
  const e=store.entry(list[0].id);
  Object.assign(e,{asPlayed:true,locked:true});
  view.refresh(list);
  view.select(list[0].id);
  const before=JSON.stringify(store.entry(list[0].id));
  assert.ok(root.querySelector('.peditor').textContent.includes('As played'));
  assert.ok(q('.peditor select')[0].disabled);
  assert.ok(q('.pstep').length>0 && q('.pstep').every(b=>b.disabled));
  assert.ok(q('.pacc-cell').every(b=>b.disabled));
  assert.ok(q('[data-paint]').every(b=>b.disabled));
  for(const t of ['Paste','Apply All','+ Save as…']) assert.ok(button(t).disabled,t);
  assert.ok(q('.parrow').every(b=>b.disabled));
  store.copy(list[1].id);
  for(const b of q('.peditor button')) b.click();
  q('.pstep')[0].dispatchEvent(new root.ownerDocument.defaultView.Event('pointerdown'));
  assert.equal(JSON.stringify(store.entry(list[0].id)),before);
  assert.ok(!button('Play chord').disabled);
  assert.ok(!/\p{Extended_Pictographic}/u.test(root.textContent));
}));

test('collapsing hides the strip but keeps patterns',()=>strip(async({store,list,q,button,root})=>{
  q('.pstep')[0].click();
  const pattern=JSON.stringify(store.entry(list[0].id).pattern);
  button('Collapse').click();
  assert.ok(root.querySelector('.pbody').hidden);
  assert.equal(JSON.stringify(store.entry(list[0].id).pattern),pattern);
  button('Expand').click();
  assert.ok(!root.querySelector('.pbody').hidden);
}));

test('pattern pushes keep the workspace clean and the summary reports the selection',()=>workspace('',async({w,frames,click,byId,errors})=>{
  const cube=await frames[0];
  cube.click('#btnAddCurrent');
  await click('tonnetz');
  await click('cube');
  const ed=await frames[0];
  const summary=await new Promise(resolve=>{
    const t=setInterval(()=>{const s=w.Harmonia.sync.head();if(s){clearInterval(t);resolve(s)}},10);
  });
  assert.ok(summary.revision>=1);
  const store=w.Harmonia.patternStore;
  const list=w.Harmonia.sync.head().mse.chords;
  store.setPattern(list[0].id,w.Harmonia.patterns.preset('h-waltz'),{lock:true});
  await new Promise(r=>setTimeout(r,900));
  await click('tonnetz');
  assert.equal(w.Harmonia.project.view.editor,'tonnetz');
  assert.ok(store.entry(list[0].id).locked);
  assert.ok(ed);
  assert.deepEqual(errors,[]);
}));

test('strip selection and pending edits survive flushes',()=>workspace('',async({w,frames,click,errors})=>{
  const cube=await frames[0];
  cube.click('#btnAddCurrent');
  cube.click('#btnAddCurrent');
  await click('tonnetz');
  await click('cube');
  await new Promise(r=>setTimeout(r,700));
  const root=w.document.getElementById('patterns');
  const cards=[...root.querySelectorAll('.ppick')];
  assert.ok(cards.length>1);
  const editorSel=root.querySelector('.pcard.sel').dataset.id;
  const other=cards.find(b=>b.parentNode.dataset.id!==editorSel);
  other.click();
  const chosen=other.parentNode.dataset.id;
  root.querySelector('.pstep').click();
  await new Promise(r=>setTimeout(r,1500));
  assert.equal(root.querySelector('.pcard.sel').dataset.id,chosen);
  // A pending edit is flushed, not dropped, when a switch starts inside the debounce window.
  root.querySelector('.pstep').click();
  w.document.getElementById('tonnetz').click();
  for(let i=0;i<100;i++) {await new Promise(r=>setImmediate(r)); if(!w.document.getElementById('workspace').classList.contains('busy')) break}
  const head=w.Harmonia.sync.head().mse.extensions.harmonia.patterns;
  assert.ok(head.chords.some(c=>c.locked));
  assert.deepEqual(errors,[]);
}));

test('the meter control reaches the active editor with converted lengths',()=>workspace('',async({w,frames,click,settle,sent,errors})=>{
  const cube=await frames[0];
  cube.click('#btnAddCurrent');
  cube.click('#btnAddCurrent');
  await click('tonnetz');
  await click('cube');
  await new Promise(r=>setTimeout(r,700));
  await w.Harmonia.applyMeter([3,4]);
  await settle();
  const op=sent.filter(m=>m.op==='setMeter').pop();
  assert.ok(op,'setMeter was sent');
  assert.deepEqual(op.payload.meter,[3,4]);
  // Six two-beat chords share 4/4 bars in pairs; each pair splits a 3/4 bar as 2 + 1.
  assert.deepEqual(op.payload.lengths.map(l=>l.beats),[2,1,2,1,2,1]);
  assert.ok(op.payload.lengths.every(l=>typeof l.id==='string'));
  assert.deepEqual(JSON.parse(JSON.stringify(w.Harmonia.patternStore.meter)),[3,4]);
  assert.deepEqual(errors,[]);
}));

test('fifths half-bar chords keep their 4/4 pattern through repeated meter round trips',()=>workspace('',async({w,frames,circles,click,settle,errors})=>{
  const cube=await frames[0];
  for(let i=0;i<2;i++) cube.click('#btnAddCurrent');
  await click('fifths');
  const fifths=await circles[0];
  await new Promise(r=>setTimeout(r,700));
  // A half bar set in Circle of Fifths itself is kept in bars, not in synced ticks.
  const slot=fifths.w.eval('state').sections.A[0];
  slot.bars=0.5; delete slot.sourceDurationTicks; delete slot.durationTicksOverride;
  const store=w.Harmonia.patternStore;
  const list=chords(fifths), id=exported(fifths).chords[0].id;
  assert.equal(exported(fifths).chords[0].durationTicks,1920,'Circle of Fifths holds a half bar');
  store.setPattern(id,w.Harmonia.patterns.preset('campfire'));
  assert.equal(store.entry(id).pattern.presetId,'campfire');
  const start=JSON.stringify(store.entry(id).pattern);
  await new Promise(r=>setTimeout(r,900));
  for(let i=0;i<3;i++) {
    await w.Harmonia.applyMeter([3,4]);
    await settle();
    await w.Harmonia.applyMeter([4,4]);
    await settle();
    assert.equal(JSON.stringify(store.entry(id).pattern),start,'round trip '+(i+1)+' restores the pattern');
  }
  assert.ok(list.length>=2);
  assert.deepEqual(errors,[]);
}));

test('an editor capo outside the shared one does not reach Circle of Fifths',()=>workspace('',async({w,frames,circles,click,errors})=>{
  const cube=await frames[0];
  for(let i=0;i<3;i++) cube.click('#btnAddCurrent');
  await click('tonnetz');
  const doc=exported(await frames[1]);
  // A Tonnetz export whose guitar track carries its own capo, which is not the shared capo.
  doc.tracks=[{...doc.tracks[0],capo:3},...doc.tracks.slice(1)];
  doc.chords[0].resolvedMidiNotes=doc.chords[0].resolvedMidiNotes.map(m=>m+12);
  const published=await w.Harmonia.sync.leave('tonnetz',async op=>op==='export'?structuredClone(doc):null);
  assert.equal(published.published,true);
  await click('fifths');
  assert.equal(w.Harmonia.sync.head().origin,'tonnetz');
  assert.equal(w.Harmonia.fingering.capoOf(w.Harmonia.sync.head().mse),0);
  assert.equal((await circles[0]).w.eval('state').capo,0);
  assert.deepEqual(errors,[]);
}));

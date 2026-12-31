import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {host,JSDOM} from './host.mjs';
import {challengingHarmony} from './harmony-fixture.mjs';

async function workspace(query,exercise,recovery) {
  const url='http://127.0.0.1:8732/harmonia-studio/?workspace'+query;
  const dom=new JSDOM(readFileSync('site/index.html','utf8'),{url,runScripts:'outside-only'});
  const w=dom.window, origin=w.location.origin;
  const byId=id=>w.document.getElementById(id);
  const errors=[], frames=[], playback=[];
  const hostedFrames=new WeakMap();
  if(recovery) w.sessionStorage.setItem('harmonia.shared-session.v1',recovery);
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
    const editor=host(frame.src.includes('cube.html')?'cube':'tonnetz',{url:frame.src,parent});
    hostedFrames.set(frame,editor);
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
    for(const script of w.document.scripts) w.eval(readFileSync('site/'+script.getAttribute('src').split('?')[0],'utf8'));
    await settle();
    await exercise({w,frames,byId,click,settle,editors,errors,playback,
      visible:()=>hostedFrames.get(editors.querySelector('iframe:not([hidden])'))});
  } finally {
    for(const editor of frames) (await editor).close();
    w.close();
  }
}
// Shell-owned shared views are being replaced by native harmony sync (docs/NATIVE_SYNC.md, Task 5).
const phase3e={skip:'Phase 3E shared views replaced by harmony sync'};
test('workspace routes actual editor messages and retains two independent transfers',()=>workspace('&independent',
  async({w,frames,byId,click,settle,editors,errors})=>{
    const cube=await frames[0];
    cube.click('#btnAddCurrent');
    const source=()=>JSON.stringify(cube.w.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance').noteEvents);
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
    await key('Digit1');
    await key('Digit8');
    assert.equal(project.view.editor,'tab');
    await key('Digit7');
    assert.equal(project.view.editor,'notation');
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
    assert.equal(project.view.editor,'notation');
    assert.ok(byId('cube').hidden && !byId('tab').hidden);
    await click('tab');
    for(const group of ['Rhythm','Explore','Sound','Compose']) {
      await click('group-'+group);
      assert.equal(project.view.group,group);
      assert.equal(byId('planned').hidden,false);
      assert.ok(editors.hidden);
    }
    assert.equal(project.view.editor,'tab');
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
      assert.equal(project.documents().length,i+2);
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
    assert.ok(!editors.children[1].hidden);
    const first=await frames[1];
    assert.equal(first.w.TonnetzFileExchange.buildMusicStudioExchange().noteEvents[0].midi,72);
    await test('HD26–30 real hosted views retain selection and performance across 100 switches',phase3e,async()=>{
      const {harmony,progressions}=w.Harmonia;
      const mse=challengingHarmony(w.Harmonia.cube.reference());
      const fixture=harmony.create(project.identity.id,mse);
      const authoritative=JSON.stringify(fixture.music);
      const file=new File([JSON.stringify(fixture)],'fixture.harmonic-v1.json');
      Object.defineProperty(byId('harmonyFile'),'files',{value:[file]});
      byId('harmonyFile').dispatchEvent(new w.Event('change'));
      await settle();
      const document=progressions.list()[0];
      assert.equal(JSON.stringify(document.music),authoritative);
      const tone=(await frames[3]).w;
      const chord=tone.document.getElementById('sharedChord');
      chord.selectedIndex=1;
      chord.dispatchEvent(new tone.Event('change'));
      const selected=chord.value;
      assert.equal(selected,fixture.music.chords[1].id);
      tone.document.getElementById('sharedPlay').click();
      for(let i=0;i<100;i++) {
        await click(i%2?'tonnetz':'cube');
        const app=(await frames[i%2?3:4]).w;
        assert.equal(app.document.getElementById('sharedChord').value,selected);
        assert.equal(project.view.documentId,document.id);
      }
      assert.equal(frames.length,5);
      assert.equal(editors.querySelectorAll('iframe:not([hidden])').length,1);
      assert.equal(JSON.stringify(progressions.read(document.id).music),authoritative);
      assert.equal(progressions.read(document.id).revision,0);
      assert.equal(tone.__TONNETZ_PLAYBACK_DEBUG__.activeVoiceHandles.length,0);
      assert.equal(source(),before);
      assert.equal(first.w.TonnetzFileExchange.buildMusicStudioExchange().noteEvents[0].midi,72);
      assert.deepEqual(errors,[]);
    });
    await test('reference progression copies into an independent Tonnetz',phase3e,async()=>{
    await click('referenceHarmony');
    const reference=w.Harmonia.progressions.list().at(-1);
    assert.equal(reference.music.noteEvents.length,36);
    await click('copyHarmony');
    assert.match(byId('transferStatus').textContent,/Independent Tonnetz copy/);
    const editable=await frames.at(-1);
    editable.click('[data-td-shift="12"]');
    assert.notEqual(editable.w.TonnetzFileExchange.buildMusicStudioExchange().noteEvents[0].midi,reference.music.noteEvents[0].midi);
    assert.equal(w.Harmonia.progressions.read(reference.id).revision,0);
    assert.deepEqual(errors,[]);
    });
}));

test('refresh restores the named progression, exact music and shared undo history',phase3e,async()=>{
  let checkpoint, head;
  await workspace('',async({w,byId,settle,visible,click})=>{
    (await visible()).click('#btnAddCurrent');
    await new Promise(resolve=>setImmediate(resolve));
    await settle();
    await click('tonnetz');
    (await visible()).click('[data-td-shift="12"]');
    await new Promise(resolve=>setImmediate(resolve));
    await settle();
    const doc=w.Harmonia.progressions.list()[0];
    assert.equal(doc.revision,2);
    head=JSON.stringify(doc);
    checkpoint=w.sessionStorage.getItem('harmonia.shared-session.v1');
    assert.match(byId('recoveryStatus').textContent,/saved for refresh/);
  });
  await workspace('',async({w,settle,visible,click})=>{
    assert.equal(JSON.stringify(w.Harmonia.progressions.list()[0]),head);
    assert.equal(w.Harmonia.project.view.editor,'tonnetz');
    await click('cube');
    (await visible()).click('#btnUndo');
    await new Promise(resolve=>setImmediate(resolve));
    await settle();
    assert.equal(w.Harmonia.progressions.list()[0].revision,3);
    assert.deepEqual(Array.from(w.Harmonia.progressions.list()[0].music.noteEvents,n=>n.midi),
      JSON.parse(head).music.noteEvents.map(n=>n.midi-12));
  },checkpoint);
});

test('default shared editing composes in both editors and preserves notes through 100 switches',phase3e,()=>workspace('',
  async({w,byId,click,settle,editors,errors,visible,playback})=>{
    const {project,progressions}=w.Harmonia;
    const head=()=>progressions.read(project.view.documentId);
    const live=visible;
    async function command(selector,app=live()) {
      (await app).click(selector);
      await new Promise(resolve=>setImmediate(resolve));
      await settle();
    }
    assert.equal(progressions.list().length,1);
    assert.equal(head().music.chords.length,0);
    const blankCube=await live();
    assert.equal(blankCube.w.getComputedStyle(blankCube.w.document.getElementById('graphCanvas')).visibility,'visible');
    assert.equal(blankCube.w.__CUBEDANCE_STUDIO__.buildMusicStudioExchange('performance').chords.length,0);
    assert.doesNotMatch(blankCube.w.document.getElementById('harmonicPanel').textContent,/Native geometry unavailable/);
    await click('tonnetz');
    const blankTonnetz=await live();
    assert.equal(blankTonnetz.w.getComputedStyle(blankTonnetz.w.document.getElementById('tonnetzCanvas')).visibility,'visible');
    await command('#addCustomToProgBtn');
    assert.equal(head().music.chords.length,1,byId('transferStatus').textContent);
    const first=head().music.chords[0];
    const pitches=first.resolvedMidiNotes;
    await click('cube');
    const cube0=live();
    const cubeDoc=(await cube0).w.document;
    assert.equal(cubeDoc.getElementById('sharedChord').value,first.id);
    cubeDoc.getElementById('harmonicRoot').value='7';
    await command('#btnAddCurrent',cube0);
    assert.equal(head().music.chords.length,2,byId('transferStatus').textContent);
    const second=head().music.chords[1];
    assert.equal(second.rootPitchClass,7);
    await click('tonnetz');
    const headBefore=head();
    const tone=(await live()).w;
    tone.document.getElementById('sharedChord').value=first.id;
    tone.document.getElementById('sharedChord').dispatchEvent(new tone.Event('change'));
    await command('[data-td-shift="12"]');
    assert.deepEqual(Array.from(head().music.chords[0].resolvedMidiNotes),Array.from(pitches,n=>n+12));
    assert.equal(JSON.stringify(head().music.chords[1]),JSON.stringify(second));
    assert.equal(head().music.noteEvents[0].id,headBefore.music.noteEvents[0].id);
    await click('cube');
    await command('#btnUndo');
    assert.deepEqual(Array.from(head().music.chords[0].resolvedMidiNotes),Array.from(pitches));
    await command('#btnRedo');
    assert.deepEqual(Array.from(head().music.chords[0].resolvedMidiNotes),Array.from(pitches,n=>n+12));
    await click('tonnetz');
    await command('[data-td-shift="-12"]');
    assert.deepEqual(Array.from(head().music.chords[0].resolvedMidiNotes),Array.from(pitches));
    await command('[data-td-op="P"]');
    assert.equal(head().music.chords[0].quality,'min',byId('transferStatus').textContent);
    const duration=(await live()).w.document.getElementById('harmonicTicks');
    duration.value='1379';
    await command('#harmonicDuration');
    assert.equal(head().music.noteEvents[0].durationTicks,1379);
    await command('#harmonicInvert');
    assert.equal(head().music.chords[0].inversion,1);
    await command('#harmonicLater');
    assert.equal(head().music.chords[1].id,first.id);
    await command('#harmonicDelete');
    assert.equal(head().music.chords.length,1);
    assert.equal(head().music.noteEvents.length,3);
    await command('#harmonicUndo');
    assert.equal(head().music.chords.length,2);
    await click('cube');
    const priorTransform=head().music.chords.find(c=>c.id===first.id);
    const target=(await live()).w;
    target.document.getElementById('sharedChord').value=first.id;
    target.document.getElementById('sharedChord').dispatchEvent(new target.Event('change'));
    await command('#harmonicAxis');
    assert.equal(head().music.chords.find(c=>c.id===first.id).quality,'maj',byId('transferStatus').textContent);
    await command('#btnUndo');
    assert.equal(JSON.stringify(head().music.chords.find(c=>c.id===first.id)),JSON.stringify(priorTransform));
    const untouched=JSON.stringify(head().music.extensions);
    for(let i=0;i<100;i++) {
      const app=i%2?'tonnetz':'cube';
      const before=JSON.stringify(head());
      await click(app);
      assert.equal(JSON.stringify(head()),before);
      if(i%25===0) {
        const revision=head().revision;
        await command('#harmonicTranspose');
        assert.equal(head().revision,revision+1,byId('transferStatus').textContent);
      }
      assert.ok(editors.children.length<=2);
    }
    assert.equal(JSON.stringify(head().music.extensions),untouched);
    assert.equal(new Set(head().music.noteEvents.map(e=>e.id)).size,6);
    const musical=id=>JSON.stringify(progressions.read(id).music);
    const mainId=head().id, mainMusic=musical(mainId);
    for(const [app,other] of [['tonnetz','cube'],['cube','tonnetz']]) {
      await click(app);
      const expected=w.Harmonia.harmony.projection(head()).performance;
      await command('#sharedPlay');
      await click(other);
      const actual=playback.at(-1);
      assert.equal(JSON.stringify(actual.events),JSON.stringify(expected));
    }
    await click('cube');
    w.prompt=()=> 'Alternative';
    await click('emptyHarmony');
    assert.equal(head().title,'Alternative');
    assert.equal(head().music.chords.length,0);
    await command('#btnAddCurrent');
    const alternative=head().id;
    await click('tonnetz');
    assert.equal(head().id,alternative);
    assert.equal(head().music.chords.length,1);
    byId('progressions').value=mainId;
    byId('progressions').dispatchEvent(new w.Event('change'));
    await settle();
    assert.equal(head().id,mainId);
    assert.equal(musical(mainId),mainMusic);
    assert.deepEqual(errors,[]);
}));

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {host} from './host.mjs';

const H={};
for(const path of ['shared/exchange/validate','adapters/cube-runtime','shell/harmony'])
  runInNewContext(readFileSync('site/'+path+'.js','utf8'),{Harmonia:H,structuredClone,crypto});

function audioProbe() {
  const oscillators=[];
  const samples=[];
  const param=()=>({value:0,setValueAtTime(){},exponentialRampToValueAtTime(){},
    linearRampToValueAtTime(){},cancelScheduledValues(){}});
  const node=()=>({gain:param(),frequency:param(),Q:param(),detune:param(),connect(){},disconnect(){}});
  class Context {
    sampleRate=1000;
    currentTime=0;
    state='running';
    destination=node();
    createGain=node;
    createConvolver=node;
    createBiquadFilter=node;
    createBuffer(channels,length) {
      return {getChannelData:()=>new Float32Array(length)};
    }
    createOscillator() {
      const osc={...node(),starts:0,stops:0,start(){this.starts++},stop(){this.stops++}};
      oscillators.push(osc);
      return osc;
    }
    async decodeAudioData() {return {decoded:true}}
    createBufferSource() {
      const source={...node(),playbackRate:param(),started:false,start(){this.started=true},stop(){}};
      samples.push(source);
      return source;
    }
  }
  return {oscillators,samples,Context};
}
for(const app of ['cube','tonnetz']) test(app+' native audition and section transport reach its audio engine',async()=>{
  const probe=audioProbe();
  const h=await host(app,{AudioContext:probe.Context});
  try {
    const plan=H.harmony.projection(H.harmony.create('project',H.cube.reference()));
    h.call('harmonicLoad',{plan:{...plan,editing:{undo:false,redo:false}}});
    const disclosure=h.w.document.getElementById('harmonicTools');
    assert.equal(disclosure.open,false);
    assert.notEqual(disclosure.parentElement,h.w.document.body);
    h.call('activate');
    const audition=app==='cube'?'#btnAuditionCurrent':'#replayChordBtn';
    assert.equal(Boolean(h.w.document.querySelector(audition).inert),false);
    h.click(audition);
    for(let i=0;i<20 && !probe.oscillators.some(osc=>osc.starts);i++)
      await new Promise(resolve=>setTimeout(resolve,10));
    const selected=h.call('harmonicStatus').events;
    assert.deepEqual(selected.map(n=>n.midi),plan.performance.slice(0,3).map(n=>n.midi));
    assert.ok(probe.oscillators.some(osc=>osc.starts>0),
      'No native oscillator started: '+JSON.stringify({oscillators:probe.oscillators.length,status:h.call('harmonicStatus'),
        voices:h.w.__TONNETZ_PLAYBACK_DEBUG__?.activeVoiceHandles}));
    const strip=app==='cube'?'#arrTrack':'#progStrip';
    assert.equal(h.w.document.querySelector(strip).inert,false);
    for(const chord of plan.mse.chords.slice(0,3)) {
      const selector=strip+' [data-shared-chord-id="'+chord.id+'"]';
      h.click(selector);
      const auditioned=h.call('harmonicStatus');
      assert.equal(auditioned.selection.chordId,chord.id);
      assert.deepEqual(auditioned.events.map(n=>n.id),chord.noteEventIds);
    }
    const first=h.w.document.querySelector(strip+' [data-shared-chord-id]');
    first.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    assert.equal(h.call('harmonicStatus').selection.chordId,plan.mse.chords[0].id);
    assert.equal(h.call('harmonicRead').revision,plan.revision);
    h.click(app==='cube'?'#btnPanic':'#panicBtn');
    assert.equal(h.call('harmonicStatus').playing,false);
    h.click(app==='cube'?'#btnPlaySec':'#playProgBtn');
    const section=plan.mse.sections[0].id;
    assert.equal(h.call('harmonicStatus').events.length,plan.performance.filter(n=>n.sectionId===section).length);
    h.call('deactivate');
    assert.equal(h.call('harmonicStatus').timers,0);
  } finally {h.close()}
});

test('clicking a Cube Dance vertex auditions it and stages a chord for native Add',async()=>{
  const probe=audioProbe();
  let point;
  const h=await host('cube',{AudioContext:probe.Context,drawText:(id,label,x,y)=>{
    if(id==='graphCanvas' && label==='G') point={clientX:x,clientY:y};
  }});
  try {
    const mse=H.cube.reference();
    mse.chords=[];mse.noteEvents=[];mse.sections=[];
    const plan=H.harmony.projection(H.harmony.create('project',mse));
    h.call('harmonicLoad',{plan:{...plan,editing:{undo:false,redo:false}}});
    h.call('activate');
    const canvas=h.w.document.getElementById('graphCanvas');
    assert.equal(canvas.inert,false);
    assert.ok(point);
    for(const type of ['pointerdown','mousedown','mouseup'])
      canvas.dispatchEvent(new h.w.MouseEvent(type,{...point,bubbles:true}));
    assert.equal(h.w.document.getElementById('harmonicRoot').value,'7');
    assert.ok(probe.oscillators.some(osc=>osc.starts>0));
    assert.equal(h.call('harmonicRead').mse.chords.length,0);
    h.click('#btnAddCurrent');
    assert.equal(h.messages.findLast(m=>m.type==='harmonicIntent').value.intent.root,7);
  } finally {h.close()}
});

test('Salamander loads once and both hosted editors start decoded samples after switching',async()=>{
  const piano={};
  const requests=[];
  const probe=audioProbe();
  runInNewContext(readFileSync('site/shell/piano.js','utf8'),{
    Harmonia:piano,AbortSignal,OfflineAudioContext:probe.Context,
    async fetch(url) {
      requests.push(url);
      return {ok:true,arrayBuffer:async()=>new ArrayBuffer(1)};
    }
  });
  const plan=H.harmony.projection(H.harmony.create('project',H.cube.reference()));
  for(const app of ['cube','tonnetz','cube']) {
    const h=await host(app,{shell:piano,AudioContext:probe.Context});
    try {
      h.call('harmonicLoad',{plan:{...plan,editing:{undo:false,redo:false}}});
      h.call('activate');
      const audition=app==='cube'?'#btnAuditionCurrent':'#replayChordBtn';
      h.click(audition);
      await piano.salamander.pending;
      const before=probe.samples.length;
      h.click(audition);
      for(let i=0;i<20 && probe.samples.length===before;i++)
        await new Promise(resolve=>setTimeout(resolve,10));
      assert.ok(probe.samples.slice(before).some(node=>node.started && node.buffer.decoded),app);
    } finally {h.close()}
  }
  assert.equal(requests.length,piano.salamander.notes.length);
});

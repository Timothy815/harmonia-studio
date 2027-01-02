import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../site/shell/tab-slide.js';

const S=Harmonia.tabSlide;
const BAR=3840;
const chords=(lengths,cids=lengths.map((_,i)=>'c'+(i+1)))=>{
  let t=0;
  return lengths.map((d,i)=>{const c={cid:cids[i],startTick:t,durationTicks:d};t+=d;return c});
};
const OLD=chords([BAR,BAR,BAR]);
// A lead note at every chord start +960.
const LEAD=OLD.map((c,i)=>({id:'n'+(i+1),trackId:'lead',startTick:c.startTick+960,durationTicks:480}));
const at=(r,id)=>r.notes.find(n=>n.id===id);
const flagsFor=(r,reason)=>r.flags.filter(f=>f.reason===reason);

test('lengthen shifts later notes', () => {
  const r=S.apply(OLD,chords([5760,BAR,BAR]),LEAD,{barTicks:BAR});
  assert.equal(at(r,'n1').startTick,960,"chord 1's note is unchanged");
  assert.equal(at(r,'n2').startTick,LEAD[1].startTick+1920);
  assert.equal(at(r,'n3').startTick,LEAD[2].startTick+1920);
  assert.deepEqual(r.flags,[]);
  assert.equal(at(r,'n2').durationTicks,480,'durations are kept');
});

test('shorten keeps and flags overhang', () => {
  const notes=[...LEAD,{id:'x',trackId:'lead',startTick:1920,durationTicks:240}];
  const r=S.apply(OLD,chords([960,BAR,BAR]),notes,{barTicks:BAR});
  assert.equal(r.notes.length,notes.length,'the note count is unchanged');
  assert.equal(at(r,'x').startTick,1920,'the note keeps its offset');
  assert.ok(flagsFor(r,'past-chord-end').some(f=>f.id==='x'),'the overhang is flagged');
  assert.equal(at(r,'n2').startTick,LEAD[1].startTick-2880);
  assert.equal(at(r,'n3').startTick,LEAD[2].startTick-2880);
});

test('delete keeps and flags', () => {
  const r=S.apply(OLD,[{cid:'c1',startTick:0,durationTicks:BAR},{cid:'c3',startTick:BAR,durationTicks:BAR}],LEAD,{barTicks:BAR});
  assert.equal(r.notes.length,3);
  assert.equal(at(r,'n1').startTick,960);
  assert.equal(at(r,'n2').startTick,BAR+960,'collapsed onto where the chord was');
  assert.equal(at(r,'n3').startTick,BAR+960,"chord 3's note follows chord 3");
  assert.deepEqual(flagsFor(r,'chord-deleted').map(f=>f.id),['n2']);
});

test('insert opens space', () => {
  const next=[{cid:'c1',startTick:0,durationTicks:BAR},{cid:'new',startTick:BAR,durationTicks:1920},
    {cid:'c2',startTick:BAR+1920,durationTicks:BAR},{cid:'c3',startTick:2*BAR+1920,durationTicks:BAR}];
  const r=S.apply(OLD,next,LEAD,{barTicks:BAR});
  assert.equal(at(r,'n1').startTick,960);
  assert.equal(at(r,'n2').startTick,LEAD[1].startTick+1920);
  assert.equal(at(r,'n3').startTick,LEAD[2].startTick+1920);
  assert.deepEqual(r.flags,[]);
});

test('move carries notes', () => {
  const next=[{cid:'c1',startTick:0,durationTicks:BAR},{cid:'c3',startTick:BAR,durationTicks:BAR},{cid:'c2',startTick:2*BAR,durationTicks:BAR}];
  const r=S.apply(OLD,next,LEAD,{barTicks:BAR});
  assert.equal(at(r,'n2').startTick,2*BAR+960);
  assert.equal(at(r,'n3').startTick,BAR+960);
  assert.equal(at(r,'n1').startTick,960);
});

test('notes before the first chord stay put', () => {
  const old=OLD.map(c=>({...c,startTick:c.startTick+BAR}));
  const r=S.apply(old,old.map((c,i)=>i===0?{...c,durationTicks:2*BAR}:{...c,startTick:c.startTick+BAR}),
    [{id:'pickup',startTick:1000,durationTicks:100}],{barTicks:BAR});
  assert.equal(at(r,'pickup').startTick,1000);
});

test('drums re-tile per bar', () => {
  // Chord 1 spans two bars of four kicks each, chord 2 one bar.
  const old=chords([2*BAR,BAR]);
  const drums=[];
  for (let bar=0;bar<3;bar++) for (let b=0;b<4;b++) drums.push({id:`d${bar}.${b}`,trackId:'drums',drum:true,midi:36,startTick:bar*BAR+b*960,durationTicks:120});
  // Lengthen chord 1 by one and a half bars: the bar pattern repeats into the new room.
  const longer=S.apply(old,chords([3.5*BAR,BAR]),drums,{barTicks:BAR});
  assert.ok(longer.notes.length>drums.length);
  const kicks=longer.notes.filter(n=>n.startTick<3.5*BAR).map(n=>n.startTick).sort((a,b)=>a-b);
  assert.deepEqual(kicks,Array.from({length:14},(_,i)=>i*960),'the pattern repeats bar by bar up to the new end');
  assert.deepEqual(longer.notes.filter(n=>n.startTick>=3.5*BAR).map(n=>n.startTick),[0,960,1920,2880].map(t=>3.5*BAR+t),"chord 2's bar moves with it");
  for (const d of drums) assert.ok(longer.notes.some(n=>n.id===d.id),'every original drum note is kept');
  // Shorten chord 1 to one and a half bars: the rest is cut, flagged, not deleted.
  const shorter=S.apply(old,chords([1.5*BAR,BAR]),drums,{barTicks:BAR});
  assert.equal(shorter.notes.length,drums.length);
  assert.deepEqual(flagsFor(shorter,'drum-trimmed').map(f=>f.id).sort(),['d1.2','d1.3']);
  assert.equal(shorter.notes.find(n=>n.id==='d2.0').startTick,1.5*BAR,"chord 2's bar moves with it");
});

test('nothing dropped', () => {
  let seed=7;
  const rnd=n=>{seed=(seed*1103515245+12345)%2147483648;return seed%n};
  for (let k=0;k<50;k++) {
    const n=1+rnd(5), old=chords(Array.from({length:n},()=>960*(1+rnd(8))));
    const notes=[];
    for (let i=0;i<20;i++) notes.push({id:'n'+i,startTick:rnd(old.at(-1).startTick+old.at(-1).durationTicks+1920),durationTicks:120,...(rnd(2)?{drum:true}:{})});
    let next=old.map(c=>({...c}));
    const edit=rnd(4);
    if (edit===0) next[rnd(n)].durationTicks=960*(1+rnd(8));
    else if (edit===1 && n>1) next.splice(rnd(n),1);
    else if (edit===2) next.splice(rnd(n+1),0,{cid:'ins'+k,durationTicks:960*(1+rnd(4))});
    else if (n>1) { const [c]=next.splice(rnd(n),1); next.splice(rnd(n),0,c); }
    let t=0; next=next.map(c=>{const x={...c,startTick:t};t+=c.durationTicks;return x});
    const r=S.apply(old,next,notes,{barTicks:BAR});
    assert.ok(r.notes.length>=notes.length,'edit '+k);
    for (const x of notes) assert.ok(r.notes.some(y=>y.id===x.id),`edit ${k} keeps ${x.id}`);
    assert.ok(r.notes.every(y=>Number.isFinite(y.startTick) && y.startTick>=0),'edit '+k+' places every note');
  }
});

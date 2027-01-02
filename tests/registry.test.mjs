import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const H={};
runInNewContext(readFileSync('site/shell/registry.js','utf8'),{Harmonia:H,crypto});
test('registry lists runtimes tonnetz,cube,fifths,tab',()=>{
  assert.equal(H.registry.groups.length,5);
  assert.equal(new Set(H.registry.tools.map(t=>t.id)).size,8);
  assert.equal(H.registry.tools.filter(t=>t.runtime).map(t=>t.id).join(','),'tonnetz,cube,fifths,tab');
  for(const tool of H.registry.tools) assert.ok(Object.isFrozen(tool));
});
test('project identity survives rename, selection and editor updates',()=>{
  const p=H.createProject(), initial=p.identity;
  assert.notEqual(initial.id,H.createProject().identity.id);
  p.rename('  Sketch  ');
  const id=p.register('cube');
  p.select('cube',id);
  p.select('notation');
  assert.equal(p.resume('Harmony'),'cube');
  assert.equal(p.view.group,'Compose');
  assert.equal(p.identity.title,'Sketch');
  assert.equal(p.identity.id,initial.id);
  assert.equal(p.identity.created,initial.created);
  assert.throws(()=>p.select('tonnetz',id));
  assert.throws(()=>p.register('notation'));
  assert.equal(H.registry.get('tab').group,'Compose');
  assert.equal(H.createProject().resume('Compose'),'tab');
  assert.equal(p.view.editor,'notation');
});
test('session rejects stale observations, duplicate IDs and unknown origins atomically',()=>{
  const p=H.createProject((()=>{let i=0;return ()=>i++?'fixed':'session'})());
  const id=p.register('cube');
  const state={title:'A',revision:2,dirty:true};
  p.observe(id,0,state);
  const before=p.identity;
  assert.throws(()=>p.observe(id,0,{...state,revision:3}));
  assert.throws(()=>p.observe(id,2,{...state,revision:1}));
  assert.throws(()=>p.register('cube'),/Duplicate/);
  assert.throws(()=>p.register('tonnetz',{transaction:'tx',documentId:id,revision:3}),/source/);
  assert.throws(()=>p.register('tonnetz',{transaction:'tx',documentId:'unknown',revision:1}),/source/);
  assert.throws(()=>{p.read(id).title='overwrite'});
  assert.equal(p.documents().length,1);
  assert.equal(p.identity,before);
});

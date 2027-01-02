import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';

const features=JSON.parse(readFileSync(new URL('./parity/features.json',import.meta.url),'utf8'));
const standalone={
  cube:'cube_dance_composer_studio_v1_2_1.html',
  tonnetz:'tonnetz_composer_studio_v3_0_1_neo_riemannian_theory_guitar_exchange_analysis_workstation.html',
  fifths:'circle_of_fifths_studio_v5_1_3.html'
};

function uncovered(apps){
  for(const app of apps){
    const file=standalone[app];
    const html=readFileSync(new URL('../standalone/'+file,import.meta.url),'utf8');
    const ids=new Set([...html.matchAll(/<(?:button|select)\b[^>]*\bid="([^"]+)"/g)].map(m=>m[1]));
    const covered=new Set(features.filter(f=>f.app===app).flatMap(f=>f.controls));
    assert.deepEqual([...ids].filter(id=>!covered.has(id)),[],app+' controls without a feature');
    assert.deepEqual([...covered].filter(id=>!ids.has(id)),[],app+' features naming missing controls');
  }
}
test('every cube and tonnetz button id is covered',()=>uncovered(['cube','tonnetz']));
test('parity covers every fifths control',()=>uncovered(['fifths']));

test('works requires evidence',()=>{
  const run=spawnSync(process.execPath,[new URL('../scripts/parity.mjs',import.meta.url).pathname,'--check']);
  assert.equal(run.status,0,String(run.stderr));
});

test('ids are unique and well formed',()=>{
  const ids=features.map(f=>f.id);
  for(const id of ids) assert.match(id,/^(cube|tonnetz|fifths|notation|tab|euclidean|signal|intervals)\.[a-z0-9-]+$/);
  assert.equal(new Set(ids).size,ids.length);
  for(const f of features) assert.ok(['works','broken','untested','not-hosted','hidden-by-drawer'].includes(f.hosted),f.id);
});

test('tablature features name controls the hosted editor has',()=>{
  const page=readFileSync(new URL('../site/editors/tab.html',import.meta.url),'utf8');
  const glue=readFileSync(new URL('../scripts/tab.js',import.meta.url),'utf8');
  const ids=new Set([...page.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
  for(const m of glue.matchAll(/\bid:'([^']+)'/g)) ids.add(m[1]);
  const named=features.filter(f=>f.app==='tab').flatMap(f=>f.controls);
  assert.ok(named.length);
  assert.deepEqual(named.filter(id=>!ids.has(id)),[],'tab features naming missing controls');
});

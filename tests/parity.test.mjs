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
  for(const id of ids) assert.match(id,/^(cube|tonnetz|fifths|notation|tablature|euclidean|signal|intervals)\.[a-z0-9-]+$/);
  assert.equal(new Set(ids).size,ids.length);
  for(const f of features) assert.ok(['works','broken','untested','not-hosted','hidden-by-drawer'].includes(f.hosted),f.id);
});

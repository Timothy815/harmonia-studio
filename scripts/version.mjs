// One deterministic release key for the HTML, every local asset and both editors.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runtime} from './runtime.mjs';

const index=new URL('../site/index.html',import.meta.url);
const html=readFileSync(index,'utf8');
const refs=/(?:href|src)="(\.\/[^"?]+\.(?:js|css))(?:\?v=[a-f0-9]+)?"/g;
const base=html.replace(refs,entry=>entry.replace(/\?v=[a-f0-9]+/,''));
const hash=createHash('sha256').update(base);
for(const [,path] of base.matchAll(refs)) hash.update(readFileSync(new URL(path,index)));
for(const id of ['cube','tonnetz','fifths']) hash.update(runtime(id));
const key=hash.digest('hex').slice(0,16);
const next=base.replace(refs,entry=>entry.slice(0,-1)+'?v='+key+'"');
if(next!==html) {
  if(process.argv.includes('--check')) throw Error('Stale asset key. Run node scripts/version.mjs');
  writeFileSync(index,next);
}
console.log('Shell asset version '+key);

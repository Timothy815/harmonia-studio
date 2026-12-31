import {readFileSync,readdirSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
export const baseline = name => {
  const file = readdirSync('standalone').find(f=>f.startsWith(name));
  return readFileSync('standalone/'+file,'utf8').split('\n');
};

// Invoke the original complete-performance exporter with two independent
// graph steps in a disposable editor state. No browser initialization.
export function genuineExport() {
  const lines = baseline('cube');
  const ranges = [[1182,1872],[2145,2285],[2296,2407],[2561,2833],[3819,3879],[3899,4092]];
  const source = ranges.map(([a,b])=>lines.slice(a-1,b).join('\n')).join('\n');
  return JSON.parse(JSON.stringify(runInNewContext(source + `
    state.projectTitle = 'Two graph vertices';
    state.sections.A = ['M_0','m_0'].map(vertexId=>createChordStep({vertexId,sectionId:'sec_A'}));
    buildMusicStudioExchange('performance');
  `,{}, {timeout:2000})));
}

export const asFile = doc => new Blob([JSON.stringify(doc)]);
export function alter(doc, edit) {
  const copy = structuredClone(doc);
  edit(copy);
  return copy;
}

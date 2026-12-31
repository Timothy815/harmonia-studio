import {test} from 'node:test';
import assert from 'node:assert/strict';
import {host} from './host.mjs';
import {runtime} from '../scripts/runtime.mjs';

const controls={cube:{add:'#btnAddCurrent',undo:'#btnUndo'},tonnetz:{add:'#addCustomToProgBtn',undo:'#undoProgBtn'}};

for(const app of ['cube','tonnetz']) {
  test(app+' no hosted element is inert',async()=>{
    const editor=await host(app);
    editor.call('activate');
    assert.equal(editor.w.document.querySelectorAll('[inert]').length,0);
    editor.close();
  });

  test(app+' native add chord and undo work hosted',async()=>{
    const editor=await host(app);
    editor.call('activate');
    const count=()=>editor.call('export').chords.length;
    const before=count();
    editor.click(controls[app].add);
    assert.equal(count(),before+1,'native add chord works hosted');
    editor.click(controls[app].undo);
    assert.equal(count(),before,'native undo works hosted');
    editor.close();
  });

  test(app+' runtime has no shared-view patches',()=>{
    const html=runtime(app);
    for(const name of ['harmonicPick','sharedNeutralGraph','markSharedChord','harmonicLoad','harmonicStrip'])
      assert.ok(!html.includes(name),name);
  });
}

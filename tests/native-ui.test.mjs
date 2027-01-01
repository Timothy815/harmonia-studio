import {test} from 'node:test';
import assert from 'node:assert/strict';
import {host} from './host.mjs';
import {runtime} from '../scripts/runtime.mjs';

const controls={cube:{add:'#btnAddCurrent',undo:'#btnUndo'},tonnetz:{add:'#addCustomToProgBtn',undo:'#undoProgBtn'},fifths:{add:'#addChordBtn',undo:'#undoBtn'}};

for(const app of ['cube','tonnetz','fifths']) {
  test(app+' no hosted element is inert',async()=>{
    const editor=await host(app);
    editor.call('activate');
    assert.equal(editor.w.document.querySelectorAll('[inert]').length,0);
    editor.close();
  });

  test(app==='fifths'?'fifths runtime loads with native controls':app+' native add chord and undo work hosted',async()=>{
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

test('cube Close buttons close their dialogs',async()=>{
  const editor=await host('cube'), d=editor.w.document;
  editor.call('activate');
  const buttons=[...d.querySelectorAll('[data-close]')];
  assert.ok(buttons.length>=5);
  for(const b of buttons) {
    const modal=d.getElementById(b.dataset.close);
    modal.classList.add('open');
    b.click();
    assert.ok(!modal.classList.contains('open'),b.dataset.close);
  }
  editor.close();
});

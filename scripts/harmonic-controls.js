  function installHarmonicControls({add,panel,disclosure,selected,section,play,playSection,audition,stop,history}) {
    const label=(name,el)=>{
      const wrapper=add('label',name);
      wrapper.append(el);
      return el;
    };
    const root=label('Root ',document.createElement('select'));
    ['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'].forEach((name,i)=>root.add(new Option(name,String(i))));
    const quality=label(' Quality ',document.createElement('select'));
    quality.add(new Option('Major','maj'));
    quality.add(new Option('Minor','min'));
    quality.add(new Option('Augmented','aug'));
    root.id='harmonicRoot';
    quality.id='harmonicQuality';
    const controls=add('div','');
    const help=add('details','');
    add('summary','Shared controls',help);
    add('p','Use the enabled editor buttons and the shared controls below. Other native tools are available in Independent documents.',help);
    const edit=add('details','');
    edit.id='harmonicEdit';
    add('summary','Edit selected chord',edit);
    const feedback=add('div','');
    feedback.setAttribute('role','status');
    function request(intent) {
      if(!hostAudio.active) return;
      feedback.textContent='';
      try {
        const change=typeof intent==='function'?intent():intent;
        if(change) submitHarmonic({...change,chordId:selected()?.id,sectionId:section.value});
      } catch(error) {feedback.textContent=error.message}
    }
    function button(parent,id,title,intent) {
      const element=add('button',title,parent);
      element.id=id;
      element.onclick=()=>request(intent);
      return element;
    }
    harmonic.inputChord=()=>editor.harmonicChord(Number(root.value),quality.value);
    harmonic.syncDraft=({root:note,quality:mode})=>{
      root.value=String(note);
      quality.value=mode;
    };
    root.onchange=quality.onchange=()=>{harmonic.draft=null};
    const insert=()=>({type:'insert',...(harmonic.draft||harmonic.inputChord())});
    button(controls,'harmonicAdd','Add chord',insert);
    const undo=button(controls,'harmonicUndo','Undo',{type:'undo'});
    const redo=button(controls,'harmonicRedo','Redo',{type:'redo'});
    undo.disabled=!history.undo;
    redo.disabled=!history.redo;
    const interval=add('input','',edit);
    Object.assign(interval,{type:'number',min:'-48',max:'48',value:'1',id:'harmonicInterval'});
    interval.setAttribute('aria-label','Transpose semitones');
    button(edit,'harmonicTranspose','Transpose',()=>({type:'transpose',semitones:Number(interval.value)}));
    for(const semitones of [-12,12])
      button(edit,'harmonicOctave'+semitones,semitones<0?'Octave down':'Octave up',{type:'transpose',semitones});
    const ticks=add('input','',edit);
    Object.assign(ticks,{type:'number',min:'1',value:'1920',id:'harmonicTicks'});
    ticks.setAttribute('aria-label','Chord duration in ticks');
    button(edit,'harmonicDuration','Apply duration',()=>({type:'duration',ticks:Number(ticks.value)}));
    const voicing=add('input','',edit);
    voicing.id='harmonicVoicing';
    voicing.setAttribute('aria-label','Literal MIDI voicing');
    button(edit,'harmonicSetVoicing','Apply voicing',()=>({type:'voicing',voicing:voicing.value.trim().split(/\s+|,\s*/).map(Number)}));
    button(edit,'harmonicInvert','Next inversion',()=>{
      const notes=selected()?.resolvedMidiNotes;
      if(!notes?.length) throw Error('Select a chord with a voicing');
      const bass=Math.min(...notes);
      let raised=bass+12;
      while(raised<=Math.max(...notes)) raised+=12;
      return {type:'voicing',voicing:notes.map(n=>n===bass?raised:n)};
    });
    button(edit,'harmonicEarlier','Move earlier',{type:'move',direction:-1});
    button(edit,'harmonicLater','Move later',{type:'move',direction:1});
    button(edit,'harmonicDelete','Delete chord',{type:'delete'});
    if(editor.id==='tonnetz') for(const op of ['P','L','R']) {
      button(edit,'harmonic'+op,op,()=>({type:'geometry',...editor.harmonicTransform(selected(),op)}));
    }
    const sections=add('details','');
    add('summary','Edit sections',sections);
    const name=add('input','',sections);
    name.maxLength=80;
    name.setAttribute('aria-label','Section name');
    button(sections,'harmonicSectionAdd','Add section',()=>({type:'sectionAdd',name:name.value}));
    button(sections,'harmonicSectionRename','Rename section',()=>({type:'sectionRename',name:name.value}));
    panel.addEventListener('change',()=>{
      const chord=selected();
      if(chord) {
        ticks.value=chord.durationTicks;
        voicing.value=chord.resolvedMidiNotes?.join(' ')??'';
      }
    });
    ticks.value=selected()?.durationTicks??1920;
    voicing.value=selected()?.resolvedMidiNotes?.join(' ')??'';
    if(editor.id==='cube') button(edit,'harmonicAxis','Invert graph about C',()=>({
      type:'geometry',...editor.harmonicTransform(selected(),0)
    }));

    // Unmask the original controls along their DOM paths. Capture their action
    // before the standalone handlers, so only the shared service may write.
    const cube=editor.id==='cube';
    const handlers=new Map();
    function bind(selector,action,enabled=true) {
      for(const element of document.querySelectorAll(selector)) {
        if(!enabled) continue;
        if('disabled' in element) element.disabled=false;
        handlers.set(element,()=>action(element));
      }
    }
    bind(cube?'#btnAddCurrent':'#addCustomToProgBtn',()=>request(insert));
    bind(cube?'[data-iv]':'[data-td-shift]',el=>request({type:'transpose',semitones:Number(el.dataset.iv??el.dataset.tdShift)}));
    bind('#btnUndo,#undoProgBtn',()=>request({type:'undo'}),history.undo);
    bind('#btnRedo,#redoProgBtn',()=>request({type:'redo'}),history.redo);
    bind('#btnPlaySong,#playSongBtn',play);
    bind('#btnPlaySec,#playProgBtn',playSection);
    bind('#btnStopPlay,#btnPanic,#panicBtn',stop);
    bind('#btnAuditionCurrent,#replayChordBtn',audition);
    if(cube) bind('#btnApplyInvert',()=>request(()=>({type:'geometry',...editor.harmonicTransform(selected(),Number(document.getElementById('selInvertAxis').value))})));
    else bind('[data-td-op="P"],[data-td-op="L"],[data-td-op="R"]',el=>request(()=>({type:'geometry',...editor.harmonicTransform(selected(),el.dataset.tdOp)})));
    const localControls=cube
      ? '#arrTrack,#graphCanvas,[data-tab="create"],[data-tab="explore"],#selInvertAxis,#btnResetCam,#btnAutoOrbit,#btnToggleFaces,#selOverlay,#selInstrument,[data-view]'
      : '#progStrip,#tonnetzCanvas,#transformDrawerBtn,#zoomInBtn,#zoomOutBtn';
    const allowed=new Set([disclosure,...handlers.keys(),...document.querySelectorAll(localControls)]);
    const paths=new Set();
    for(const element of allowed) for(let node=element;node!==document.body;node=node.parentElement) paths.add(node);
    function gate(node) {
      node.inert=!paths.has(node);
      if(paths.has(node)&&!allowed.has(node)) for(const child of node.children) gate(child);
    }
    for(const child of document.body.children) gate(child);
    harmonic.refreshControls=()=>{
      for(const element of handlers.keys()) if('disabled' in element) element.disabled=false;
    };
    window.addEventListener('click',event=>{
      const chord=event.target.closest?.('[data-shared-chord-id]');
      if(chord) {
        event.preventDefault();
        event.stopImmediatePropagation();
        harmonic.pickChord(chord.dataset.sharedChordId);
        return;
      }
      for(let node=event.target;node&&node!==document.body;node=node.parentElement) {
        if(!handlers.has(node)) continue;
        event.preventDefault();
        event.stopImmediatePropagation();
        handlers.get(node)();
        break;
      }
    },true);
    window.addEventListener('keydown',event=>{
      if(['Enter',' '].includes(event.key) && event.target.dataset?.sharedChordId) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const id=event.target.dataset.sharedChordId;
        harmonic.pickChord(id);
        [...document.querySelectorAll('[data-shared-chord-id]')]
          .find(node=>node.dataset.sharedChordId===id)?.focus();
        return;
      }
      if(!(event.ctrlKey||event.metaKey)||event.altKey||
         event.target.matches?.('input,textarea,select,[contenteditable]')) return;
      const key=event.key.toLowerCase();
      if(!['z','y'].includes(key)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      request({type:key==='y'||event.shiftKey?'redo':'undo'});
    },true);
  }
  let submitHarmonic=()=>{};
  function markSharedChord(node,id) {
    node.dataset.sharedChordId=id;
    node.tabIndex=0;
    node.draggable=false;
    node.setAttribute('role','button');
    node.setAttribute('aria-pressed',String(harmonic?.selection?.chordId===id));
    node.title='Select and audition this chord';
    for(const control of node.querySelectorAll('button,.prog-beats,[role="button"]')) control.inert=true;
  }

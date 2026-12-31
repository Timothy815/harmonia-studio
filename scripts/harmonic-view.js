  // A dedicated projection frame. The original editor remains available as a
  // separate editable document. Native UI and its write commands are inert here.
  let harmonic=null;
  function loadHarmonic(plan) {
    const warnings=[];
    const {mse,performance}=plan;
    const geometry=Object.create(null);
    try {
      JSON.stringify(mse, (key,value)=>{
        if(['__proto__','constructor','prototype'].includes(key) || key.includes('<') ||
            (typeof value==='string' && value.includes('<'))) throw Error('Markup in legacy fields');
        return value;
      });
      editor.harmonicImport(mse);
      for(const chord of mse.chords) geometry[chord.id]=editor.harmonicGeometry(chord.id,chord);
    } catch {
      warnings.push('Native geometry unavailable. Original chords and explicit notes are retained.');
    }
    if(mse.automation?.length) warnings.push('Automation is retained in the document. Audition plays explicit notes.');
    if(performance.some(n=>n.channel===9 || n.role==='percussion'))
      warnings.push('Percussion events are retained. Audition uses pitched voices.');
    const existing=[...document.body.children];
    for(const el of existing) el.inert=true;
    if(plan.editing) {
      const style=document.createElement('style');
      style.textContent='[inert] :is(button,select,input), :is(button,select,input)[inert] { opacity:.52 }';
      document.head.append(style);
    }
    const panel=document.createElement('dialog');
    panel.setAttribute('aria-label','Shared harmonic progression');
    panel.style.cssText='position:fixed; inset:auto 8px 8px auto; margin:0; z-index:99999; width:min(390px, calc(100% - 16px)); max-height:55vh; overflow:auto; color:#eff4fc; background:#141d2cf5; border:1px solid #46536a; border-radius:9px; padding:12px; font:13px/1.5 system-ui';
    panel.open=true;
    for(const type of ['keydown','click','pointerdown','change'])
      panel.addEventListener(type,event=>event.stopPropagation());
    document.body.append(panel);
    const add=(tag,content,parent=panel)=>{
      const el=document.createElement(tag);
      el.textContent=content;
      parent.append(el);
      return el;
    };
    add('strong',mse.metadata.title+' · Shared view');
    if(!plan.editing) add('div','Read-only projection');
    const section=add('select','');
    section.id='sharedSection';
    section.setAttribute('aria-label','Section');
    const chord=add('select','');
    chord.id='sharedChord';
    chord.setAttribute('aria-label','Chord');
    for(const item of mse.sections) section.add(new Option(item.name||item.id,item.id));
    if(!mse.sections.length || mse.chords.some(c=>!c.sectionId)) section.add(new Option('Unsectioned',''));
    const details=add('div','');
    const play=add('button','Play progression');
    play.id='sharedPlay';
    const audition=add('button','Audition chord');
    const stop=add('button','Stop');
    const zoomOut=add('button','− Zoom');
    const zoomIn=add('button','+ Zoom');
    zoomOut.onclick=()=>editor.harmonicZoom(1/1.15);
    zoomIn.onclick=()=>editor.harmonicZoom(1.15);
    const left=add('button','View left');
    const right=add('button','View right');
    left.onclick=()=>editor.harmonicPan(-1);
    right.onclick=()=>editor.harmonicPan(1);
    add('div',warnings.join(' '));
    harmonic={plan,geometry,warnings,selection:null,playing:false,schedule:[]};
    harmonic.select=({sectionId,chordId}={})=>{
      if([...section.options].some(o=>o.value===sectionId)) section.value=sectionId;
      const chords=mse.chords.filter(c=>(c.sectionId??'')===section.value);
      chord.replaceChildren(...chords.map(c=>new Option(c.symbol||c.customLabel||c.quality||'Chord',c.id)));
      if(chords.some(c=>c.id===chordId)) chord.value=chordId;
      const selected=chords.find(c=>c.id===chord.value);
      harmonic.selection={sectionId:section.value,chordId:selected?.id??null};
      const visual=geometry[selected?.id];
      if(visual?.available) editor.harmonicSelect(selected.id);
      else editor.harmonicClear();
      const name=selected?.symbol || selected?.customLabel || selected?.quality;
      details.textContent=selected?[name,
        selected.resolvedMidiNotes?.length?'MIDI '+selected.resolvedMidiNotes.join(', '):'',
        visual?.available?(visual.inferred?'Inferred geometry':'Native geometry'):'No native geometry'].filter(Boolean).join(' · '):
        'No chord selected';
      audition.disabled=!selected;
      harmonic.refreshControls?.();
      notifyHarmonic();
    };
    section.onchange=()=>harmonic.select();
    chord.onchange=()=>harmonic.select({chordId:chord.value});
    function playNotes(notes,offset,end) {
      if(!hostAudio.active || !hostAudio.allowed) return;
      editor.stop();
      for(const timer of hostAudio.timers) clearTimeout(timer);
      hostAudio.timers.clear();
      harmonic.schedule=notes.map(n=>({...n,attack:n.attack-offset,release:n.release-offset}));
      harmonic.playing=Boolean(notes.length);
      if(!notes.length) return notifyHarmonic();
      editor.arm();
      editor.harmonicUnlock?.();
      for(const n of harmonic.schedule) editor.harmonicVoice(n);
      hostAudio.schedule(()=>{harmonic.playing=false;notifyHarmonic()},1000*(end-offset));
      notifyHarmonic();
    }
    play.onclick=()=>playNotes(performance,0,plan.end);
    audition.onclick=()=>{
      const selected=mse.chords.find(c=>c.id===chord.value);
      if(!selected) return;
      const ids=new Set(selected.noteEventIds??[]);
      const notes=performance.filter(n=>ids.has(n.id)||n.chordId===selected.id);
      if(!notes.length) {
        details.textContent+=' · No authored performance for this chord';
        return;
      }
      const offset=notes.reduce((start,n)=>Math.min(start,n.attack),Infinity);
      playNotes(notes,offset,notes.reduce((end,n)=>Math.max(end,n.release),offset));
    };
    stop.onclick=()=>{hostAudio.stop();notifyHarmonic()};
    harmonic.select();
    if(plan.editing) installHarmonicControls({add,panel,section,history:plan.editing,
      selected:()=>mse.chords.find(c=>c.id===chord.value),play:play.onclick,audition:audition.onclick,stop:stop.onclick});
  }

  // Bound by the existing origin-checked bridge.
  let notifyHarmonic=()=>{};

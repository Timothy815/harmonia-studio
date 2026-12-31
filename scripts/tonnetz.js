  // Only authored chord voices participate in hosted edits. Analysis, separate
  // backing tracks and the immutable originalPerformance have independent owners.
  function ownedNotes(step) {
    if (!step || window.TonnetzPerformanceModel.isStepAnalytical(step)) return [];
    const ids=new Set(step.noteEventIds || []);
    return (state.projectModel?.noteEvents || []).filter(n=>ids.has(n.id) && (!n.chordId || n.chordId===step.id));
  }
  function resizeOwnedNotes(step) {
    const ticks=Math.round(step.beats*TonnetzFileExchange.PPQ);
    const ratio=ticks/(step.durationTicks || ticks);
    for (const note of ownedNotes(step)) {
      const start=step.startTick||0;
      note.startTick=start+Math.round((note.startTick-start)*ratio);
      note.durationTicks=Math.max(1,Math.round(note.durationTicks*ratio));
    }
    step.durationTicks=ticks;
  }
  function removeOwnedNotes(steps) {
    const pm=state.projectModel;
    if (!pm?.noteEvents) return;
    const removed=new Set(steps.flatMap(ownedNotes));
    pm.noteEvents=pm.noteEvents.filter(n=>!removed.has(n));
    const ids=new Set(steps.map(s=>s.id));
    for(const n of pm.noteEvents) if(ids.has(n.chordId)) delete n.chordId;
  }
  function reorderOwnedSteps(steps) {
    const starts=steps.map(s=>s.startTick).filter(Number.isFinite);
    if(!starts.length) return;
    let cursor=Math.min(...starts);
    for(const step of steps) {
      const delta=cursor-(step.startTick??cursor);
      for(const n of ownedNotes(step)) n.startTick+=delta;
      step.startTick=cursor;
      cursor+=step.durationTicks ?? Math.round(step.beats*TonnetzFileExchange.PPQ);
    }
  }
  function syncOwnedPitches(before,after) {
    if(before.length>1 && before.every(s=>s.id) &&
       before.some((s,i)=>s.id!==after[i]?.id) &&
       before.every(s=>after.some(t=>s.id===t.id))) {
      reorderOwnedSteps(after);
      return;
    }
    before.forEach((old,i)=>{
      const notes=ownedNotes(old).sort((a,b)=>a.midi-b.midi);
      if (!notes.length || !after[i]) return;
      const next=preserveStepOwnershipMetadata(old,after[i]);
      Object.assign(after[i],next);
      const pitches=resolveStepSoundingMidi(next,null);
      if (!pitches.length) return;
      const from=resolveStepSoundingMidi(old,null);
      notes.forEach((n,j)=>{
        // Preserve repeated strikes of a single voice and arpeggio offsets.
        const voice=notes.length===from.length ? j : from.indexOf(n.midi);
        if (voice>=0 && voice<pitches.length) n.midi=pitches[voice];
        else n.midi=mapNoteMidiToTargetPcs(n.midi,pitches.map(mod12));
      });
      after[i].resolvedMidiNotes=[...pitches];
    });
  }
  // The workspace's per-chord patterns replace the editor's own groove select.
  document.head.appendChild(Object.assign(document.createElement('style'),{textContent:'#grooveSelect,label[for="grooveSelect"]{display:none !important}'}));
  // A slash chord's bass is part of its voicing, so every editor and export sounds it the same way.
  function slashVoicing(step, notes) {
    const bass=step?.bassPc;
    // As-played chords own their notes; leave them exactly as played.
    if (bass===null || bass===undefined || !notes?.length || ownedNotes(step).length>0 || mod12(bass)===mod12(step.root)) return notes;
    const low=Math.min(...notes);
    if (mod12(low)===mod12(bass)) return notes;
    let b=pcToBassMidi(bass);
    while (b>=low) b-=12;
    return [b,...notes];
  }
  const hostedPattern=step=>step && hostPatterns?.enabled && hostPatterns.byChord[step.id] && ownedNotes(step).length===0 ? hostPatterns.byChord[step.id] : null;
  function renderHosted(step, notes, startTick, durationTicks) {
    const sorted=[...new Set(notes)].sort((a,b)=>a-b);
    return Harmonia.patterns.renderChord({startTick:0,durationTicks,midi:sorted},hostedPattern(step),hostPatterns.swing)
      .map(e=>({...e,startTick:e.startTick+startTick}));
  }
  // Exports render a hosted chord through its pattern; null keeps the editor's block notes.
  function hostedStepEvents(step, notes, startTick, durationTicks) {
    return hostedPattern(step) && notes?.length ? renderHosted(step, notes, startTick, durationTicks) : null;
  }
  function hostGrooveEvents(step, notes, bassMidi, beats) {
    if (!hostedPattern(step)) return buildGrooveEvents(notes, bassMidi, beats, state.groove);
    const voiced=slashVoicing(step, notes);
    const out=renderHosted(step, voiced, 0, Math.round(beats*960))
      .map(e=>({offsetBeats:e.startTick/960,durBeats:e.durationTicks/960,notes:[e.midi],vel:e.velocity,hosted:true}));
    // Like Cube's separate pedal-bass option, a held bass sounds only while Tonnetz's own pedal bass is on;
    // the normal root bass is not added under a pattern.
    const pedal=state.pedalBassPc!==null && state.pedalBassPc!==undefined ? pcToBassMidi(state.pedalBassPc) : null;
    if (pedal!==null && pedal!==Math.min(...voiced))
      out.push({offsetBeats:0,durBeats:beats,notes:[pedal],vel:90,hosted:true});
    return out;
  }
  let requestedTone=false;
  const editor = {
    id:'tonnetz', version:'3.0.1',
    title:()=>state.songTitle, playing:()=>state.isPlayingProg,
    snapshot:()=>TonnetzFileExchange.buildNativeProject(),
    performance:()=>TonnetzFileExchange.buildMusicStudioExchange(),
    parse:text=>TonnetzFileExchange.parseJsonExchange(text),
    commit(parsed) {
      const result=commitImportTransaction(parsed,{mode:'replace'});
      if (!result.ok) throw Error('tonnetz declined import');
      setTransposeMode('literal');
    },
    selected:()=>(state.progression||[])[state.selectedStepIdx]?.id??null,
    chords() {
      const out=[], ppq=TonnetzFileExchange.PPQ;
      let prev=null, cursor=0;
      for (const key of ['A','B','C']) for (const step of state.sections[key]||[]) {
        const sounding=resolveStepSoundingMidi(step,prev);
        prev=sounding;
        const notes=slashVoicing(step,sounding);
        const dur=Math.max(1,Math.round(Number.isFinite(step.durationTicks)&&step.durationTicks>0?step.durationTicks:(step.beats||2)*ppq));
        const start=Number.isFinite(step.startTick)?step.startTick:cursor;
        cursor=start+dur;
        const sorted=[...notes].sort((a,b)=>a-b);
        if (!sorted.length) continue;
        out.push({id:ensureStepId(step),startTick:start,durationTicks:dur,midi:[...new Set(sorted)],
          asPlayed:ownedNotes(step).length>0,style:state.groove,
          symbol:String((typeof formatStepSymbol==='function'?formatStepSymbol(step):step.symbol)||'')});
      }
      return out;
    },
    audition(id) {
      for (const key of ['A','B','C']) {
        const arr=state.sections[key]||[];
        const step=arr.find(s=>s.id===id);
        if (!step) continue;
        const idx=arr.indexOf(step);
        const notes=resolveStepSoundingMidi(step,idx>0?resolveStepSoundingMidi(arr[idx-1],null):null);
        const pc=(step.bassPc!==null && step.bassPc!==undefined)?step.bassPc:state.pedalBassPc;
        playGrooveForStep(notes,pcToBassMidi(pc),step.beats||2,step);
        return;
      }
      throw Error('Unknown chord');
    },
    load:text=>editor.commit(editor.parse(text)),
    stop() {
      clearTimeout(earPlayTimer);
      stopProgressionPlayback();
      if (limiterNode) limiterNode.disconnect();
    },
    arm() {
      if (limiterNode) limiterNode.toDestination();
      if (!requestedTone && typeof Tone==='undefined') {
        requestedTone=true;
        const script=document.createElement('script');
        script.src='https://cdn.jsdelivr.net/npm/tone@14.8.49/build/Tone.js';
        script.onerror=()=>setAudioStatus('fallback','Native Web Audio');
        document.head.append(script);
      }
    }
  };

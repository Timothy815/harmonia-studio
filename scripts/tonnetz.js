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
  let requestedTone=false;
  const editor = {
    id:'tonnetz', version:'3.0.1',
    title:()=>state.songTitle, playing:()=>state.isPlayingProg,
    snapshot:()=>TonnetzFileExchange.buildNativeProject(),
    performance:()=>TonnetzFileExchange.buildMusicStudioExchange(),
    parse:text=>TonnetzFileExchange.parseJsonExchange(text),
    commit(parsed) {
      const result=commitImportTransaction(parsed,{mode:'replace'});
      if (!result.ok) throw Error('Tonnetz declined import');
      setTransposeMode('literal');
    },
    harmonicImport(mse) {
      state.harmonicStrip=true;
      editor.commit(editor.parse(JSON.stringify(mse)));
    },
    harmonicGeometry(id,chord) {
      const step=Object.values(state.sections).flat().find(s=>s.id===id);
      if(!step) return {available:false};
      const vertices=getStepGeometry(step).vertices;
      const pcs=new Set((chord.resolvedMidiNotes??[]).map(m=>m%12));
      const actual=new Set(vertices.map(v=>v.pc));
      return {available:actual.size===pcs.size && [...actual].every(pc=>pcs.has(pc)),
        inferred:!!step.geometryInferred,q:step.q,r:step.r,
        custom:!!step.isCustom};
    },
    harmonicSelect(id) {
      for(const [key,steps] of Object.entries(state.sections)) {
        const index=steps.findIndex(step=>step.id===id);
        if(index<0) continue;
        state.sharedNeutralGraph=false;
        if(key!==state.activeSection) setActiveSection(key);
        state.selectedStepIdx=index;
        syncActiveStepFromProgression({play:false});
        return;
      }
      editor.harmonicClear();
    },
    harmonicClear(){
      state.sharedNeutralGraph=true;
      renderCanvas();
    },
    harmonicZoom(factor) {
      state.zoom=Math.min(1.85,Math.max(.35,state.zoom*factor));
      renderCanvas();
    },
    harmonicPan(direction) {
      state.panX+=direction*30;
      renderCanvas();
    },
    harmonicCamera(value) {
      if(value) {
        Object.assign(state,{zoom:value.zoom,panX:value.panX,panY:value.panY});
        document.getElementById('transformDrawer')?.classList.toggle('open',value.drawer);
        renderCanvas();
      }
      return {zoom:state.zoom,panX:state.panX,panY:state.panY,
        drawer:document.getElementById('transformDrawer')?.classList.contains('open')};
    },
    harmonicChord(root,quality) {
      return {root,quality,symbol:chordLabel(root,quality),voicing:computeVoicingForMode(root,quality,null,'root')};
    },
    harmonicPick(hit) {
      if(!hostAudio.active) return;
      if(hit.type==='node') {
        harmonic.previewNote(60+hit.pc);
        return;
      }
      if(!['maj','min'].includes(hit.quality)) return;
      state.sharedNeutralGraph=false;
      const chord={q:hit.q,r:hit.r,quality:hit.quality};
      selectChord(chord,{play:false,record:false});
      harmonic.preview({...editor.harmonicChord(nodePc(hit.q,hit.r),hit.quality),voicing:[...state.activeNotes]});
    },
    harmonicTransform(chord,op) {
      if(!['P','L','R'].includes(op)||!editor.harmonicGeometry(chord.id,chord).available)
        throw Error('P, L and R require an exact Tonnetz triad');
      const {root,quality}=applyTransform(chord.rootPitchClass,chord.quality,op);
      const pcs=[root,mod12(root+(quality==='min'?3:4)),mod12(root+7)];
      const original=chord.resolvedMidiNotes;
      const missing=pcs.filter(pc=>!original.some(midi=>mod12(midi)===pc));
      if(missing.length!==1) throw Error('Transform requires one moving pitch class');
      return {root,quality,voicing:original.map(midi=>pcs.includes(mod12(midi))?midi:
        Math.round((midi-missing[0])/12)*12+missing[0])};
    },
    harmonicVoice(note) {
      const handle='shared_'+note.id;
      if(!window.__TONNETZ_PLAYBACK_DEBUG__) window.__TONNETZ_PLAYBACK_DEBUG__={};
      hostAudio.schedule(()=>startIndependentPitchedVoice(handle,note.midi,note.velocity/127,note.trackId,note.channel),1000*note.attack);
      hostAudio.schedule(()=>releaseIndependentPitchedVoice(handle),1000*note.release);
    },
    harmonicUnlock() {
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(Audio && !nativeCtx) nativeCtx=new Audio();
      if(nativeCtx?.state==='suspended') nativeCtx.resume();
      if(state.instrument==='salamander') loadHarmonicPiano(nativeCtx,editor.showPianoStatus);
    },
    showPianoStatus:({kind,text})=>setAudioStatus(kind,text),
    harmonicAudioStatus() {
      if(state.instrument==='salamander') editor.showPianoStatus(pianoStatus());
    },
    stop() {
      clearTimeout(earPlayTimer);
      stopProgressionPlayback();
      if (limiterNode) limiterNode.disconnect();
    },
    arm() {
      if (limiterNode) limiterNode.toDestination();
      if (!harmonic && !requestedTone && typeof Tone==='undefined') {
        requestedTone=true;
        const script=document.createElement('script');
        script.src='https://cdn.jsdelivr.net/npm/tone@14.8.49/build/Tone.js';
        script.onerror=()=>setAudioStatus('fallback','Native Web Audio');
        document.head.append(script);
      }
    }
  };

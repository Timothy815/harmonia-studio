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
    // A fingered chord sounds exactly its fingered notes.
    if (step?.hostFingered) return notes;
    // As-played chords own their notes; leave them exactly as played.
    if (bass===null || bass===undefined || !notes?.length || ownedNotes(step).length>0 || mod12(bass)===mod12(step.root)) return notes;
    const low=Math.min(...notes);
    if (mod12(low)===mod12(bass)) return notes;
    let b=pcToBassMidi(bass);
    while (b>=low) b-=12;
    return [b,...notes];
  }
  const hostedPattern=step=>step && hostPatterns?.enabled && hostPatterns.byChord[step.id] && (step.hostFingered || ownedNotes(step).length===0) ? hostPatterns.byChord[step.id] : null;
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
    // A fingered chord sounds exactly its fingered notes: no slash or root bass, only a pedal bass the player turned on.
    if (step?.hostFingered?.midis?.length) {
      notes=[...step.hostFingered.midis];
      bassMidi=state.pedalBassPc!==null && state.pedalBassPc!==undefined ? pcToBassMidi(state.pedalBassPc) : null;
    }
    // An as-played chord sounds its own notes, in their written rhythm.
    const owned=step?.hostFingered ? [] : ownedNotes(step);
    if (owned.length) {
      const at=Number.isFinite(step.startTick) ? step.startTick : Math.min(...owned.map(n=>n.startTick));
      return owned.map(n=>({offsetBeats:(n.startTick-at)/960,durBeats:n.durationTicks/960,notes:[n.midi],vel:n.velocity??92,hosted:true}));
    }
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
  // A chord fingered in Circle of Fifths plays exactly its fingered notes (site/shell/fingering.js).
  // Receiving never drops one; only a transform that changes the chord does (hostCheckFingered).
  const hostFingeredTag=()=>Harmonia.fingering.tag(document);
  // Sections A, B and C, then any further sections, in order (as Cube Dance counts them).
  const hostStepLists=()=>[...['A','B','C'].map(k=>state.sections[k]||[]),...(state.projectModel?.extraSections||[]).map(es=>es.steps||[])];
  const hostSteps=()=>hostStepLists().flat();
  function hostStepPcs(step) {
    if (step.isCustom && Array.isArray(step.customNodes) && step.customNodes.length) return step.customNodes.map(n=>n?.pc??n);
    try { return chordPcs(step.root,step.quality); } catch (_) { return [step.root]; }
  }
  const hostStepBass=step=>Number.isInteger(step.bassPc) ? step.bassPc : step.root;
  // The chord a step is: its pitch-class set and bass.
  const hostChordIdentity=step=>JSON.stringify([[...new Set(hostStepPcs(step).map(mod12))].sort((a,b)=>a-b),mod12(hostStepBass(step))]);
  // Each step's start tick, as chords() and the shared progression count it.
  function hostStepStarts() {
    let cursor=0;
    return hostSteps().map(step=>{
      const dur=Math.max(1,Math.round(Number.isFinite(step.durationTicks)&&step.durationTicks>0?step.durationTicks:(step.beats||2)*TonnetzFileExchange.PPQ));
      const start=Number.isFinite(step.startTick)?step.startTick:cursor;
      cursor=start+dur;
      return [step,start];
    });
  }
  // A fingered chord keeps the shared chord's symbol and bass; the importer would read a slash from its lowest fingered note.
  function hostSharedBass(text) {
    let doc;
    try { doc=JSON.parse(text); } catch (_) { return; }
    const fingered=Harmonia.fingering.collect(doc);
    if (!fingered.size) return;
    const at=new Map((doc.chords||[]).filter(c=>fingered.has(c.startTick)).map(c=>[c.startTick,c]));
    for (const [step,start] of hostStepStarts()) {
      const chord=at.get(start);
      if (!chord) continue;
      const bass=Number.isInteger(chord.bassPitchClass) ? mod12(chord.bassPitchClass) : null;
      step.bassPc=bass!==null && bass!==mod12(step.root) ? bass : null;
    }
  }
  // Transforms rebuild their steps, so the fingering is carried by step id. A chord whose harmony changed
  // keeps it only if it is still that chord. A semitone shift (shift: the transform's {shift, singleIdx})
  // is a transpose: each shifted chord's fingering moves with it as a new record, so history keeps the old.
  function hostCheckFingered(before, after, shift=null) {
    const was=new Map((before||[]).filter(s=>s?.id && s.hostFingered).map(s=>[s.id,s]));
    if (!was.size) return;
    const moved=shift && (Number.isInteger(shift.singleIdx) ? new Set([after?.[shift.singleIdx]?.id]) : null);
    for (const step of after||[]) {
      const old=step?.id && was.get(step.id);
      if (!old) continue;
      if (shift && (!moved || moved.has(step.id))) { step.hostFingered=Harmonia.fingering.transpose(old.hostFingered,shift.shift); continue; }
      if (!step.hostFingered) step.hostFingered=JSON.parse(JSON.stringify(old.hostFingered));
      if (shift || hostChordIdentity(old)===hostChordIdentity(step)) continue;
      if (!Harmonia.fingering.sameChord(step.hostFingered,hostStepPcs(step),hostStepBass(step))) delete step.hostFingered;
    }
  }
  let requestedTone=false;
  // The workspace's click replaces the native metronome, so the two never sound together.
  var hostClickOwned=true, hostProgMark=null;
  state.clickEnabled=false;
  const nativeClickBtn=document.getElementById('clickToggleBtn');
  if (nativeClickBtn) nativeClickBtn.style.display='none';
  function hostClickCtx() {
    try {
      const raw=typeof Tone!=='undefined' && Tone.context && (Tone.context.rawContext || Tone.context._context || Tone.context);
      if (raw && typeof raw.createOscillator==='function') return raw;
    } catch {}
    return nativeCtx || null;
  }
  // first restarts the count at the top of the progression; a later chord continues from the one before it.
  function hostMarkStep(beats, first) {
    const ctx=hostClickCtx(), prev=hostProgMark;
    hostProgMark={at:ctx ? ctx.currentTime : 0, tick:first || !prev ? 0 : prev.tick+prev.beats*960, beats, bpm:state.bpm||84};
  }
  // Hosted, the dock stays pinned to the bottom at every width so the shared drawer can stack on it.
  document.head.append(Object.assign(document.createElement('style'),
    {textContent:'.app-shell{height:100vh;min-height:0}.workspace{overflow:auto}'}));
  // The shared chord ids this editor imported, re-attached on export (site/shell/chord-ids.js); the native snapshot keeps them.
  const hostCids=Harmonia.chordIds.track(), hostParsed=new WeakMap();
  // Chords whose steps own their notes go out as played, so the shared progression keeps those notes.
  const hostAsPlayed=mse=>{ const played=new Set(editor.chords().filter(c=>c.asPlayed).map(c=>c.id)); if (played.size) mse.chords=(mse.chords||[]).map(c=>played.has(c.id)?{...c,asPlayed:true}:c); return mse; };
  const editor = {
    id:'tonnetz', version:'3.0.1',
    title:()=>state.songTitle, playing:()=>state.isPlayingProg,
    snapshot:()=>({...TonnetzFileExchange.buildNativeProject(),hostCids:hostCids.save()}),
    performance:()=>hostCids.stamp(hostAsPlayed(TonnetzFileExchange.buildMusicStudioExchange())),
    parse(text) {
      const parsed=TonnetzFileExchange.parseJsonExchange(text);
      if (parsed && typeof parsed==='object') hostParsed.set(parsed,text);
      return parsed;
    },
    commit(parsed) {
      const result=commitImportTransaction(parsed,{mode:'replace'});
      if (!result.ok) throw Error('tonnetz declined import');
      const doc=JSON.parse(hostParsed.get(parsed)||'null');
      if (Array.isArray(doc?.hostCids)) hostCids.restore(doc.hostCids); else hostCids.remember(doc);
      setTransposeMode('literal');
    },
    // The piece's meter from the pattern drawer: lengths arrive already converted, so chords re-lay end to end.
    setMeter(meter,lengths) {
      const pm=window.TonnetzFileExchange.ensureProjectModel(), name=meter.join('/'), ts=pm.timeSignatureMap?.[0];
      if (!lengths && state.tabSettings.timeSignature===name && (!ts || (ts.numerator===meter[0] && ts.denominator===meter[1]))) return;
      state.tabSettings.timeSignature=name;
      pm.timeSignatureMap=[{tick:0,numerator:meter[0],denominator:meter[1]}];
      const sel=document.getElementById('tabTimeSigSelect');
      if (sel) sel.value=name;
      if (lengths) {
        const ppq=TonnetzFileExchange.PPQ, byId=new Map(lengths.map(l=>[l.id,l.beats]));
        const spans=(list,start)=>{
          let cursor=start;
          for (const step of list) {
            const b=byId.get(step.id);
            // A chord's own notes stretch with it and move with its start.
            if (b) { step.beats=b; resizeOwnedNotes(step); }
            const dur=Math.max(1,Math.round(Number.isFinite(step.durationTicks)&&step.durationTicks>0?step.durationTicks:(step.beats||2)*ppq));
            if (Number.isFinite(step.startTick)) {
              for (const note of ownedNotes(step)) note.startTick+=cursor-step.startTick;
              step.startTick=cursor;
            }
            cursor+=dur;
          }
          return cursor;
        };
        let cursor=0;
        for (const k of ['A','B','C']) {
          const start=cursor, meta=pm.sectionMeta?.[k];
          cursor=spans(state.sections[k]||[],start);
          if (meta && Number.isFinite(meta.startTick)) { meta.startTick=start; meta.durationTicks=cursor-start; }
        }
        for (const es of pm.extraSections||[]) {
          const start=cursor;
          cursor=spans(es.steps||[],start);
          if (Number.isFinite(es.startTick)) { es.startTick=start; es.durationTicks=cursor-start; }
        }
      }
      updateProgressionUI();
    },
    selected:()=>(state.progression||[])[state.selectedStepIdx]?.id??null,
    // The dock the shared pattern drawer stacks on, and the toggle the shell's Dock button stands in for.
    dock:()=>document.querySelector('footer.piano-dock'),
    dockToggle:()=>document.getElementById('dockCollapseBtn'),
    // The transport position from the audio time the current chord started at, for the shared click and counter.
    position() {
      const mark=hostProgMark, ctx=mark && hostClickCtx();
      if (!state.isPlayingProg || !ctx) return {playing:false, tick:0, bpm:state.bpm||84};
      return {playing:true, tick:mark.tick+(ctx.currentTime-mark.at)*mark.bpm/60*960, bpm:mark.bpm};
    },
    audio:()=>hostClickCtx(),
    chords() {
      const out=[], ppq=TonnetzFileExchange.PPQ;
      let prev=null, cursor=0;
      for (const list of hostStepLists()) for (const step of list) {
        const sounding=resolveStepSoundingMidi(step,prev);
        prev=sounding;
        const notes=slashVoicing(step,sounding);
        const dur=Math.max(1,Math.round(Number.isFinite(step.durationTicks)&&step.durationTicks>0?step.durationTicks:(step.beats||2)*ppq));
        const start=Number.isFinite(step.startTick)?step.startTick:cursor;
        cursor=start+dur;
        const sorted=[...notes].sort((a,b)=>a-b);
        if (!sorted.length) continue;
        out.push({id:ensureStepId(step),startTick:start,durationTicks:dur,midi:[...new Set(sorted)],
          asPlayed:ownedNotes(step).length>0 && !step.hostFingered,style:state.groove,
          symbol:String((typeof formatStepSymbol==='function'?formatStepSymbol(step):step.symbol)||'')});
      }
      return out;
    },
    audition(id) {
      for (const arr of hostStepLists()) {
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
    load(text) {
      editor.commit(editor.parse(text));
      hostSharedBass(text);
      updateProgressionUI();
    },
    fingerings:()=>editor.chords().flatMap(c=>{
      const step=hostSteps().find(s=>s.id===c.id);
      return step?.hostFingered ? [{startTick:c.startTick,fingered:step.hostFingered}] : [];
    }),
    receiveFingerings(map) {
      if (!map?.size) return;
      for (const [step,start] of hostStepStarts()) {
        const f=map.get(start);
        if (f) step.hostFingered={...f,midis:[...f.midis],frets:f.frets?[...f.frets]:null};
      }
      updateProgressionUI();
    },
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

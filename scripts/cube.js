  // The workspace's per-chord patterns replace the editor's own arpeggio select.
  document.head.appendChild(Object.assign(document.createElement('style'),{textContent:'#selArp{display:none !important}'}));
  function hostedAudition(id) {
    const pattern=id && hostPatterns?.enabled && hostPatterns.byChord[id];
    if (!pattern) return false;
    const c=editor.chords().find(x=>x.id===id);
    if (!c || c.asPlayed) return false;
    const secPerTick=60/Math.max(30,Number(state.bpm)||84)/PPQ;
    Harmonia.patterns.renderChord({startTick:0,durationTicks:c.durationTicks,midi:c.midi},pattern,hostPatterns.swing).forEach(e=>
      AudioEngine.playNote(e.midi,Math.max(0.05,e.durationTicks*secPerTick),e.velocity/127,e.startTick*secPerTick,state.instrument));
    return true;
  }
  // A chord fingered in Circle of Fifths plays exactly its fingered notes (site/shell/fingering.js).
  // Receiving never drops one; only a deliberate edit that changes the chord does (hostCheckFingered).
  function hostSteps() {
    const lists=['A','B','C'].map(k=>state.sections[k]||[]);
    for (const es of state.extraSections||[]) lists.push(es.steps||[]);
    return lists.flat();
  }
  let hostFingerGen=0;
  const hostFingeredTag=()=>Harmonia.fingering.tag(document);
  const mod12h=n=>((Math.round(n)%12)+12)%12;
  function hostStepPcs(step) {
    if (Array.isArray(step.pitchClasses) && step.pitchClasses.length) return step.pitchClasses;
    const v=step.vertexId && GRAPH.byId[step.vertexId];
    return v?.pcs || [step.rootPitchClass??0];
  }
  const hostStepBass=step=>Number.isInteger(step.bassPitchClass) ? step.bassPitchClass : (step.rootPitchClass??hostStepPcs(step)[0]);
  // The chord a step is: its pitch-class set and bass. A new reduction view or spelling of the same notes is the same chord.
  const hostChordIdentity=step=>JSON.stringify([[...new Set(hostStepPcs(step).map(mod12h))].sort((a,b)=>a-b),mod12h(hostStepBass(step))]);
  // A semitone shift, of one chord or a section, is a transpose: each step's fingering moves with it, on the
  // new steps only, so the undo snapshot keeps the old one. The finger check then keeps the moved record.
  let hostFingerTranspose=false;
  const hostNoteTranspose=()=>{ hostFingerTranspose=true; };
  function hostTransposeSteps(before,after,indices,delta) {
    for (const i of indices) if (before[i]?.hostFingered && after[i]) after[i].hostFingered=Harmonia.fingering.transpose(before[i].hostFingered,delta);
  }
  // Every Cube edit pushes an undo snapshot first; once the edit has run, a chord that changed loses
  // a fingering that no longer fits it. Undo restores the snapshot, fingering included.
  // The check runs on a microtask, so a synchronous read straight after an edit still sees the old
  // fingering; the workspace bridge reads asynchronously (leave is async), so sync sees the checked result.
  function hostArmFingerCheck() {
    const transpose=hostFingerTranspose;
    hostFingerTranspose=false;
    const before=new Map(hostSteps().filter(s=>s.hostFingered).map(s=>[s.id,{json:JSON.stringify(s.hostFingered),key:hostChordIdentity(s)}]));
    if (!before.size) return;
    const gen=hostFingerGen;
    queueMicrotask(()=>{
      if (gen!==hostFingerGen) return;
      let changed=false;
      for (const step of hostSteps()) {
        const was=before.get(step.id);
        if (!was) continue;
        // An edit that rebuilds a step carries its fingering over by id.
        if (!step.hostFingered) { step.hostFingered=JSON.parse(was.json); changed=true; }
        if (transpose || hostChordIdentity(step)===was.key) continue;
        if (Harmonia.fingering.sameChord(step.hostFingered,hostStepPcs(step),hostStepBass(step))) continue;
        delete step.hostFingered;
        changed=true;
      }
      if (changed) renderAll();
    });
  }
  var hostPlayStart=null;
  // The shared chord ids this editor imported, re-attached on export (site/shell/chord-ids.js); the native snapshot keeps them.
  const hostCids=Harmonia.chordIds.track();
  // Chords whose steps own their notes go out as played, so the shared progression keeps those notes.
  const hostAsPlayed=mse=>{ const played=new Set(editor.chords().filter(c=>c.asPlayed).map(c=>c.id)); if (played.size) mse.chords=(mse.chords||[]).map(c=>played.has(c.id)?{...c,asPlayed:true}:c); return mse; };
  const editor = {
    id:'cube', version:APP_VERSION,
    title:()=>state.projectTitle, playing:()=>state.isPlaying,
    snapshot:()=>({...buildNativeProjectPayload(),hostCids:hostCids.save()}),
    performance:()=>hostCids.stamp(hostAsPlayed(buildMusicStudioExchange('performance'))),
    stop:()=>{stopPlayback(); AudioEngine.silence()},
    arm:()=>AudioEngine.unmute(),
    selected:()=>(state.sections[state.activeSection]||[])[state.selectedStepIndex]?.id??null,
    // The dock the shared pattern drawer stacks on, and the toggle the shell's Dock button stands in for.
    dock:()=>document.getElementById('bottomDock'),
    dockToggle:()=>document.getElementById('btnToggleDock'),
    // The transport position from the audio time playback started at, for the shared click and counter.
    position() {
      const start=hostPlayStart, ctx=start && AudioEngine.ensureCtx();
      if (!state.isPlaying || !ctx) return {playing:false, tick:0, bpm:Number(state.bpm)||84};
      return {playing:true, tick:(ctx.currentTime-start.at)*start.bpm/60*PPQ, bpm:start.bpm};
    },
    audio:()=>AudioEngine.ensureCtx(),
    chords() {
      const out=[];
      let prev=null;
      const lists=['A','B','C'].map(k=>state.sections[k]||[]);
      for (const es of state.extraSections||[]) lists.push(es.steps||[]);
      for (const list of lists) for (const step of list) {
        const resolved=resolveStepMidiDetailed(step,{prevMidi:prev,voicingMode:state.voicingMode});
        prev=resolved.midi;
        if (step.isRest || !resolved.midi.length) continue;
        out.push({id:step.id,
          startTick:Number.isFinite(step.startTick)?step.startTick:0,
          durationTicks:Math.max(1,Number.isFinite(step.durationTicks)&&step.durationTicks>0?Math.round(step.durationTicks):Math.round((Number(step.beats)||2)*PPQ)),
          midi:[...resolved.midi],asPlayed:!!step.preserveImportedEvents && !step.hostFingered,style:state.arpMode,symbol:String(step.symbol||'')});
      }
      return out;
    },
    audition(id) {
      const c=editor.chords().find(x=>x.id===id);
      if (!c) throw Error('Unknown chord');
      if (hostedAudition(id)) return;
      const sec=Math.max(0.3,Math.min(3.5,c.durationTicks/PPQ*(60/Math.max(30,Number(state.bpm)||84))));
      AudioEngine.playChord(c.midi,sec,state.arpMode,0.8);
    },
    fingerings:()=>hostSteps().filter(s=>s.hostFingered && !s.isRest).map(s=>({
      startTick:Number.isFinite(s.startTick)?s.startTick:0,fingered:s.hostFingered})),
    receiveFingerings(map) {
      if (!map?.size) return;
      hostFingerGen++;
      for (const step of hostSteps()) {
        const f=!step.isRest && map.get(Number.isFinite(step.startTick)?step.startTick:0);
        if (f) step.hostFingered={...f,midis:[...f.midis],frets:f.frets?[...f.frets]:null};
      }
      renderAll();
    },
    // The piece's meter from the pattern drawer: lengths arrive already converted, so chords re-lay end to end.
    setMeter(meter,lengths) {
      const ts=state.timeSignature||{};
      if (!lengths && ts.numerator===meter[0] && ts.denominator===meter[1]) return;
      state.timeSignature={numerator:meter[0],denominator:meter[1]};
      state.importedTimeSigMap=null;
      if (lengths) {
        const byId=new Map(lengths.map(l=>[l.id,l.beats]));
        for (const step of hostSteps()) {
          const b=byId.get(step.id);
          if (b) { step.beats=b; step.durationTicks=b*PPQ; }
          step.hasExplicitTiming=false;
        }
        for (const es of state.extraSections||[]) es.hasExplicitTiming=false;
        state.timelineMode='authored';
        recomputeSectionTicks({forceSequential:true});
      }
      renderAll();
    },
    load(text) {
      hostFingerGen++;
      const result=commitImportTransaction(parseImportedJson(text,{allowEmptyShared:true}),{mode:'replace'});
      if (!result.ok) throw Error('cube declined import');
      const doc=JSON.parse(text);
      if (Array.isArray(doc?.hostCids)) hostCids.restore(doc.hostCids); else hostCids.remember(doc);
      // Edits armed before the import must not carry old fingerings onto the new steps.
      hostFingerGen++;
    }
  };

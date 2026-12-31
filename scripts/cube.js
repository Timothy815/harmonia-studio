  const editor = {
    id:'cube', version:APP_VERSION,
    title:()=>state.projectTitle, playing:()=>state.isPlaying,
    snapshot:()=>buildNativeProjectPayload(),
    performance:()=>buildMusicStudioExchange('performance'),
    stop:()=>{stopPlayback(); AudioEngine.silence()},
    arm:()=>AudioEngine.unmute(),
    harmonicImport(mse) {
      state.harmonicStrip=true;
      const pkg=parseImportedJson(mse,{allowEmptyShared:true});
      const result=commitImportTransaction(pkg,{recordUndo:false});
      if(!result.ok) throw Error(result.error);
    },
    harmonicGeometry(id,chord) {
      const step=getAllStepsFlat().find(item=>item.step.id===id)?.step;
      const vertex=GRAPH.byId[step?.vertexId];
      const pcs=new Set((chord.resolvedMidiNotes??[]).map(m=>m%12));
      const available=Boolean(step?.mappingStatus==='exact' && vertex &&
        vertex.pcs.length===pcs.size && vertex.pcs.every(pc=>pcs.has(pc)) &&
        !state.extraSections.some(section=>section.steps.some(s=>s.id===id)));
      return {available,inferred:true,vertexId:available?step.vertexId:null};
    },
    harmonicSelect(id) {
      for(const key of ['A','B','C']) {
        const index=state.sections[key].findIndex(step=>step.id===id);
        if(index<0) continue;
        state.sharedNeutralGraph=false;
        selectArrangementStep(key,index,{audition:false});
        return;
      }
      editor.harmonicClear();
    },
    harmonicClear(){
      state.sharedNeutralGraph=true;
      GraphViewport.draw();
    },
    harmonicZoom:factor=>GraphViewport.zoomShared(factor),
    harmonicPan:direction=>GraphViewport.panShared(direction),
    harmonicCamera:value=>GraphViewport.sharedCamera(value),
    harmonicChord(root,quality) {
      const vertex=GRAPH.byId.get((quality==='min'?'m':quality==='aug'?'A':'M')+'_'+(quality==='aug'?root%4:root));
      if(!vertex) throw Error('No graph vertex for that chord');
      return {root:vertex.root,quality,symbol:vertex.label,voicing:computeVoicing(vertex.id,'root')};
    },
    harmonicPick(id) {
      const vertex=GRAPH.byId.get(id);
      if(!vertex || !hostAudio.active) return;
      state.sharedNeutralGraph=false;
      exploreGraphVertex(id,{audition:false,record:false});
      harmonic.preview({root:vertex.root,quality:vertex.mseQuality,symbol:vertex.label,voicing:[...state.currentMidi]});
    },
    harmonicTransform(chord,axis) {
      const geometry=editor.harmonicGeometry(chord.id,chord);
      if(!geometry.available) throw Error('No exact Cube Dance vertex for this chord');
      const vertex=GRAPH.byId.get(invertVertex(geometry.vertexId,axis));
      if(!vertex) throw Error('No exact graph inversion for this axis');
      const voicing=chord.resolvedMidiNotes.map(midi=>{
        const target=mod12(axis-midi);
        return midi+pcSignedStep(mod12(midi),target);
      });
      return {root:vertex.root,quality:vertex.mseQuality,voicing};
    },
    harmonicVoice(note) {
      AudioEngine.playNote(note.midi,note.release-note.attack,note.velocity/127,note.attack,state.instrument);
    },
    harmonicUnlock() {
      if(state.instrument==='piano') AudioEngine.preloadInstrument('piano');
    },
    showPianoStatus({kind,text}) {
      if(state.instrument!=='piano') return;
      const badge=document.getElementById('sampleStatusBadge');
      badge.textContent=text;
      badge.className='sample-badge '+kind;
    },
    harmonicAudioStatus() {
      if(state.instrument==='piano') editor.showPianoStatus(pianoStatus());
    }
  };

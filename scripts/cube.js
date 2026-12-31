  const editor = {
    id:'cube', version:APP_VERSION,
    title:()=>state.projectTitle, playing:()=>state.isPlaying,
    snapshot:()=>buildNativeProjectPayload(),
    performance:()=>buildMusicStudioExchange('performance'),
    stop:()=>{stopPlayback(); AudioEngine.silence()},
    arm:()=>AudioEngine.unmute(),
    harmonicImport(mse) {
      const pkg=parseImportedJson(mse);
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
        document.getElementById('graphCanvas').style.visibility='';
        selectArrangementStep(key,index,{audition:false});
        return;
      }
      editor.harmonicClear();
    },
    harmonicClear(){document.getElementById('graphCanvas').style.visibility='hidden'},
    harmonicZoom:factor=>GraphViewport.zoomShared(factor),
    harmonicPan:direction=>GraphViewport.panShared(direction),
    harmonicVoice(note) {
      AudioEngine.playNote(note.midi,note.release-note.attack,note.velocity/127,note.attack,state.instrument);
    }
  };

  // Circle of Fifths runs at the top level of its page script, so these hooks follow its DOMContentLoaded handler.
  // Task 5 sets this for chords fingered on the fretboard; until then no hosted chord is fingered.
  const fingered=chord=>false;
  // A hosted import plays every chord's resolvedMidiNotes exactly, as Cube Dance and Tonnetz do.
  // The importer locks those pitches as literal; unlock them so the chord stays editable, and mark
  // the slot hostVoiced so CAGED re-voicing keeps it until the user changes that chord.
  function hostVoice(doc) {
    const byId=new Map((doc?.chords||[]).map(c=>[c.id,c]));
    let changed=false;
    for (const slot of Object.values(state.sections).flat()) {
      const chord=byId.get(slot.exchangeId);
      const midis=chord?.resolvedMidiNotes;
      // As played chords keep the importer's imported_exact path and their recorded notes.
      if (!Array.isArray(midis) || !midis.length || chord.asPlayed || slot.performanceSource==='imported_exact') continue;
      const mapped=mapMidisToFretsGlobal(midis);
      Object.assign(slot,{midis:midis.map(Math.round),frets:mapped.frets,unplayableNotes:mapped.unplayable,
        performanceSource:'native',importedNoteEvents:null,literalPitchLocked:false,literalMidis:null,
        capoBakedIn:true,customVoicing:fingered(chord),voicingMode:'exact_midi',hostVoiced:true});
      // Keep the shared spelling (C+ rather than Caug/G#) until the user changes the chord.
      if (chord.symbol) slot.customSymbol=String(chord.symbol);
      changed=true;
    }
    if (changed) renderAll();
  }
  // Shared sections 0..3 play as A..D, in order. Their shared names, and every section after D with
  // its chords and notes, are held here and written back, since Circle of Fifths' labels are fixed.
  const SECTION_KEYS=['A','B','C','D'];
  let hostSections=null, hostExtras=null;
  const sectionEnd=s=>(s.startTick||0)+(s.durationTicks||0);
  function hostSectionsFrom(doc) {
    const sections=Array.isArray(doc?.sections)?doc.sections:[];
    const extra=sections.slice(4);
    let extras=null;
    if (extra.length) {
      const ids=new Set(extra.map(s=>s.id)), start=extra[0].startTick||0;
      const inExtras=e=>ids.has(e.sectionId) || (!e.sectionId && (e.startTick||0)>=start);
      const chords=(doc.chords||[]).filter(inExtras), chordIds=new Set(chords.map(c=>c.id));
      extras=JSON.parse(JSON.stringify({sections:extra,chords,notes:(doc.noteEvents||[]).filter(n=>chordIds.has(n.chordId) || inExtras(n))}));
    }
    return {sections:sections.slice(0,4).map((s,i)=>({key:SECTION_KEYS[i],name:s.name,startTick:s.startTick,durationTicks:s.durationTicks})),extras};
  }
  function hostWriteBack(mse) {
    if (!hostSections) return mse;
    const own=mse.sections.filter(s=>SECTION_KEYS.includes(s.key));
    // Circle of Fifths has no rename control, so the shared name always goes back.
    for (const s of own) {
      const name=hostSections.find(h=>h.key===s.key)?.name;
      if (name) s.name=name;
    }
    if (!hostExtras) return mse;
    // Replace Circle of Fifths' own rendering of the extra sections with the held originals.
    const dropped=new Set(mse.sections.filter(s=>!own.includes(s)).map(s=>s.id));
    const droppedChords=new Set(mse.chords.filter(c=>dropped.has(c.sectionId)).map(c=>c.id));
    const heldNotes=new Set(hostExtras.notes.map(n=>n.id));
    const shift=Math.max(0,...own.map(sectionEnd))-sectionEnd(hostSections[3]);
    const moved=list=>JSON.parse(JSON.stringify(list)).map(e=>({...e,startTick:(e.startTick||0)+shift}));
    mse.sections=[...own,...moved(hostExtras.sections)];
    mse.chords=[...mse.chords.filter(c=>!droppedChords.has(c.id)),...moved(hostExtras.chords)];
    mse.noteEvents=[...(mse.noteEvents||[]).filter(n=>!dropped.has(n.sectionId) && !droppedChords.has(n.chordId) && !heldNotes.has(n.id)),
      ...moved(hostExtras.notes)];
    return mse;
  }
  const editor = {
    id:'fifths', version:'5.1.3',
    title:()=>state.projectTitle, playing:()=>state.playMode!=='stopped',
    // The held shared sections travel with the native snapshot so a native reload keeps them.
    snapshot() {
      const project=CircleOfFifthsFileExchange.serializeNativeProject();
      return hostSections ? {...project,hostShared:{sections:hostSections,extras:hostExtras}} : project;
    },
    performance:()=>hostWriteBack(CircleOfFifthsFileExchange.buildMusicStudioExchange({profile:'editable_progression'})),
    load(text) {
      const doc=JSON.parse(text);
      if (doc?.type==='cof_studio_project') {
        CircleOfFifthsFileExchange.loadNativeProject(doc);
        ({sections:hostSections=null,extras:hostExtras=null}=doc.hostShared||{});
        return;
      }
      // Key the shared sections by position so sections[0..3] land on A..D in order.
      const keyed=Array.isArray(doc?.sections) ? {...doc,sections:doc.sections.map((s,i)=>({...s,key:SECTION_KEYS[i]||'S'+(i+1)}))} : doc;
      const result=CircleOfFifthsFileExchange.commitImportTransaction(JSON.stringify(keyed),{importMode:'replace'});
      if (!result.ok) throw Error(result.error || 'fifths declined import');
      ({sections:hostSections,extras:hostExtras}=hostSectionsFrom(doc));
      hostVoice(doc);
    },
    // Task 4 maps the sections to chords and auditions them.
    chords:()=>[],
    audition() {},
    stop() {
      // Also releases held synths and the drone.
      stopPlayback();
      if (masterVol) masterVol.mute=true;
    },
    arm() {
      if (masterVol) masterVol.mute=false;
    }
  };

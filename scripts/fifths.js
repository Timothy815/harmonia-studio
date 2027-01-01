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
  const editor = {
    id:'fifths', version:'5.1.3',
    title:()=>state.projectTitle, playing:()=>state.playMode!=='stopped',
    snapshot:()=>CircleOfFifthsFileExchange.serializeNativeProject(),
    performance:()=>CircleOfFifthsFileExchange.buildMusicStudioExchange({profile:'editable_progression'}),
    load(text) {
      const doc=JSON.parse(text);
      if (doc?.type==='cof_studio_project') { CircleOfFifthsFileExchange.loadNativeProject(doc); return; }
      const result=CircleOfFifthsFileExchange.commitImportTransaction(text,{importMode:'replace'});
      if (!result.ok) throw Error(result.error || 'fifths declined import');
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

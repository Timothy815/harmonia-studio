  // Circle of Fifths runs at the top level of its page script, so these hooks follow its DOMContentLoaded handler.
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

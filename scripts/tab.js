  // Executed inside the Tablature Studio IIFE, after its original listeners are installed.
  // Skeleton host: chords, performance and load land in later tasks.
  const editor = {
    id:'tab', version:'3.3.0',
    title:()=>state.title, playing:()=>playback.playing,
    snapshot:()=>serializeProjectState(),
    performance:()=>({format:'MusicStudioExchange',schemaVersion:'1.0.0',metadata:{ticksPerQuarter:960},
      sections:[],tracks:[],chords:[],noteEvents:[]}),
    chords:()=>[],
    load() {},
    audition() {},
    // Transport position is wired with the shared click in a later task.
    position:()=>({playing:false, tick:0, bpm:Number(state.bpm)||120}),
    audio:()=>audio.ctx||null,
    stop() {
      if (playback.playing) stopPlayback();
      else audio.stopAllVoices();
    },
    arm() {}
  };

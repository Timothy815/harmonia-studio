  // Executed inside the Tablature Studio IIFE, after its original listeners are installed.
  // The shared progression plays on one linked chord track. Its sound is chordPart, the same
  // 960-PPQ rows Cube Dance, Tonnetz and Circle of Fifths render from the drawer patterns; the
  // tab beats on that track are only their written picture. The runtime patches make the
  // transport (buildMasterTimeline, via initRun) and the MIDI export (buildMidiBytes) play
  // chordPart in place of the chord track's beats. Tablature's own tracks play their own notes.
  // var, not let: patched standalone code may call these before this hook has run.
  var CHORD_TRACK='harmonia-chords', hostProgression=null, chordPart=[];
  // The single linked chord track, created on demand at the top of the track list.
  function chordTrack() {
    let track=state.tracks.find(t=>t.id===CHORD_TRACK);
    if (!track) {
      track=makeTrack(CHORD_TRACK,'Chords (linked)','guitar','electric');
      state.tracks.unshift(track);
    }
    return track;
  }
  const sharedChords=()=>[...(hostProgression?.chords||[])].sort((a,b)=>(a.startTick||0)-(b.startTick||0));
  // A fingered chord sounds exactly its fingered notes, as in the other editors.
  function sounding(chord) {
    const fingered=chord?.extensions?.harmonia?.fingered?.midis;
    const midis=Array.isArray(fingered) && fingered.length ? fingered : (chord?.resolvedMidiNotes||[]);
    return [...new Set(midis.map(Math.round))].sort((a,b)=>a-b);
  }
  // Rebuild the chord part from the shared chords and the drawer patterns, then redraw its picture.
  function renderPart() {
    const rows=[];
    const own=hostProgression?.noteEvents||[];
    for (const chord of sharedChords()) {
      const start=Math.round(chord.startTick||0), durationTicks=Math.max(1,Math.round(chord.durationTicks||0));
      const midi=sounding(chord);
      // An as-played chord contributes its own notes, as they are.
      const played=chord.asPlayed ? own.filter(n=>n.chordId===chord.id) : [];
      const pattern=hostPatterns?.enabled && !chord.asPlayed ? hostPatterns.byChord[chord.id] : null;
      let notes;
      if (played.length) notes=played.map(n=>({startTick:n.startTick,durationTicks:n.durationTicks,midi:n.midi,velocity:n.velocity}));
      else if (pattern && midi.length) notes=Harmonia.patterns.renderChord({startTick:0,durationTicks,midi},pattern,hostPatterns.swing)
        .map(e=>({...e,startTick:e.startTick+start}));
      else notes=midi.map(m=>({startTick:start,durationTicks,midi:m,velocity:92}));
      for (const n of notes) rows.push({cid:chord.id,startTick:Math.round(n.startTick),durationTicks:Math.max(1,Math.round(n.durationTicks)),
        midi:Math.round(n.midi),velocity:Math.max(1,Math.min(127,Math.round(n.velocity??92)))});
    }
    chordPart=rows;
    drawPart();
  }
  // The written picture of the chord part, on the 48-per-quarter tab grid (20 ticks per step).
  // Onsets within an eighth of a group's first note (a strum's spread) share one beat. Display only.
  function drawPart() {
    if (!hostProgression) return;
    const track=chordTrack(), meta=ensureExchangeMeta();
    const sorted=[...chordPart].sort((a,b)=>a.startTick-b.startTick || a.midi-b.midi);
    const display=[];
    let head=null, at=0;
    sorted.forEach((row,i)=>{
      if (head===null || row.startTick-head>=120) { head=row.startTick; at=Math.round(head/MSE_TICK_SCALE)*MSE_TICK_SCALE; }
      const end=Math.round((row.startTick+row.durationTicks)/MSE_TICK_SCALE)*MSE_TICK_SCALE;
      display.push({id:'hc_'+i,trackId:CHORD_TRACK,chordId:row.cid,startTick:at,durationTicks:Math.max(MSE_TICK_SCALE,end-at),
        midi:row.midi,velocity:row.velocity,channel:0,role:'melody_harmony',origin:'pattern',string:null,fret:null,articulation:''});
    });
    const totalTicks=Math.max(0,...sharedChords().map(c=>(c.startTick||0)+(c.durationTicks||0)));
    const built=ImportTransaction.buildMeasuresFromNotes(display,track,state.timeSig,meta.sections||[],{totalTicks});
    track.measures=built.measures;
    meta.performanceEvents=(meta.performanceEvents||[]).filter(e=>e.trackId!==CHORD_TRACK).concat(display);
    meta.unresolvedNotes=(meta.unresolvedNotes||[]).filter(e=>e.trackId!==CHORD_TRACK);
    syncTrackMeasureLengths();
    renderAll();
  }
  // The chord track's sounding rows, or null for any track that plays its own notes.
  const hostedRows=trackId=>hostProgression && trackId===CHORD_TRACK ? chordPart : null;
  // Chord-part notes play exactly as rendered: no Tablature swing or humanize on top of the pattern's.
  const hostExact=ev=>!!hostedRows(ev?.trackId);
  // The resolved performance with the chord track's tab beats replaced by the chord part.
  function hostNoteEvents(list) {
    const rows=hostedRows(CHORD_TRACK);
    if (!rows) return list;
    return (list||[]).filter(e=>e.trackId!==CHORD_TRACK).concat(rows.map((r,i)=>({id:'hc_'+i,trackId:CHORD_TRACK,chordId:r.cid,
      startTick:r.startTick,durationTicks:r.durationTicks,midi:r.midi,velocity:r.velocity,channel:0,role:'harmony',origin:'pattern'})));
  }
  const editor = {
    id:'tab', version:'3.3.0',
    title:()=>state.title, playing:()=>playback.playing,
    // The native snapshot keeps the shared progression it was drawn from.
    snapshot:()=>({...serializeProjectState(),hostShared:hostProgression?deepClone(hostProgression):null}),
    // The shared progression with the chord part's notes linked to their chords, as Cube Dance exports it.
    // Tablature's own tracks never enter it.
    performance() {
      if (!hostProgression) return {format:'MusicStudioExchange',schemaVersion:'1.0.0',metadata:{ticksPerQuarter:960},
        sections:[],tracks:[],chords:[],noteEvents:[]};
      const mse=deepClone(hostProgression);
      const byChord=new Map(mse.chords.map(c=>[c.id,c]));
      const counts=new Map(), links=new Map();
      const notes=chordPart.map(r=>{
        const chord=byChord.get(r.cid), i=counts.get(r.cid)||0;
        counts.set(r.cid,i+1);
        const id='ne_'+r.cid+'_'+i;
        if (!links.has(r.cid)) links.set(r.cid,[]);
        links.get(r.cid).push(id);
        return {id,trackId:chord?.trackId||mse.tracks?.[0]?.id,sectionId:chord?.sectionId,chordId:r.cid,role:'performance',origin:'pattern',
          startTick:r.startTick,durationTicks:r.durationTicks,midi:r.midi,velocity:r.velocity,channel:0};
      });
      mse.chords=mse.chords.map(c=>links.has(c.id)?{...c,noteEventIds:links.get(c.id)}:c);
      mse.noteEvents=[...(mse.noteEvents||[]).filter(n=>!n.chordId),...notes];
      return mse;
    },
    // The shared chords, in the shape Circle of Fifths gives them.
    chords:()=>sharedChords().map(c=>({id:c.id,startTick:c.startTick||0,durationTicks:c.durationTicks||0,midi:sounding(c),
      asPlayed:!!c.asPlayed,style:'tab',symbol:String(c.symbol||'')})),
    load(text) {
      const doc=JSON.parse(text);
      // A native snapshot restores Tablature's whole project and the progression it was drawn from.
      if (doc && Array.isArray(doc.tracks) && !doc.format) {
        const {hostShared,...native}=doc;
        if (!tryRestoreFromJson(JSON.stringify(native))) throw Error('tab declined snapshot');
        hostProgression=hostShared||null;
        renderPart();
        return;
      }
      // Tablature's own tracks and their exact notes survive a new progression.
      const meta=ensureExchangeMeta();
      const owned=state.tracks.filter(t=>t.id!==CHORD_TRACK);
      const ownEvents=(meta.performanceEvents||[]).filter(e=>e.trackId!==CHORD_TRACK);
      const ownUnresolved=(meta.unresolvedNotes||[]).filter(e=>e.trackId!==CHORD_TRACK);
      // The editable progression goes through Tablature's own import, onto the chord track.
      const chords=(doc.chords||[]).map(({noteEventIds,derivedFromNoteEventIds,...c})=>({...c,trackId:CHORD_TRACK,resolvedMidiNotes:sounding(c)}));
      const result=ImportTransaction.commit({...doc,tracks:[{id:CHORD_TRACK,name:'Chords (linked)',role:'guitar',channel:0}],noteEvents:[],chords},
        {mode:'replace',trackMap:{[CHORD_TRACK]:'new_guitar'}});
      if (!result.ok) throw Error(result.error || 'tab declined import');
      hostProgression=deepClone(doc);
      const imported=chordTrack();
      imported.name='Chords (linked)';
      state.tracks=[imported,...owned];
      meta.performanceEvents=(meta.performanceEvents||[]).filter(e=>e.trackId===CHORD_TRACK).concat(ownEvents);
      meta.unresolvedNotes=(meta.unresolvedNotes||[]).filter(e=>e.trackId===CHORD_TRACK).concat(ownUnresolved);
      renderPart();
      syncControlsFromState();
    },
    setPatterns() { if (hostProgression) renderPart(); },
    // Meter lengths and the time signature follow in the meter task; the part is re-rendered here.
    setMeter() { if (hostProgression) renderPart(); },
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
  // Test and diagnostics handle. hostAudio is declared by the bridge, after this hook.
  window.__HARMONIA_TAB__={editor,chordTrack,hostedRows,get chordPart(){return chordPart},get hostAudio(){return hostAudio},get playback(){return playback}};

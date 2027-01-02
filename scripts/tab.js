  // Executed inside the Tablature Studio IIFE, after its original listeners are installed.
  // The shared progression plays on one linked chord track. Its sound is chordPart, the same
  // 960-PPQ rows Cube Dance, Tonnetz and Circle of Fifths render from the drawer patterns; the
  // tab beats on that track are only their written picture. The runtime patches make the
  // transport (buildMasterTimeline, via initRun) and the MIDI export (buildMidiBytes) play
  // chordPart in place of the chord track's beats. Tablature's own tracks play their own notes.
  // var, not let: patched standalone code may call these before this hook has run.
  var CHORD_TRACK='harmonia-chords', hostProgression=null, chordPart=[], hostFlags=[];
  // Hand edits: a chord's beats changed on the chord track, kept as exact 960-PPQ rows by cid. They play and
  // publish as played until sent back to a pattern. drawnSig is each chord's beats as last drawn, under drawnTs.
  var handEdits={}, keptTech={}, drawnSig=null, drawnTs=null, drawnRows=[], pendingPattern={}, capturing=false;
  const UNMATCHED='Not in new chord';
  const CAPO_MARK='Capo above this shape; fingering changed to keep the sound';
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
  const keyOf=c=>Harmonia.chordIds.of(c)||c.id, editOf=c=>handEdits[keyOf(c)];
  // A chord sent back to a pattern keeps its techniques on the rebuilt notes until the chord changes.
  const techSig=c=>[Math.round(c.startTick||0),Math.round(c.durationTicks||0),sounding(c).join()].join('/');
  // Each technique lands on an unused note at its onset, on its string or its pitch.
  function placeTech(notes,techs) {
    const out=notes.map(n=>({...n})), landed=[], missed=[];
    for (const t of techs) {
      const j=out.findIndex(n=>!n.tech && Math.abs(n.startTick-t.startTick)<120 && ((n.string && n.string===t.string) || n.midi===t.midi));
      if (j<0) { missed.push(t); continue; }
      out[j].tech=t.tech;
      landed.push(t);
    }
    return {notes:out,landed,missed};
  }
  // Rebuild the chord part from the shared chords and the drawer patterns, then redraw its picture.
  function renderPart(loose,minTicks,written) {
    captureEdits();
    chordPart=partRows();
    drawPart(loose,minTicks,written);
  }
  // A hand edit plays its rows; then an as-played chord its own notes, a pattern, or a block chord.
  function partRows(skip) {
    const rows=[];
    const own=hostProgression?.noteEvents||[];
    for (const chord of sharedChords()) {
      const start=Math.round(chord.startTick||0), durationTicks=Math.max(1,Math.round(chord.durationTicks||0));
      const midi=sounding(chord);
      // An as-played chord contributes its own notes, as they are.
      const played=chord.asPlayed ? own.filter(n=>n.chordId===chord.id) : [];
      const pattern=hostPatterns?.enabled && !chord.asPlayed ? pendingPattern[chord.id]||hostPatterns.byChord[chord.id] : null;
      const edit=skip===chord ? null : editOf(chord), k=keyOf(chord);
      let notes;
      if (edit) notes=edit.rows;
      else if (played.length) notes=played.map(n=>({startTick:n.startTick,durationTicks:n.durationTicks,midi:n.midi,velocity:n.velocity,
        ...(n.string ? {string:n.string,fret:n.fret} : {}),...(n.tech ? {tech:n.tech} : {})}));
      else if (pattern && midi.length) notes=Harmonia.patterns.renderChord({startTick:0,durationTicks,midi},pattern,hostPatterns.swing)
        .map(e=>({...e,startTick:e.startTick+start}));
      else notes=midi.map(m=>({startTick:start,durationTicks,midi:m,velocity:92}));
      if (!edit && keptTech[k]) {
        if (keptTech[k].sig!==techSig(chord)) delete keptTech[k];
        else notes=placeTech(notes,keptTech[k].techs).notes;
      }
      for (const n of notes) rows.push({cid:chord.id,startTick:Math.round(n.startTick),durationTicks:Math.max(1,Math.round(n.durationTicks)),
        midi:Math.round(n.midi),velocity:Math.max(1,Math.min(127,Math.round(n.velocity??92))),...(n.string ? {string:n.string,fret:n.fret} : {}),
        ...(n.tech ? {tech:n.tech} : {}),...(n.ghost ? {ghost:true} : {}),...(n.flag ? {flag:n.flag} : {})});
    }
    return rows;
  }
  // Each chord's span and written beats on the chord track, as a comparable signature.
  function sigs(track) {
    const out={}, beats=trackBeats(track);
    for (const c of sharedChords()) out[keyOf(c)]=c.startTick+'/'+c.durationTicks+':'+JSON.stringify(beats.filter(b=>b.startTick>=c.startTick && b.startTick<c.startTick+c.durationTicks)
      .flatMap(b=>(b.beat.notes||[]).map((n,s)=>n && [b.startTick,s,n.fret,n.tech||'',!!n.ghost]).filter(Boolean)));
    return out;
  }
  // Reads each chord whose beats changed since they were drawn back as its hand edit. A drawn note keeps its
  // exact timing and velocity; a new one takes its beat's. Back to the drawing with no technique, no edit.
  // A new meter re-lays the beats, and a moved chord spans other beats: neither is an edit, and the next
  // drawing follows them.
  function captureEdits() {
    if (capturing || !hostProgression || !drawnSig || drawnTs!==state.timeSig) return;
    const track=state.tracks.find(t=>t.id===CHORD_TRACK);
    if (!track) return;
    const now=sigs(track), beats=trackBeats(track);
    let changed=false;
    const reshaped=[];
    for (const c of sharedChords()) {
      const k=keyOf(c);
      const was=drawnSig[k];
      // A moved span is skipped: every path that moves one (stamp, setMeter, load) captures first, or its redraw
      // would overwrite the edit.
      if (now[k]===was || !was || was.split(':')[0]!==now[k].split(':')[0]) continue;
      changed=true;
      const rows=beats.filter(b=>b.startTick>=c.startTick && b.startTick<c.startTick+c.durationTicks).flatMap(b=>(b.beat.notes||[]).flatMap((n,s)=>{
        const midi=n ? getSoundingMidi(s,n.fret,track) : null;
        if (midi===null) return [];
        const i=/^hc_(\d+)$/.exec(n.eventId||'')?.[1], was=i!==undefined ? drawnRows[+i] : null;
        const ok=was && was.cid===c.id && Math.abs(was.startTick-b.startTick)<240;
        const dyn=dynamicToMidiVelocity(b.beat.dyn,{ghost:n.ghost,tech:n.tech});
        return [{startTick:ok?was.startTick:b.startTick,durationTicks:ok?was.durationTicks:b.durationTicks,midi,
          velocity:ok && !n.ghost ? was.velocity : dyn,string:s+1,fret:Number(n.fret),...(n.tech ? {tech:n.tech} : {}),...(n.ghost ? {ghost:true} : {})}];
      })).sort((a,b)=>a.startTick-b.startTick || a.midi-b.midi);
      const base=partRows(c).filter(r=>r.cid===c.id), plain=r=>[r.startTick,r.durationTicks,r.midi,r.velocity].join();
      const same=!rows.some(r=>r.tech || r.ghost) && rows.map(plain).sort().join('|')===base.map(plain).sort().join('|');
      // A new edit replaces what the chord was sent back with.
      delete keptTech[k];
      delete pendingPattern[c.id];
      const shape=!rows.length || same ? false : reshape(c,rows,track);
      if (shape) reshaped.push(c);
      if (!rows.length || same || shape) delete handEdits[k];
      else handEdits[k]={rows,techniques:[...new Set(rows.map(r=>r.tech).filter(Boolean))]};
    }
    drawnSig=now;
    if (changed) chordPart=partRows();
    // A new shape is drawn again, its notes now the chord's rather than loose.
    if (reshaped.length) drawPart(readLoose().filter(r=>!reshaped.some(c=>r.startTick>=c.startTick && r.startTick<c.startTick+c.durationTicks)));
  }
  // An edit that keeps the chord's notes, one fret on each string, is a new shape for the chord: the chord
  // takes it as its fingering, so every editor shows and plays it. Kept only when the chord's own part then
  // plays exactly what was written; new notes, a technique, or a tuning off standard stay a hand edit.
  function reshape(c,rows,track) {
    if (track.type==='bass' || rows.some(r=>r.tech || r.ghost)) return false;
    if ([...getTrackTuning(track).midi].reverse().join()!=='40,45,50,55,59,64') return false;
    const byString=new Map();
    for (const r of rows) byString.set(r.string,new Set([...(byString.get(r.string)||[]),r.fret]));
    if ([...byString.values()].some(f=>f.size>1)) return false;
    const capo=Number(state.capo||0), midis=[...new Set(rows.map(r=>r.midi))].sort((a,b)=>a-b);
    if (midis.length!==byString.size) return false;
    const frets=[6,5,4,3,2,1].map(n=>byString.has(n) ? [...byString.get(n)][0]+capo : null);
    const pcs=list=>[...new Set(list.map(m=>((m%12)+12)%12))].sort((a,b)=>a-b).join();
    if (pcs(midis)!==pcs(sounding(c))) return false;
    const rec=ChordRecognitionEngine.recognize(midis), was=deepClone(c);
    Object.assign(c,{symbol:rec.symbol,rootPitchClass:rec.rootPitchClass,bassPitchClass:rec.bassPitchClass,quality:rec.quality,
      pitchClasses:rec.pitchClasses,resolvedMidiNotes:midis,inversion:rec.inversion,voicingMode:'exact_midi',
      extensions:{...c.extensions,harmonia:{...c.extensions?.harmonia,
        fingered:Harmonia.fingering.record({midis,frets,key:Harmonia.fingering.chordKey(rec.pitchClasses,midis[0])})}}});
    delete c.extensions.harmonia.shape;
    // A strum spreads the chord's notes a few ticks apart, so each note need only land near where it was written.
    const order=list=>[...list].sort((a,b)=>a.midi-b.midi || a.startTick-b.startTick), own=order(partRows(c).filter(r=>r.cid===c.id));
    if (own.length===rows.length && order(rows).every((r,i)=>r.midi===own[i].midi && Math.abs(r.startTick-own[i].startTick)<240
      && Math.abs(r.startTick+r.durationTicks-own[i].startTick-own[i].durationTicks)<240)) return true;
    for (const key of Object.keys(c)) delete c[key];
    Object.assign(c,was);
    return false;
  }
  // Moves a hand edit's notes to a new chord: each takes the new chord's tone at its old tone's index, in the
  // nearest octave. A note in no old tone, or past the new chord's tones, keeps its pitch and is marked.
  function retarget(rows,oldMidis,newMidis) {
    const pcs=m=>[...new Set([...m].sort((a,b)=>a-b).map(x=>((Math.round(x)%12)+12)%12))];
    const from=pcs(oldMidis), to=pcs(newMidis);
    return rows.map(r=>{
      const {flag,...row}=r, i=from.indexOf(((r.midi%12)+12)%12);
      if (i<0 || i>=to.length) return {...row,flag:UNMATCHED};
      const d=((to[i]-from[i])%12+18)%12-6, out={...row,midi:r.midi+d};
      if (out.string) {
        const fret=Number(out.fret)+d;
        if (fret>=0 && fret<=24) out.fret=fret; else { delete out.string; delete out.fret; }
      }
      return out;
    });
  }
  // Each chord's shape on the chord track, frets low E to high E above the capo. A fingered chord keeps
  // its record's frets, moved under the capo, and an unfingered one its shape hint; one the capo passes, or
  // one with neither, takes the lowest playable shape of its sounding notes. The record and the sound are never changed here.
  function shapes(track) {
    const capo=track.type==='bass'?0:Number(state.capo||0);
    const low=[...getTrackTuning(track).midi].reverse(), lifted=low.map(m=>m+capo);
    const standard=low.join()==='40,45,50,55,59,64', out=new Map();
    hostFlags=[];
    sharedChords().forEach((chord,i)=>{
      const rec=chord.extensions?.harmonia?.fingered;
      let frets=null;
      if (standard && Array.isArray(rec?.frets) && rec.frets.length===low.length) {
        frets=rec.frets.map(f=>f===null||f===undefined?null:f-capo);
        if (frets.some(f=>f!==null && f<0)) { frets=null; hostFlags.push(i+1); }
      }
      // An unfingered chord keeps the place on the neck its editor showed, while it plays the same notes.
      const hint=!rec && standard ? Harmonia.fingering.shapeFor(chord,sounding(chord)) : null;
      if (hint) frets=hint.map(f=>f===null?null:f-capo);
      if (hint && frets.some(f=>f!==null && f<0)) frets=null;
      frets||=Harmonia.fingering.mapFrets(sounding(chord),{strings:lifted,maxFret:15});
      if (frets) out.set(chord.id,frets);
    });
    return {byChord:out,lifted};
  }
  // The capo marker beside Tablature's capo control, naming the chords re-fingered under it.
  function showFlags() {
    const select=document.getElementById('capoSelect');
    let flag=document.getElementById('hostCapoFlag');
    if (!flag && select) {
      flag=Object.assign(document.createElement('span'),{id:'hostCapoFlag'});
      flag.style.cssText='font-size:11px;margin:0 6px;opacity:.85;align-self:center';
      select.after(flag);
    }
    if (!flag) return;
    flag.textContent=hostFlags.length ? (hostFlags.length>1?'Chords ':'Chord ')+hostFlags.join(', ')+': '+CAPO_MARK : '';
    flag.hidden=!hostFlags.length;
  }
  // The written picture of the chord part, on the 48-per-quarter tab grid (20 ticks per step), with the
  // notes written on the chord track outside any chord (loose) kept where they are. written: the measures as
  // the user wrote them, kept wherever no chord is drawn from a pattern.
  // Onsets within 120 ticks (a 32nd at 960 PPQ) of a group's first note (a strum's spread) share one beat. Display only.
  function drawPart(loose,minTicks=0,written=null) {
    if (!hostProgression) return;
    captureEdits();
    loose??=readLoose();
    const track=chordTrack(), meta=ensureExchangeMeta();
    const sorted=[...chordPart,...loose].sort((a,b)=>a.startTick-b.startTick || a.midi-b.midi);
    const {byChord,lifted}=shapes(track), display=[];
    // A note sits on its shape's string; Tablature's own import keeps those frets (preserve_tab).
    const place=row=>{
      if (row.string) return {string:row.string,fret:row.fret};
      const frets=byChord.get(row.cid), s=frets ? frets.findIndex((f,i)=>f!==null && lifted[i]+f===row.midi) : -1;
      return s<0 ? {string:null,fret:null} : {string:lifted.length-s,fret:frets[s]};
    };
    let head=null, at=0;
    sorted.forEach((row,i)=>{
      if (head===null || row.startTick-head>=120) { head=row.startTick; at=Math.round(head/MSE_TICK_SCALE)*MSE_TICK_SCALE; }
      const end=Math.round((row.startTick+row.durationTicks)/MSE_TICK_SCALE)*MSE_TICK_SCALE;
      display.push({id:'hc_'+i,trackId:CHORD_TRACK,chordId:row.cid,startTick:at,durationTicks:Math.max(MSE_TICK_SCALE,end-at),
        midi:row.midi,velocity:row.velocity,channel:0,role:'melody_harmony',origin:'pattern',...place(row),articulation:row.tech||(row.ghost?'ghost':'')});
    });
    const totalTicks=Math.max(minTicks,...sharedChords().map(c=>(c.startTick||0)+(c.durationTicks||0)),...loose.map(r=>r.startTick+r.durationTicks));
    const built=ImportTransaction.buildMeasuresFromNotes(display,track,state.timeSig,meta.sections||[],{totalTicks,fingeringMode:'preserve_tab'});
    const bar=getMeasureCapacityTicks(state.timeSig)*MSE_TICK_SCALE, played=new Set(keptChords().map(c=>c.id));
    const drawn=new Set(chordPart.filter(r=>!played.has(r.cid)).map(r=>Math.floor(r.startTick/bar)));
    track.measures=built.measures.map((m,mi)=>written?.[mi] && !drawn.has(mi) ? written[mi] : m);
    meta.performanceEvents=(meta.performanceEvents||[]).filter(e=>e.trackId!==CHORD_TRACK).concat(display);
    meta.unresolvedNotes=(meta.unresolvedNotes||[]).filter(e=>e.trackId!==CHORD_TRACK);
    syncTrackMeasureLengths();
    drawnRows=sorted;
    drawnSig=sigs(track);
    drawnTs=state.timeSig;
    capturing=true;
    try { renderAll(); } finally { capturing=false; }
    showFlags();
  }
  // The chord track's sounding rows, or null for any track that plays its own notes.
  const hostedRows=trackId=>hostProgression && trackId===CHORD_TRACK ? (captureEdits(),chordPart.concat(readLoose())) : null;
  // Chords written in Tablature. A stamp is a beat group on the chord track marked as one chord: it joins
  // the shared progression as played, sounding exactly its written notes, with its frets as its fingering.
  const playedChords=()=>sharedChords().filter(c=>c.asPlayed);
  // Chords whose notes are written: as played, or hand-edited. Their beats are never loose.
  const keptChords=()=>sharedChords().filter(c=>c.asPlayed || editOf(c));
  const inPlayed=t=>keptChords().some(c=>t>=c.startTick && t<c.startTick+c.durationTicks);
  // The chord track's beats at their absolute 960-PPQ starts.
  function trackBeats(track) {
    const cap=getMeasureCapacityTicks(state.timeSig), out=[];
    (track.measures||[]).forEach((m,mi)=>{
      let cursor=0;
      (m.beats||[]).forEach((beat,bi)=>{
        const d=beatDurationTicks(beat);
        out.push({mi,bi,beat,startTick:(mi*cap+cursor)*MSE_TICK_SCALE,durationTicks:d*MSE_TICK_SCALE});
        cursor+=d;
      });
    });
    return out;
  }
  // A beat's written notes as sounding rows; string 1 is the highest.
  const beatRows=(b,track)=>(b.beat.notes||[]).flatMap((n,s)=>{
    const midi=n ? getSoundingMidi(s,n.fret,track) : null;
    return midi===null ? [] : [{startTick:b.startTick,durationTicks:b.durationTicks,midi,
      velocity:dynamicToMidiVelocity(b.beat.dyn,{ghost:n.ghost,tech:n.tech}),string:s+1,fret:Number(n.fret),chordId:n.chordId,
      ...(n.tech ? {tech:n.tech} : {})}];
  });
  // Notes written on the chord track in no chord. They sound where they are written and join no chord.
  function readLoose() {
    const track=state.tracks.find(t=>t.id===CHORD_TRACK);
    if (!track) return [];
    return trackBeats(track).filter(b=>!inPlayed(b.startTick)).flatMap(b=>beatRows(b,track))
      .filter(r=>!r.chordId).map(({chordId,...r})=>({cid:null,...r}));
  }
  // Marks beats from..to (exclusive; to the measure's end when omitted) of measure mIdx as one chord. A chord
  // already starting there is re-marked in place and keeps its ids; chords starting inside are replaced and
  // one overlapping from before ends where this one begins. Null when the beats hold no notes.
  function stamp({mIdx,from=0,to}) {
    captureEdits();
    const track=chordTrack();
    const picked=trackBeats(track).filter(b=>b.mi===mIdx && b.bi>=from && (to===undefined || to===null || b.bi<to));
    const rows=picked.flatMap(b=>beatRows(b,track));
    if (!rows.length) return null;
    const start=picked[0].startTick, end=picked[picked.length-1].startTick+picked[picked.length-1].durationTicks;
    const midis=[...new Set(rows.map(r=>r.midi))].sort((a,b)=>a-b), rec=ChordRecognitionEngine.recognize(midis);
    const capo=track.type==='bass'?0:Number(state.capo||0);
    const standard=[...getTrackTuning(track).midi].reverse().join()==='40,45,50,55,59,64';
    // Frets low E to high E, above the nut: each string's first written fret plus the capo.
    const frets=standard ? [6,5,4,3,2,1].map(n=>{const r=rows.find(x=>x.string===n); return r ? r.fret+capo : null;}) : null;
    const fingered=Harmonia.fingering.record({midis,frets,key:Harmonia.fingering.chordKey(rec.pitchClasses,midis[0])});
    const minTicks=(track.measures||[]).length*getMeasureCapacityTicks(state.timeSig)*MSE_TICK_SCALE;
    const [num,den]=String(state.timeSig||'4/4').split('/').map(Number);
    hostProgression||={format:'MusicStudioExchange',schemaVersion:'1.0.0',metadata:{ticksPerQuarter:960,timeSignature:{numerator:num||4,denominator:den||4}},
      sections:[],tracks:[{id:CHORD_TRACK,name:'Chords (linked)',role:'guitar',channel:0}],chords:[],noteEvents:[]};
    const prev=deepClone(hostProgression.chords||[]), same=sharedChords().find(c=>(c.startTick||0)===start), gone=new Set();
    const kept=sharedChords().filter(c=>{
      if (c===same) return false;
      const at=c.startTick||0;
      if (at>=start && at<end) { gone.add(c.id); return false; }
      if (at<start && at+(c.durationTicks||0)>start) {
        c.durationTicks=start-at;
        const e=editOf(c);
        if (e) e.rows=e.rows.filter(r=>r.startTick<start).map(r=>r.startTick+r.durationTicks>start ? {...r,durationTicks:start-r.startTick} : r);
        if (e && !e.rows.length) delete handEdits[keyOf(c)];
      }
      return true;
    });
    const ids=new Set((hostProgression.chords||[]).map(c=>c.id));
    let n=1;
    while (ids.has('tc_'+n)) n++;
    const id=same?.id||'tc_'+n;
    const {noteEventIds,derivedFromNoteEventIds,...base}=same||{};
    const chord={...base,id,trackId:base.trackId||CHORD_TRACK,startTick:start,durationTicks:end-start,symbol:rec.symbol,
      rootPitchClass:rec.rootPitchClass,bassPitchClass:rec.bassPitchClass,quality:rec.quality,pitchClasses:rec.pitchClasses,
      resolvedMidiNotes:midis,inversion:rec.inversion,voicingMode:'exact_midi',asPlayed:true,
      extensions:{...base.extensions,harmonia:{...base.extensions?.harmonia,fingered}}};
    gone.add(id);
    for (const c of sharedChords()) if (gone.has(c.id)) { delete handEdits[keyOf(c)]; delete keptTech[keyOf(c)]; }
    const earlier=new Set(kept.filter(c=>c.asPlayed).map(c=>c.id));
    const notes=rows.map((r,i)=>({id:'tn_'+id+'_'+i,trackId:chord.trackId,chordId:id,startTick:r.startTick,durationTicks:r.durationTicks,
      midi:r.midi,velocity:r.velocity,channel:0,role:'performance',origin:'tablature',string:r.string,fret:r.fret,
      ...(r.tech ? {tech:r.tech} : {})}));
    hostProgression.noteEvents=(hostProgression.noteEvents||[]).filter(e=>!gone.has(e.chordId) &&
      !(earlier.has(e.chordId) && e.startTick>=start)).concat(notes);
    const next=[...kept,chord].sort((a,b)=>(a.startTick||0)-(b.startTick||0));
    hostProgression.chords=Harmonia.chordIds.carry(prev,next).chords;
    hostCids.remember(hostProgression);
    renderPart(undefined,minTicks,track.measures);
    freshHistory();
    const made=hostProgression.chords.find(c=>c.id===id);
    return {cid:Harmonia.chordIds.of(made),midis:[...midis],frets:frets&&[...frets]};
  }
  const stamps=()=>playedChords().map(c=>({cid:Harmonia.chordIds.of(c),startTick:c.startTick,durationTicks:c.durationTicks,
    symbol:String(c.symbol||''),midis:[...(c.resolvedMidiNotes||[])],frets:c.extensions?.harmonia?.fingered?.frets??null}));
  // The toolbar's Mark as chord: the selected beat to the end of its measure, or to the next chord written here.
  function markChord() {
    const track=getActiveTrack();
    if (track?.id!==CHORD_TRACK) return;
    const {mIdx,bIdx}=state.selected, beats=trackBeats(track).filter(b=>b.mi===mIdx), at=beats[bIdx]?.startTick;
    if (at===undefined) return;
    const stop=Math.min(Infinity,...playedChords().map(c=>c.startTick).filter(t=>t>at));
    const to=beats.findIndex(b=>b.startTick>=stop);
    const made=stamp({mIdx,from:bIdx,to:to<0?undefined:to});
    if (!made) return;
    clampSelection();
    renderAll();
  }
  // A hand edit back to a drawer pattern: its rhythm, chord-tone degrees and strum directions, on the
  // pattern grid. What a pattern cannot hold stays in the tab, and the report names it.
  const TECH_NAMES={h:'hammer-on',p:'pull-off','/':'slide','\\':'slide',b:'bend','~':'vibrato',pm:'palm mute',harm:'harmonic'};
  function toPattern(chord,rows) {
    const P=Harmonia.patterns, [num,den]=String(state.timeSig||'4/4').split('/').map(Number), meter=[num||4,den||4];
    const start=Math.round(chord.startTick||0), dur=Math.max(1,Math.round(chord.durationTicks||0));
    const offs=rows.map(r=>r.startTick-start);
    const subdiv=offs.every(o=>o%480===0) ? '8' : offs.every(o=>o%320===0) ? '3' : '16';
    const bar=P.beatsPerBar(meter)*P.PPQ, bars=Math.max(1,Math.ceil(dur/bar)), step=P.PPQ/P.stepsPerBeat(subdiv);
    const n=Math.round(bars*bar/step), steps=Array(n).fill('.'), accents=Array(n).fill(1), tones=sounding(chord);
    const groups=[];
    for (const r of [...rows].sort((a,b)=>a.startTick-b.startTick)) {
      const g=groups[groups.length-1];
      if (g && r.startTick-g.at<120) g.rows.push(r); else groups.push({at:r.startTick,rows:[r]});
    }
    let until=-1;
    for (const g of groups) {
      const i=Math.round((g.at-start)/step);
      if (i<0 || i>=n) continue;
      const byTime=[...g.rows].sort((a,b)=>a.startTick-b.startTick), pitches=byTime.map(r=>r.midi);
      if (g.rows.length>1) steps[i]=byTime[0].startTick<byTime[byTime.length-1].startTick && pitches[0]>pitches[pitches.length-1] ? 'U' : 'D';
      else { const t=tones.indexOf(g.rows[0].midi); steps[i]=t>=0 && t<4 ? String(t+1) : 'T'; }
      const v=Math.max(...g.rows.map(r=>r.velocity));
      accents[i]=v>=110 ? 2 : v<=70 ? 0 : 1;
      until=Math.max(until,i+Math.max(1,Math.round(Math.max(...g.rows.map(r=>r.durationTicks))/step)));
      for (let j=i+1;j<Math.min(n,until);j++) steps[j]='-';
    }
    return {v:1,meter,subdiv,bars,steps,accents,presetId:null,name:'From tab'};
  }
  var sendReport='';
  function sendToPattern(k) {
    captureEdits();
    const chord=sharedChords().find(c=>keyOf(c)===k || c.id===k), edit=chord && editOf(chord);
    if (!edit) return null;
    const pattern=toPattern(chord,edit.rows), key=keyOf(chord);
    const techs=edit.rows.filter(r=>TECH_NAMES[r.tech]).map(r=>({startTick:r.startTick,string:r.string,midi:r.midi,tech:r.tech}));
    delete handEdits[key];
    delete keptTech[key];
    if (chord.asPlayed) {
      chord.asPlayed=false;
      hostProgression.noteEvents=(hostProgression.noteEvents||[]).filter(n=>n.chordId!==chord.id);
    }
    pendingPattern[chord.id]=pattern;
    const {landed,missed}=placeTech(partRows().filter(r=>r.cid===chord.id),techs);
    if (landed.length) keptTech[key]={sig:techSig(chord),techs:landed};
    renderPart();
    freshHistory();
    const names=list=>[...new Set(list.map(t=>TECH_NAMES[t.tech]))], kept=names(landed), lost=names(missed);
    sendReport='Sent to pattern'+(kept.length ? '. Kept in tab: '+kept.join(', ') : '')+(lost.length ? '. Not kept: '+lost.join(', ') : '');
    showSend();
    return {pattern,kept,lost};
  }
  // Chord-part notes play exactly as rendered: no Tablature swing or humanize on top of the pattern's.
  const hostExact=ev=>!!hostProgression && ev?.trackId===CHORD_TRACK;
  // The resolved performance with the chord track's tab beats replaced by the chord part.
  function hostNoteEvents(list) {
    const rows=hostedRows(CHORD_TRACK);
    if (!rows) return list;
    // Each note names the beat it sounds in, so the playhead steps through an arpeggio note by note.
    const beats=trackBeats(chordTrack());
    const beatAt=t=>{let hit=null; for (const b of beats) { if (b.startTick>t) break; hit=b; } return hit && t<hit.startTick+hit.durationTicks ? hit : null;};
    return (list||[]).filter(e=>e.trackId!==CHORD_TRACK).concat(rows.map((r,i)=>{const b=beatAt(r.startTick);return {id:'hc_'+i,trackId:CHORD_TRACK,chordId:r.cid,
      startTick:r.startTick,durationTicks:r.durationTicks,midi:r.midi,velocity:r.velocity,channel:0,role:'harmony',origin:'pattern',
      ...(b ? {measureIndex:b.mi,beatIndex:b.bi} : {})};}));
  }
  // Tablature's own tracks slide with the shared chords they were written over (site/shell/tab-slide.js).
  // Slide flags name each note that no longer fits where it was written: kept, never removed.
  var slideFlags=[];
  const slideChords=mse=>(mse?.chords||[]).map(c=>({cid:Harmonia.chordIds.of(c)||c.id,
    startTick:Math.round(c.startTick||0),durationTicks:Math.round(c.durationTicks||0)}));
  // The owned tracks as absolute 960-PPQ events, read through Tablature's measure layout under meter ts:
  // a written beat (all its strings), a drum hit, or an off-grid or unresolved note.
  function ownedEvents(ts) {
    const cap=getMeasureCapacityTicks(ts), meta=ensureExchangeMeta(), out=[];
    const bars=ProjectDurationResolver.getProjectMeasureCount(state.tracks,ts);
    for (const tr of state.tracks) {
      if (tr.id===CHORD_TRACK) continue;
      if (tr.type==='percussion') {
        // gen: the hit comes from the track's patterns (a generated hit has no eventSource) or a measure override.
        for (const e of TimelineResolver.extractPercussionNoteEvents(tr,bars,ts))
          out.push({...e,trackId:tr.id,drum:true,kind:'drum',gen:!e.eventSource || e.eventSource==='override'});
        continue;
      }
      (tr.measures||[]).forEach((m,mi)=>{
        let cursor=0;
        (m.beats||[]).forEach((beat,bi)=>{
          const d=beatDurationTicks(beat);
          if ((beat.notes||[]).some(Boolean)) out.push({id:tr.id+'/m'+mi+'b'+bi,trackId:tr.id,kind:'beat',beat,mi,
            startTick:(mi*cap+cursor)*MSE_TICK_SCALE,durationTicks:d*MSE_TICK_SCALE});
          cursor+=d;
        });
      });
    }
    for (const [kind,list] of [['nonGrid',meta.performanceEvents],['unresolved',meta.unresolvedNotes]])
      for (const e of list||[]) if (e && e.trackId!==CHORD_TRACK && (kind==='unresolved' || e.nonGrid))
        out.push({id:e.id,trackId:e.trackId,kind,ref:e,startTick:Math.round(e.startTick||0),durationTicks:Math.round(e.durationTicks||0)});
    return out;
  }
  // Moves the owned tracks from the chords they were written over to the new ones. before is ownedEvents
  // under fromTs, read before the new progression arrived; the tracks are re-laid under state.timeSig.
  function slideOwned(before,oldChords,newChords,fromTs) {
    const toTs=state.timeSig, barTicks=TimelineResolver.measureTicksMse(toTs);
    const {notes,flags}=Harmonia.tabSlide.apply(oldChords,newChords,before,{barTicks});
    const meta=ensureExchangeMeta(), out=[];
    const flag=(reason,e,startTick,cid)=>out.push({reason,trackId:e.trackId,id:e.id,startTick,...(cid!==undefined ? {cid} : {})});
    for (const f of flags) flag(f.reason,{trackId:notes[f.index].trackId,id:notes[f.index].id},f.startTick,f.cid);
    const fromCap=getMeasureCapacityTicks(fromTs), toCap=getMeasureCapacityTicks(toTs);
    const fromBar=fromCap*MSE_TICK_SCALE, toBar=toCap*MSE_TICK_SCALE;
    const byTrack=new Map();
    notes.forEach((n,i)=>{
      const src=n.repeatOf!==undefined ? before[n.repeatOf] : before[i];
      const e={...n,delta:n.startTick-src.startTick,copy:n.repeatOf!==undefined};
      if (!byTrack.has(n.trackId)) byTrack.set(n.trackId,[]);
      byTrack.get(n.trackId).push(e);
    });
    // An off-grid or unresolved note keeps its absolute time.
    for (const e of notes) if (e.kind==='nonGrid' || e.kind==='unresolved') e.ref.startTick=e.startTick;
    const authById=new Map((meta.performanceEvents||[]).filter(e=>e?.id).map(e=>[e.id,e]));
    // An exact start is read relative to its measure (the resolver's rule); it moves with its beat.
    const moveExact=(t,oldMi,delta)=>{ const abs=t+(oldMi-Math.floor(t/fromBar))*fromBar; return abs+delta; };
    // A drum groove is bar-relative: its patterns and measure overrides stay on Tablature's bar grid and
    // regenerate under the new meter; only its arrangement is resized to the new length. Imported and
    // edited hits slide with their chords, each keeping every field it had.
    const otherBars=ProjectDurationResolver.getProjectMeasureCount(state.tracks.filter(t=>t.id!==CHORD_TRACK &&
      !(t.type==='percussion' && (!t.percussionSourceMode || t.percussionSourceMode==='generated' || t.percussionSourceMode==='hybrid'))),toTs);
    const chordEnd=Math.max(0,...newChords.map(c=>(c.startTick||0)+(c.durationTicks||0)));
    const slideDrums=(tr,drums)=>{
      const mode=tr.percussionSourceMode||'generated', imp=drums.filter(e=>!e.gen);
      let target=Math.max(1,otherBars,Math.ceil(chordEnd/toBar));
      if (imp.some(e=>e.delta || e.copy) || (mode!=='generated' && fromCap!==toCap)) {
        let k=0;
        const origImp=new Map((tr.importedPercussionEvents||[]).map((ev,i)=>[ev?.id || 'ne_'+tr.id+'_imp_'+i,ev]));
        tr.importedPercussionEvents=imp.map(({delta,copy,drum,kind,repeatOf,gen,...hit})=>{
          const srcId=copy ? before[repeatOf].id : hit.id, id=copy ? srcId+'~r'+(++k) : hit.id, orig=origImp.get(srcId);
          return orig ? {...deepClone(orig),id:copy ? id : orig.id,startTick:hit.startTick}
            : ImportTransaction.buildPercussionTrackFromNotes(tr.id,tr.name,[{...hit,id}],toTs,1).importedPercussionEvents[0];
        }).sort((a,b)=>a.startTick-b.startTick || a.midi-b.midi || String(a.id).localeCompare(String(b.id)));
        const impBars=Math.max(1,...tr.importedPercussionEvents.map(e=>Math.ceil((e.startTick+Math.max(1,e.durationTicks||1))/toBar)));
        tr.importedTotalMeasures=impBars;
        if (mode==='imported_events' || mode==='edited_events') target=Math.max(target,impBars);
      }
      if (mode==='imported_events' || mode==='edited_events') {
        while ((tr.measures||[]).length && tr.measures.length<target) tr.measures.push(makeEmptyMeasure(0,{},0));
        return;
      }
      if (mode==='hybrid') target=Math.max(target,tr.importedTotalMeasures||0);
      // The arrangement stays as written: a shorter song only clips where the groove stops (generatedRegion,
      // whose hostEnd also caps the track's measure count), so the segments past it play again when the song
      // grows back. The last segment is extended only when the whole arrangement is shorter than the song.
      const arr=Array.isArray(tr.arrangement) ? tr.arrangement : [];
      const diff=target-arr.reduce((a,seg)=>a+(seg.bars||1)*(seg.repeat||1),0);
      if (diff>0 && arr.length) {
        const seg=arr[arr.length-1];
        if ((seg.repeat||1)>1) arr.push({...deepClone(seg),id:'arr_'+Math.random().toString(36).slice(2,9),bars:diff,repeat:1});
        else seg.bars=(seg.bars||1)+diff;
      }
      const from=tr.generatedRegion?.startMeasure||0;
      tr.generatedRegion={startMeasure:Math.min(from,target),endMeasure:target,hostEnd:true};
      while ((tr.measures||[]).length && tr.measures.length<target) tr.measures.push(makeEmptyMeasure(0,{},0));
    };
    for (const tr of state.tracks) {
      if (tr.id===CHORD_TRACK) continue;
      const list=byTrack.get(tr.id)||[];
      if (tr.type==='percussion') {
        slideDrums(tr,list.filter(e=>e.kind==='drum'));
        continue;
      }
      const beats=list.filter(e=>e.kind==='beat');
      if (fromCap===toCap && !beats.some(e=>e.delta)) continue;
      const strings=tr.strings||6, measures=[], cursor=[];
      const measure=mi=>{
        while (measures.length<=mi) {
          const i=measures.length;
          measures.push({cues:deepClone(tr.measures?.[i]?.cues||makeEmptyMeasure(0).cues),beats:[]});
          cursor.push(0);
        }
        return measures[mi];
      };
      const rests=(m,ticks)=>{ for (const s of decomposeTicksToDurations(ticks)) m.beats.push({...makeEmptyBeat(s.duration,strings),dotted:s.dotted,triplet:s.triplet}); };
      const fits=ticks=>decomposeTicksToDurations(ticks).reduce((a,s)=>a+s.ticks,0)===ticks;
      // A note that cannot be written on the grid plays on, off the grid, where it slid to.
      const offGrid=e=>{
        e.beat.notes.forEach((n,s)=>{
          if (!n || n.fret===null || n.fret===undefined || n.fret==='m') return;
          const midi=PitchResolver.soundingMidi(s,n.fret,tr);
          if (midi===null) return;
          const linked=n.eventId ? authById.get(n.eventId) : null;
          const id=n.eventId || ('ng_'+tr.id+'_'+e.startTick+'_'+s);
          const start=linked ? moveExact(linked.startTick,e.mi,e.delta) : Number.isFinite(n.exactStartTick) ? moveExact(n.exactStartTick,e.mi,e.delta) : e.startTick;
          const ev={...(linked?deepClone(linked):{}),id,trackId:tr.id,startTick:Math.max(0,Math.round(start)),
            durationTicks:Math.max(1,Math.round(linked?.durationTicks||n.exactDurationTicks||e.durationTicks)),midi,
            velocity:Math.round(linked?.velocity||n.exactVelocity||dynamicToMidiVelocity(e.beat.dyn,{ghost:n.ghost,tech:n.tech})),
            channel:tr.type==='bass'?1:0,role:tr.type==='bass'?'bass':'melody_harmony',origin:linked?.origin||'tablature',
            string:s+1,fret:Number(n.fret),articulation:n.tech||(n.ghost?'ghost':''),nonGrid:true};
          if (linked) Object.assign(linked,ev); else { meta.performanceEvents.push(ev); authById.set(id,ev); }
        });
        flag('off-grid',e,e.startTick);
      };
      beats.sort((a,b)=>a.startTick-b.startTick).forEach(e=>{
        const mi=Math.floor(e.startTick/toBar), at=(e.startTick-mi*toBar)/MSE_TICK_SCALE;
        const m=measure(mi), beat=deepClone(e.beat), gap=at-cursor[mi];
        if (!Number.isInteger(at) || gap<0 || !fits(gap)) return offGrid(e);
        let d=beatDurationTicks(beat);
        // A beat the bar line now cuts is written to the bar line and still sounds its full length.
        if (at+d>toCap) {
          const room=decomposeTicksToDurations(toCap-at)[0];
          if (!room) return offGrid(e);
          Object.assign(beat,{duration:room.duration,dotted:room.dotted,triplet:room.triplet});
          beat.notes.forEach(n=>{ if (n && !n.eventId) { n.exactDurationTicks=n.exactDurationTicks||e.durationTicks; n.durationEdited=false; } });
          d=room.ticks;
        }
        beat.notes.forEach(n=>{
          if (!n) return;
          if (Number.isFinite(n.exactStartTick)) n.exactStartTick=Math.max(0,moveExact(n.exactStartTick,e.mi,e.delta));
          const linked=n.eventId ? authById.get(n.eventId) : null;
          if (linked && !linked.nonGrid) linked.startTick=Math.max(0,moveExact(linked.startTick,e.mi,e.delta));
        });
        rests(m,gap);
        m.beats.push(beat);
        cursor[mi]=at+d;
      });
      measure(Math.max(0,(tr.measures||[]).length-1));
      measures.forEach((m,i)=>rests(m,toCap-cursor[i]));
      tr.measures=measures;
    }
    slideFlags=out;
  }
  // The shared chord ids this editor imported, re-attached on export (site/shell/chord-ids.js).
  const hostCids=Harmonia.chordIds.track();
  // A host load is a new starting point, not an undoable step: Tablature's undo restores its tracks but
  // not the progression, so undo past a load would draw one progression and sound another.
  function freshHistory() {
    undoStack.length=0;
    redoStack.length=0;
    updateUndoRedoBtns();
  }
  const editor = {
    id:'tab', version:'3.3.0',
    title:()=>state.title, playing:()=>playback.playing,
    // The native snapshot: Tablature's own saved project, carrying the shared progression it was drawn
    // from in its extensions, the cids it imported, and the chord track's hand edits.
    // It has no savedAt (the workspace head dates it), so the same project always gives the same snapshot.
    snapshot() {
      captureEdits();
      const native=deepClone(serializeProjectState());
      delete native.savedAt;
      native.exchangeMeta.extensions={...native.exchangeMeta.extensions,harmonia:{hostShared:hostProgression?deepClone(hostProgression):null}};
      // owned: whether its own tracks hold anything, so an untouched Tablature never starts the shared song.
      const owned=ownedEvents(state.timeSig||'4/4').length>0;
      return {v:1,native,cids:hostCids.save(),handEdits:deepClone(handEdits),keptTech:deepClone(keptTech),owned};
    },
    // The shared progression with the chord part's notes linked to their chords, as Cube Dance exports it.
    // Tablature's own tracks never enter it. A hand-edited chord goes as played, with its edited notes.
    performance() {
      captureEdits();
      // No chords yet: an empty progression in Tablature's meter, which its own tracks are written in.
      const [num,den]=String(state.timeSig||'4/4').split('/').map(Number);
      if (!hostProgression) return {format:'MusicStudioExchange',schemaVersion:'1.0.0',metadata:{ticksPerQuarter:960,
        timeSignature:{numerator:num||4,denominator:den||4}},sections:[],tracks:[],chords:[],noteEvents:[]};
      const mse=deepClone(hostProgression);
      mse.chords=mse.chords.map(c=>editOf(c) ? {...c,asPlayed:true} : c);
      const byChord=new Map(mse.chords.map(c=>[c.id,c]));
      const counts=new Map(), links=new Map();
      const notes=chordPart.map(r=>{
        const chord=byChord.get(r.cid), i=counts.get(r.cid)||0;
        counts.set(r.cid,i+1);
        const id='ne_'+r.cid+'_'+i;
        if (!links.has(r.cid)) links.set(r.cid,[]);
        links.get(r.cid).push(id);
        return {id,trackId:chord?.trackId||mse.tracks?.[0]?.id,sectionId:chord?.sectionId,chordId:r.cid,role:'performance',origin:chord?.asPlayed?'tablature':'pattern',
          startTick:r.startTick,durationTicks:r.durationTicks,midi:r.midi,velocity:r.velocity,channel:0};
      });
      mse.chords=mse.chords.map(c=>links.has(c.id)?{...c,noteEventIds:links.get(c.id)}:c);
      mse.noteEvents=[...(mse.noteEvents||[]).filter(n=>!n.chordId),...notes];
      // The capo is shared; the chord part already sounds the records, so it shifts nothing.
      return hostCids.stamp(Harmonia.fingering.withCapo(mse,state.capo));
    },
    // Each fingered chord's record, as it arrived: a shape re-fingered under the capo is display only.
    fingerings:()=>[...Harmonia.fingering.collect(hostProgression)].map(([startTick,fingered])=>({startTick,fingered})),
    receiveFingerings(map) {
      if (!hostProgression || !map?.size) return;
      Harmonia.fingering.attach(hostProgression,[...map].map(([startTick,fingered])=>({startTick,fingered})));
      renderPart();
    },
    // The shared chords, in the shape Circle of Fifths gives them.
    stamp,stamps,
    // A chord just sent to pattern carries its pattern to the drawer.
    chords:()=>(captureEdits(),sharedChords().map(c=>({id:c.id,startTick:c.startTick||0,durationTicks:c.durationTicks||0,midi:sounding(c),
      asPlayed:!!(c.asPlayed || editOf(c)),style:'tab',symbol:String(c.symbol||''),...(pendingPattern[c.id] ? {pattern:deepClone(pendingPattern[c.id])} : {})}))),
    load(text) {
      const doc=JSON.parse(text);
      captureEdits();
      drawnSig=null;
      // A native snapshot restores Tablature's whole project through its own restore, as its boot does,
      // then the progression it was drawn from. The chord track comes back with it and is redrawn in place.
      if (doc?.v===1 && doc.native && typeof doc.native==='object') {
        const native=deepClone(doc.native), ext=native.exchangeMeta?.extensions;
        const shared=ext?.harmonia?.hostShared||null;
        if (ext) delete ext.harmonia;
        if (!tryRestoreFromJson(JSON.stringify(native))) throw Error('tab declined snapshot');
        hostProgression=shared;
        handEdits=doc.handEdits && typeof doc.handEdits==='object' ? deepClone(doc.handEdits) : {};
        keptTech=doc.keptTech && typeof doc.keptTech==='object' ? deepClone(doc.keptTech) : {};
        pendingPattern={};
        ensureChordTrack();
        // The head's cids when the workspace passes them, else the snapshot's own.
        const cids=Array.isArray(doc.hostCids) ? doc.hostCids : doc.cids;
        if (Array.isArray(cids)) hostCids.restore(cids); else hostCids.remember(hostProgression);
        syncTrackMeasureLengths();
        clampSelection();
        // The tempo is the shared progression's, as the exchange import sets it.
        const bpm=Number(hostProgression?.tempoMap?.[0]?.bpm);
        if (bpm>0) state.bpm=bpm;
        syncControlsFromState();
        if (hostProgression) renderPart(); else renderAll();
        freshHistory();
        return;
      }
      // A head with no Tablature snapshot leaves it only its chord track; the progression follows.
      if (doc?.blank===true) {
        ensureChordTrack();
        const meta=ensureExchangeMeta();
        state.tracks=state.tracks.filter(t=>t.id===CHORD_TRACK);
        meta.performanceEvents=(meta.performanceEvents||[]).filter(e=>e.trackId===CHORD_TRACK);
        meta.unresolvedNotes=(meta.unresolvedNotes||[]).filter(e=>e.trackId===CHORD_TRACK);
        handEdits={}; keptTech={}; pendingPattern={};
        state.activeTrackIdx=0;
        clampSelection();
        return;
      }
      // Tablature's own tracks and their exact notes survive a new progression, read before it arrives.
      const meta=ensureExchangeMeta(), fromTs=state.timeSig, before=ownedEvents(fromTs), oldChords=slideChords(hostProgression);
      const owned=state.tracks.filter(t=>t.id!==CHORD_TRACK);
      const ownEvents=(meta.performanceEvents||[]).filter(e=>e.trackId!==CHORD_TRACK);
      const ownUnresolved=(meta.unresolvedNotes||[]).filter(e=>e.trackId!==CHORD_TRACK);
      const loose=readLoose(), prev=new Map(sharedChords().map(c=>[keyOf(c),c]));
      // The editable progression goes through Tablature's own import, onto the chord track.
      const chords=(doc.chords||[]).map(({noteEventIds,derivedFromNoteEventIds,...c})=>({...c,trackId:CHORD_TRACK,resolvedMidiNotes:sounding(c)}));
      const result=ImportTransaction.commit({...doc,tracks:[{id:CHORD_TRACK,name:'Chords (linked)',role:'guitar',channel:0}],noteEvents:[],chords},
        {mode:'replace',trackMap:{[CHORD_TRACK]:'new_guitar'}});
      if (!result.ok) throw Error(result.error || 'tab declined import');
      state.capo=Harmonia.fingering.capoOf(doc);
      // An as-played chord's strings, frets and techniques, which another editor need not carry.
      const placed=new Map(sharedChords().filter(c=>c.asPlayed).map(c=>[keyOf(c),{start:Math.round(c.startTick||0),
        notes:(hostProgression.noteEvents||[]).filter(n=>n.chordId===c.id && n.string)}]));
      hostProgression=deepClone(doc);
      hostCids.remember(doc);
      // They go back onto the same chord's notes of the same pitch at the same place in it.
      for (const c of sharedChords()) {
        const was=c.asPlayed && placed.get(keyOf(c));
        if (!was) continue;
        const left=[...was.notes], start=Math.round(c.startTick||0);
        for (const n of hostProgression.noteEvents||[]) {
          if (n.chordId!==c.id || n.string) continue;
          const i=left.findIndex(o=>o.midi===n.midi && Math.round(o.startTick)-was.start===Math.round(n.startTick)-start);
          if (i<0) continue;
          const [o]=left.splice(i,1);
          Object.assign(n,{string:o.string,fret:o.fret},o.tech ? {tech:o.tech} : {});
        }
      }
      // Tablature owns its hand edits: each follows its chord, onto the new chord's tones when it changed.
      const next=new Map(sharedChords().map(c=>[keyOf(c),c]));
      for (const [k,edit] of Object.entries(handEdits)) {
        const was=prev.get(k), c=next.get(k);
        if (!c) { delete handEdits[k]; continue; }
        const shift=Math.round(c.startTick||0)-Math.round(was?.startTick??c.startTick??0);
        let rows=edit.rows.map(r=>({...r,startTick:r.startTick+shift}));
        if (was && sounding(was).join()!==sounding(c).join()) rows=retarget(rows,sounding(was),sounding(c));
        handEdits[k]={...edit,rows};
      }
      pendingPattern={};
      const imported=chordTrack();
      imported.name='Chords (linked)';
      state.tracks=[imported,...owned];
      meta.performanceEvents=(meta.performanceEvents||[]).filter(e=>e.trackId===CHORD_TRACK).concat(ownEvents);
      meta.unresolvedNotes=(meta.unresolvedNotes||[]).filter(e=>e.trackId===CHORD_TRACK).concat(ownUnresolved);
      // They slide with the chords they were written over, into the new progression's meter.
      slideOwned(before,oldChords,slideChords(doc),fromTs);
      renderPart(loose);
      syncControlsFromState();
      freshHistory();
    },
    setPatterns() {
      for (const id of Object.keys(pendingPattern)) if (hostPatterns?.byChord?.[id]) delete pendingPattern[id];
      if (hostProgression) renderPart();
    },
    // The shared meter. With lengths (the drawer's meter change), each chord takes its new length and the
    // chords re-lay end to end; either way Tablature's time signature follows, its own tracks re-lay under
    // it, a generated groove regenerates on the new bar, and undo starts fresh: undo past a meter change
    // would draw one meter and sound another.
    setMeter(meter,lengths) {
      const ts=meter.join('/'), fromTs=state.timeSig;
      captureEdits();
      const moved=!!(lengths && hostProgression);
      if (!moved && ts===fromTs) { if (hostProgression) renderPart(); return; }
      const before=ownedEvents(fromTs), oldChords=slideChords(hostProgression);
      if (moved) {
        const beats=new Map(lengths.map(l=>[l.id,l.beats]));
        let cursor=0;
        for (const c of sharedChords()) {
          const shift=cursor-(c.startTick||0);
          if (beats.has(c.id)) c.durationTicks=beats.get(c.id)*960;
          for (const n of hostProgression.noteEvents||[]) if (n.chordId===c.id) n.startTick+=shift;
          for (const r of editOf(c)?.rows||[]) r.startTick+=shift;
          c.startTick=cursor;
          cursor+=c.durationTicks||0;
        }
      }
      if (hostProgression) {
        const sig={numerator:meter[0],denominator:meter[1]};
        hostProgression.metadata={...hostProgression.metadata,timeSignature:sig};
        hostProgression.timeSignatureMap=[{tick:0,...sig}];
        if (hostProgression.metadata.timeSignatureMap) hostProgression.metadata.timeSignatureMap=[{tick:0,...sig}];
      }
      state.timeSig=ts;
      slideOwned(before,oldChords,slideChords(hostProgression),fromTs);
      syncTrackMeasureLengths();
      syncControlsFromState();
      if (hostProgression) renderPart(); else renderAll();
      freshHistory();
    },
    markers:()=>markers(),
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
  // The shared capo offers every fret to 7, and a capo change redraws the chord track's shapes. The
  // listener bubbles to the document, so it runs after Tablature's own sets state.capo.
  const capoSelect=document.getElementById('capoSelect');
  if (capoSelect && !capoSelect.querySelector('option[value="6"]'))
    capoSelect.querySelector('option[value="7"]')?.before(Object.assign(document.createElement('option'),{value:'6',textContent:'Capo 6'}));
  document.addEventListener('change',e=>{ if (e.target?.id==='capoSelect' && hostProgression) drawPart(); });
  // The chord track is there from the start, to write chords on; the track the user had stays selected.
  function ensureChordTrack() {
    if (state.tracks.some(t=>t.id===CHORD_TRACK)) return;
    chordTrack();
    state.activeTrackIdx=(state.activeTrackIdx||0)+1;
    syncTrackMeasureLengths();
  }
  // Tablature pads a shorter track with empty 4/4 measures whatever the meter; under the shared meter an
  // empty measure is re-laid as eighth rests to the bar. A measure with any note is never touched.
  const baseSyncLengths=syncTrackMeasureLengths;
  syncTrackMeasureLengths=function() {
    baseSyncLengths.apply(this,arguments);
    const cap=getMeasureCapacityTicks(state.timeSig), eighth=TICKS_PER_QUARTER/2;
    for (const tr of state.tracks) {
      if (tr.type==='percussion') continue;
      for (const m of tr.measures||[]) {
        if ((m.beats||[]).some(b=>(b.notes||[]).some(Boolean)) || (m.beats||[]).reduce((a,b)=>a+beatDurationTicks(b),0)===cap) continue;
        m.beats=cap%eighth===0 ? Array.from({length:cap/eighth},()=>makeEmptyBeat('e',tr.strings||6))
          : decomposeTicksToDurations(cap).map(d=>({...makeEmptyBeat(d.duration,tr.strings||6),dotted:d.dotted,triplet:d.triplet}));
      }
    }
  };
  // The shared meter and tempo always win: whatever else in Tablature sets them (a preset, a drum import
  // that adopts its file's tempo, Tablature's own meter controls), they go back to the workspace's before a
  // redraw. sharedTs and sharedBpm are set only by load and setMeter, and not snapped while those run.
  let sharedTs=null, sharedBpm=null, hostSetting=0;
  for (const name of ['load','setMeter']) {
    const base=editor[name];
    editor[name]=function() {
      hostSetting++;
      try { return base.apply(this,arguments); }
      finally { hostSetting--; if (!hostSetting) { sharedTs=state.timeSig; sharedBpm=state.bpm; } }
    };
  }
  function snapShared() {
    if (!hostProgression || hostSetting || !sharedTs) return false;
    const moved=state.timeSig!==sharedTs || (sharedBpm!=null && state.bpm!==sharedBpm);
    if (!moved) return false;
    state.timeSig=sharedTs;
    if (sharedBpm!=null) state.bpm=sharedBpm;
    syncControlsFromState();
    return true;
  }
  // Whatever replaces the tracks (boot's restore, a new project, a file, a preset), the chord track comes
  // back, redrawn from the shared part: an empty new chord track is not read as an edit.
  const baseRenderAll=renderAll;
  renderAll=function() {
    snapShared();
    const had=state.tracks.some(t=>t.id===CHORD_TRACK);
    ensureChordTrack();
    if (hostProgression && !capturing && !had) { drawnSig=null; syncTrackMeasureLengths(); return renderPart(); }
    captureEdits();
    // Tablature's own time signature changed: the edits were read under the old one (the capture listener
    // below), and the chord track is redrawn under the new one. renderPart renders all.
    if (hostProgression && !capturing && drawnTs && state.timeSig!==drawnTs) { drawnSig=null; return renderPart(); }
    return baseRenderAll.apply(this,arguments);
  };
  // Before Tablature's own time-signature controls change the meter, the chord track's edits are read
  // under the meter they were written in. Hosted, the shared meter wins: the change is not made.
  const meterControl=e=>{
    const id=e.target?.id;
    if (!((e.type==='change' && id==='timeSigSelect') || (e.type==='click' && ['meterKeepBtn','meterRedistBtn','meterRescaleBtn'].includes(id)))) return;
    captureEdits();
    if (!hostProgression || !sharedTs) return;
    e.stopImmediatePropagation();
    document.getElementById('meterChangeModal')?.classList.remove('open');
    if (snapShared()) renderAll(); else syncControlsFromState();
  };
  document.addEventListener('change',meterControl,true);
  document.addEventListener('click',meterControl,true);
  // Each stamp's notes are outlined on the chord track, its chord named above its first beat.
  document.head.appendChild(Object.assign(document.createElement('style'),{textContent:
    '.tab-cell.tab-stamped{outline:1px solid var(--emerald);outline-offset:1px}'+
    '.stamp-symbol{display:block;color:var(--emerald);font-size:10px;line-height:1.1;white-space:nowrap}'+
    '#markChordBtn,#sendPatternBtn{margin-left:8px;padding:2px 8px;font-size:11px}'+
    '#sendPatternReport{margin-left:6px;font-size:11px;opacity:.85}'+
    '.hand-mark,.hand-unmatched{display:block;color:var(--amber,#d97706);font-size:10px;line-height:1.1;white-space:nowrap}'+
    '.tab-cell.hand-unmatched{outline:1px dashed var(--amber,#d97706);outline-offset:1px}'+
    // The meter and the tempo are the workspace's: set in the pattern drawer and the shared transport.
    '#timeSigSelect,.bpm-wrap{display:none !important}'+
    '#hostMarkers{display:flex;flex-wrap:wrap;gap:4px 10px;margin:0 0 6px;font-size:11px;line-height:1.3}'+
    '#hostMarkers[hidden]{display:none}'+
    '.host-marker{color:var(--amber,#d97706)}'}));
  const markBtn=Object.assign(document.createElement('button'),{id:'markChordBtn',type:'button',className:'btn',textContent:'Mark as chord',
    title:'Mark the selected beat to the end of its measure as one chord of the shared progression'});
  markBtn.addEventListener('click',markChord);
  document.getElementById('detectedChordReadout')?.after(markBtn);
  const sendBtn=Object.assign(document.createElement('button'),{id:'sendPatternBtn',type:'button',className:'btn',textContent:'Send to pattern',
    title:'Return the selected hand-edited chord to a drawer pattern'});
  const sendOut=Object.assign(document.createElement('span'),{id:'sendPatternReport'});
  markBtn.after(sendBtn,sendOut);
  const selectedEdit=()=>{
    const track=getActiveTrack();
    if (track?.id!==CHORD_TRACK || !hostProgression) return null;
    const at=trackBeats(track).find(b=>b.mi===state.selected?.mIdx && b.bi===state.selected?.bIdx)?.startTick;
    return at===undefined ? null : sharedChords().find(c=>editOf(c) && at>=c.startTick && at<c.startTick+c.durationTicks)||null;
  };
  function showSend() {
    sendBtn.hidden=!selectedEdit();
    sendOut.textContent=sendReport;
    sendOut.hidden=!sendReport;
  }
  sendBtn.addEventListener('click',()=>{ const c=selectedEdit(); if (c) sendToPattern(keyOf(c)); });
  // What the tab cannot show, or shows differently from how it sounds, as [{cid,text}]: cid is the chord's
  // shared id, or null outside every chord. The sound is never changed by a marker.
  const SLIDE_TEXT={'past-chord-end':'Past the end of its chord; kept where it was','drum-trimmed':'Drum hit past the end of its chord; kept',
    'chord-deleted':'Its chord was removed; kept where it was','off-grid':'Starts off the tab grid'};
  const patternOf=c=>hostPatterns?.enabled && !c.asPlayed ? pendingPattern[c.id]||hostPatterns.byChord[c.id] : null;
  function computeMarkers() {
    if (!hostProgression) return [];
    const out=[], seen=new Set(), chords=sharedChords();
    const add=(cid,text)=>{ const k=cid+'|'+text; if (!seen.has(k)) { seen.add(k); out.push({cid,text}); } };
    const containing=t=>chords.find(c=>t>=(c.startTick||0) && t<(c.startTick||0)+(c.durationTicks||0));
    const track=state.tracks.find(t=>t.id===CHORD_TRACK);
    if (!track) return out;
    const capo=track.type==='bass'?0:Number(state.capo||0), lifted=getTrackTuning(track).midi.map(m=>m+capo);
    const lowest=Math.min(...lifted), highest=Math.max(...lifted)+24;
    chords.forEach((c,i)=>{
      const k=keyOf(c), end=(c.startTick||0)+(c.durationTicks||0), rows=chordPart.filter(r=>r.cid===c.id);
      // Swing delays a pattern's offbeats by less than the tab grid can write.
      const pattern=!editOf(c) && patternOf(c), midi=sounding(c);
      let swung=false;
      if (pattern && midi.length && Number(hostPatterns.swing)>0) {
        const on=sw=>Harmonia.patterns.renderChord({startTick:0,durationTicks:Math.max(1,Math.round(c.durationTicks||0)),midi},pattern,sw).map(e=>e.startTick).join();
        swung=on(hostPatterns.swing)!==on(0);
      }
      if (swung) add(k,'Swing offset not shown');
      if (hostFlags.includes(i+1)) add(k,CAPO_MARK);
      // Onsets within 120 ticks (a 32nd at 960 PPQ) of a group's first note share one beat, as drawPart writes them.
      const groups=[];
      for (const r of [...rows].sort((a,b)=>a.startTick-b.startTick || a.midi-b.midi)) {
        const g=groups[groups.length-1];
        if (g && r.startTick-g.at<120) g.rows.push(r); else groups.push({at:r.startTick,rows:[r]});
      }
      for (const g of groups) {
        if (g.rows.length>6) add(k,'More than six notes; extra notes sound, not shown');
        if (g.rows.some(r=>r.startTick!==g.at)) add(k,'Strum spread not shown');
        if (!swung && g.at%MSE_TICK_SCALE!==0) add(k,'Starts off the tab grid');
      }
      if (rows.some(r=>r.startTick+r.durationTicks>end)) add(k,'Drone held across chords');
      if (rows.some(r=>r.midi<lowest || r.midi>highest)) add(k,'Outside guitar range; sounds, not shown');
      const edit=editOf(c);
      if (edit) {
        add(k,'Edited in tab');
        if (edit.rows.some(r=>r.flag)) add(k,UNMATCHED);
      }
    });
    // The owned tracks' notes that no longer fit where they were written, at the chord they were written over.
    for (const f of slideFlags) {
      const text=SLIDE_TEXT[f.reason];
      if (!text) continue;
      const c=(f.cid && chords.find(x=>keyOf(x)===f.cid)) || containing(f.startTick);
      add(c ? keyOf(c) : null,text);
    }
    // Notes written on the chord track in no chord sound here only.
    for (const r of readLoose()) { const c=containing(r.startTick); add(c ? keyOf(c) : null,'Not shared with other editors'); }
    return out;
  }
  function markers() { captureEdits(); return computeMarkers(); }
  // The markers as plain-text labels above the chord track.
  function showMarkers(on) {
    let box=document.getElementById('hostMarkers');
    const wrap=document.querySelector('.grid-scroll-wrap');
    if (!box && wrap) { box=Object.assign(document.createElement('div'),{id:'hostMarkers'}); wrap.before(box); }
    if (!box) return;
    const list=on ? computeMarkers() : [], chords=sharedChords();
    box.replaceChildren(...list.map(m=>{
      const i=m.cid===null ? -1 : chords.findIndex(c=>keyOf(c)===m.cid);
      return Object.assign(document.createElement('span'),{className:'host-marker',textContent:(i<0 ? 'Outside chords' : 'Chord '+(i+1))+': '+m.text});
    }));
    box.hidden=!list.length;
  }
  // The chord part's feel is the drawer pattern's: on the chord track, Tablature's humanize and strum are locked.
  const LOCKED='Set in the pattern drawer.', lockTitles=new Map();
  function lockFeel(on) {
    for (const id of ['humanizeBtn','beatStrumSelect']) {
      const el=document.getElementById(id);
      if (!el) continue;
      if (!lockTitles.has(id)) lockTitles.set(id,el.title);
      el.disabled=on;
      el.title=on ? LOCKED : lockTitles.get(id);
    }
  }
  const baseRenderGrid=renderGrid;
  renderGrid=function() {
    baseRenderGrid();
    const track=getActiveTrack(), on=track?.id===CHORD_TRACK;
    markBtn.hidden=!on;
    showSend();
    lockFeel(on);
    showMarkers(on);
    if (!on) return;
    const grid=document.getElementById('measuresGrid'), beats=trackBeats(track);
    for (const c of playedChords()) {
      const inside=beats.filter(b=>b.startTick>=c.startTick && b.startTick<c.startTick+c.durationTicks);
      inside.forEach(b=>b.beat.notes.forEach((n,s)=>{
        if (n) grid.querySelector(`.tab-cell[data-m="${b.mi}"][data-b="${b.bi}"][data-s="${s}"]`)?.classList.add('tab-stamped');
      }));
      const th=inside[0] && grid.querySelector(`th.dur-hdr[data-hdr-m="${inside[0].mi}"][data-hdr-b="${inside[0].bi}"]`);
      if (th) th.prepend(Object.assign(document.createElement('span'),{className:'stamp-symbol',textContent:String(c.symbol||'')}));
    }
    // A hand-edited chord is marked above its first beat, and each note that missed a chord change.
    for (const c of sharedChords()) {
      const edit=editOf(c);
      if (!edit) continue;
      const inside=beats.filter(b=>b.startTick>=c.startTick && b.startTick<c.startTick+c.durationTicks);
      const th=inside[0] && grid.querySelector(`th.dur-hdr[data-hdr-m="${inside[0].mi}"][data-hdr-b="${inside[0].bi}"]`);
      const off=edit.rows.filter(r=>r.flag);
      if (th && off.length) th.prepend(Object.assign(document.createElement('span'),{className:'hand-unmatched',textContent:UNMATCHED}));
      if (th) th.prepend(Object.assign(document.createElement('span'),{className:'hand-mark',textContent:'Edited in tab'}));
      for (const r of off) {
        const b=inside.find(x=>Math.abs(x.startTick-r.startTick)<120);
        const cellEl=b && r.string && grid.querySelector(`.tab-cell[data-m="${b.mi}"][data-b="${b.bi}"][data-s="${r.string-1}"]`);
        if (cellEl) { cellEl.classList.add('hand-unmatched'); cellEl.title=UNMATCHED; }
      }
    }
  };
  // Test and diagnostics handle. hostAudio is declared by the bridge, after this hook.
  window.__HARMONIA_TAB__={editor,chordTrack,hostedRows,get chordPart(){return chordPart},get hostAudio(){return hostAudio},get playback(){return playback},get flags(){return hostFlags},
    get slideFlags(){return slideFlags},stamp,stamps,sendToPattern,retarget,get handEdits(){return handEdits},get keptTech(){return keptTech},get state(){return state},ownedEvents:()=>ownedEvents(state.timeSig),
    performanceEvents:()=>TimelineResolver.resolveProjectPerformanceEvents({scope:'entire'}).noteEvents,makeTrack,makePercussionTrack,
    markers,barTicks:()=>TimelineResolver.measureTicksMse(state.timeSig),trackBeats:()=>trackBeats(chordTrack()),beatTicks:beatDurationTicks,render:()=>renderAll()};

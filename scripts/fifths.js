  // Circle of Fifths runs at the top level of its page script, so these hooks follow its DOMContentLoaded handler.
  // A chord fingered in Circle of Fifths plays its fingered notes; receiveFingerings restores its frets.
  const fingered=chord=>Boolean(chord?.extensions?.harmonia?.fingered);
  // Hosted chords take the shared fretboard mapper's shape, as Cube Dance and Tonnetz do; notes no
  // six-string shape holds fall back to the native mapper, which lists the ones it cannot place.
  const hostMapFrets=midis=>{
    const frets=Harmonia.fingering.mapFrets(midis);
    return frets ? {frets,unplayable:[]} : mapMidisToFretsGlobal(midis);
  };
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
      const mapped=hostMapFrets(midis);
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
  // The shared pattern drawer replaces the native rhythm card (the drawer sets each chord's pattern).
  document.head.appendChild(Object.assign(document.createElement('style'),{id:'hostRhythmStyle',textContent:'#rhythmCard,#rhythmModal{display:none !important}'}));
  // The capo the playback plan and the exact resolver use. It is the shared capo: a progression that
  // carries one sets it on load (extensions.harmonia.capo), and the export carries it back.
  const hostCapo=()=>Math.min(7,Math.max(0,state.capo||0));
  const hostPlacements=()=>CanonicalTimelineResolver.resolveProjectTimeline(state,'all').chordPlacements
    .filter(cp=>SECTION_KEYS.includes(cp.secKey) && slotMidis(cp.slot,hostCapo()).length);
  const slotMidis=(slot,capo)=>[...new Set(PerformanceEventResolver.resolveSlotSoundingMidis(slot,capo))].sort((a,b)=>a-b);
  // The shared progression carries the sounding chord. A slot written under the capo (not capoBakedIn)
  // sounds capo semitones above its shape, so its root, spelling, pitch classes and inversion move up by
  // the capo, as its resolvedMidiNotes already do. Circle of Fifths keeps showing the shape names locally.
  const spellPc=pc=>ModalTheoryEngine.spellNoteInScale(mod12(pc),state.tonicPc,state.modeKey);
  const soundingShift=slot=>slot.capoBakedIn ? 0 : hostCapo();
  function soundingSymbol(slot,by) {
    const name=slot.customSymbol || slot.detectedName;
    if (!name) return getSlotDisplayName({...slot,rootPc:mod12(slot.rootPc+by),midis:slotMidis(slot,hostCapo()),customSymbol:null,detectedName:null});
    // A typed or detected name moves its root and bass letters and keeps its suffix.
    const m=/^([A-Ga-g][#\u266fb\u266d]{0,2})([^/]*?)(?:\/\s*([A-Ga-g][#\u266fb\u266d]{0,2}))?\s*$/.exec(String(name).trim());
    const pc=n=>ChordIdentityResolver.parseSymbol(n)?.rootPc;
    if (!m || pc(m[1])===undefined) return name;
    return spellPc(pc(m[1])+by)+m[2]+(m[3] && pc(m[3])!==undefined ? '/'+spellPc(pc(m[3])+by) : '');
  }
  function hostSounding(mse) {
    if (!hostCapo()) return mse;
    const byTick=new Map(hostPlacements().map(cp=>[cp.startTick,cp.slot]));
    for (const ch of mse.chords||[]) {
      const slot=byTick.get(ch.startTick), by=slot ? soundingShift(slot) : 0;
      if (!by) continue;
      Object.assign(ch,{symbol:soundingSymbol(slot,by),rootPitchClass:mod12(slot.rootPc+by),
        inversion:ChordIdentityResolver.computeInversionFromMidis(mod12(slot.rootPc+by),slot.quality,ch.resolvedMidiNotes||[])});
      // Stored pitch classes follow the written notes; computed ones already sound.
      if (Array.isArray(slot.pitchClasses) && slot.pitchClasses.length) ch.pitchClasses=slot.pitchClasses.map(p=>mod12(p+by));
    }
    return mse;
  }
  // Transposing a fingered chord moves its record (Harmonia.fingering.transpose): the shape slides along
  // the neck in the sounding frame. It goes back written under the capo when every fret clears the capo,
  // otherwise with absolute frets and the capo baked in, as receiveFingerings stores it. The caller has
  // already moved the root, bass and pitch classes by delta in the slot's old frame.
  function hostTransposeFingered(slot,delta) {
    const capo=hostCapo(), from=soundingShift(slot);
    // A chord fingered only by its notes, or with notes off the fretboard, moves by its notes, so none are lost.
    const keyboard=hostKeyboardOnly(slot);
    const fretted=!keyboard && Array.isArray(slot.frets) && slot.frets.some(f=>f!==null && f!==undefined) && !(slot.unplayableNotes||[]).length;
    const midis=slot.midis.map(m=>Math.round(m)+from);
    // Only the notes and frets are kept; the export names the chord from the slot's own root and pitch classes.
    const moved=Harmonia.fingering.transpose({v:1,midis,frets:fretted ? slot.frets.map(f=>f===null || f===undefined ? null : f+from) : null,
      key:Harmonia.fingering.chordKey(midis,midis[0])},delta);
    const mapped=moved.frets ? {frets:moved.frets,unplayable:[]} : hostMapFrets(moved.midis);
    const written=mapped.frets.every(f=>f===null || f>=capo), to=written ? capo : 0, frame=from-to;
    Object.assign(slot,{midis:moved.midis.map(m=>m-to),frets:mapped.frets.map(f=>f===null ? null : f-to),
      unplayableNotes:mapped.unplayable.map(m=>m-to),capoBakedIn:!written});
    hostMarkKeyboard(slot,keyboard);
    if (!frame) return;
    slot.rootPc=mod12(slot.rootPc+frame);
    if (slot.bassPc!==null && slot.bassPc!==undefined) slot.bassPc=mod12(slot.bassPc+frame);
    if (Array.isArray(slot.pitchClasses) && slot.pitchClasses.length) slot.pitchClasses=slot.pitchClasses.map(p=>mod12(p+frame));
  }
  // A record fingered only by its notes (frets null) gets frets from the fretboard mapper, which the
  // slot remembers: while its frets are still those, it is keyboard-only, moves by semitones and exports
  // frets null. Fingering it on the fretboard changes the frets and makes it a shape. Undo keeps the mark.
  const hostKeyboardOnly=slot=>typeof slot.hostKeyboardFrets==='string' && slot.hostKeyboardFrets===JSON.stringify(slot.frets);
  function hostMarkKeyboard(slot,keyboard) {
    if (keyboard) slot.hostKeyboardFrets=JSON.stringify(slot.frets); else delete slot.hostKeyboardFrets;
  }
  // A chord's shared id is the one the export writes: its exchange id, else ch_N. The first time a chord
  // is given an id it is saved on the slot, so the id (and the drawer pattern keyed by it) stays with the
  // chord when chords before it are deleted, inserted or moved, and the native save carries it. An id is
  // never reused: a new one skips every id already on the timeline.
  function hostChordIds() {
    const placements=CanonicalTimelineResolver.resolveProjectTimeline(state,'all').chordPlacements;
    const valid=slot=>typeof slot?.exchangeId==='string' && slot.exchangeId.trim() ? slot.exchangeId.trim() : null;
    const ids=new Map(), used=new Set();
    for (const cp of placements) { const id=valid(cp.slot); if (id && !used.has(id) && !ids.has(cp.slot)) { used.add(id); ids.set(cp.slot,id); } }
    placements.forEach((cp,i)=>{
      if (ids.has(cp.slot)) return;
      const raw=valid(cp.slot) || `ch_${i+1}`;
      let id=raw, n=2;
      while (used.has(id)) id=`${raw}_${n++}`;
      used.add(id);
      ids.set(cp.slot,id);
      if (cp.slot) cp.slot.exchangeId=id;
    });
    return ids;
  }
  // One id pass serves a whole synchronous render or export, instead of one timeline resolve per chord.
  let passIds=null;
  function passChordIds() {
    if (!passIds) { passIds=hostChordIds(); queueMicrotask(()=>{passIds=null}); }
    return passIds;
  }
  // A chord's drawer pattern, or null when it plays natively: no pattern yet, or as played.
  function hostedPattern(slot) {
    if (!hostPatterns?.enabled || !slot || slot.literalPitchLocked || slot.performanceSource==='imported_exact') return null;
    return hostPatterns.byChord[passChordIds().get(slot)] || null;
  }
  // Rendered at 0 and shifted, so a chord's pattern does not depend on where the chord starts.
  function hostedSlotNotes(slot,startTick,durationTicks,capo) {
    const pattern=hostedPattern(slot), midi=pattern && slotMidis(slot,capo);
    if (!midi?.length) return null;
    return Harmonia.patterns.renderChord({startTick:0,durationTicks,midi},pattern,hostPatterns.swing)
      .map(e=>({...e,startTick:e.startTick+startTick}));
  }
  // Playback plan events for a patterned chord: its notes, and a highlight at each onset.
  function hostedPlaybackEvents(cp,relStartTick,capo) {
    const notes=hostedSlotNotes(cp.slot,relStartTick,cp.durationTicks,capo);
    if (!notes) return null;
    const at={secKey:cp.secKey,slotIdx:cp.slotIdx,slot:cp.slot};
    const events=notes.map(e=>({kind:'note',tick:e.startTick,durationTicks:e.durationTicks,midi:e.midi,velocity:e.velocity,
      applyCapo:false,...at,chordId:cp.slot.exchangeId||null}));
    const onsets=new Map([[relStartTick,[]]]);
    for (const e of notes) (onsets.get(e.startTick)||onsets.set(e.startTick,[]).get(e.startTick)).push(e.midi);
    onsets.forEach((midis,tick)=>events.push({kind:'visual',tick,...at,stepIdx:0,action:midis.length?'D':null,explicitMidis:midis.length?midis:null}));
    return events;
  }
  // A sounding MusicXML note on the string the chord's fretboard shape plays it, else the native best-effort string.
  function hostNoteRec(soundingMidi,slot) {
    const written=soundingMidi-(state.capo||0), shape=slot && !hostKeyboardOnly(slot) && Array.isArray(slot.frets) ? slot.frets : [];
    const own=shape.findIndex((f,s)=>f!==null && f!==undefined && GUITAR_STRINGS[s]+f+soundingShift(slot)===soundingMidi);
    if (own>=0) return {soundingMidi,fret:written-GUITAR_STRINGS[own],tabStr:6-own};
    for (let s=0; s<6; s++) {
      const fret=written-GUITAR_STRINGS[s];
      if (fret>=0 && fret<=MAX_FRET) return {soundingMidi,fret,tabStr:6-s};
    }
    return {soundingMidi,fret:null,tabStr:null};
  }
  // MusicXML events (in 16ths) for this measure's part of a patterned chord, or null when it plays natively.
  // Notes at one onset sound as one chord until the next onset; only a chord still ringing at the barline is tied.
  function hostedXmlEvents(seg) {
    const total16=seg.hostTotal16||seg.durTicks16, notes=hostedSlotNotes(seg.slot,0,total16*240,hostCapo());
    if (!notes) return null;
    const byOnset=new Map();
    for (const e of notes) {
      const on=Math.round(e.startTick/240);
      if (on>=total16) continue;
      const end=Math.min(total16,Math.max(on+1,Math.round((e.startTick+e.durationTicks)/240)));
      const g=byOnset.get(on)||byOnset.set(on,{on,end,midis:new Set()}).get(on);
      g.end=Math.max(g.end,end); g.midis.add(e.midi);
    }
    const groups=[...byOnset.values()].sort((x,y)=>x.on-y.on);
    groups.forEach((g,i)=>{ if (groups[i+1]) g.end=Math.min(g.end,groups[i+1].on); });
    const from=seg.hostOffset16||0, to=from+seg.durTicks16, events=[];
    const tonicPc=seg.tonicPc===undefined?state.tonicPc:seg.tonicPc, modeKey=seg.modeKey===undefined?state.modeKey:seg.modeKey;
    let cursor=from, harmony=Boolean(seg.isChordStart);
    const push=(start,len,g,tieStop,tieStart)=>splitTicksToStandard(len).forEach((p,i,parts)=>{
      events.push({startTick:seg.startTick16+start-from,ticks:p.ticks,mdDur:p.md,xmlType:p.xmlType,dotted:p.dotted,
        action:g?'D':'-',kind:g?'note':'rest',notes:g?[...g.midis].sort((x,y)=>x-y).map(m=>hostNoteRec(m,seg.slot)):[],
        tieStart:Boolean(g)&&(i<parts.length-1||tieStart),tieStop:Boolean(g)&&(i>0||tieStop),
        segSlot:harmony?seg.slot:null,tonicPc,modeKey,hostSeg:seg});
      harmony=false; start+=p.ticks;
    });
    for (const g of groups) {
      const start=Math.max(g.on,from), end=Math.min(g.end,to);
      if (end<=start) continue;
      if (start>cursor) push(cursor,start-cursor,null);
      push(start,end-start,g,g.on<from,g.end>to);
      cursor=end;
    }
    if (cursor<to) push(cursor,to-cursor,null);
    return events;
  }
  // The MusicXML staves of one measure at PPQ 960, so patterned chords keep their exact strum, swing and
  // durations: the notes the MIDI plays, written like Tonnetz (same-length onsets share a voice, ties at barlines).
  const HOST_XML_DIV=960;
  const HOST_XML_DURS=[[3840,'whole',0],[3360,'half',2],[2880,'half',1],[1920,'half',0],[1680,'quarter',2],
    [1440,'quarter',1],[960,'quarter',0],[840,'eighth',2],[720,'eighth',1],[640,'quarter',0,true],[480,'eighth',0],
    [420,'16th',2],[360,'16th',1],[320,'eighth',0,true],[240,'16th',0],[180,'32nd',1],[160,'16th',0,true],[120,'32nd',0],[60,'64th',0]]
    .map(([ticks,type,dots,triplet])=>({ticks,type,dots,triplet:Boolean(triplet)}));
  function hostXmlDurations(ticks) {
    const exact=HOST_XML_DURS.find(d=>d.ticks===ticks);
    if (exact) return [exact];
    const parts=[];
    for (let rem=ticks; rem>0;) {
      const d=HOST_XML_DURS.find(x=>!x.triplet && x.ticks<=rem) || {ticks:rem,type:'128th',dots:0,triplet:false};
      parts.push(d); rem-=d.ticks;
    }
    return parts;
  }
  const hostXmlType=d=>`<type>${d.type}</type>${'<dot/>'.repeat(d.dots)}`+
    (d.triplet?'<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>':'');
  // A patterned chord's notes inside this measure, in ticks from the barline.
  function hostSegNotes(seg) {
    const total=(seg.hostTotal16||seg.durTicks16)*240, from=(seg.hostOffset16||0)*240, to=from+seg.durTicks16*240;
    const notes=hostedSlotNotes(seg.slot,0,total,hostCapo());
    const tonicPc=seg.tonicPc===undefined?state.tonicPc:seg.tonicPc, modeKey=seg.modeKey===undefined?state.modeKey:seg.modeKey;
    return notes.filter(e=>e.startTick<to && e.startTick+e.durationTicks>from).map(e=>{
      const s=Math.max(from,e.startTick), end=Math.min(to,e.startTick+e.durationTicks);
      return {start:seg.startTick16*240+s-from,dur:end-s,midi:e.midi,tieStop:e.startTick<from,tieStart:e.startTick+e.durationTicks>to,
        mute:false,rec:hostNoteRec(e.midi,seg.slot),tonicPc,modeKey};
    });
  }
  // The sheet and tab previews' events for measure m, at PPQ 960 from the barline and inside the meter.
  // Native events scale from 16ths; patterned chords use the notes hostXmlMeasure writes, so triplets stay triplets.
  // A strum's spread (at most 80 ticks) draws as one chord.
  const HOST_STRUM_MERGE=120;
  function hostPreviewEvents(m,events) {
    const measureTicks=CanonicalTimelineResolver.measureTicks(state.timeSignature), out=[], hosted=new Set();
    for (const ev of events) {
      if (ev.hostSeg) { hosted.add(ev.hostSeg); continue; }
      const startTick=ev.startTick*240, full=ev.ticks*240;
      if (startTick>=measureTicks) continue;
      const ticks=Math.min(full,measureTicks-startTick), d=ticks<full?hostXmlDurations(ticks)[0]:null;
      out.push({...ev,startTick,ticks,...(d?{xmlType:d.type,dotted:d.dots>0}:{})});
    }
    hosted.forEach(seg=>{
      const from=seg.startTick16*240, to=Math.min(measureTicks,from+seg.durTicks16*240), groups=[];
      for (const n of hostSegNotes(seg).sort((a,b)=>a.start-b.start)) {
        const g=groups[groups.length-1];
        if (g && n.start-g.start<HOST_STRUM_MERGE) { g.items.push(n); g.end=Math.max(g.end,n.start+n.dur); }
        else groups.push({start:n.start,end:n.start+n.dur,items:[n]});
      }
      const push=(start,len,g)=>hostXmlDurations(len).forEach((d,i)=>{
        out.push({startTick:start,ticks:d.ticks,xmlType:d.type,dotted:d.dots>0,triplet:d.triplet,kind:g?'note':'rest',
          tieStop:Boolean(g)&&(i>0||g.items.every(n=>n.tieStop)),
          notes:g?[...new Map(g.items.map(n=>[n.midi,{...n.rec,midi:n.midi}])).values()].sort((a,b)=>a.midi-b.midi):[]});
        start+=d.ticks;
      });
      let cursor=from;
      groups.forEach((g,i)=>{
        const end=Math.min(to,g.end,groups[i+1]?groups[i+1].start:Infinity);
        if (g.start>cursor) push(cursor,g.start-cursor,null);
        if (end>g.start) push(g.start,end-g.start,g);
        cursor=Math.max(cursor,end);
      });
      if (cursor<to) push(cursor,to-cursor,null);
    });
    return out.sort((a,b)=>a.startTick-b.startTick);
  }
  // Writes both staves of measure m into out; events are the native 16th-grid events of the measure.
  function hostXmlMeasure(out,m,events,includeTab,emitHarmony,tieVoices) {
    const notes=[], harmonies=[], hosted=new Set();
    for (const ev of events) {
      const tonicPc=ev.tonicPc!==undefined?ev.tonicPc:m.tonicPc, modeKey=ev.modeKey||m.modeKey;
      if (ev.segSlot) harmonies.push({tick:ev.startTick*240,slot:ev.segSlot,tonicPc,modeKey});
      if (ev.hostSeg) { hosted.add(ev.hostSeg); continue; }
      if (ev.kind==='rest') continue;
      for (const n of ev.notes) notes.push({start:ev.startTick*240,dur:ev.ticks*240,midi:n.soundingMidi,tieStop:ev.tieStop,
        tieStart:ev.tieStart,mute:ev.kind==='mute',rec:n,tonicPc,modeKey});
    }
    hosted.forEach(seg=>notes.push(...hostSegNotes(seg)));
    const measureTicks=CanonicalTimelineResolver.measureTicks(state.timeSignature), spell=(n)=>midiToSpelledPitch(n.midi,n.tonicPc,n.modeKey,state.spellingPref);
    const staff=(staffNum,firstVoice)=>{
      const own=staffNum===2?notes.filter(n=>n.rec.tabStr!==null):notes;
      own.sort((a,b)=>a.start-b.start||b.dur-a.dur||a.midi-b.midi);
      const clusters=[];
      for (const n of own) {
        const pref=n.tieStop?tieVoices.get(staffNum+':'+n.midi)||null:null;
        const c=clusters.find(c=>c.start===n.start && c.dur===n.dur && c.pref===pref && !c.items.some(i=>i.midi===n.midi));
        if (c) c.items.push(n); else clusters.push({start:n.start,dur:n.dur,pref,items:[n]});
      }
      const voices=[];
      for (const c of clusters) {
        let v=c.pref && voices.find(v=>v.num===c.pref && v.end<=c.start);
        v=v || voices.find(v=>v.end<=c.start);
        if (!v) { v={num:firstVoice+voices.length,end:0,clusters:[]}; voices.push(v); }
        v.clusters.push(c); v.end=c.start+c.dur;
        c.items.forEach(i=>{ if (i.tieStart) tieVoices.set(staffNum+':'+i.midi,v.num); else tieVoices.delete(staffNum+':'+i.midi); });
      }
      if (!voices.length) voices.push({num:firstVoice,end:0,clusters:[]});
      const pending=staffNum===1?harmonies.slice().sort((a,b)=>a.tick-b.tick):[];
      const harmonyUpTo=(tick,clusterStart)=>{
        while (pending.length && pending[0].tick<=tick) {
          const h=pending.shift();
          emitHarmony(h.slot,h.tonicPc,h.modeKey);
          if (clusterStart!==undefined && h.tick>clusterStart && out[out.length-1]==='      </harmony>')
            out.splice(out.length-1,0,`        <offset>${h.tick-clusterStart}</offset>`);
        }
      };
      voices.forEach((v,vi)=>{
        if (vi>0) out.push(`      <backup><duration>${measureTicks}</duration></backup>`);
        const rest=(from,to)=>{
          const cuts=vi===0?pending.map(h=>h.tick).filter(t=>t>from && t<to):[];
          [from,...cuts,to].forEach((a,i,all)=>{
            if (i===all.length-1) return;
            if (vi===0) harmonyUpTo(a);
            if (vi>0) { out.push(`      <forward><duration>${all[i+1]-a}</duration><voice>${v.num}</voice><staff>${staffNum}</staff></forward>`); return; }
            hostXmlDurations(all[i+1]-a).forEach(d=>out.push(`      <note><rest/><duration>${d.ticks}</duration><voice>${v.num}</voice>${hostXmlType(d)}<staff>${staffNum}</staff></note>`));
          });
        };
        let cursor=0;
        for (const c of v.clusters) {
          if (c.start>cursor) rest(cursor,c.start);
          if (vi===0) harmonyUpTo(c.start+c.dur-1,c.start);
          const parts=hostXmlDurations(c.dur);
          parts.forEach((d,pi)=>c.items.forEach((n,ni)=>{
            const p=spell(n), stop=n.tieStop||pi>0, start=n.tieStart||pi<parts.length-1;
            const ties=`${stop?'<tie type="stop"/>':''}${start?'<tie type="start"/>':''}`;
            const tied=`${stop?'<tied type="stop"/>':''}${start?'<tied type="start"/>':''}`;
            const tech=staffNum===2?`<technical><string>${n.rec.tabStr}</string><fret>${n.rec.fret}</fret></technical>`:'';
            out.push(`      <note>${ni?'<chord/>':''}<pitch><step>${p.step}</step>${p.alter?`<alter>${p.alter}</alter>`:''}<octave>${p.octave}</octave></pitch>`+
              `<duration>${d.ticks}</duration>${ties}<voice>${v.num}</voice>${hostXmlType(d)}${n.mute?'<notehead>x</notehead>':''}`+
              `<staff>${staffNum}</staff>${tied||tech?`<notations>${tied}${tech}</notations>`:''}</note>`);
          }));
          cursor=c.start+c.dur;
        }
        if (cursor<measureTicks) rest(cursor,measureTicks);
        if (vi===0) harmonyUpTo(measureTicks);
      });
    };
    staff(1,1);
    if (includeTab) { out.push(`      <backup><duration>${measureTicks}</duration></backup>`); staff(2,5); }
  }
  // The shared chord ids this editor imported, re-attached on export (site/shell/chord-ids.js); the native snapshot keeps them.
  const hostCids=Harmonia.chordIds.track();
  const editor = {
    id:'fifths', version:'5.1.3',
    // The piece's meter from the pattern drawer. Chord lengths stay in bars, so a new meter needs no conversion;
    // lengths in the same meter come from the drawer's Bars chips and set those chords as the Composer's chips do.
    setMeter(meter,lengths) {
      const ts=state.timeSignature||{};
      if (ts.numerator!==meter[0] || ts.denominator!==meter[1]) {
        state.timeSignature={numerator:meter[0],denominator:meter[1]};
      } else {
        if (!lengths?.length) return;
        const ids=hostChordIds(), byId=new Map(lengths.map(l=>[l.id,l.beats])), perBar=meter[0]*4/meter[1];
        pushUndoSnapshot();
        for (const {slot} of hostPlacements()) {
          const b=byId.get(ids.get(slot));
          if (!b) continue;
          slot.bars=b/perBar;
          slot.durationTicksOverride=null;
          slot.sourceDurationTicks=null;
          const preset=getAllRhythms().find(r=>r.id===slot.rhythmPresetId) || RHYTHM_PRESETS[0];
          slot.rhythm=expandRhythmSteps(preset.steps,slot.bars,slot.subdiv);
        }
      }
      renderAll();
    },
    title:()=>state.projectTitle, playing:()=>state.playMode!=='stopped',
    // The transport position from the audio time the current cycle started at, for the shared click and counter.
    position() {
      const plan=activePlaybackPlan, ctx=editor.audio(), bpm=playbackLastBpm||96;
      if (state.playMode==='stopped' || !plan || !(plan.cycleDurationTicks>0) || !ctx) return {playing:false, tick:0, bpm};
      const elapsed=ctx.currentTime-playbackCycleStartSec;
      if (elapsed<0) return {playing:false, tick:0, bpm};
      const cycle=plan.cycleDurationTicks/(plan.ticksPerQuarter||960)*960;
      return {playing:true, tick:(elapsed*bpm/60*960)%cycle, bpm};
    },
    audio() {
      try { const raw=Tone.context.rawContext||Tone.context._context||Tone.context; return typeof raw.createOscillator==='function' ? raw : null; }
      catch { return null; }
    },
    // The held shared sections travel with the native snapshot so a native reload keeps them.
    snapshot() {
      const project=CircleOfFifthsFileExchange.serializeNativeProject();
      return {...project,...(hostSections?{hostShared:{sections:hostSections,extras:hostExtras}}:{}),hostCids:hostCids.save()};
    },
    // The export carries each chord's rendered notes (its drawer pattern, or the native rhythm), as Cube
    // Dance and Tonnetz do, so the workspace Export matches the MIDI. The standalone complete_performance
    // profile marks its chords analysis-only, which other editors would not play, so the chords stay the
    // editable ones and only gain their note links. The sync drops chord-rendered notes, so the shared
    // progression is the editable one.
    performance() {
      // Native chords keep the id they are first given, so a deletion before them does not renumber them.
      hostChordIds();
      const editable=CircleOfFifthsFileExchange.buildMusicStudioExchange({profile:'editable_progression'});
      const complete=CircleOfFifthsFileExchange.buildMusicStudioExchange({profile:'complete_performance'});
      const links=new Map(complete.chords.map(c=>[c.id,c.noteEventIds||[]]));
      const linked=new Set([...links.values()].flat());
      const mse={...editable,chords:editable.chords.map(c=>links.get(c.id)?.length?{...c,noteEventIds:links.get(c.id)}:c),
        noteEvents:[...(editable.noteEvents||[]),...(complete.noteEvents||[]).filter(n=>linked.has(n.id))]};
      return hostCids.stamp(Harmonia.fingering.withCapo(hostWriteBack(hostSounding(mse)),hostCapo()));
    },
    load(text) {
      const doc=JSON.parse(text);
      if (doc?.type==='cof_studio_project') {
        CircleOfFifthsFileExchange.loadNativeProject(doc);
        ({sections:hostSections=null,extras:hostExtras=null}=doc.hostShared||{});
        hostCids.restore(doc.hostCids);
        return;
      }
      // Key the shared sections by position so sections[0..3] land on A..D in order.
      const keyed=Array.isArray(doc?.sections) ? {...doc,sections:doc.sections.map((s,i)=>({...s,key:SECTION_KEYS[i]||'S'+(i+1)}))} : doc;
      const result=CircleOfFifthsFileExchange.commitImportTransaction(JSON.stringify(keyed),{importMode:'replace'});
      if (!result.ok) throw Error(result.error || 'fifths declined import');
      hostCids.remember(doc);
      // The shared capo wins over a native one; without it the native capo stays.
      const nativeCapo=state.capo;
      if (doc?.extensions?.harmonia?.capo!==undefined) {
        state.capo=Harmonia.fingering.capoOf(doc);
        const select=document.getElementById('capoSelect');
        if (select) select.value=String(state.capo);
      }
      ({sections:hostSections,extras:hostExtras}=hostSectionsFrom(doc));
      hostVoice(doc);
      // The import drew at the native capo; redraw when the shared one differs, even if no slot changed.
      if (state.capo!==nativeCapo) renderAll();
    },
    // Sections A..D in play order; each slot is one shared chord keyed by its shared id (hostChordIds).
    chords:()=>{ const ids=hostChordIds(); return hostPlacements().map(cp=>({id:ids.get(cp.slot),startTick:cp.startTick,durationTicks:cp.durationTicks,
      midi:slotMidis(cp.slot,hostCapo()),asPlayed:Boolean(cp.slot.literalPitchLocked),style:'fifths',symbol:getSlotDisplayName(cp.slot)}));},
    // A custom voicing is fingered; as played chords also carry customVoicing natively but stay as played.
    // A fingered chord's identity comes from its symbol (root and quality), not its notes, so a voicing
    // stripped to two strings is still that chord. Its bass is the lowest sounding note, as the sync sets it.
    // The record is capo-free: midis sound as given and frets are absolute, as if played without a capo.
    fingerings:()=>hostPlacements().filter(({slot})=>slot.customVoicing && !slot.literalPitchLocked && slot.performanceSource!=='imported_exact').map(({slot,startTick})=>{
      // The key is in the sounding frame, as the shared chord is.
      const intervals=CHORD_QUALITIES[slot.quality]?.intervals, shift=soundingShift(slot);
      const pcs=(intervals ? intervals.map(iv=>slot.rootPc+iv) : (slot.pitchClasses||[slot.rootPc])).map(p=>p+shift);
      const midis=slotMidis(slot,hostCapo());
      const frets=!hostKeyboardOnly(slot) && Array.isArray(slot.frets) && slot.frets.some(f=>f!==null) ? slot.frets.map(f=>f===null || f===undefined ? null : f+shift) : null;
      return {startTick,fingered:{v:1,midis,frets,key:Harmonia.fingering.chordKey(pcs,midis[0])}};
    }),
    // The rest keep their place on the neck as a hint, capo-free like a record's frets.
    shapes:()=>hostPlacements().filter(({slot})=>!hostKeyboardOnly(slot) && Array.isArray(slot.frets) && slot.frets.some(f=>f!==null))
      .map(({slot,startTick})=>({startTick,frets:slot.frets.map(f=>f===null || f===undefined ? null : f+soundingShift(slot))})),
    // Every path (fretboard, tab, MIDI, playback and chords) must sound the record's midis exactly.
    // Under the current capo the absolute frets become written frets, as a player would finger them.
    // A string fretted below the capo cannot be written that way, so the chord keeps its absolute frets
    // with the capo baked in, as hostVoice stores hosted chords; it still sounds the same notes.
    receiveFingerings(map) {
      if (!map?.size) return;
      const capo=hostCapo();
      for (const {slot,startTick,secKey} of CanonicalTimelineResolver.resolveProjectTimeline(state,'all').chordPlacements) {
        const f=SECTION_KEYS.includes(secKey) && map.get(startTick);
        if (!f) continue;
        const mapped=f.frets ? {frets:f.frets,unplayable:[]} : hostMapFrets(f.midis);
        const written=mapped.frets.every(x=>x===null || x>=capo);
        const shift=written ? capo : 0;
        Object.assign(slot,{customVoicing:true,midis:f.midis.map(m=>m-shift),frets:mapped.frets.map(x=>x===null ? null : x-shift)});
        // The shared root and spelling sound. A written chord goes back to its shape root and name, which
        // the export moves up by the capo again; a baked chord keeps the shared spelling, as hostVoice does.
        // Without a capo the shape is the sounding chord, so its shared name stays too.
        syncSlotAfterPitchEdit(slot,{voicingMode:'exact_midi',keepCustomSymbol:!written || !capo});
        Object.assign(slot,{capoBakedIn:!written,unplayableNotes:mapped.unplayable.map(m=>m-shift)});
        hostMarkKeyboard(slot,!f.frets);
        if (written) Object.assign(slot,{rootPc:mod12(slot.rootPc-capo),detectedName:null});
      }
      renderAll();
    },
    audition(id) {
      const ids=hostChordIds(), cp=hostPlacements().find(p=>ids.get(p.slot)===id);
      if (!cp) throw Error('Unknown chord');
      const notes=hostedSlotNotes(cp.slot,0,cp.durationTicks,hostCapo());
      if (!notes) return void auditionSlotAudio(cp.slot);
      ensureAudio().then(()=>{
        if (!hostAudio.allowed || typeof Tone==='undefined') return;
        const now=Tone.now(), secPerTick=60/Math.max(20,Number(state.bpm)||96)/960;
        notes.forEach(e=>playSingleMidi(e.midi,now+e.startTick*secPerTick,Math.max(0.05,e.durationTicks*secPerTick),e.velocity/127,false));
        triggerVisualPulse(cp.slot,'D',true);
      });
    },
    stop() {
      // Also releases held synths and the drone.
      stopPlayback();
      if (masterVol) masterVol.mute=true;
    },
    arm() {
      if (masterVol) masterVol.mute=false;
    }
  };

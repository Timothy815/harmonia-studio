  // Executed inside the Tablature Studio IIFE, after its original listeners are installed.
  // The shared progression plays on one linked chord track. Its sound is chordPart, the same
  // 960-PPQ rows Cube Dance, Tonnetz and Circle of Fifths render from the drawer patterns; the
  // tab beats on that track are only their written picture. The runtime patches make the
  // transport (buildMasterTimeline, via initRun) and the MIDI export (buildMidiBytes) play
  // chordPart in place of the chord track's beats. Tablature's own tracks play their own notes.
  // var, not let: patched standalone code may call these before this hook has run.
  var CHORD_TRACK='harmonia-chords', hostProgression=null, chordPart=[], hostFlags=[];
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
  // Each chord's shape on the chord track, frets low E to high E above the capo. A fingered chord keeps
  // its record's frets, moved under the capo; one the capo passes, or an unfingered one, takes the
  // lowest playable shape of its sounding notes. The record and the sound are never changed here.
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
  // The written picture of the chord part, on the 48-per-quarter tab grid (20 ticks per step).
  // Onsets within an eighth of a group's first note (a strum's spread) share one beat. Display only.
  function drawPart() {
    if (!hostProgression) return;
    const track=chordTrack(), meta=ensureExchangeMeta();
    const sorted=[...chordPart].sort((a,b)=>a.startTick-b.startTick || a.midi-b.midi);
    const {byChord,lifted}=shapes(track), display=[];
    // A note sits on its shape's string; Tablature's own import keeps those frets (preserve_tab).
    const place=row=>{
      const frets=byChord.get(row.cid), s=frets ? frets.findIndex((f,i)=>f!==null && lifted[i]+f===row.midi) : -1;
      return s<0 ? {string:null,fret:null} : {string:lifted.length-s,fret:frets[s]};
    };
    let head=null, at=0;
    sorted.forEach((row,i)=>{
      if (head===null || row.startTick-head>=120) { head=row.startTick; at=Math.round(head/MSE_TICK_SCALE)*MSE_TICK_SCALE; }
      const end=Math.round((row.startTick+row.durationTicks)/MSE_TICK_SCALE)*MSE_TICK_SCALE;
      display.push({id:'hc_'+i,trackId:CHORD_TRACK,chordId:row.cid,startTick:at,durationTicks:Math.max(MSE_TICK_SCALE,end-at),
        midi:row.midi,velocity:row.velocity,channel:0,role:'melody_harmony',origin:'pattern',...place(row),articulation:''});
    });
    const totalTicks=Math.max(0,...sharedChords().map(c=>(c.startTick||0)+(c.durationTicks||0)));
    const built=ImportTransaction.buildMeasuresFromNotes(display,track,state.timeSig,meta.sections||[],{totalTicks,fingeringMode:'preserve_tab'});
    track.measures=built.measures;
    meta.performanceEvents=(meta.performanceEvents||[]).filter(e=>e.trackId!==CHORD_TRACK).concat(display);
    meta.unresolvedNotes=(meta.unresolvedNotes||[]).filter(e=>e.trackId!==CHORD_TRACK);
    syncTrackMeasureLengths();
    renderAll();
    showFlags();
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
    const flag=(reason,e,startTick)=>out.push({reason,trackId:e.trackId,id:e.id,startTick});
    for (const f of flags) flag(f.reason,{trackId:notes[f.index].trackId,id:notes[f.index].id},f.startTick);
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
    // A drum track keeps its patterns. When every pattern hit moved by whole bars, the arrangement grows to
    // the new length and the patterns keep playing. Otherwise the patterns play up to the first bar a hit
    // moved in, and the hits from there on are written as the track's imported events: the track turns
    // hybrid and is flagged drum-flattened. Imported hits slide as they are.
    const slideDrums=(tr,drums)=>{
      const oldCount=ProjectDurationResolver.getTrackMeasureCount(tr,fromTs), region=tr.generatedRegion;
      let k=0;
      const hits=drums.map(({delta,copy,drum,kind,repeatOf,gen,...e})=>copy ? {...e,id:before[repeatOf].id+'~r'+(++k)} : e);
      const oldStart=e=>e.startTick-e.delta;
      const last=drums.filter(e=>!e.copy).reduce((a,e)=>!a || oldStart(e)>oldStart(a) ? e : a,null);
      const newEnd=Math.max(oldCount*fromBar+Math.max(0,last?.delta||0),...hits.map(e=>e.startTick+Math.max(1,e.durationTicks||1)));
      const target=Math.max(1,Math.ceil(newEnd/toBar));
      const genIdx=drums.map((e,i)=>e.gen ? i : -1).filter(i=>i>=0), impIdx=drums.map((e,i)=>e.gen ? -1 : i).filter(i=>i>=0);
      const keys=list=>list.map(e=>e.startTick+'|'+e.midi).sort();
      const pad=()=>{ if ((tr.measures||[]).length) while (tr.measures.length<target) tr.measures.push(makeEmptyMeasure(0,{},0)); };
      // An imported hit keeps every field it had; a slide copy is a new hit with its source's fields.
      const origImp=new Map((tr.importedPercussionEvents||[]).map((ev,i)=>[ev?.id || 'ne_'+tr.id+'_imp_'+i,ev]));
      const imported=impIdx.map(i=>{
        const hit=hits[i], orig=origImp.get(drums[i].copy ? before[drums[i].repeatOf].id : hit.id);
        return orig ? {...deepClone(orig),id:drums[i].copy ? hit.id : orig.id,startTick:hit.startTick}
          : ImportTransaction.buildPercussionTrackFromNotes(tr.id,tr.name,[hit],toTs,1).importedPercussionEvents[0];
      });
      const writeImported=extra=>{
        if (!impIdx.length && !extra.length && !Array.isArray(tr.importedPercussionEvents)) return;
        tr.importedPercussionEvents=[...imported,...extra].sort((a,b)=>a.startTick-b.startTick || a.midi-b.midi || String(a.id).localeCompare(String(b.id)));
        tr.importedTotalMeasures=Math.max(target,...tr.importedPercussionEvents.map(e=>Math.ceil((e.startTick+1)/toBar)));
      };
      const gens=genIdx.map(i=>hits[i]);
      // Whole bars: grow the arrangement, move each override with its bar, and check the patterns now play the slid hits.
      if (fromCap===toCap && genIdx.every(i=>drums[i].delta%toBar===0)) {
        const snap=deepClone({arrangement:tr.arrangement,generatedRegion:tr.generatedRegion,measureOverrides:tr.measureOverrides,measures:tr.measures});
        const grow=target-oldCount;
        if (grow>0 && Array.isArray(tr.arrangement) && tr.arrangement.length) {
          const seg=tr.arrangement[tr.arrangement.length-1];
          if ((seg.repeat||1)>1) tr.arrangement.push({...deepClone(seg),id:'arr_'+Math.random().toString(36).slice(2,9),bars:grow,repeat:1});
          else seg.bars=(seg.bars||1)+grow;
        }
        if (grow>0 && region && region.endMeasure>=oldCount) region.endMeasure+=grow;
        if (tr.measureOverrides && typeof tr.measureOverrides==='object') {
          const shift=mi=>{
            const inBar=drums.find(e=>!e.copy && Math.floor(oldStart(e)/fromBar)===mi);
            const prior=drums.filter(e=>!e.copy && oldStart(e)<mi*fromBar).reduce((a,e)=>!a || oldStart(e)>oldStart(a) ? e : a,null);
            return ((inBar||prior)?.delta||0)/toBar;
          };
          const moved={};
          for (const [mi,o] of Object.entries(tr.measureOverrides)) moved[Number(mi)+shift(Number(mi))]=o;
          tr.measureOverrides=moved;
        }
        pad();
        const again=TimelineResolver.extractPercussionNoteEvents(tr,target,toTs).filter(e=>!e.eventSource || e.eventSource==='override');
        if (JSON.stringify(keys(again))===JSON.stringify(keys(gens))) { writeImported([]); return; }
        for (const [key,v] of Object.entries(snap)) if (v===undefined) delete tr[key]; else tr[key]=v;
      }
      // Any other slide: the patterns play up to bar b, the first a pattern hit moved from or to.
      const moved=genIdx.filter(i=>drums[i].delta || drums[i].copy).map(i=>Math.min(hits[i].startTick,drums[i].copy ? before[drums[i].repeatOf].startTick : oldStart(drums[i])));
      const b=fromCap===toCap && moved.length ? Math.floor(Math.min(...moved)/toBar) : 0;
      const flat=gens.filter(e=>e.startTick>=b*toBar);
      const mode=tr.percussionSourceMode||'generated';
      if (flat.length) {
        const reg=tr.generatedRegion, from=reg ? reg.startMeasure||0 : 0, to=Math.min(reg ? reg.endMeasure : oldCount,b);
        tr.generatedRegion=to>from ? {startMeasure:from,endMeasure:to} : {startMeasure:0,endMeasure:0};
        // An override's hits from bar b on are now imported events; the override itself would sound them twice.
        for (const mi of Object.keys(tr.measureOverrides||{})) if (Number(mi)>=b) delete tr.measureOverrides[mi];
        if (mode==='generated' || mode==='hybrid') tr.percussionSourceMode='hybrid';
        flag('drum-flattened',{trackId:tr.id,id:tr.id},Math.min(...flat.map(e=>e.startTick)));
      }
      const flatEvents=flat.length ? ImportTransaction.buildPercussionTrackFromNotes(tr.id,tr.name,flat,toTs,target).importedPercussionEvents : [];
      writeImported(flatEvents);
      pad();
    };
    for (const tr of state.tracks) {
      if (tr.id===CHORD_TRACK) continue;
      const list=byTrack.get(tr.id)||[];
      if (tr.type==='percussion') {
        const drums=list.filter(e=>e.kind==='drum');
        if (drums.some(e=>e.delta || e.copy)) slideDrums(tr,drums);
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
    chords:()=>sharedChords().map(c=>({id:c.id,startTick:c.startTick||0,durationTicks:c.durationTicks||0,midi:sounding(c),
      asPlayed:!!c.asPlayed,style:'tab',symbol:String(c.symbol||'')})),
    load(text) {
      const doc=JSON.parse(text);
      // A native snapshot restores Tablature's whole project and the progression it was drawn from.
      if (doc && Array.isArray(doc.tracks) && !doc.format) {
        const {hostShared,hostCids:cids,...native}=doc;
        if (!tryRestoreFromJson(JSON.stringify(native))) throw Error('tab declined snapshot');
        hostProgression=hostShared||null;
        if (Array.isArray(cids)) hostCids.restore(cids); else hostCids.remember(hostProgression);
        renderPart();
        return;
      }
      // Tablature's own tracks and their exact notes survive a new progression, read before it arrives.
      const meta=ensureExchangeMeta(), fromTs=state.timeSig, before=ownedEvents(fromTs), oldChords=slideChords(hostProgression);
      const owned=state.tracks.filter(t=>t.id!==CHORD_TRACK);
      const ownEvents=(meta.performanceEvents||[]).filter(e=>e.trackId!==CHORD_TRACK);
      const ownUnresolved=(meta.unresolvedNotes||[]).filter(e=>e.trackId!==CHORD_TRACK);
      // The editable progression goes through Tablature's own import, onto the chord track.
      const chords=(doc.chords||[]).map(({noteEventIds,derivedFromNoteEventIds,...c})=>({...c,trackId:CHORD_TRACK,resolvedMidiNotes:sounding(c)}));
      const result=ImportTransaction.commit({...doc,tracks:[{id:CHORD_TRACK,name:'Chords (linked)',role:'guitar',channel:0}],noteEvents:[],chords},
        {mode:'replace',trackMap:{[CHORD_TRACK]:'new_guitar'}});
      if (!result.ok) throw Error(result.error || 'tab declined import');
      state.capo=Harmonia.fingering.capoOf(doc);
      hostProgression=deepClone(doc);
      hostCids.remember(doc);
      const imported=chordTrack();
      imported.name='Chords (linked)';
      state.tracks=[imported,...owned];
      meta.performanceEvents=(meta.performanceEvents||[]).filter(e=>e.trackId===CHORD_TRACK).concat(ownEvents);
      meta.unresolvedNotes=(meta.unresolvedNotes||[]).filter(e=>e.trackId===CHORD_TRACK).concat(ownUnresolved);
      // They slide with the chords they were written over, into the new progression's meter.
      slideOwned(before,oldChords,slideChords(doc),fromTs);
      renderPart();
      syncControlsFromState();
    },
    setPatterns() { if (hostProgression) renderPart(); },
    // The drawer's meter: each chord takes its new length, the chords re-lay end to end, and the
    // owned tracks slide with them. Tablature's own time signature follows in the meter task.
    setMeter(meter,lengths) {
      if (!hostProgression) return;
      if (lengths) {
        const before=ownedEvents(state.timeSig), oldChords=slideChords(hostProgression);
        const beats=new Map(lengths.map(l=>[l.id,l.beats]));
        let cursor=0;
        for (const c of sharedChords()) {
          const shift=cursor-(c.startTick||0);
          if (beats.has(c.id)) c.durationTicks=beats.get(c.id)*960;
          for (const n of hostProgression.noteEvents||[]) if (n.chordId===c.id) n.startTick+=shift;
          c.startTick=cursor;
          cursor+=c.durationTicks||0;
        }
        const ts={numerator:meter[0],denominator:meter[1]};
        hostProgression.metadata={...hostProgression.metadata,timeSignature:ts};
        hostProgression.timeSignatureMap=[{tick:0,...ts}];
        if (hostProgression.metadata.timeSignatureMap) hostProgression.metadata.timeSignatureMap=[{tick:0,...ts}];
        slideOwned(before,oldChords,slideChords(hostProgression),state.timeSig);
      }
      renderPart();
    },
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
  // Test and diagnostics handle. hostAudio is declared by the bridge, after this hook.
  window.__HARMONIA_TAB__={editor,chordTrack,hostedRows,get chordPart(){return chordPart},get hostAudio(){return hostAudio},get playback(){return playback},get flags(){return hostFlags},
    get slideFlags(){return slideFlags},get state(){return state},ownedEvents:()=>ownedEvents(state.timeSig),
    performanceEvents:()=>TimelineResolver.resolveProjectPerformanceEvents({scope:'entire'}).noteEvents,makeTrack,makePercussionTrack};

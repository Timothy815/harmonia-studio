(() => {
  const pc=m=>((m%12)+12)%12;
  const pitch=m=>Number.isInteger(m)&&m>=0&&m<=127;
  const keys=['sections','tracks','chords','noteEvents','arrangement','endTick'];
  const spell=(p,example)=>(
    /[b♭]/.test(example??'')?'C Db D Eb E F Gb G Ab A Bb B':'C C# D D# E F F# G G# A A# B'
  ).split(' ')[pc(p)].replace('#',example?.includes('♯')?'♯':'#').replace('b',example?.includes('♭')?'♭':'b');

  function updateHarmony(chord,root,quality,bass) {
    const oldRoot=chord.rootPitchClass, oldBass=chord.bassPitchClass;
    if(root!==oldRoot) {
      chord.geometryEdited=true;
      const leading=chord.symbol?.match(/^[A-G][#b♯♭]?/)?.[0];
      if(leading) chord.symbol=spell(root,leading)+chord.symbol.slice(leading.length);
      if(chord.rootSpelling) chord.rootSpelling=spell(root,chord.rootSpelling);
      if(typeof chord.root==='string' && /^[A-G][#b♯♭]?$/.test(chord.root)) chord.root=spell(root,chord.root);
      if(typeof chord.root==='number') chord.root=root;
      chord.rootPitchClass=root;
    }
    if(quality!==chord.quality) {
      chord.geometryEdited=true;
      chord.quality=quality;
      chord.symbol=spell(root,chord.rootSpelling??chord.symbol)+(quality==='min'?'m':'');
    }
    if(bass!=null && bass!==oldBass) {
      chord.bassPitchClass=bass;
      if(chord.bassSpelling) chord.bassSpelling=spell(bass,chord.bassSpelling);
      chord.symbol=chord.symbol?.replace(/\/([A-G][#b♯♭]?)$/,(_,old)=>'/'+spell(bass,old));
    }
  }
  function owned(music,chord) {
    const ids=new Set(chord.noteEventIds??[]);
    const events=music.noteEvents.filter(n=>n.chordId===chord.id || ids.has(n.id));
    const otherClaims=new Set(music.chords.filter(c=>c.id!==chord.id).flatMap(c=>c.noteEventIds??[]));
    if(events.some(n=>(n.chordId && n.chordId!==chord.id)||otherClaims.has(n.id)) ||
       (!events.length && chord.derivedFromNoteEventIds?.length))
      throw Error('This chord has analytical or ambiguous note ownership');
    return events;
  }
  function moveVoices(chord,events,oldVoicing,newVoicing) {
    if(oldVoicing.length!==newVoicing.length || !newVoicing.length || !newVoicing.every(pitch))
      throw Error('Specify one valid MIDI pitch for each existing voice');
    const pitches=new Map();
    oldVoicing.forEach((m,i)=>{
      if(pitches.has(m) && pitches.get(m)!==newVoicing[i])
        throw Error('Identical voices cannot be individually reassigned without voice IDs');
      pitches.set(m,newVoicing[i]);
    });
    for(const event of events) {
      if(event.channel===9) continue;
      if(!pitches.has(event.midi)) throw Error('An owned event has no matching voice');
      event.midi=pitches.get(event.midi);
    }
    chord.resolvedMidiNotes=[...newVoicing];
  }
  function extend(music,chord) {
    const section=music.sections.find(s=>s.id===chord.sectionId);
    const end=chord.startTick+chord.durationTicks;
    if(section) section.durationTicks=Math.max(section.durationTicks,end-section.startTick);
    music.endTick=Math.max(music.endTick,end,...music.noteEvents.map(n=>n.startTick+n.durationTicks));
  }
  function edit(source,intent,uuid) {
    const music=structuredClone(source);
    const {type,chordId}=intent;
    const chord=music.chords.find(c=>c.id===chordId);
    if(type==='insert') {
      const {voicing,root,quality,symbol}=intent;
      if(!Array.isArray(voicing)||!voicing.length||voicing.length>16||!voicing.every(pitch)||
         !Number.isInteger(root)||root<0||root>11||!['maj','min','aug'].includes(quality)||
         typeof symbol!=='string'||symbol.length>32) throw Error('Invalid new chord');
      const section=music.sections.find(s=>s.id===intent.sectionId)??music.sections.at(-1);
      const startTick=section?music.chords.filter(c=>c.sectionId===section.id)
        .reduce((end,c)=>Math.max(end,c.startTick+c.durationTicks),section.startTick):music.endTick;
      const track=music.tracks.find(t=>t.role==='chords'||t.role==='harmony')||
        {id:uuid(),role:'chords',name:'Harmony',channel:0,instrument:'piano'};
      if(!music.tracks.includes(track)) music.tracks.push(track);
      const inserted={id:uuid(),trackId:track.id,...(section?{sectionId:section.id}:{}),role:'authored',
        origin:'harmonia',startTick,durationTicks:1920,symbol,rootPitchClass:root,quality,
        resolvedMidiNotes:[...voicing],pitchClasses:[...new Set(voicing.map(pc))],
        bassPitchClass:pc(Math.min(...voicing)),inversion:0,voicingMode:'literal',
        generatePlayback:true,generateMidi:true,noteEventIds:[]};
      if(section && music.sections.some(s=>s.id!==section.id && s.startTick>=startTick &&
          s.startTick<startTick+inserted.durationTicks)) throw Error('Insertion would enter another section');
      for(const midi of voicing) {
        const id=uuid();
        inserted.noteEventIds.push(id);
        music.noteEvents.push({id,chordId:inserted.id,trackId:track.id,
          ...(section?{sectionId:section.id}:{}),midi,velocity:86,channel:track.channel??0,
          startTick,durationTicks:1920,role:'performance',origin:'harmonia'});
      }
      music.chords.push(inserted);
      extend(music,inserted);
    } else if(type==='sectionRename' || type==='sectionAdd') {
      const name=typeof intent.name==='string' && intent.name.trim();
      if(!name||name.length>80) throw Error('Enter a section name of up to 80 characters');
      if(type==='sectionAdd') {
        const section={id:uuid(),name,startTick:music.endTick,durationTicks:0};
        music.sections.push(section);
        music.arrangement.push({id:uuid(),sectionId:section.id,startTick:section.startTick});
      } else {
        const section=music.sections.find(s=>s.id===intent.sectionId);
        if(!section) throw Error('Select a section');
        section.name=name;
      }
    } else {
      if(!chord) throw Error('Select an existing chord');
      const events=owned(music,chord), voices=chord.resolvedMidiNotes??[];
      if(type==='transpose') {
        const {semitones}=intent;
        if(!Number.isInteger(semitones)||!semitones||Math.abs(semitones)>48||!voices.length)
          throw Error('Choose a nonzero interval and an explicit voicing');
        const shifted=voices.map(n=>n+semitones);
        if(!shifted.every(pitch)||events.some(n=>n.channel!==9&&!pitch(n.midi+semitones)))
          throw Error('Transposition would exceed MIDI pitch range');
        chord.resolvedMidiNotes=shifted;
        for(const n of events) if(n.channel!==9) n.midi+=semitones;
        const root=chord.rootPitchClass==null?null:pc(chord.rootPitchClass+semitones);
        const bass=chord.bassPitchClass==null?null:pc(chord.bassPitchClass+semitones);
        updateHarmony(chord,root,chord.quality,bass);
      } else if(type==='voicing' || type==='geometry') {
        if(type==='geometry' && (!['maj','min'].includes(chord.quality)||
           !['maj','min'].includes(intent.quality)||!Number.isInteger(intent.root)||intent.root<0||intent.root>11))
          throw Error('Geometric transforms require a supported major or minor triad');
        if(!Array.isArray(intent.voicing)) throw Error('Missing voicing');
        if(type==='geometry') {
          const expected=new Set([intent.root,pc(intent.root+(intent.quality==='min'?3:4)),pc(intent.root+7)]);
          const actual=new Set(intent.voicing.map(pc));
          const original=new Set(voices.map(pc));
          if(original.size!==3||actual.size!==3||[...actual].some(p=>!expected.has(p)))
            throw Error('Transformation did not produce an exact triad');
        }
        if(type==='voicing' && intent.voicing.some((m,i)=>pc(m)!==pc(voices[i])))
          throw Error('Voicing changes may shift each voice by octaves');
        moveVoices(chord,events,voices,intent.voicing);
        updateHarmony(chord,type==='geometry'?intent.root:chord.rootPitchClass,
          type==='geometry'?intent.quality:chord.quality,pc(Math.min(...intent.voicing)));
        const bassInterval=pc(chord.bassPitchClass-chord.rootPitchClass);
        if([0,3,4,7,10,11].includes(bassInterval))
          chord.inversion=bassInterval===0?0:bassInterval===7?2:bassInterval>=10?3:1;
      } else if(type==='duration') {
        const duration=intent.ticks;
        if(!Number.isInteger(duration)||duration<1||duration>1e7) throw Error('Invalid duration in ticks');
        const scale=t=>Math.round(t*duration/chord.durationTicks);
        for(const n of events) {
          const offset=n.startTick-chord.startTick;
          n.startTick=chord.startTick+scale(offset);
          n.durationTicks=Math.max(1,scale(offset+n.durationTicks)-scale(offset));
        }
        chord.durationTicks=duration;
      } else if(type==='delete') {
        music.chords=music.chords.filter(c=>c.id!==chord.id);
        const ids=new Set(events.map(n=>n.id));
        music.noteEvents=music.noteEvents.filter(n=>!ids.has(n.id));
        for(const c of music.chords) if(c.derivedFromNoteEventIds)
          c.derivedFromNoteEventIds=c.derivedFromNoteEventIds.filter(id=>!ids.has(id));
      } else if(type==='move') {
        const ordered=music.chords.filter(c=>c.sectionId===chord.sectionId)
          .sort((a,b)=>a.startTick-b.startTick);
        if(![-1,1].includes(intent.direction)) throw Error('Invalid move direction');
        const neighbor=ordered[ordered.indexOf(chord)+intent.direction];
        if(!neighbor) throw Error('No adjacent chord in this section');
        const [a,b]=intent.direction===1?[chord,neighbor]:[neighbor,chord];
        const gap=b.startTick-a.startTick-a.durationTicks;
        if(gap<0) throw Error('Overlapping chord spans cannot be reordered');
        const start=a.startTick;
        for(const [c,tick] of [[a,start+b.durationTicks+gap],[b,start]]) {
          for(const n of owned(music,c)) n.startTick+=tick-c.startTick;
          c.startTick=tick;
        }
        const ai=music.chords.indexOf(a), bi=music.chords.indexOf(b);
        [music.chords[ai],music.chords[bi]]=[b,a];
      } else throw Error('Unsupported harmonic operation');
      if(['transpose','voicing','geometry'].includes(type)) {
        chord.pitchClasses=[...new Set(chord.resolvedMidiNotes.map(pc))];
        chord.voicingMode='literal';
      }
      if(type==='duration'||type==='move') extend(music,chord);
    }
    const forward={},inverse={};
    for(const key of keys) if(JSON.stringify(music[key])!==JSON.stringify(source[key])) {
      forward[key]=music[key];
      inverse[key]=source[key];
    }
    if(!Object.keys(forward).length) throw Error('No musical change');
    return {forward,inverse};
  }

  function history(log) {
    const undo=[],redo=[];
    for(const entry of log) {
      if(entry.change.type==='music') {undo.push(entry);redo.length=0}
      if(entry.change.type==='undo') redo.push(undo.pop());
      if(entry.change.type==='redo') undo.push(redo.pop());
    }
    return {undo,redo};
  }
  Harmonia.harmonicEdits={edit,history,keys};
})();

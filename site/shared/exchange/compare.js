(() => {
  const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  const status = (a,b) => same(a,b) ? 'preserved' : b == null ? 'missing' : a == null ? 'inferred' : 'altered';
  const fields = ['midi','velocity','startTick','durationTicks','trackId','channel','sectionId','chordId'];
  const signature = n => JSON.stringify(fields.map(k=>n[k]));
  const sound = n => JSON.stringify([n.midi,n.startTick,n.durationTicks,n.trackId,n.channel]);

  // Consume each destination occurrence once. Prefer exact ID + tuple,
  // then match remaining identical tuples before diagnosing edits by ID.
  function compareNotes(left,right) {
    const ids = new Map(), buckets = new Map(), used = new Set(), matches = [];
    const expected = new Set(left.map(sound));
    right.forEach((n,i)=>{
      ids.set(n.id,i);
      const key=signature(n);
      if (!buckets.has(key)) buckets.set(key,[]);
      buckets.get(key).push(i);
    });
    function take(index,i) {
      if (i == null || used.has(i)) return;
      used.add(i);
      matches[index]=right[i];
    }
    left.forEach((n,j)=>{
      const i=ids.get(n.id);
      if (i!=null && signature(n)===signature(right[i])) take(j,i);
    });
    left.forEach((n,j)=>{
      if (matches[j]) return;
      const group=buckets.get(signature(n));
      while (group?.length && !matches[j]) take(j,group.pop());
    });
    const rows=left.map((a,j)=>{
      if (!matches[j]) take(j,ids.get(a.id));
      const b=matches[j];
      if (!b) return {a,status:'missing',detail:'Missing note'};
      const changes = fields.filter(k=>a[k]!==b[k]);
      const inferred = changes.length>0 && changes.every(k=>a[k]==null) && a.id===b.id;
      if (changes.includes('midi')) changes.push((a.midi-b.midi)%12===0?'octave change':'pitch change');
      if (a.id!==b.id) changes.push('event ID');
      return {a,b,status:inferred?'inferred':changes.length?'altered':'preserved',detail:changes.join(', ')};
    });
    right.forEach((b,i)=>{
      if (used.has(i)) return;
      const duplicate=expected.has(sound(b));
      rows.push({b,status:duplicate?'duplicated':'altered',detail:duplicate?'Extra playback occurrence':'Added note'});
    });
    return rows;
  }

  function compareChords(left,right) {
    const targets=new Map(right.filter(b=>b.id).map(b=>[b.id,b]));
    const rows=left.map((a,i)=>{
      const b=targets.get(a.id);
      if (!b) return {a,status:'missing',detail:'Missing step'};
      targets.delete(a.id);
      const changes=['rootPitchClass','quality','resolvedMidiNotes','startTick','durationTicks','trackId','sectionId',
        'noteEventIds','derivedFromNoteEventIds','role','generatePlayback','generateMidi'].filter(k=>!same(a[k],b[k]));
      const inferred=changes.length>0 && changes.every(k=>a[k]==null && b[k]!=null);
      if (right[i]!==b) changes.push('order');
      if (a.bassPitchClass!=null && a.bassPitchClass!==(b.bassPc ?? b.root)) changes.push('bass');
      if (a.symbol!==b.symbol) changes.push('label spelling');
      const absent=changes.some(k=>a[k]!=null && b[k]==null && Object.hasOwn(a,k));
      const derived=inferred && changes.every(k=>Object.hasOwn(b,k) && a[k]==null);
      return {a,b,status:absent?'missing':derived?'inferred':changes.length?'altered':'reconstructed',
        detail:changes.length?changes.join(', '):'Label reconstructed from interpreted step'};
    });
    for (const b of right) if (!b.id || targets.has(b.id))
      rows.push({b,status:b.geometryInferred?'inferred':'altered',detail:'Additional analytical step'});
    return rows;
  }

  function duration(view) {
    let end = view.declaredEnd ?? 0;
    for (const list of [view.notes,view.sections,view.chords])
      for (const e of list) end=Math.max(end,(e.startTick??0)+(e.durationTicks??0));
    return end;
  }

  function compare(left,right) {
    const notes=compareNotes(left.notes,right.notes);
    const chords=compareChords(left.chords,right.chords);
    const checks=[];
    const add=(group,name,a,b,result=status(a,b))=>checks.push({group,name,a,b,status:result});
    const perf='Performance', harmony='Harmony', meta='Metadata';
    for (const [group,label,key] of [
      [meta,'Project title','title'],[meta,'Composer','composer'],[meta,'MSE schema','schema'],
      [perf,'Ticks per quarter','ppq'],[perf,'Tempo map','tempo'],[perf,'Time signatures','meter'],
      [perf,'Key signatures','keys'],[perf,'Tracks','tracks'],[perf,'Automation','automation'],
      [perf,'Markers','markers'],[meta,'Extensions','extensions']
    ]) add(group,label,left[key],right[key]);
    const sections=v=>v.sections.map(({id,name,startTick,durationTicks})=>({id,name,startTick,durationTicks}));
    add(harmony,'Section order and timing',sections(left),sections(right));
    add(perf,'Total span · ticks',duration(left),duration(right));
    add(perf,'Total span · quarters',duration(left)/left.ppq,duration(right)/right.ppq);
    if (left.declaredEnd!=null) add(meta,'Declared end tick',left.declaredEnd,right.declaredEnd);
    const {title,composer,ticksPerQuarter,totalDurationTicks,explicitEndTick,...other}=left.metadata;
    add(meta,'Source header fields',other,undefined,'unsupported');
    const warnings=[...right.warnings];
    if (left.ppq!==right.ppq) warnings.push('Tick values are compared literally. Tonnetz rescales and rounds to 960 PPQ. Check the quarter-note span separately.');
    if (left.metadata.bpm!=null && left.metadata.bpm!==right.tempo[0]?.bpm)
      add(perf,'Header vs initial tempo',left.metadata.bpm,right.tempo[0]?.bpm);
    if (left.chords.some(c=>c.inversion!=null || c.voicingMode!=null))
      add(harmony,'Inversion and voicing labels',left.chords.map(c=>[c.inversion,c.voicingMode]),undefined,'unsupported');
    const positions=new Map((left.extensions?.tonnetz?.steps??[]).map(s=>[s.chordId,s]));
    const geometry=right.chords.map(c=>{
      const position=positions.get(c.id);
      const a=position && {q:position.q,r:position.r};
      const b={q:c.q,r:c.r};
      return {id:c.id,a,b,status:c.geometryInferred?'inferred':status(a,b)};
    });
    if (geometry.some(g=>g.status==='inferred')) warnings.push('Tonnetz inferred lattice positions. Coordinates are separate from the performance.');
    if (left.chords.some(c=>c.generatePlayback && c.noteEventIds?.length))
      warnings.push('Linked chords describe explicit notes. Only noteEvents are counted, once per occurrence.');
    if (!same(left.extensions,right.extensions)) warnings.push('Some extension content was consumed or omitted. Compare both payloads.');
    return {notes,chords,geometry,checks,warnings};
  }
  Object.assign(Harmonia,{compare,compareNotes,duration});
})();

// Evaluate the preview first, then verify the real re-export independently.
(() => {
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  function preflight({left,right,report}) {
    const failures=[];
    if(report.notes.some(row=>row.status!=='preserved')) failures.push('note events');
    if(report.checks.some(c=>c.group==='Performance' && c.status!=='preserved')) failures.push('performance maps, tracks or duration');
    if(report.checks.some(c=>c.name==='Section order and timing' && c.status!=='preserved')) failures.push('section boundaries');
    if(report.chords.some(c=>!c.a || !c.b || ['rootPitchClass','quality','startTick','durationTicks','trackId','sectionId','resolvedMidiNotes']
      .some(k=>!equal(c.a[k],c.b[k])))) failures.push('chord content');
    if(left.chords.some(c=>c.generatePlayback && !c.noteEventIds?.length)) failures.push('unlinked playback chord');
    const events=new Map(left.notes.map(n=>[n.id,n]));
    const claimed=new Set();
    for(const c of left.chords) {
      for(const id of c.noteEventIds??[]) {
        const n=events.get(id);
        if(claimed.has(id) || !n || (n.chordId && n.chordId!==c.id)) {
          failures.push('ambiguous note ownership');
          break;
        }
        claimed.add(id);
      }
    }
    if(!equal(left.extensions?.cubeDance,right.extensions?.cubeDance)) failures.push('Cube Dance data');
    return failures;
  }

  function verify(original,output) {
    Harmonia.validate(output);
    const failures=[];
    const compare=(name,a,b)=>{if(!equal(a,b)) failures.push(name)};
    const a=original.metadata,b=output.metadata;
    compare('resolution',a.ticksPerQuarter,b.ticksPerQuarter);
    compare('title',a.title,b.title);
    if(a.totalDurationTicks!=null) compare('duration',a.totalDurationTicks,b.projectDurationTicks);
    for(const key of ['tempoMap','timeSignatureMap','keySignatureMap','markers','automation'])
      compare(key,original[key]??[],output[key]??[]);
    compare('Cube Dance extension',original.extensions?.cubeDance,output.extensions?.cubeDance);
    const pick=(list,keys)=>list.map(item=>keys.map(key=>item[key]));
    // Empty unused B/C slots and default mixer fields are native Tonnetz scaffolding.
    const declared=new Set(original.sections.map(s=>s.id));
    const sections=list=>pick(list,['id','name','startTick','durationTicks']);
    compare('sections',sections(original.sections),sections(output.sections.filter(s=>declared.has(s.id)||s.durationTicks)));
    for(const track of original.tracks) {
      const dest=output.tracks.find(t=>t.id===track.id);
      if(!dest || Object.keys(track).some(k=>!equal(track[k],dest[k]))) failures.push('track '+track.id);
    }
    const chords=list=>pick(list,['id','sectionId','trackId','rootPitchClass','quality','resolvedMidiNotes',
      'startTick','durationTicks','noteEventIds','derivedFromNoteEventIds','generatePlayback','generateMidi']);
    compare('chords',chords(original.chords),chords(output.chords));
    const notes=Harmonia.compareNotes(original.noteEvents,output.noteEvents);
    if(notes.some(n=>n.status!=='preserved')) failures.push('note events');
    if(failures.length) throw Error('Re-export differs in '+failures.join(', '));
    return {sections:declared.size,chords:output.chords.length,notes:notes.length};
  }

  async function stage(candidate,transfer) {
    try {
      const {transaction,bytes}=transfer;
      const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
      const doc=JSON.parse(text);
      Harmonia.validate(doc);
      // Untrusted strings must not become markup in legacy editor templates.
      JSON.parse(text,(key,value)=>{
        if (['__proto__','constructor','prototype'].includes(key) || key.includes('<') ||
            (typeof value==='string' && value.includes('<'))) throw Error('Unsupported markup or object key');
        return value;
      });
      const pending=await candidate.call('preview',{transaction,text});
      if (pending.transaction!==transaction) throw Error('Stale import preview');
      const result=await candidate.call('accept',{transaction});
      if (!result.completed || result.transaction!==transaction) throw Error('No commit confirmation');
      const exported=await candidate.call('export');
      const verified=verify(doc,exported);
      const snapshot=await candidate.call('snapshot');
      return {verified,snapshot};
    } catch(error) {
      candidate.dispose();
      throw error;
    }
  }
  Harmonia.transfer={preflight,verify,stage};
})();

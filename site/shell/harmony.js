(() => {
  const uuid=()=>crypto.randomUUID();
  const ppq=960;
  const lists=['sections','tracks','chords','noteEvents','tempoMap','timeSignatureMap','keySignatureMap','automation','markers'];
  function validChange(change) {
    if(change?.type==='rename') return typeof change.title==='string';
    if(['undo','redo'].includes(change?.type)) return typeof change.target==='string';
    return change?.type==='music' && change.intent && ['forward','inverse'].every(key=>
      change[key] && Object.keys(change[key]).every(field=>Harmonia.harmonicEdits?.keys.includes(field)));
  }
  function freeze(value) {
    if(value && typeof value==='object' && !Object.isFrozen(value)) {
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    }
    return value;
  }
  function exchange(doc) {
    const {music,source}=doc;
    return structuredClone({
      ...source.exchangeFields,format:'MusicStudioExchange',schemaVersion:source.exchangeVersion,
      metadata:{...source.metadata,title:doc.title,ticksPerQuarter:ppq,ppq,totalDurationTicks:music.endTick,
        projectDurationTicks:music.endTick,explicitEndTick:music.endTick},
      ...Object.fromEntries(lists.map(key=>[key,music[key]])),extensions:music.extensions
    });
  }
  function validate(doc) {
    if(doc?.format!=='HarmoniaHarmonicDocument' || doc.schemaVersion!==1 ||
       ![doc.id,doc.projectId,doc.title].every(v=>typeof v==='string' && v.trim()) ||
       !Number.isSafeInteger(doc.revision) || doc.revision<0 || doc.music?.ppq!==ppq ||
       !Number.isSafeInteger(doc.music.endTick) || doc.music.endTick<0 || doc.music.endTick>2e10 ||
       !doc.source || !Array.isArray(doc.history) || !Array.isArray(doc.music.arrangement) ||
       ![doc.created,doc.modified].every(v=>typeof v==='string' && Number.isFinite(Date.parse(v))))
      throw Error('Invalid shared harmonic document version or identity');
    const mse=exchange(doc);
    Harmonia.validate(mse);
    for(const key of lists) if(!Array.isArray(doc.music[key])) throw Error('Missing '+key);
    const sections=new Set(mse.sections.map(s=>s.id));
    const occurrences=new Set();
    for(const item of doc.music.arrangement) {
      if(!sections.has(item.sectionId) || typeof item.id!=='string' || !item.id ||
         occurrences.has(item.id) || !Number.isSafeInteger(item.startTick) || item.startTick<0)
        throw Error('Invalid section occurrence');
      occurrences.add(item.id);
    }
    for(const item of [...mse.sections,...mse.chords,...mse.noteEvents])
      if(item.startTick+item.durationTicks>doc.music.endTick) throw Error('Event exceeds declared duration');
    if(doc.history.length!==doc.revision || doc.history.some((r,i)=>r.baseRevision!==i ||
        typeof r.id!=='string' || !r.id || typeof r.editor!=='string' || !validChange(r.change)) ||
        new Set(doc.history.map(r=>r.id)).size!==doc.history.length)
      throw Error('Invalid revision history');
    return freeze(doc);
  }
  function create(projectId,input,provenance={},native=null) {
    const original=structuredClone(input);
    Harmonia.validate(original);
    const {format,schemaVersion,metadata,extensions,...fields}=original;
    const music={ppq,extensions:extensions??{}};
    const scale=tick=>{
      const canonical=tick*ppq/metadata.ticksPerQuarter;
      if(!Number.isSafeInteger(canonical)) throw Error('Timing cannot be represented exactly at 960 PPQ');
      return canonical;
    };
    for(const key of lists) {
      music[key]=(fields[key]??[]).map(item=>{
        const record={...item};
        for(const k of ['tick','startTick','durationTicks']) if(record[k]!=null) record[k]=scale(record[k]);
        return record;
      });
      delete fields[key];
    }
    delete fields.ticksPerQuarter;
    music.endTick=[...music.sections,...music.chords,...music.noteEvents]
      .reduce((end,item)=>Math.max(end,item.startTick+item.durationTicks),
        scale(metadata.explicitEndTick ?? metadata.totalDurationTicks ?? metadata.projectDurationTicks ?? 0));
    music.arrangement=music.sections.map(section=>({id:uuid(),sectionId:section.id,startTick:section.startTick}));
    const now=new Date().toISOString();
    return validate({format:'HarmoniaHarmonicDocument',schemaVersion:1,projectId,id:uuid(),
      title:String(metadata.title||'Untitled progression'),revision:0,created:now,modified:now,history:[],
      source:{metadata,exchangeVersion:schemaVersion,exchangeFields:fields,provenance:structuredClone(provenance),
        originalPPQ:metadata.ticksPerQuarter,original:structuredClone(input),native:structuredClone(native)},music});
  }
  function duplicate(doc) {
    const music=structuredClone(doc.music);
    const ids=new Map();
    for(const key of ['sections','tracks','chords','noteEvents','arrangement'])
      for(const item of music[key]) ids.set(key+':'+item.id,uuid());
    const refs={sectionId:'sections',trackId:'tracks',chordId:'chords'};
    for(const key of [...lists,'arrangement']) for(const item of music[key]) {
      if(ids.has(key+':'+item.id)) {
        item.sourceId=item.sourceId??item.id;
        item.id=ids.get(key+':'+item.id);
      }
      for(const [field,kind] of Object.entries(refs)) if(item[field]!=null) item[field]=ids.get(kind+':'+item[field]);
      for(const field of ['noteEventIds','derivedFromNoteEventIds'])
        if(item[field]) item[field]=item[field].map(id=>ids.get('noteEvents:'+id));
    }
    const now=new Date().toISOString();
    return validate({...doc,id:uuid(),revision:0,history:[],created:now,modified:now,
      title:doc.title+' copy',fork:{id:doc.id,revision:doc.revision},music});
  }
  function store(projectId) {
    const docs=new Map();
    return {
      list:()=>[...docs.values()],read:id=>docs.get(id),remove:id=>docs.delete(id),
      add(doc) {
        const next=validate(structuredClone(doc));
        if(next.projectId!==projectId || docs.has(next.id)) throw Error('Progression identity already exists or belongs to another project');
        docs.set(next.id,next);
        return next;
      },
      reopen(data) {
        const doc=validate(structuredClone(data));
        return this.add({...doc,projectId,id:docs.has(doc.id)?uuid():doc.id,
          recoveredFrom:{projectId:doc.projectId,id:doc.id,revision:doc.revision}});
      },
      prepare({id,baseRevision,transaction,editor,change}) {
        const doc=docs.get(id);
        if(!doc || doc.revision!==baseRevision ||
           doc.history.some(entry=>entry.id===transaction)) throw Error('Invalid or stale harmonic revision');
        let title=doc.title,music=doc.music,entry;
        if(change?.type==='rename') {
          title=change.title?.trim();
          if(!title) throw Error('Enter a progression title');
          entry={type:'rename',title};
        } else if(change?.type==='undo'||change?.type==='redo') {
          const target=Harmonia.harmonicEdits.history(doc.history)[change.type].at(-1);
          if(!target) throw Error('Nothing to '+change.type);
          music={...music,...target.change[change.type==='undo'?'inverse':'forward']};
          entry={type:change.type,target:target.id};
        } else {
          const intent=structuredClone(change);
          entry={type:'music',intent,...Harmonia.harmonicEdits.edit(music,intent,uuid)};
          music={...music,...entry.forward};
        }
        const next=validate({...doc,title,music,revision:baseRevision+1,modified:new Date().toISOString(),
          history:[...doc.history,{id:transaction,baseRevision,editor,change:entry,previousTitle:doc.title}]});
        return {previous:doc,next};
      },
      publish({previous,next}) {
        if(docs.get(next.id)!==previous || previous.id!==next.id || next.revision!==previous.revision+1)
          throw Error('Cannot publish an outdated harmonic revision');
        docs.set(next.id,next);
        return next;
      },
      accept(proposal) {
        return this.publish(this.prepare(proposal));
      },
      rollback(previous,next) {
        if(docs.get(next.id)!==next || previous.id!==next.id ||
           previous.revision+1!==next.revision || next.history.at(-1)?.previousTitle!==previous.title)
          throw Error('Cannot restore an outdated harmonic revision');
        docs.set(previous.id,validate(previous));
      }
    };
  }
  function projection(doc) {
    const {music}=doc;
    const tempo=music.tempoMap.length?[...music.tempoMap]:[{tick:0,bpm:doc.source.metadata.bpm||84}];
    tempo.sort((a,b)=>a.tick-b.tick);
    if(tempo[0].tick!==0) tempo.unshift({tick:0,bpm:doc.source.metadata.bpm||tempo[0].bpm});
    if(tempo.some(t=>!Number.isFinite(t.bpm)||t.bpm<=0)) throw Error('Invalid playback tempo');
    let seconds=0;
    const segments=tempo.map((t,i)=>{
      if(i) seconds+=(t.tick-tempo[i-1].tick)*60/(ppq*tempo[i-1].bpm);
      return {...t,seconds};
    });
    function at(tick) {
      let lo=0,hi=segments.length-1;
      while(lo<hi) {
        const mid=Math.ceil((lo+hi)/2);
        if(segments[mid].tick<=tick) lo=mid;
        else hi=mid-1;
      }
      const t=segments[lo];
      return t.seconds+(tick-t.tick)*60/(ppq*t.bpm);
    }
    const performance=music.noteEvents.map(note=>({...note,attack:at(note.startTick),
      release:at(note.startTick+note.durationTicks)}));
    const mse=exchange(doc);
    // Legacy importers may infer reduced visual forms. Opaque content stays with the head.
    for(const [key,field] of [['cubeDance','chordMappings'],['tonnetz','steps'],['tablature','arrangements']]) {
      const mappings=mse.extensions[key]?.[field];
      if(Array.isArray(mappings)) {
        const byId=new Map(music.chords.map(c=>[c.sourceId??c.id,c.id]));
        for(const mapping of mappings) if(byId.has(mapping.chordId)) mapping.chordId=byId.get(mapping.chordId);
        const stale=new Set(music.chords.filter(c=>c.geometryEdited).map(c=>c.id));
        mse.extensions[key][field]=mappings.filter(mapping=>!stale.has(mapping.chordId));
      }
    }
    return {id:doc.id,revision:doc.revision,mse,performance,end:at(music.endTick)};
  }
  function adapter(app) {
    return {
      async read(channel,projectId) {
        const before=await channel.call('summary');
        const native=await channel.call('snapshot');
        const mse=await channel.call('export');
        if((await channel.call('summary')).revision!==before.revision) throw Error('Source changed during capture');
        return create(projectId,mse,{app,version:channel.identity.version,documentId:channel.documentId,
          revision:before.revision},native);
      },
      async stage(channel,doc,current,editing=false) {
        try {
          const plan=projection(doc);
          if(editing) {
            const history=Harmonia.harmonicEdits.history(doc.history);
            plan.editing={undo:!!history.undo.at(-1),redo:!!history.redo.at(-1)};
          }
          if(channel.app!==app) throw Error('Wrong harmonic adapter');
          await channel.call('harmonicLoad',{plan});
          const readback=await channel.call('harmonicRead');
          const {geometry,warnings,...received}=readback;
          if(JSON.stringify(received)!==JSON.stringify(plan) || current()!==doc)
            throw Error('Stale or divergent harmonic projection');
          return {geometry,warnings};
        } catch(error) {
          channel.dispose();
          throw error;
        }
      }
    };
  }
  Harmonia.harmony={create,duplicate,store,validate,exchange,projection,adapter};
})();

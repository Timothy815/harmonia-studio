// Move the progression between editors on switch, through their own importers (docs/NATIVE_SYNC.md).
(() => {
  const LIMIT=20;
  const order=(a,b)=>{for(let i=0;i<a.length;i++) if(a[i]!==b[i]) return a[i]<b[i]?-1:1; return 0;};
  const sorted=rows=>rows.map(r=>r.map(v=>v??'')).sort(order);
  function digest(mse) {
    const sections=(mse?.sections||[]).map(s=>[s.name,s.startTick,s.durationTicks]);
    // A fingering or shape joins its chord's row only when present, so progressions without one keep their digests.
    const fingered=c=>c.extensions?.harmonia?.fingered ? [JSON.stringify(c.extensions.harmonia.fingered)] : [];
    const shape=c=>c.extensions?.harmonia?.shape ? [JSON.stringify(c.extensions.harmonia.shape)] : [];
    const chords=sorted((mse?.chords||[]).map(c=>[c.startTick,(c.resolvedMidiNotes||[])[0]??-1,c.durationTicks,c.symbol,(c.resolvedMidiNotes||[]).join(),...fingered(c),...shape(c)]));
    const notes=sorted((mse?.noteEvents||[]).map(n=>[n.startTick,n.midi,n.durationTicks,n.velocity,n.trackId,n.channel]));
    const patterns=JSON.stringify(mse?.extensions?.harmonia?.patterns??null);
    // The meter joins only when it is not 4/4, so 4/4 progressions keep their digests.
    const m=globalThis.Harmonia?.meter?.fromExchange(mse)||[4,4];
    // Likewise the capo joins only when it is not 0.
    const capo=globalThis.Harmonia?.fingering?.capoOf(mse)||0;
    return JSON.stringify([sections,chords,notes,patterns,...(m[0]===4&&m[1]===4?[]:[m]),...(capo?[capo]:[])]);
  }
  // Notes rendered from chords belong to one editor's groove and instrument; each editor renders its own.
  // An as-played chord's notes are the chord itself, as written, and travel with it.
  function progression(mse) {
    if(!mse?.chords?.length) return mse;
    const played=mse.chords.filter(c=>c.asPlayed===true), own=new Set(played.map(c=>c.id));
    const keep=new Set(played.flatMap(c=>c.noteEventIds||[]));
    const linked=new Set(mse.chords.flatMap(c=>[...(c.noteEventIds||[]),...(c.derivedFromNoteEventIds||[])]));
    const strip=({noteEventIds,derivedFromNoteEventIds,...chord})=>chord.asPlayed===true && noteEventIds ? {...chord,noteEventIds} : chord;
    return {...mse,chords:mse.chords.map(strip),noteEvents:(mse.noteEvents||[]).filter(n=>n.chordId ? own.has(n.chordId) && keep.has(n.id) : !linked.has(n.id))};
  }
  // owned: editors whose own tracks outlive a progression change; they load their older snapshot before it.
  function create({storage,key='harmonia.harmony.head',decorate=m=>m,owned=[]}) {
    let entries=[];
    try { entries=JSON.parse(storage?.getItem(key)||'{}').entries||[]; } catch {}
    const seenBy={};
    const head=()=>entries[0]||null;
    // Chords saved before they had stable ids gain them here, once, oldest first so each revision inherits the
    // last one's; the digest ignores cids, so no revision changes.
    const ids=globalThis.Harmonia?.chordIds;
    const stamp=(mse,prev=[])=>!ids || !mse?.chords?.some(c=>!ids.of(c)) ? mse : {...mse,chords:ids.carry(prev,mse.chords).chords};
    if(ids && entries.some(e=>e.mse?.chords?.some(c=>!ids.of(c)))) {
      let prev=[];
      for(const e of [...entries].reverse()) { e.mse=stamp(e.mse,prev); prev=e.mse?.chords||[]; }
      save();
    }
    function save() {
      // Fall back to the head alone when storage is full.
      for(const list of [entries,entries.slice(0,1)]) try { storage?.setItem(key,JSON.stringify({entries:list})); return; } catch {}
    }
    // replace drops the head it supersedes, so a run of pattern edits keeps one revision. A snapshot without a
    // revision is the new entry's; one carried forward keeps its own, unless it was current for the replaced head.
    function publish(entry,replace=false) {
      const prior=head()?.revision;
      entries=[{...entry,revision:(prior||0)+1,at:new Date().toISOString()},...entries.slice(replace?1:0)].slice(0,LIMIT);
      for(const native of Object.values(entries[0].natives))
        if(native.revision==null || replace && native.revision===prior) native.revision=entries[0].revision;
      save();
      return entries[0].revision;
    }
    async function leave(app,call) {
      const mse=decorate(progression(await call('export'))), snapshot=await call('snapshot'), value=digest(mse), current=head();
      const blank=m=>!m?.chords?.length && !m?.noteEvents?.length, empty=blank(mse);
      // An editor's own rendering of the head it loaded is not a change.
      // An editor with owned tracks and no chords has nothing to say about the progression: its snapshot is
      // kept, never current, so its next visit loads the head over it.
      if(current && empty && owned.includes(app) && !blank(current.mse)) {
        current.natives[app]={revision:0,snapshot}; save();
        return {published:false,revision:current.revision};
      }
      // With no head yet, its tracks still need one: it publishes an empty progression, its snapshot current.
      // A snapshot that says it owns nothing (owned:false) has no tracks to keep.
      if(current ? current.digest===value || current.loaded?.[app]===value : empty && (!owned.includes(app) || snapshot?.owned===false)) {
        if(current) { current.natives[app]={revision:current.revision,snapshot}; save(); seenBy[app]=current.revision; }
        return {published:false,revision:current?.revision||0};
      }
      const music=d=>{const a=JSON.parse(d);a.splice(3,1);return JSON.stringify(a)};
      const patternOnly=!!current && music(current.digest)===music(value);
      const replace=patternOnly && current.origin===app && !!current.patternOnly;
      // Every other editor's native snapshot is carried forward at its own revision; a replaced head's music is
      // unchanged, so those current for it stay current.
      const carried=Object.fromEntries(Object.entries(current?.natives||{}).map(([id,n])=>[id,{...n}]));
      const natives={...carried,[app]:{snapshot}};
      const revision=publish({origin:app,mse,digest:value,natives,...(patternOnly?{patternOnly}:{})},replace);
      seenBy[app]=revision;
      return {published:true,revision};
    }
    // after(head) runs once the editor has loaded the head, before its rendering is digested.
    async function enter(app,call,after) {
      const current=head();
      if(!current || seenBy[app]===current.revision) return {loaded:'none',revision:current?.revision||0};
      const native=current.natives[app]?.revision===current.revision;
      // A native snapshot takes the head's cids, which older snapshots lack.
      const snapshot=native && current.natives[app].snapshot, cids=current.mse?.chords;
      const text=native ? (snapshot && typeof snapshot==='object' && ids && cids ? {...snapshot,hostCids:cids} : snapshot) : progression(current.mse);
      // An older snapshot brings back the editor's own tracks, with its own cids, so the progression that follows
      // moves them as it would have live.
      // One whose snapshot is null had none in the file it came from, so it starts blank.
      const kept=!native && owned.includes(app) && current.natives[app], older=kept && (kept.snapshot===null ? {blank:true} : kept.snapshot);
      if(older) await call('importHarmony',{text:JSON.stringify(older)});
      await call('importHarmony',{text:JSON.stringify(text)});
      await after?.(current);
      current.loaded={...current.loaded,[app]:digest(decorate(progression(await call('export'))))};
      seenBy[app]=current.revision;
      save();
      return {loaded:native?'native':'mse',revision:current.revision};
    }
    async function restore(revision,app,call,after) {
      const entry=entries.find(e=>e.revision===revision);
      if(!entry) throw Error('Unknown revision '+revision);
      // Snapshots current for the entry become current for its copy; carried-forward ones keep their revisions.
      const natives=Object.fromEntries(Object.entries(entry.natives||{}).map(([id,{revision,snapshot}])=>
        [id,revision===entry.revision ? {snapshot} : {revision,snapshot}]));
      publish(structuredClone({origin:entry.origin,mse:entry.mse,digest:entry.digest,natives}));
      return enter(app,call,after);
    }
    // A progression from a shared file becomes the next revision. The file's native snapshots come with it at
    // revision 0, never current, so only an editor with owned tracks restores its own before the progression.
    async function adopt(mse,app,call,after,natives={}) {
      const kept=Object.entries(natives && typeof natives==='object' ? natives : {})
        .filter(([,n])=>n && typeof n==='object' && n.snapshot!=null).map(([id,n])=>[id,{revision:0,snapshot:structuredClone(n.snapshot)}]);
      // An owned editor the file has no snapshot for drops the tracks of the song before.
      for(const id of owned) if(!kept.some(([k])=>k===id)) kept.push([id,{revision:0,snapshot:null}]);
      publish({origin:'file',mse:stamp(mse),digest:digest(mse),natives:Object.fromEntries(kept)});
      return enter(app,call,after);
    }
    return {digest,leave,enter,restore,adopt,head,seen:app=>seenBy[app],
      history:()=>entries.map(({revision,origin,at})=>({revision,origin,at}))};
  }
  Harmonia.harmonySync={create,progression};
})();

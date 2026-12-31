  const privatePianoBank={loaded:Object.create(null),notes:[],status:'idle'};
  function harmonicPianoBank() {
    return parent.Harmonia?.salamander??privatePianoBank;
  }

  function loadHarmonicPiano(ctx,notify) {
    const bank=parent.Harmonia?.loadPiano?.(ctx)??privatePianoBank;
    const inform=()=>notify(pianoStatus());
    if(bank===privatePianoBank) bank.status='fallback';
    inform();
    bank.pending?.then(inform);
    return bank;
  }

  function pianoStatus() {
    const bank=harmonicPianoBank();
    if(bank.status==='ready') return {kind:'ready',text:'Salamander ready'};
    if(bank.status==='loading') return {kind:'loading',text:'Loading Salamander · synth preview'};
    if(bank.status==='fallback') return {kind:'fallback',text:'Salamander unavailable · synth fallback'};
    return {kind:'fallback',text:'Salamander loads on first play'};
  }

  function harmonicPianoVoice(ctx,midi,velocity) {
    const bank=harmonicPianoBank();
    if(bank.status!=='ready') return null;
    const root=Object.keys(bank.loaded).map(Number).reduce((best,key)=>
      best==null || Math.abs(key-midi)<Math.abs(best-midi)?key:best,null);
    if(root==null) return null;
    const source=ctx.createBufferSource();
    const gain=ctx.createGain();
    source.buffer=bank.loaded[root];
    source.playbackRate.value=2**((midi-root)/12);
    source.connect(gain);
    gain.connect(hostAudio.output(ctx));
    const now=ctx.currentTime;
    gain.gain.setValueAtTime(Math.max(.001,.72*velocity),now);
    source.start(now);
    source.onended=()=>{source.disconnect();gain.disconnect()};
    return ()=>{
      const release=ctx.currentTime;
      gain.gain.cancelScheduledValues(release);
      gain.gain.setValueAtTime(Math.max(.001,gain.gain.value),release);
      gain.gain.exponentialRampToValueAtTime(.001,release+.18);
      source.stop(release+.2);
    };
  }

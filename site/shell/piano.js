(() => {
  const notes=[33,36,39,42,45,48,51,54,57,60,63,66,69,72,75,78,81,84];
  const bank={loaded:Object.create(null),notes,status:'idle',retryAt:0,pending:null};
  Harmonia.salamander=bank;
  Harmonia.loadPiano=ctx=>{
    if(bank.pending || bank.status==='ready' || Date.now()<bank.retryAt) return bank;
    let decoder=ctx;
    try {
      if(typeof OfflineAudioContext==='function') decoder=new OfflineAudioContext(1,1,44100);
    } catch { /* Use the playing editor's decoder if needed. */ }
    if(!decoder || typeof fetch!=='function') {
      bank.status='fallback';
      bank.retryAt=Date.now()+5000;
      return bank;
    }
    bank.status='loading';
    // The shell owns downloads so an editor can close while they finish.
    bank.pending=Promise.all(notes.map(async midi=>{
      if(bank.loaded[midi]) return;
      const pitch={0:'C',3:'Ds',6:'Fs',9:'A'}[midi%12];
      const octave=Math.floor(midi/12)-1;
      try {
        const url='https://tonejs.github.io/audio/salamander/'+pitch+octave+'.mp3';
        const response=await fetch(url,{signal:AbortSignal.timeout(10000)});
        if(!response.ok) return;
        bank.loaded[midi]=await decoder.decodeAudioData(await response.arrayBuffer());
      } catch { /* Keep fallback voices available during network or decode errors. */ }
    })).then(()=>{
      bank.status=Object.keys(bank.loaded).length>=4?'ready':'fallback';
      bank.retryAt=Date.now()+5000;
      bank.pending=null;
    });
    return bank;
  };
})();

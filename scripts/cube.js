  const editor = {
    id:'cube', version:APP_VERSION,
    title:()=>state.projectTitle, playing:()=>state.isPlaying,
    snapshot:()=>buildNativeProjectPayload(),
    performance:()=>buildMusicStudioExchange('performance'),
    stop:()=>{stopPlayback(); AudioEngine.silence()},
    arm:()=>AudioEngine.unmute(),
    load(text) {
      const result=commitImportTransaction(parseImportedJson(text,{allowEmptyShared:true}),{mode:'replace'});
      if (!result.ok) throw Error('cube declined import');
    }
  };

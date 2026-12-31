  const editor = {
    id:'cube', version:APP_VERSION,
    title:()=>state.projectTitle, playing:()=>state.isPlaying,
    snapshot:()=>buildNativeProjectPayload(),
    performance:()=>buildMusicStudioExchange('performance'),
    stop:()=>{stopPlayback(); AudioEngine.silence()},
    arm:()=>AudioEngine.unmute(),
    chords() {
      const out=[];
      let prev=null;
      const lists=['A','B','C'].map(k=>state.sections[k]||[]);
      for (const es of state.extraSections||[]) lists.push(es.steps||[]);
      for (const list of lists) for (const step of list) {
        const resolved=resolveStepMidiDetailed(step,{prevMidi:prev,voicingMode:state.voicingMode});
        prev=resolved.midi;
        if (step.isRest || !resolved.midi.length) continue;
        out.push({id:step.id,
          startTick:Number.isFinite(step.startTick)?step.startTick:0,
          durationTicks:Math.max(1,Number.isFinite(step.durationTicks)&&step.durationTicks>0?Math.round(step.durationTicks):Math.round((Number(step.beats)||2)*PPQ)),
          midi:[...resolved.midi],asPlayed:!!step.preserveImportedEvents,style:state.arpMode});
      }
      return out;
    },
    audition(id) {
      const c=editor.chords().find(x=>x.id===id);
      if (!c) throw Error('Unknown chord');
      const sec=Math.max(0.3,Math.min(3.5,c.durationTicks/PPQ*(60/Math.max(30,Number(state.bpm)||84))));
      AudioEngine.playChord(c.midi,sec,state.arpMode,0.8);
    },
    load(text) {
      const result=commitImportTransaction(parseImportedJson(text,{allowEmptyShared:true}),{mode:'replace'});
      if (!result.ok) throw Error('cube declined import');
    }
  };

export function challengingHarmony(reference) {
  const mse=structuredClone(reference);
  const chord=mse.chords[0];
  Object.assign(chord,{symbol:'D♭maj9/F',quality:'maj9',rootPitchClass:1,rootSpelling:'D♭',
    bassPitchClass:5,bassSpelling:'F',inversion:1,pitchClasses:[1,3,5,8,0],
    resolvedMidiNotes:[41,61,68,72,75,77],durationTicks:1871});
  const voices=mse.noteEvents.filter(n=>n.chordId===chord.id);
  [41,61,77].forEach((midi,i)=>Object.assign(voices[i],{midi,durationTicks:1091+i*19,velocity:51+i*7}));
  const added=[{...voices[0],id:'unison-with-identical-gate'},
    {...voices[1],id:'high-voice',midi:75},{...voices[2],id:'added-major-seventh',midi:72},
    {...voices[2],id:'fifth',midi:68}];
  mse.noteEvents.push(...added);
  chord.noteEventIds.push(...added.map(n=>n.id));
  mse.tempoMap.push({tick:577,bpm:113},{tick:2701,bpm:71});
  mse.timeSignatureMap.push({tick:7680,numerator:7,denominator:8});
  mse.extensions.example={unknown:['kept'],source:'test'};
  mse.automation=[{tick:367,parameter:'cc64',value:77,trackId:mse.tracks[0].id}];
  return mse;
}

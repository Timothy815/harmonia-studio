(() => {
  const {cube, tonnetz, register} = Harmonia;
  register('cube', {
    name: cube.name, version: cube.version, reference: cube.reference,
    read(doc) {
      const m = doc.metadata;
      if ((m.sourceApplication ?? m.sourceApp) !== cube.name || m.exportProfile !== 'complete_performance')
        throw Error('Choose a Cube Dance “Complete Musical Performance” .mse.json file.');
      if (!doc.noteEvents.length) throw Error('This export contains no explicit performance notes.');
      for (const key of ['totalDurationTicks','explicitEndTick']) {
        if (m[key] != null && (!Number.isSafeInteger(m[key]) || m[key]<0)) throw Error('Invalid ' + key);
      }
      return {title:m.title, composer:m.composer, schema:doc.schemaVersion, ppq:m.ticksPerQuarter,
        sections:doc.sections, chords:doc.chords, notes:doc.noteEvents, tracks:doc.tracks,
        tempo:doc.tempoMap, meter:doc.timeSignatureMap, keys:doc.keySignatureMap,
        automation:doc.automation, markers:doc.markers, declaredEnd:m.explicitEndTick ?? m.totalDurationTicks,
        extensions:doc.extensions, metadata:m};
    }
  });
  register('tonnetz', {
    name:'Tonnetz Composer Studio', version:'3.0.1',
    interpret(text) {
      const parsed = tonnetz.parse(text);
      const sections = [], chords = [];
      function collect(meta, steps) {
        if (meta.startTick == null && !steps.length) return;
        sections.push(meta);
        for (const step of steps) {
          chords.push({...step, sectionId:meta.id, rootPitchClass:step.root,
            symbol:step.customLabel ?? tonnetz.label(step.root,step.quality)});
        }
      }
      for (const [slot,steps] of Object.entries(parsed.sections)) collect(parsed.sectionMeta[slot],steps);
      for (const {steps,...meta} of parsed.extraSections) collect(meta,steps);
      return {title:parsed.title, composer:parsed.composer, ppq:tonnetz.ppq,
        schema:parsed.summary.match(/^MusicStudioExchange v(\S+)/)?.[1],
        sections, chords, notes:parsed.noteEvents, tracks:parsed.tracks,
        tempo:parsed.tempoMap, meter:parsed.timeSignatureMap, keys:parsed.keySignatureMap,
        automation:parsed.automation, markers:parsed.markers, declaredEnd:parsed.explicitEndTick,
        extensions:parsed.preservedExtensions, warnings:parsed.warnings};
    }
  });
})();

import {readFileSync, mkdirSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const read = name => readFileSync(new URL('../'+name,import.meta.url),'utf8');
export function runtime(app) {
  if (!['cube','tonnetz','fifths','tab'].includes(app)) throw Error('Unknown editor');
  const baseline={fifths:'circle_of_fifths',tab:'tablature_studio_v3_3_0'}[app] || app;
  const [digest,path] = read('SHA256SUMS').split('\n').find(line=>line.includes('standalone/'+baseline)).split('  ');
  let html=read(path);
  if(createHash('sha256').update(html).digest('hex')!==digest) throw Error('Unrecognized baseline '+path);
  function replace(from,to) {
    if (html.split(from).length!==2) throw Error('Expected one runtime anchor: '+from);
    html=html.replace(from,()=>to);
  }
  const insert=(anchor,code)=>replace(anchor,anchor+'\n'+code);
  const guard=anchor=>insert(anchor,'    if (!hostAudio.allowed) return;');
  // Scope bridge and integration hooks to the editor's private closure.
  let end='})();\n</script>\n</body>', head='<head>\n<meta charset="UTF-8">';
  let csp='https://cdn.jsdelivr.net/npm/tone@14.8.49/build/Tone.js';
  if (app==='fifths') {
    // Circle of Fifths is a plain page script: insert the hooks after its DOMContentLoaded handler, at the script's top level.
    end='  </script>\n</body>';
    if (html.split('    });\n'+end).length!==2) throw Error('Expected the DOMContentLoaded handler to end the script');
    head='<head>\n  <meta charset="UTF-8" />';
    csp="https://cdn.tailwindcss.com https://cdnjs.cloudflare.com/ajax/libs/tone/14.8.49/Tone.js; style-src https://fonts.googleapis.com 'unsafe-inline'; font-src https://fonts.gstatic.com";
    for(const [from,to] of [["'cof_studio_projects_v2'","'harmonia.fifths.projects'"],["'cof_studio_custom_rhythms_v2'","'harmonia.fifths.rhythms'"]]) {
      if (html.split(from).length!==2) throw Error('Expected one storage key: '+from);
      html=html.replaceAll(from,to);
    }
    for(const anchor of [
      'async function ensureAudio() {',
      'function playSingleMidi(midi, time = (typeof Tone !== \'undefined\' && Tone ? Tone.now() : 0), dur = 0.7, vel = 0.8, applyCapo = true) {',
      'async function startPlayback(mode) {'
    ]) guard(anchor);
    // These read Tone.now() or build Tone nodes after ensureAudio, which returns early when Tone failed to load.
    for(const anchor of [
      'async function auditionSlotAudio(slot) {',
      'async function startOrUpdateDrone() {\n      if (!state.drone.active) { stopDrone(); return; }',
      "async function auditionScale(tonicPc, modeKey, direction = 'asc') {",
      'async function auditionDiatonicChords(tonicPc, modeKey, useSevenths = false) {',
      'async function auditionCharacteristicInterval(tonicPc, modeKey) {',
      'async function auditionChordPair(rootPcA, qA, rootPcB, qB) {',
      'async function auditionCustomSlotsPreview(slots) {'
    ]) insert(anchor,"    if (!hostAudio.allowed || typeof Tone === 'undefined') return;");
    // The default time reads Tone before the guard runs.
    replace('function triggerArticulation(midis, action, time = Tone.now(), applyCapo = true) {',
      'function triggerArticulation(midis, action, time = (typeof Tone !== \'undefined\' && Tone ? Tone.now() : 0), applyCapo = true) {\n    if (!hostAudio.allowed) return;');
    // Hosted imports play each chord's resolvedMidiNotes (scripts/fifths.js marks those slots hostVoiced).
    // CAGED re-voicing leaves them alone until the user changes that chord.
    insert('    function syncSlotAfterPitchEdit(slot, options = {}) {\n      if (!slot) return;','      slot.hostVoiced = false;');
    // A variant chip re-voices with CAGED; re-sync it fully like the quality menu (capo, pitch classes, bass).
    replace('          slot.midis = fretsToMidis(slot.frets);\n          renderAll();\n          auditionActiveChord();\n        });\n      });',
      '          slot.midis = fretsToMidis(slot.frets);\n          syncSlotAfterPitchEdit(slot, { voicingMode: \'caged\' });\n          renderAll();\n          auditionActiveChord();\n        });\n      });');
    insert("        const s = prog[i];\n        const safeQ = s.quality === 'custom' ? 'maj' : s.quality;",
      '        if (s.hostVoiced) { prevAvg = getFretStats(s.frets).avg; continue; }');
    // Transposing a fingered chord slides its shape along the neck (scripts/fifths.js hostTransposeFingered).
    replace('      } else if (slot.customVoicing && Array.isArray(slot.midis) && slot.midis.length) {\n        const nextMidis = slot.midis.map(m => Math.round(m) + delta);\n        slot.midis = nextMidis;\n        const mapped = mapMidisToFretsGlobal(nextMidis);\n        slot.frets = mapped.frets;\n        slot.unplayableNotes = mapped.unplayable;\n',
      '      } else if (slot.customVoicing && Array.isArray(slot.midis) && slot.midis.length) {\n        hostTransposeFingered(slot, delta);\n');
    // Transposing moves the imported voicing by the same interval instead of re-voicing it.
    replace('        slot.cagedShape = getBestCagedShape(slot.rootPc, safeQ, prevAvg);\n      } else {\n        const caged = getBestCagedShape(slot.rootPc, safeQ, prevAvg);',
      `        slot.cagedShape = getBestCagedShape(slot.rootPc, safeQ, prevAvg);
      } else if (slot.hostVoiced && Array.isArray(slot.midis) && slot.midis.length) {
        slot.midis = slot.midis.map(m => Math.round(m) + delta);
        const mapped = hostMapFrets(slot.midis);
        slot.frets = mapped.frets;
        slot.unplayableNotes = mapped.unplayable;
        slot.cagedShape = getBestCagedShape(slot.rootPc, safeQ, prevAvg);
      } else {
        const caged = getBestCagedShape(slot.rootPc, safeQ, prevAvg);`);
    insert('          customVoicing: Boolean(s.customVoicing),','          hostVoiced: Boolean(s.hostVoiced),');
    // The keyboard-only marker (scripts/fifths.js hostKeyboardOnly) rides the native snapshot, or a reload would turn the fingering back into a shape.
    insert('          hostVoiced: Boolean(s.hostVoiced),',"          ...(typeof s.hostKeyboardFrets === 'string' ? { hostKeyboardFrets: s.hostKeyboardFrets } : {}),");
    // Reverb is a local setting of this editor: it saves and loads with the native project, never with an export.
    replace('      swing: 0,\n      groove: \'off\',','      swing: 0,\n      reverb: 16,\n      groove: \'off\',');
    replace('        homeKeyIndex: state.homeKeyIndex,\n        bpm: state.bpm,\n        swing: state.swing,\n','        homeKeyIndex: state.homeKeyIndex,\n        bpm: state.bpm,\n        swing: state.swing,\n        reverb: state.reverb,\n');
    replace("      state.swing = Math.min(100, Math.max(0, parseInt(proj.swing, 10) || 0));\n","      state.swing = Math.min(100, Math.max(0, parseInt(proj.swing, 10) || 0));\n      state.reverb = Number.isFinite(Number(proj.reverb)) && proj.reverb !== null && proj.reverb !== '' ? Math.min(75, Math.max(0, Math.round(Number(proj.reverb)))) : 16;\n");
    replace("            document.getElementById('swingVal').textContent = `${state.swing}%`;\n","            document.getElementById('swingVal').textContent = `${state.swing}%`;\n            document.getElementById('reverbSlider').value = String(state.reverb);\n            if (hostReverbNode) hostReverbNode.wet.value = state.reverb / 100;\n");
    replace("      setVal('swingSlider', state.swing);\n","      setVal('swingSlider', state.swing);\n      setVal('reverbSlider', state.reverb);\n      if (hostReverbNode) hostReverbNode.wet.value = state.reverb / 100;\n");
    replace('    let masterVol = null;\n','    let masterVol = null;\n    let hostReverbNode = null;\n');
    replace('const reverb = new Tone.Reverb({ decay: 1.8, wet: 0.16 }).connect(masterVol);','const reverb = new Tone.Reverb({ decay: 1.8, wet: state.reverb / 100 }).connect(masterVol);\n      hostReverbNode = reverb;');
    replace("      document.getElementById('swingSlider').addEventListener('input', (e) => {","      document.getElementById('reverbSlider').addEventListener('input', (e) => {\n        state.reverb = Math.min(75, Math.max(0, parseInt(e.target.value, 10) || 0));\n        document.getElementById('reverbVal').textContent = `${state.reverb}%`;\n        if (hostReverbNode) hostReverbNode.wet.value = state.reverb / 100;\n      });\n      document.getElementById('swingSlider').addEventListener('input', (e) => {");
    replace('        <!-- Groove -->','        <!-- Reverb -->\n        <div class="flex items-center gap-1 bg-slate-900/80 border border-slate-800 rounded-md px-1.5 py-0.5" title="Reverb amount (0% to 75%)">\n          <span class="text-[9.5px] font-semibold text-slate-400 uppercase">Reverb</span>\n          <input id="reverbSlider" type="range" min="0" max="75" value="16" aria-label="Reverb amount" class="w-11 accent-sky-500 cursor-pointer" />\n          <span id="reverbVal" class="text-[9.5px] font-bold text-slate-300 w-6 text-right">16%</span>\n        </div>\n\n        <!-- Groove -->');
    // A chord fingered on the keyboard carries no frets (scripts/fifths.js hostMarkKeyboard), so it moves by
    // semitones; a key added to or taken from a fretboard shape keeps it a shape.
    replace(`          slot.frets = syncFretsFromMidis(slot.midis, slot.frets);
          slot.customVoicing = true;
          syncSlotAfterPitchEdit(slot, { voicingMode: 'exact_midi' });
          runChordIdentification(slot);`,`          const hostShape = slot.customVoicing && !hostKeyboardOnly(slot);
          slot.frets = syncFretsFromMidis(slot.midis, slot.frets);
          slot.customVoicing = true;
          syncSlotAfterPitchEdit(slot, { voicingMode: 'exact_midi' });
          runChordIdentification(slot);
          hostMarkKeyboard(slot, !hostShape);`);
    // A shared chord lasts any whole number of beats; the native bars control still offers ½, 1 and 2.
    replace('bars: [0.5, 1, 2].includes(s.bars) ? s.bars : 1,','bars: Number.isInteger(s.bars*4) && s.bars > 0 ? s.bars : 1,');
    replace('bars: [0.5, 1, 2].includes(snappedBars) ? snappedBars : 1,','bars: Number.isInteger(snappedBars*4) && snappedBars > 0 ? snappedBars : 1,');
    // The piece's meter (scripts/fifths.js setMeter) sets the MusicXML bar length, time signature and MIDI meta.
    replace('      const MEASURE_TICKS_16 = 16;','      const MEASURE_TICKS_16 = Math.round(CanonicalTimelineResolver.measureTicks(state.timeSignature) / 240);');
    replace('          const totalTicks16 = Math.max(4, Math.round((slot.bars || 1) * 16));','          const totalTicks16 = Math.max(4, Math.round((slot.bars || 1) * MEASURE_TICKS_16));');
    replace('          out.push(`        <time><beats>4</beats><beat-type>4</beat-type></time>`);',
      '          out.push(`        <time><beats>${state.timeSignature?.numerator || 4}</beats><beat-type>${state.timeSignature?.denominator || 4}</beat-type></time>`);');
    replace('        0x00, 0xFF, 0x51, 0x03, (mpqn >> 16) & 0xFF, (mpqn >> 8) & 0xFF, mpqn & 0xFF\n      ];',
      '        0x00, 0xFF, 0x51, 0x03, (mpqn >> 16) & 0xFF, (mpqn >> 8) & 0xFF, mpqn & 0xFF\n      ];\n      const hostTs = state.timeSignature || {};\n      if ((hostTs.numerator || 4) !== 4 || (hostTs.denominator || 4) !== 4)\n        trkBytes.push(0x00, 0xFF, 0x58, 0x04, hostTs.numerator, Math.log2(hostTs.denominator), 24, 8);');
    // The shared pattern drawer plays patterned chords (scripts/fifths.js); the rest play natively.
    replace('      const pushNativeSlotEvents = (cp, relStartTick) => {\n        const slot = cp.slot;',
      '      const pushNativeSlotEvents = (cp, relStartTick) => {\n        const hosted = hostedPlaybackEvents(cp, relStartTick, capo);\n        if (hosted) { events.push(...hosted); return; }\n        const slot = cp.slot;');
    replace('          const fretNotes = getSlotFretNotes(slot, effectiveCapo);\n          const total16',
      `          const hostedNotes = hostedSlotNotes(slot, cp.startTick, cp.durationTicks, capo);
          if (hostedNotes) {
            hostedNotes.forEach(e => noteEvents.push({
              id: allocateEventId(null), trackId: remapTrackId(slot.sourceTrackId || null), sectionId: remapSectionId(cp.secId, cp.secId),
              chordId, startTick: e.startTick, endTick: e.startTick + e.durationTicks, durationTicks: e.durationTicks,
              midi: e.midi, velocity: e.velocity, channel: 0, role: 'performance', origin: 'authored_chord', voiceId: 'v1',
              string: null, fret: null, instrument
            }));
            return;
          }
          const fretNotes = getSlotFretNotes(slot, effectiveCapo);
          const total16`);
    replace('              startTick16: cursorInBar16,\n','              startTick16: cursorInBar16,\n              hostOffset16: totalTicks16 - remTicks16,\n              hostTotal16: totalTicks16,\n');
    replace(`          const segEvs = buildSegmentEvents(
            seg.slot, seg.barSteps, seg.stepTicks, seg.startTick16, rhythmMode,
            seg.isChordStart, seg.tonicPc, seg.modeKey
          );
          if (seg.continuesFromPrevBar && segEvs.length && segEvs[0].kind === 'note') {
            segEvs[0].tieStop = true;
          }
          if (seg.continuesToNextBar && segEvs.length && segEvs[segEvs.length - 1].kind === 'note') {`,
      `          // A patterned chord carries its own ties (scripts/fifths.js), so the barline ties below skip it.
          const hostedEvs = hostedXmlEvents(seg);
          const segEvs = hostedEvs || buildSegmentEvents(
            seg.slot, seg.barSteps, seg.stepTicks, seg.startTick16, rhythmMode,
            seg.isChordStart, seg.tonicPc, seg.modeKey
          );
          if (!hostedEvs && seg.continuesFromPrevBar && segEvs.length && segEvs[0].kind === 'note') {
            segEvs[0].tieStop = true;
          }
          if (!hostedEvs && seg.continuesToNextBar && segEvs.length && segEvs[segEvs.length - 1].kind === 'note') {`);
    // MusicXML is written at PPQ 960 (scripts/fifths.js hostXmlMeasure), so patterned chords keep the notes the MIDI plays.
    replace('          out.push(`        <divisions>4</divisions>`);','          out.push(`        <divisions>${HOST_XML_DIV}</divisions>`);');
    replace('      measures.forEach((m, idx) => {\n        out.push(`    <measure number="${m.measureNumber}">`);',
      '      const hostTieVoices = new Map();\n      measures.forEach((m, idx) => {\n        out.push(`    <measure number="${m.measureNumber}">`);');
    replace(`        emitVoice(1, 1);
        if (includeTab) {
          out.push(\`      <backup><duration>\${measureTicks}</duration></backup>\`);
          emitVoice(2, 2);
        }`,`        hostXmlMeasure(out, m, events, includeTab, emitHarmonyForSlot, hostTieVoices);`);
    // The drawer replaces the native rhythm presets: they are never written while hosted, so they round-trip unchanged.
    insert('      const applyRhythmById = (id) => {','        if (hostPatterns.enabled) return;');
    // The sheet and tab previews draw the exported timing (scripts/fifths.js hostPreviewEvents): triplets and the meter.
    replace(`          const events = buildMeasureEvents(m, rhythmMode);
          const mTicks = Math.max(1, events.reduce((s, e) => s + e.ticks, 0));
          events.forEach(ev => {
            const x = x0 + 16 + (ev.startTick / mTicks) * (barW - 24);`,
      `          const events = hostPreviewEvents(m, buildMeasureEvents(m, rhythmMode));
          const mTicks = CanonicalTimelineResolver.measureTicks(state.timeSignature);
          events.forEach(ev => {
            const x = x0 + 16 + (ev.startTick / mTicks) * (barW - 24);
            if (ev.triplet && ev.kind === 'note' && !ev.tieStop)
              svg += \`<text class="tuplet" x="\${x}" y="\${yStaffTop + 50}" text-anchor="middle" font-size="7.5" font-style="italic" fill="#475569">3</text>\`;`);
    replace('· ${state.bpm} BPM · 4/4${state.capo > 0 ?','· ${state.bpm} BPM · ${state.timeSignature?.numerator || 4}/${state.timeSignature?.denominator || 4}${state.capo > 0 ?');
    replace('          svg += `<text x="42" y="${yStaffTop + 15}" font-size="12" font-weight="800" fill="#0f172a">4</text>`;\n          svg += `<text x="42" y="${yStaffTop + 29}" font-size="12" font-weight="800" fill="#0f172a">4</text>`;',
      '          svg += `<text x="42" y="${yStaffTop + 15}" font-size="12" font-weight="800" fill="#0f172a">${state.timeSignature?.numerator || 4}</text>`;\n          svg += `<text x="42" y="${yStaffTop + 29}" font-size="12" font-weight="800" fill="#0f172a">${state.timeSignature?.denominator || 4}</text>`;');
    replace('          const events = buildMeasureEvents(m, rhythmMode);\n          const cname = getSlotDisplayName(m.slot);',
      '          const events = hostPreviewEvents(m, buildMeasureEvents(m, rhythmMode));\n          const cname = getSlotDisplayName(m.slot);');
    replace('          const preset = getAllRhythms().find(r => r.id === slot.rhythmPresetId) || RHYTHM_PRESETS[0];\n          slot.rhythm = expandRhythmSteps(preset.steps, slot.bars, slot.subdiv);\n',
      '          if (!hostPatterns.enabled) {\n            const preset = getAllRhythms().find(r => r.id === slot.rhythmPresetId) || RHYTHM_PRESETS[0];\n            slot.rhythm = expandRhythmSteps(preset.steps, slot.bars, slot.subdiv);\n          }\n');
  } else if (app==='tab') {
    // Tablature Studio is a plain Web Audio page with no external scripts, so the CSP needs no extra sources.
    csp='';
    for(const [from,to] of [["'tablature_studio_v3_recovery'","'harmonia.tab.recovery'"],["'tablature_studio_v3'","'harmonia.tab.projects'"]]) {
      if (html.split(from).length!==2) throw Error('Expected one storage key: '+from);
      html=html.replaceAll(from,to);
    }
    // A drum groove whose generatedRegion ends where the shared song ends (hostEnd, set by scripts/tab.js)
    // counts only the bars it plays: its arrangement past that end stays written but does not lengthen the song.
    replace('            const arrLenH = this.getPercussionArrangementMeasures(tr);','            const arrLenH = tr.generatedRegion?.hostEnd ? 0 : this.getPercussionArrangementMeasures(tr);');
    replace('        const arrLen = this.getPercussionArrangementMeasures(tr);','        const arrLen = tr.generatedRegion?.hostEnd ? 0 : this.getPercussionArrangementMeasures(tr);');
    if (html.split("'TablatureStudioDB'").length!==3) throw Error('Expected two IndexedDB names');
    html=html.replaceAll("'TablatureStudioDB'","'harmonia.tab.db'");
    for(const anchor of ['    ensureContext() {','  function startPlayback(fromStart = false) {']) guard(anchor);
    // The score's noteheads and numbers sit over each beat's hit area; clicks pass through them to the beat.
    replace('      .beat-hit { cursor: pointer; fill: transparent; }',
      '      #mainScoreSvg * { pointer-events: none; }\n      #mainScoreSvg [data-score-m] { pointer-events: all; }\n      .beat-hit { cursor: pointer; fill: transparent; }');
    // Play starts at the selected beat, as Space does; |< moves the selection back to the top.
    replace("    document.getElementById('playBtn').addEventListener('click', () => startPlayback(true));",
      "    document.getElementById('playBtn').addEventListener('click', () => startPlayback(false));");
    // The linked chord track sounds the shared pattern rows (scripts/tab.js chordPart), not its tab beats.
    // initRun builds its timeline here first; the MIDI export resolves its events below.
    replace('      const events = (perf.noteEvents || []).map((ev, idx) => {','      const events = hostNoteEvents(perf.noteEvents || []).map((ev, idx) => {');
    insert("      const perf = TimelineResolver.resolveProjectPerformanceEvents({ scope: 'entire' });\n      const activeTrack = (state.tracks || [])[state.activeTrackIdx] || getActiveTrack();",
      '      perf.noteEvents = hostNoteEvents(perf.noteEvents);');
    // The pattern rows already carry the drawer's swing; Tablature adds no swing or humanize to them.
    replace('        const allowHumanize = opts.deterministic ? false : !!state.humanize;','        const allowHumanize = hostExact(ev) || opts.deterministic ? false : !!state.humanize;');
    replace("        const allowSwing = opts.deterministic ? false : (safeFiniteNum(state.swing, 0, 0, 100) > 0 || state.drumGroove === 'blues');",
      "        const allowSwing = hostExact(ev) || opts.deterministic ? false : (safeFiniteNum(state.swing, 0, 0, 100) > 0 || state.drumGroove === 'blues');");
    // Hosted, the page opens empty (no demo riff) and never autoloads the standalone's own saves: the
    // workspace snapshot is the only source. Boot then has no await, so it is done before the bridge is ready.
    replace("    storageAvailable = probeLocalStorage();\n    let loaded = false;\n",
      "    storageAvailable = probeLocalStorage();\n    let loaded = false;\n    const hostedBoot = parent !== window && location.origin !== 'null' && !!location.hash.slice(1);\n");
    replace("    // 1. Try primary localStorage\n    if (storageAvailable) {","    // 1. Try primary localStorage\n    if (storageAvailable && !hostedBoot) {");
    replace("    // 3. Fallback to window.name (survives iframe refreshes in Google Sites)\n    if (!loaded) {","    // 3. Fallback to window.name (survives iframe refreshes in Google Sites)\n    if (!loaded && !hostedBoot) {");
    replace("    // 4. Fallback to IndexedDB (async)\n    if (!loaded) {","    // 4. Fallback to IndexedDB (async)\n    if (!loaded && !hostedBoot) {");
    replace("      const ms = parseMarkup(PRESETS.smoke.markup, 6);\n      state.tracks = [makeTrack('t1', 'Lead Guitar', 'guitar', 'electric', ms)];",
      "      state.tracks = [makeTrack('t1', 'Lead Guitar', 'guitar', 'electric')];");
  } else if (app==='cube') {
    replace("'cube_dance_studio_v1_2'","'harmonia.cube.v1_2'");
    replace("'cube_dance_studio_v1'","'harmonia.cube.v1'");
    guard('function playNote(midi, durSec = 1.0, vel = 0.78, delaySec = 0, inst = null) {');
    replace('function parseImportedJson(rawInput) {','function parseImportedJson(rawInput, {allowEmptyShared=false}={}) {');
    // A 3/4 piece cycles chord lengths through a beat, two, a bar and two bars.
    replace('    const cycle = [1, 2, 3, 4];','    const cycle = hostMeter[0] === 3 ? [1, 2, 3, 6] : [1, 2, 3, 4];');
    replace("      durBtn.title = 'Click to cycle duration (1 / 2 / 3 / 4 beats)';",
      "      durBtn.title = hostMeter[0] === 3 ? 'Click to cycle duration (1 / 2 / 3 / 6 beats)' : 'Click to cycle duration (1 / 2 / 3 / 4 beats)';");
    replace('if (!rawChords.length && !rawNotes.length) {',
      'if (!allowEmptyShared && !rawChords.length && !rawNotes.length) {');
    // The standalone Close buttons use data-close, which no handler reads.
    replace("    document.querySelectorAll('[data-close-modal]').forEach(",`    document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => {
      if (b.dataset.close === 'modalReplaceConfirm') closeReplaceConfirmModal();
      if (b.dataset.close === 'modalImportPreview') state.pendingImportPackage = null;
      document.getElementById(b.dataset.close)?.classList.remove('open');
    }));
    document.querySelectorAll('[data-close-modal]').forEach(`);
    replace("if (state.autoOrbit && state.viewMode === '3d' && !dragging)", "if (hostAudio.active && state.autoOrbit && state.viewMode === '3d' && !dragging)");
    // Hosted Loop: section and song playback wraps to the start until stopped; standalone still plays once.
    replace(`    const totalMs = Math.round(plan.totalTicks * secPerTick * 1000) + 120;
    const endTimer = setTimeout(() => {
      state.isPlaying = false;`,`    const loops = hostLoop.on === true && !silent;
    const totalMs = Math.round(plan.totalTicks * secPerTick * 1000) + (loops ? 0 : 120);
    const endTimer = setTimeout(() => {
      if (loops && state.isPlaying) { playPerformancePlan(plan, { silent, onDone }); return; }
      state.isPlaying = false;`);
    // The standalone Guitar option has no matching sample bank.
    insert("    const SALAMANDER_NAMES = ['C','Ds','Fs','A'];","    sampleBanks.guitar = sampleBanks.nylon;");
    // The Arp options send 'up'/'down', but playback and export expect 'arpUp'/'arpDown'.
    replace('<option value="up">Arp Up</option>\n        <option value="down">Arp Down</option>','<option value="arpUp">Arp Up</option>\n        <option value="arpDown">Arp Down</option>');
    replace("    state.arpMode = s.arpMode || 'block';","    state.arpMode = ({up:'arpUp',down:'arpDown'})[s.arpMode] || s.arpMode || 'block';");
    replace('return { ensureCtx, preloadInstrument','return { silence: () => { if(master) master.gain.value=0; }, unmute: () => { if(master) master.gain.value=0.72; }, ensureCtx, preloadInstrument');
    // Hosted chord patterns replace the block/arp voicing, so playback and export render the same events.
    insert('      // Materialize authored chord voicing events with stable unique IDs',`      const hostedPattern = isPerf && (!step.preserveImportedEvents || step.hostFingered) && hostPatterns?.enabled && hostPatterns.byChord[step.id];
      const hostedIds = [];
      if (hostedPattern) {
        Harmonia.patterns.renderChord({startTick: relStart, durationTicks: durTicks, midi: chordMidi}, hostedPattern, hostPatterns.swing).forEach((r, i) => {
          const eid = \`ne_\${step.id}_\${i}\`;
          maxTick = Math.max(maxTick, r.startTick + r.durationTicks);
          hostedIds.push(eid);
          emittedEventIds.add(eid);
          events.push({
            id: eid,
            trackId: step.trackId || 'trk_chords',
            sectionId: step.sectionId || \`sec_\${secKey}\`,
            chordId: step.id,
            role: 'performance',
            origin: source,
            startTick: r.startTick,
            durationTicks: r.durationTicks,
            midi: r.midi,
            velocity: r.velocity,
            channel: 0,
            secKey,
            stepIndex: sIdx
          });
        });
      }`);
    // The hosted branch replaces only the block/arp voicing; pedal bass and melody still follow.
    replace("      if (arp === 'arpUp' || arp === 'arpDown') {","      if (hostedPattern) {\n        // voicing already emitted by the hosted pattern\n      } else if (arp === 'arpUp' || arp === 'arpDown') {");
    replace('      chordOwnedEventIds.set(step.id, ownedIds);\n\n      // Optional Pedal Bass','      chordOwnedEventIds.set(step.id, hostedPattern ? hostedIds : ownedIds);\n\n      // Optional Pedal Bass');
    // Auditioning a chord with a hosted pattern plays its rendered events, not the single-chord voicing.
    replace("      AudioEngine.playChord(resolved.midi, Math.max(0.3, Math.min(3.5, exactDur)), state.arpMode, 0.8);",
      "      if (!hostedAudition(step.id)) AudioEngine.playChord(resolved.midi, Math.max(0.3, Math.min(3.5, exactDur)), state.arpMode, 0.8);");
    replace("() => AudioEngine.playChord(state.currentMidi, 1.25, state.arpMode, 0.8));",
      "() => { if (!hostedAudition(state.currentStepId)) AudioEngine.playChord(state.currentMidi, 1.25, state.arpMode, 0.8); });");
    // A chord fingered in Circle of Fifths sounds exactly its fingered notes on every path.
    insert('  function resolveStepSoundingMidi(step, context = {}) {\n    if (!step) return [];','    if (step.hostFingered?.midis?.length) return [...step.hostFingered.midis];');
    insert('  function pushUndo() {','    hostArmFingerCheck();');
    // A semitone shift, of a chord or a section, is a transpose: each fingering moves with its chord
    // (Harmonia.fingering.transpose), immediately and through the preview, and the finger check keeps the moved record.
    replace('      nextArr[idx] = res.nextStep;\n    }',"      nextArr[idx] = res.nextStep;\n    }\n    hostTransposeSteps(arr, nextArr, indices, delta);");
    replace('    pushUndo();\n    applyPendingPerfEventDeltas(nextArr);',"    hostNoteTranspose();\n    pushUndo();\n    applyPendingPerfEventDeltas(nextArr);");
    replace('    const pv = state.pendingPreview;\n    pushUndo();','    const pv = state.pendingPreview;\n    hostNoteTranspose();\n    pushUndo();');
    // Only a chord imported as played keeps its written notes; others still take Cube's voicing.
    replace('            preserveImportedEvents: !isAnalysis && Boolean(relNotes && relNotes.length),',
      '            preserveImportedEvents: !isAnalysis && ch.asPlayed === true && Boolean(relNotes && relNotes.length),');
    // A fingered chord, and a chord imported as played with its written notes, live on the step,
    // so native saves and undo snapshots keep them and export and playback render those notes.
    replace('      importedMetadata: opts.importedMetadata ? JSON.parse(JSON.stringify(opts.importedMetadata)) : null\n    };',
      '      importedMetadata: opts.importedMetadata ? JSON.parse(JSON.stringify(opts.importedMetadata)) : null,\n      ...(opts.hostFingered ? { hostFingered: JSON.parse(JSON.stringify(opts.hostFingered)) } : {}),\n      ...(opts.preserveImportedEvents && opts.importedNoteEvents?.length ? { importedNoteEvents: JSON.parse(JSON.stringify(opts.importedNoteEvents)), preserveImportedEvents: true } : {})\n    };');
    // Voicing controls cannot reshape a fingered chord.
    insert("  function returnSelectedStepToAutoVoicing() {\n    const step = getSelectedStep();\n    if (!step) { showToast('Select an arrangement chord first'); return false; }",
      "    if (step.hostFingered) { showToast('A fingered chord keeps its fingered notes'); return false; }");
    replace('      chip.append(idxEl, lbl, durBtn);','      chip.append(idxEl, lbl, durBtn);\n      if (step.hostFingered) chip.appendChild(hostFingeredTag());');
    // The shared click reads the audio time each playback started at.
    insert('  function stopPlayback() {','    hostPlayStart = null;');
    replace('    const secPerTick = (60 / Math.max(30, Number(state.bpm) || 84)) / PPQ;\n\n    plan.stepTimings.forEach(',
      '    const secPerTick = (60 / Math.max(30, Number(state.bpm) || 84)) / PPQ;\n    hostPlayStart = silent ? null : {at: AudioEngine.ensureCtx()?.currentTime ?? 0, bpm: Math.max(30, Number(state.bpm) || 84)};\n\n    plan.stepTimings.forEach(');
  } else {
    replace("'tonnetz_composer_songs_v1'","'harmonia.tonnetz.songs.v1'");
    // The pattern drawer owns the piece's meter; 3/4 cycles a beat, two, a bar and two bars.
    replace('      buildNativeProject,\n','      buildNativeProject,\n      ensureProjectModel,\n');
    replace('    track.push(0x00, 0xC0, 0x00);\n','    if (hostMeter[0] !== 4 || hostMeter[1] !== 4) track.push(0x00, 0xFF, 0x58, 0x04, hostMeter[0], Math.round(Math.log2(hostMeter[1])), 24, 8);\n    track.push(0x00, 0xC0, 0x00);\n');
    replace('<select id="tabTimeSigSelect">','<select id="tabTimeSigSelect" disabled title="Set in the pattern drawer">');
    replace("      beatsBtn.title = 'Click to cycle duration (1b / 2b / 4b)';",
      "      beatsBtn.title = hostMeter[0] === 3 ? 'Click to cycle duration (1b / 2b / 3b / 6b)' : 'Click to cycle duration (1b / 2b / 4b)';");
    replace('        step.beats = bVal === 1 ? 2 : (bVal === 2 ? 4 : 1);',
      '        step.beats = hostMeter[0] === 3 ? ({1: 2, 2: 3, 3: 6}[bVal] || 1) : (bVal === 1 ? 2 : (bVal === 2 ? 4 : 1));');
    // The standalone analyzer names path chords with an undefined chordSymbol; chordLabel is the short name.
    replace("(${chordSymbol(path[0].root, path[0].quality)})","(${chordLabel(path[0].root, path[0].quality)})");
    replace('        chip.textContent = chordSymbol(step.root, step.quality);','        chip.textContent = chordLabel(step.root, step.quality);');
    // The standalone instrument handler calls an undefined function and never switches.
    replace('    stopAllActiveNotes();\n    state.instrument = e.target.value;','    stopAllAudio();\n    state.instrument = e.target.value;');
    // Tone.js percent-encodes the @ in '@master', which jsdelivr rejects; the unversioned path serves the same files.
    for(const bank of ['guitar-acoustic','harp']) replace(`tonejs-instruments@master/samples/${bank}/`,`tonejs-instruments/samples/${bank}/`);
    // The audio graph loads only the piano, so an instrument chosen before the first Play never loads.
    replace("    loadInstrument('salamander');","    loadInstrument(state.instrument);");
    // Fetch Tone asynchronously. Existing native Web Audio fallback works offline.
    replace('<script src="https://cdn.jsdelivr.net/npm/tone@14.8.49/build/Tone.js"></script>','');
    replace('    loadSavedProgressions();\n    initAudioGraph();','    loadSavedProgressions();');
    replace('      requestAnimationFrame(() => renderVoiceLeadingTimeline());\n      return;',
      '      if (hostAudio.active) requestAnimationFrame(() => renderVoiceLeadingTimeline());\n      return;');
    for(const anchor of [
      'function playMidiNotes(midiArray, durationSec = null, includePedal = true) {',
      'function startProgressionPlayback(mode = \'section\') {',
      'function playMetronomeClick(accent = false) {',
      'function triggerPercussion(midi, velocityGain = 0.8) {',
      'function startIndependentPitchedVoice(voiceHandle, midi, velocityGain, trackId, channel) {',
      'const onMidiMessage = msg => {'
    ]) guard(anchor);
    replace('Math.round(Number(midi) || 60)));\n    const vel =','Math.round(midi ?? 60)));\n    const vel =');
    // Track native destinations, including metronome and percussion.
    html=html.replace(/\.connect\((nativeCtx|clickCtx|ctx)\.destination\)/g,'.connect(hostAudio.output($1))');
    // Hosted Loop: the step player already wraps, so Loop off stops it at the end; the timeline player restarts when Loop is on.
    replace(`      songQueueIdx = (songQueueIdx + 1) % songQueue.length;
      progTimeout = setTimeout(scheduleNextProgStep, Math.round(durSec * 1000));`,`      songQueueIdx = (songQueueIdx + 1) % songQueue.length;
      progTimeout = setTimeout(hostLoop.on === false && songQueueIdx === 0 ? stopProgressionPlayback : scheduleNextProgStep, Math.round(durSec * 1000));`);
    replace(`    state.playStepIdx = (state.playStepIdx + 1) % state.progression.length;
    progTimeout = setTimeout(scheduleNextProgStep, Math.round(durSec * 1000));`,`    state.playStepIdx = (state.playStepIdx + 1) % state.progression.length;
    progTimeout = setTimeout(hostLoop.on === false && state.playStepIdx === 0 ? stopProgressionPlayback : scheduleNextProgStep, Math.round(durSec * 1000));`);
    replace(`      if (state.isPlayingProg) stopProgressionPlayback();
    }, Math.max(120, Math.round(totalSec * 1000) + 120));`,`      if (state.isPlayingProg && hostLoop.on === true) {
        multitrackPlaybackTimers = [];
        if (!scheduleAuthoritativeMultitrackPlayback(mode)) stopProgressionPlayback();
      } else if (state.isPlayingProg) stopProgressionPlayback();
    }, hostLoop.on === true ? Math.max(1, Math.round(totalSec * 1000)) : Math.max(120, Math.round(totalSec * 1000) + 120));`);
    // The shared click owns the metronome and reads the audio time each chord (or timeline pass) started at.
    insert('function playMetronomeClick(accent = false) {','    if (hostClickOwned) return;');
    replace('\n      activateStepForPlayback(step, effBassPc);','\n      hostMarkStep(beats, songQueueIdx === 0);\n      activateStepForPlayback(step, effBassPc);');
    replace('\n    activateStepForPlayback(step, effBassPc);','\n    hostMarkStep(beats, state.playStepIdx === 0);\n    activateStepForPlayback(step, effBassPc);');
    insert('    if (!events.length) return false;','    hostMarkStep(Infinity, true);');
    insert('  function stopProgressionPlayback() {','    hostProgMark = null;');
    // Hosted chord patterns replace the groove: playback, audition and MIDI export render the same events.
    const grooveCall='playGrooveForStep(state.activeNotes, pcToBassMidi(effBassPc), beats);';
    if (html.split(grooveCall).length!==3) throw Error('Expected two groove calls');
    html=html.replaceAll(grooveCall,'playGrooveForStep(state.activeNotes, pcToBassMidi(effBassPc), beats, step);');
    replace('function playGrooveForStep(chordNotes, bassMidi, beats) {','function playGrooveForStep(chordNotes, bassMidi, beats, step) {');
    replace('const events = buildGrooveEvents(chordNotes, bassMidi, beats, state.groove);','const events = hostGrooveEvents(step, chordNotes, bassMidi, beats);');
    replace('const trigger = () => playMidiNotes(ev.notes, durSec, false);','const trigger = () => playMidiNotes(ev.notes, durSec, false, ev.hosted ? ev.vel : null);');
    replace('function playMidiNotes(midiArray, durationSec = null, includePedal = true) {','function playMidiNotes(midiArray, durationSec = null, includePedal = true, vel = null) {');
    replace('inst.triggerAttackRelease(midiToTone(m), dur, now + i * 0.06, 0.8);','inst.triggerAttackRelease(midiToTone(m), dur, now + i * 0.06, vel ? vel / 127 : 0.8);');
    replace('inst.triggerAttackRelease(sorted.map(midiToTone), dur, now, 0.78);','inst.triggerAttackRelease(sorted.map(midiToTone), dur, now, vel ? vel / 127 : 0.78);');
    replace('if (!inst) { playNativeFallback(sorted, dur); return; }','if (!inst) { playNativeFallback(sorted, dur, vel); return; }');
    replace('function playNativeFallback(midiArray, dur) {','function playNativeFallback(midiArray, dur, vel = null) {');
    replace('gain.gain.exponentialRampToValueAtTime(0.12, start + 0.02);','gain.gain.exponentialRampToValueAtTime(0.12 * (vel ? vel / 90 : 1), start + 0.02);');
    replace('const grooveEvents = buildGrooveEvents(notes, bassMidi, beats, state.groove);','const grooveEvents = hostGrooveEvents(step, notes, bassMidi, beats);');
    // Exports (workspace, MusicXML, MIDI) render a hosted chord through its pattern, with a slash bass in the voicing.
    replace(`      const baseMidi = voicedMidi || resolveStepSoundingMidi(step, null);
      if (!Array.isArray(step.noteEventIds) || step.noteEventIds.length !== baseMidi.length) {
        step.noteEventIds = baseMidi.map((_, vi) => \`ne_\${chordId}_\${vi}\`);
      }`,`      const baseMidi = slashVoicing(step, voicedMidi || resolveStepSoundingMidi(step, null));
      const hosted = hostedStepEvents(step, baseMidi, startTick, durTicks);
      const voices = hosted || baseMidi.map(midi => ({ startTick, durationTicks: durTicks, midi, velocity: Number.isFinite(Number(opts.velocity)) ? Math.round(Number(opts.velocity)) : 88 }));
      if (hosted || !Array.isArray(step.noteEventIds) || step.noteEventIds.length !== voices.length) {
        step.noteEventIds = voices.map((_, vi) => \`ne_\${chordId}_\${vi}\`);
      }`);
    replace(`      return baseMidi.map((m, vi) => ({
        id: step.noteEventIds[vi],
        trackId: step.trackId || trackId,
        sectionId: step.sectionId || secId,
        chordId,
        sourceChordId: chordId,
        role,
        origin,
        startTick,
        durationTicks: durTicks,
        midi: Math.max(0, Math.min(127, Math.round(m))),
        velocity: Number.isFinite(Number(opts.velocity)) ? Math.round(Number(opts.velocity)) : 88,`,`      return voices.map(({ startTick, durationTicks, midi: m, velocity }, vi) => ({
        id: step.noteEventIds[vi],
        trackId: step.trackId || trackId,
        sectionId: step.sectionId || secId,
        chordId,
        sourceChordId: chordId,
        role,
        origin,
        startTick,
        durationTicks,
        midi: Math.max(0, Math.min(127, Math.round(m))),
        velocity,`);
    // The chord-and-tab shortcut writes block chords; a hosted chord goes through the performance events instead.
    replace('scopedSteps.every(s => !isStepAnalytical(s));','scopedSteps.every(s => !isStepAnalytical(s)) && !scopedSteps.some(hostedPattern);');
    replace('            const baseMidi = voiced[idx].baseNotes;','            const baseMidi = slashVoicing(step, voiced[idx].baseNotes);');
    insert('{1: 2, 2: 3, 3: 6}[bVal] || 1) : (bVal === 1 ? 2 : (bVal === 2 ? 4 : 1));','        resizeOwnedNotes(step);');
    replace('    state.progression.splice(idx, 1);','    removeOwnedNotes([state.progression[idx]]);\n    state.progression.splice(idx, 1);');
    insert('pushHistory(`Clear ${SECTION_NAMES[state.activeSection]}`);','    removeOwnedNotes(state.progression);');
    replace('      applyPerformanceTransformForSteps(oSlice, nSlice, effPerfOpts);\n    }',
      '      applyPerformanceTransformForSteps(oSlice, nSlice, effPerfOpts);\n      syncOwnedPitches(oSlice,nSlice);\n    } else syncOwnedPitches(prevSteps,committed);');
    // A transform that changes a fingered chord drops the fingering; a transpose moves it with the chord.
    insert('    } else syncOwnedPitches(prevSteps,committed);','    hostCheckFingered(prevSteps, committed, effPerfOpts && !effPerfOpts.op && effPerfOpts.shift ? effPerfOpts : null);');
    insert('    const committed = newSteps.map(cloneStep);','    syncOwnedPitches(origSnap,committed);\n    hostCheckFingered(origSnap,committed);');
    insert('  function resolveStepSoundingMidi(step, prevMidi = null, stepIdx = -1) {\n    if (!step) return [];','    if (step.hostFingered?.midis?.length) return [...step.hostFingered.midis];');
    replace('        ...(s.geometryInferred ? { geometryInferred: true } : {})\n      };','        ...(s.geometryInferred ? { geometryInferred: true } : {}),\n        ...(s.hostFingered ? { hostFingered: JSON.parse(JSON.stringify(s.hostFingered)) } : {})\n      };');
    replace('      pill.appendChild(lbl);','      pill.appendChild(lbl);\n      if (step.hostFingered) pill.appendChild(hostFingeredTag());');
    // A fingered chord exports the chord it names (pitch classes and bass), not the set its fingering happens to sound.
    replace('            const bassPc = baseMidi.length ? mod12(baseMidi[0]) : step.root;','            const bassPc = step.hostFingered ? mod12(hostStepBass(step)) : (baseMidi.length ? mod12(baseMidi[0]) : step.root);');
    replace('              pitchClasses: [...new Set(baseMidi.map(mod12))],','              pitchClasses: step.hostFingered ? [...new Set(hostStepPcs(step).map(mod12))] : [...new Set(baseMidi.map(mod12))],');
    insert('    state.progression.push(first);','    reorderOwnedSteps(state.progression);');
    insert('          state.progression.splice(idx, 0, moved);','          reorderOwnedSteps(state.progression);');
    insert('      const clearLit = (s) => {','        const original = cloneStep(s);');
    insert('        delete s.resolvedMidiNotes;','        syncOwnedPitches([original],[s]);');
    insert('    pushHistory(\'Load PLR Path\');','    removeOwnedNotes(state.progression);');
    // Never evict a first chord with still-live imported notes on a new edit.
    html=html.replaceAll('if (state.progression.length > 24) state.progression.shift();',
      'if (state.progression.length > 24 && !state.projectModel?.noteEvents?.length) state.progression.shift();');
    // An edited gate can overlap its neighbor. Preserve explicit onset anchors.
    replace('        const secStart = cursorTick;',`        const span = pm.sectionMeta?.[secKey] || pm.extraSections?.find(s=>s.id===secId);
        const secStart = span?.startTick ?? cursorTick;
        cursorTick = secStart;`);
    replace('if (!isAnal) cursorTick = Math.max(cursorTick + durTicks, stTick + durTicks);',
      'if (!isAnal) cursorTick = Math.max(cursorTick, stTick + durTicks);');
    replace('durationTicks: Math.max(0, cursorTick - secStart),','durationTicks: Math.max(span?.durationTicks || 0, cursorTick - secStart),');
    // Keep teaching-demo callbacks from rearming audio after a navigation.
    html=html.replace(/setTimeout\(\(\) => (?=playMidiNotes|selectChord|rotateChordAroundPivot|\{ cur = transformChordLattice)/g,
      'hostAudio.schedule(() => ');
    insert('          noteEvents: deepClone(pm.noteEvents || []),\n          tempoMap,','          originalPerformance: deepClone(pm.originalPerformance), explicitEndTick: pm.explicitEndTick,');
  }
  // Route native editor voices before inserting the bridge. The bridge's own
  // master bus must connect directly to the destination.
  const hooks=['site/shell/pattern-presets.js','site/shell/patterns.js','site/shell/meter.js','site/shell/fingering.js','site/shell/chord-ids.js','site/shell/click.js','site/shell/tab-slide.js','scripts/'+app+'.js','scripts/editor-bridge.js'];
  replace(end,hooks.map(read).join('\n')+'\n'+end);
  const script=html.split('<script>')[1].split('</script>')[0];
  const hash=createHash('sha256').update(script.replaceAll('\r\n','\n')).digest('base64');
  // Tone's clock runs in a blob worker: blocked, scheduled releases never fire and held synth notes drone.
  const worker=app==='cube'?'':" worker-src blob:;";
  insert(head,`<meta http-equiv="Content-Security-Policy" content="script-src 'sha256-${hash}' ${csp};${worker} object-src 'none'; base-uri 'none'; frame-src 'none'; form-action 'none'">`);
  return html;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const folder=new URL('../site/editors/',import.meta.url);
  mkdirSync(folder,{recursive:true});
  for(const app of ['cube','tonnetz','fifths','tab']) writeFileSync(new URL(app+'.html',folder),runtime(app));
}

import {readFileSync, mkdirSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const read = name => readFileSync(new URL('../'+name,import.meta.url),'utf8');
export function runtime(app) {
  if (!['cube','tonnetz'].includes(app)) throw Error('Unknown editor');
  const [digest,path] = read('SHA256SUMS').split('\n').find(line=>line.includes('standalone/'+app)).split('  ');
  let html=read(path);
  if(createHash('sha256').update(html).digest('hex')!==digest) throw Error('Unrecognized baseline '+path);
  function replace(from,to) {
    if (html.split(from).length!==2) throw Error('Expected one runtime anchor: '+from);
    html=html.replace(from,()=>to);
  }
  const insert=(anchor,code)=>replace(anchor,anchor+'\n'+code);
  const guard=anchor=>insert(anchor,'    if (!hostAudio.allowed) return;');
  // Scope bridge and integration hooks to the editor's private closure.
  const end='})();\n</script>\n</body>';
  if (app==='cube') {
    replace("'cube_dance_studio_v1_2'","'harmonia.cube.v1_2'");
    replace("'cube_dance_studio_v1'","'harmonia.cube.v1'");
    guard('function playNote(midi, durSec = 1.0, vel = 0.78, delaySec = 0, inst = null) {');
    insert('      track.appendChild(chip);','      if (state.harmonicStrip) markSharedChord(chip,step.id);');
    insert('      const useInst = inst || state.instrument || \'piano\';',
      "      if (harmonic && useInst === 'piano') sampleBanks.piano=harmonicPianoBank();");
    insert('    async function preloadInstrument(inst) {',
      "      if (harmonic && inst === 'piano') {\n        sampleBanks.piano=loadHarmonicPiano(ensureCtx(),editor.showPianoStatus);\n        return;\n      }");
    insert('    function findNearestSample(inst, midi) {',
      "      if (harmonic && inst === 'piano' && harmonicPianoBank().status!=='ready') return null;");
    replace('function parseImportedJson(rawInput) {','function parseImportedJson(rawInput, {allowEmptyShared=false}={}) {');
    replace('if (!rawChords.length && !rawNotes.length) {',
      'if (!allowEmptyShared && !rawChords.length && !rawNotes.length) {');
    replace('const currId = state.currentVertexId;\n      const prevId = state.prevVertexId;',
      'const currId = state.sharedNeutralGraph ? null : state.currentVertexId;\n      const prevId = state.sharedNeutralGraph ? null : state.prevVertexId;');
    replace('            exploreGraphVertex(hit, { audition: true, record: true });',
      '            if (harmonic?.plan.editing) editor.harmonicPick(hit);\n            else exploreGraphVertex(hit, { audition: true, record: true });');
    replace('return { init, draw,', `return {
      sharedCamera(value) {
        if(value) {
          ({yaw,pitch,zoom,panX,panY}=value);
          state.viewMode=value.viewMode;
          draw();
        }
        return {yaw,pitch,zoom,panX,panY,viewMode:state.viewMode};
      },
      zoomShared(factor) { zoom=Math.max(.3,Math.min(4,zoom*factor)); draw(); },
      panShared(direction) {
        if(state.viewMode==='3d') yaw+=direction*.22;
        else panX+=direction*30;
        draw();
      },
      init, draw,`);
    replace("if (state.autoOrbit && state.viewMode === '3d' && !dragging)", "if (hostAudio.active && state.autoOrbit && state.viewMode === '3d' && !dragging)");
    replace('return { ensureCtx, preloadInstrument','return { silence: () => { if(master) master.gain.value=0; }, unmute: () => { if(master) master.gain.value=0.72; }, ensureCtx, preloadInstrument');
  } else {
    replace("'tonnetz_composer_songs_v1'","'harmonia.tonnetz.songs.v1'");
    // Fetch Tone asynchronously. Existing native Web Audio fallback works offline.
    replace('<script src="https://cdn.jsdelivr.net/npm/tone@14.8.49/build/Tone.js"></script>','');
    replace('    loadSavedProgressions();\n    initAudioGraph();','    loadSavedProgressions();');
    insert('      strip.appendChild(pill);','      if (state.harmonicStrip) markSharedChord(pill,step.id);');
    insert("  canvas.addEventListener('contextmenu', e => {\n    e.preventDefault();",
      '    if (harmonic?.plan.editing) return;');
    replace("    const hit = hitTestCanvas(sx, sy);\n\n    if (state.earActive && !state.earSolved) {",
      "    const hit = hitTestCanvas(sx, sy);\n    if (harmonic?.plan.editing) { editor.harmonicPick(hit); return; }\n\n    if (state.earActive && !state.earSolved) {");
    replace('const activePcs = new Set(state.activeNotes.map(mod12));\n    state.midiHeldNotes.forEach(m => activePcs.add(mod12(m)));',
      'const activePcs = new Set(state.sharedNeutralGraph ? [] : state.activeNotes.map(mod12));\n    if (!state.sharedNeutralGraph) state.midiHeldNotes.forEach(m => activePcs.add(mod12(m)));');
    replace('const activeVertMap = new Map();\n    if (isCustomMode) {',
      'const activeVertMap = new Map();\n    if (!state.sharedNeutralGraph && isCustomMode) {');
    replace('    } else {\n      chordVertices(state.activeChord.q, state.activeChord.r, state.activeChord.quality)\n        .forEach(v => activeVertMap',
      '    } else if (!state.sharedNeutralGraph) {\n      chordVertices(state.activeChord.q, state.activeChord.r, state.activeChord.quality)\n        .forEach(v => activeVertMap');
    replace('    if (isCustomMode) {\n      drawComposerHints(S);',
      '    if (state.sharedNeutralGraph) {\n      // The base lattice remains visible without an active chord overlay.\n    } else if (isCustomMode) {\n      drawComposerHints(S);');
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
    replace("          const now = nativeCtx.currentTime;\n          const osc = nativeCtx.createOscillator();\n          const gain = nativeCtx.createGain();",
      "          const sampled = harmonic && state.instrument==='salamander' && harmonicPianoVoice(nativeCtx,m,vel);\n          if (sampled) {\n            releaseFn=()=>{activePitchRefCount.get(m)?.delete(voiceHandle); sampled();};\n          } else {\n          const now = nativeCtx.currentTime;\n          const osc = nativeCtx.createOscillator();\n          const gain = nativeCtx.createGain();");
    replace("              osc.stop(t + 0.045);\n            } catch (_) {}\n          };\n        } else {",
      "              osc.stop(t + 0.045);\n            } catch (_) {}\n          };\n          }\n        } else {");
    // Track native destinations, including metronome and percussion.
    html=html.replace(/\.connect\((nativeCtx|clickCtx|ctx)\.destination\)/g,'.connect(hostAudio.output($1))');
    insert('step.beats = bVal === 1 ? 2 : (bVal === 2 ? 4 : 1);','        resizeOwnedNotes(step);');
    replace('    state.progression.splice(idx, 1);','    removeOwnedNotes([state.progression[idx]]);\n    state.progression.splice(idx, 1);');
    insert('pushHistory(`Clear ${SECTION_NAMES[state.activeSection]}`);','    removeOwnedNotes(state.progression);');
    replace('      applyPerformanceTransformForSteps(oSlice, nSlice, effPerfOpts);\n    }',
      '      applyPerformanceTransformForSteps(oSlice, nSlice, effPerfOpts);\n      syncOwnedPitches(oSlice,nSlice);\n    } else syncOwnedPitches(prevSteps,committed);');
    insert('    const committed = newSteps.map(cloneStep);','    syncOwnedPitches(origSnap,committed);');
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
  const hooks=['scripts/'+app+'.js','scripts/harmonic-piano.js','scripts/harmonic-controls.js','scripts/harmonic-view.js','scripts/editor-bridge.js'];
  replace(end,hooks.map(read).join('\n')+'\n'+end);
  const script=html.split('<script>')[1].split('</script>')[0];
  const hash=createHash('sha256').update(script.replaceAll('\r\n','\n')).digest('base64');
  insert('<head>\n<meta charset="UTF-8">',`<meta http-equiv="Content-Security-Policy" content="script-src 'sha256-${hash}' https://cdn.jsdelivr.net/npm/tone@14.8.49/build/Tone.js; object-src 'none'; base-uri 'none'; frame-src 'none'; form-action 'none'">`);
  return html;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const folder=new URL('../site/editors/',import.meta.url);
  mkdirSync(folder,{recursive:true});
  for(const app of ['cube','tonnetz']) writeFileSync(new URL(app+'.html',folder),runtime(app));
}

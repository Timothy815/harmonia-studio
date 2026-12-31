# Phase 3E · Shared harmonic editing

> **Superseded.** Shell-owned shared editing made the native controls inert and was removed. Cube Dance and Tonnetz now keep their full native controls and exchange the progression on each switch. See [Native sync](NATIVE_SYNC.md). This page records the earlier design.

Launch **Start Workspace.command** and open [Harmonia Studio](http://127.0.0.1:8732/?workspace). Harmony opens an empty Main Progression. Choose the root and quality in the shared panel and use **Add chord** or the native Add button. Switch between Cube Dance and Tonnetz to continue editing that progression. The File menu holds named progressions, shared recovery files, native copies and the independent exchange workflow. Choose **Independent documents** there to use the unrestricted native tools. The optional URL flag `&independent` starts directly in that mode.

Click a Cube Dance vertex or a Tonnetz triad to audition a chord before adding it. The editor's Play or Replay button auditions the current chord. Section and Song play the corresponding shared notes. **Progression tools** sits inside the editor and opens on demand for section, chord and additional edit controls.

The first shared audition starts Salamander downloads from the original sample host. While samples load, a synth preview stays playable. Both editors reuse the decoded bank for that page, including after switching tabs or replacing an editor frame. The audio status shows whether samples are ready or the synth fallback is active. Localhost serves the editors. The piano samples still require a connection to the sample host.

| Shared operation | Current behavior |
| --- | --- |
| Add and delete | Create major or minor triads through the current editor's voicing engine. Delete the chord and its owned notes. |
| Pitch and register | Shift explicit voices and owned pitched events by signed semitones. Octave edits keep pitch-class spelling and inversion. |
| Geometric transformation | Tonnetz P, L and R and Cube Dance graph-axis inversion on exact major and minor triads. The model checks the resulting pitch-class set. |
| Duration | Scale owned note offsets and gates in the changed span. The explicit operation rounds to the nearest canonical tick and retains later chord start positions. |
| Reorder | Move a chord past an adjacent non-overlapping chord in the same section while retaining the gap and each chord's event offsets. |
| Inversion and voicing | Raise the lowest voices or enter octave placements for existing voices. Ambiguous voice assignments are refused. |
| Sections | Add and rename by stable ID. Section deletion, multi-section transforms and arrangement editing remain future operations. |
| Undo and redo | Native buttons, shared buttons and standard undo shortcuts share the progression's musical history. Each acceptance advances the revision. |

The original enabled buttons submit typed commands. Shared controls cover operations whose native interaction includes unsupported editing modes. Other native tools appear dimmed in shared mode. Unsupported chords retain authored labels, voicings, timing and metadata. They can be transposed literally. A graph transform requires an exact supported representation.

## Ownership and publication

The frame posts an intent through the existing origin- and instance-checked bridge. The shell accepts intents only from the active frame and validates the progression ID and base revision. The shared service copies and validates only the proposed candidate state. History stores the changed collections and inverse data. The candidate remains unpublished while a fresh projection is staged and checked. A rejected candidate is removed. The prior head, visible editor and history remain available. Acceptance publishes the head and invalidates the other cached projection, which loads the same accepted revision when selected.

Events are matched by permanent ID and chord ownership. Voicing changes keep each edited note's ID, gate, velocity and onset. Literal transposition applies to all owned pitched notes. An unsupported or ambiguous assignment is refused instead of changing unrelated notes. Stale native geometry hints are excluded from projection after a harmonic change. Authored geometry and source data remain in the document. The shell carries selection and view coordinates across projections. Switching a current head creates no musical transactions. The explicit event plan is the only input to shared playback.

The version 1 development recovery file now supports musical edits and undo/redo history. Phase 3D files load into Phase 3E. Phase 3D readers can refuse files that contain the new transaction types. Native backups and independent transfer files retain their existing formats.

Shared progressions, history, project identity and the last shared editor are also saved in browser session storage after accepted edits. A refresh in the same tab restores them. Download a shared file for a portable backup or before closing the tab. File reports storage failures and unsaved work retains the leave-page warning.

## Verification

Seventy automated tests passed, including the prior 100-switch fixture and a second 100-switch run with four intentional musical edits. The simulations execute both hosted editor scripts with simulated messaging and audio APIs. They check cross-editor undo/redo, note IDs, event plans after duration and voicing edits, map and metadata preservation, bounded visible/cached frames, stale rejection and named progression isolation. The separate preview UI probe passed. All eight standalone checksums matched.

Run the Chromium probe with the workspace launcher running and a local Playwright package. The optional arguments are the Playwright package path and the Chromium executable.

```sh
node tests/harmonic-editing-browser.mjs
node tests/workspace-browser.mjs
node tests/navigation-browser.mjs
```

The loopback bind was denied here. Chromium failed Mach port registration before page load. The new browser probe needs independent verification for real layout, focus, live sound and the edited 100-switch scenario. Shared audition preserves note timing and velocity at the scheduling boundary. It uses the existing pitched voices, with their native envelope behavior. Percussion semantics and controller automation remain stored but are outside the current audition path.

Each accepted edit stages a new active frame. The opposite editor stages on demand, so the first switch following an edit can incur runtime startup time. Standard view switches reuse cached frames. The current history stores changed arrays for reversibility, which can grow on long sessions. Use portable downloads for recovery.

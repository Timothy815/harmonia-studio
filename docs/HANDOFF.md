# Harmonia Studio handoff

Continue from branch `feature/phase-3e-harmonic-editing`. The latest application commit is `8027f335648f4d8120efbae3cfc098292ade1ea4`. The user is conserving weekly usage. Keep changes focused and reports short.

## Current behavior

- Cube Dance and Tonnetz edit one shared progression by default. Shared undo and redo follow the progression. Independent documents are available under File.
- Both native graphs stay visible with an empty progression or an unsupported chord. Additional controls are inside the collapsed **Progression tools** disclosure.
- Clicking a chord in either native progression strip selects it and auditions its saved notes. Revision and musical data should stay the same.
- Shared progressions, identity and undo history recover on refresh in the same tab. **File → Shared progressions → Download shared** saves a portable backup before closing.
- Both shared editors reuse the decoded Salamander bank across editor switches. Samples need internet access to their host. A synth preview is available while loading.

## Run and verify

Run `./Start\ Workspace.command` from the repository root and open http://127.0.0.1:8732/?workspace. After changes to runtime snippets, regenerate the editor copies with the launcher or `node scripts/runtime.mjs`. After editing shell assets or runtime sources, run `node scripts/version.mjs`.

The latest automated run passed 75 tests, including both 100-switch scenarios, recovery, shared sample reuse with simulated downloads, and progression-strip selection and audition. Eight standalone checksums matched. The user's screenshot confirmed the Cube Dance graph renders. The latest fixes still need a live browser check for selecting several chords in each strip, audible Salamander playback after switching, and same-tab refresh recovery. Chromium startup was blocked in the Codex environment.

See [Phase 3E](PHASE_3E.md) for commands, scope and the Playwright probe. See [Workspace architecture](WORKSPACE_ARCHITECTURE.md) and [Shared harmonic document](SHARED_HARMONIC_DOCUMENT.md) before changing the ownership model. Preserve `standalone/`, `SHA256SUMS` and the baseline tag. Keep fixes on the feature branch pending independent review.

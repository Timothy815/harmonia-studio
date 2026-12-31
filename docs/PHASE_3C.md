# Phase 3C · unified workspace review

## Start on macOS

Use Node and Python 3. Double-click **Start Workspace.command** or run the following from this checkout.

```sh
./Start\ Workspace.command
```

Open [Harmonia Studio](http://127.0.0.1:8732/?workspace) once the server is listening. Control-C stops it. Repeat the launcher to restart. The existing launcher already generates both runtime copies from verified originals and serves site/ on loopback. No launcher change or runtime package installation was necessary. The plain URL keeps the Phase 3A preview.

## Try the prototype

1. Open File, name the session, close with Escape. The File disclosure shows the project ID, active document, full status and document downloads. Amber indicates unsaved editor activity anywhere in the session.
2. In Harmony add a chord in Cube Dance. Visit Compose, select Tablature, visit Rhythm, Sound and Explore and return to Compose. The selected planned tool should resume. The six planned tools have a dotted ring and an availability notice. Use their original files separately.
3. Resume Harmony. Choose **Send to Tonnetz**, inspect the comparison and cancel once. Repeat, acknowledge limitations and open a new independent document. The opposing arrows also open Exchange Preview for reference and file imports.
4. Edit and audition a Tonnetz chord. Switch groups during playback. Check silence, return and check the edit. Use the stop square for global panic. Expand with the corner icon and restore with the same button.
5. Return to Cube Dance and verify its original voicing. Send a second copy and use File to revisit the first. Download each native document before leaving. A pending preview or dirty frame requests an unload warning. The browser controls whether to show it.

## Verification record

Node 26.0.0 with jsdom 29.1.1. Runtime generation succeeded. The 51 Node test cases passed, including 22 exchange regressions, 25 integration checks, three registry tests and one expanded simulated workspace scenario. The separate preview UI probe passed. Eight SHA-256 checks passed.

The simulations run the actual generated editor scripts with simulated window messaging, canvas and browser services. They cover the verified 3-section, 12-chord, 36-event reference at 960 PPQ, repeated direct sends, rollback, lazy frames, context restoration, preview preservation, independent edits, timer cancellation, dirty unload requests, File focus restoration, stable session identity and invalid registry changes.

**Real browser pending.** Python loopback binding returned EPERM and headless Chromium failed macOS Mach port registration before page load. The Playwright assertions did not run. Pixel layout, real keyboard focus, audio output, device permissions and download completion need independent verification.

To repeat without adding repository dependencies, use an existing installation or install test tools into a temporary folder. Run these commands from the repository root.

```sh
tools=$(mktemp -d)
npm install --prefix "$tools" jsdom@29.1.1 playwright
HARMONIA_JSDOM="$tools/node_modules/jsdom" node --test tests/*.test.mjs
node tests/ui.mjs jsdom "$tools/node_modules/jsdom"
shasum -a 256 -c SHA256SUMS
"$tools/node_modules/.bin/playwright" install chromium
# Keep Start Workspace.command running in another terminal.
node tests/workspace-browser.mjs "$tools/node_modules/playwright"
```

The browser script accepts an optional second argument for a Chromium executable. It checks keyboard group selection, remembered tools, frame count, widths from 320 to 1500 pixels, desktop height, expanded controls, rename, actual transfer, edit, undo/redo, stop, native download and return. Also follow the listening steps above with real audio.

## Review boundary

[Product vision](PRODUCT_VISION.md) and [workspace architecture](WORKSPACE_ARCHITECTURE.md) describe the interface and session registry. [Relationships](MUSICAL_RELATIONSHIPS.md), [harmony](SHARED_HARMONIC_DOCUMENT.md), [composition](SHARED_COMPOSITION_DOCUMENT.md) and [synchronization](SYNCHRONIZATION_STRATEGY.md) specify future contracts. The [Phase 3B](PHASE_3B.md) bridge and native runtime differences still apply except for the new File placement and separate project/document identities.

Each retained copy costs a full frame. Dirty detection is conservative and a download does not clear it. The session title, receipts, registry and view selections are in memory. Reload or a crash can lose them. No synchronized writes, dependency updates or portable project storage are active.

**Next review gate** · Qualify the shell in Chromium and with audio hardware. Then build a read-only projection of one named progression with persistent chord and event IDs and verify lossless view changes before any synchronized editing.

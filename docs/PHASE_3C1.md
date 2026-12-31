# Phase 3C.1 · Compact navigation and cache integrity

## Start on macOS

Save any active work before restarting. Stop an older launcher with Control-C so the new HTTP handler owns the port. With Node and Python 3 installed, double-click **Start Workspace.command** or run from the repository root.

```sh
./Start\ Workspace.command
```

Open [Harmonia Studio](http://127.0.0.1:8732/?workspace). An ordinary reload requests the updated files. Restart the launcher after changing the runtime generator or its inputs. The separate **Start Preview.command** serves [the read-only preview](http://127.0.0.1:8731/).

## Controls

The workspace dropdown shows the current group. Each group remembers its previous selection, including a pending Harmony preview. Compose and Harmony have contextual tabs. Rhythm, Sound and Explore show one editor label. Dotted tabs denote planned tools. Only Cube Dance and Tonnetz are hosted. Their independent documents, receipts, playback handoff and verification remain as described in [Phase 3B](PHASE_3B.md).

The single-row toolbar uses a 40 CSS pixel border box and 17 pixel SVGs. Below 1101 pixels the brand contracts. Below 980 pixels the ellipsis holds Harmony transfer actions, including preview. Below 720 pixels contextual tabs become a selector. At small widths the active workspace uses its icon and File retains the project title. Open panels float above the canvas. Long File contents can scroll inside the temporary panel. The toolbar itself stays on one row. Expanded mode keeps stop and restore available.

File contains session details, active document and source revision when available, alternate Tonnetz documents, downloads and shortcuts. The amber dot covers unsaved activity in any retained editor. Keep native backups before closing or reloading. Sessions remain in memory.

| Hold Control and Shift | Action |
| --- | --- |
| 1 through 5 | Compose, Harmony, Rhythm, Sound, Explore |
| 6 | Open workspace selector |
| 7 or 8 | Previous or next editor in the group |
| 9 | Toggle expanded mode |
| 0 | Stop all audio |

Use the number row, including on Mac. The handler listens in the shell and trusted hosted frames. It skips editable fields and composing input. Native controls remain available where the OS reserves a shortcut. Enter or Space opens a selector. Up and Down navigate, Home and End jump, and Escape closes and restores focus.

## Cache contract

Both launchers use [serve.py](../scripts/serve.py) bound to loopback with a site-only document root. Every response carries Cache-Control no-store, max-age=0. Conditional validators are removed before reading files to prevent a same-second edit returning 304. Generated frames are rebuilt by the workspace launcher. No service worker or live reload is required.

For static hosting, [version.mjs](../scripts/version.mjs) hashes index HTML with version parameters stripped, the referenced local CSS and JavaScript and both generated runtime bodies. The first 16 SHA-256 hex characters become one stable query key. The channel passes its own script key to frame URLs before the instance fragment. Relative paths continue to work under a repository prefix. A change refreshes the bundle together. The HTML entry point still needs ordinary revalidation on a future static host.

When changing shell or runtime sources run the following and commit the resulting index alongside the changed files. Before any future static deployment also generate the ignored runtime files in the deployment copy.

```sh
node scripts/version.mjs
node scripts/version.mjs --check
node scripts/runtime.mjs
```

## Verification

53/53 Node tests passed. This includes the existing exchange and editable-transfer suites, keyboard and responsive state checks in the simulated workspace, deterministic fingerprint validation and a socket-free HTTP handler test. The separate jsdom preview probe passed. All eight baseline checksums matched.

The server bind failed here with EPERM. Chromium failed macOS Mach port registration before opening a page. Neither screenshot appearance nor rendered dimensions, actual browser cache reuse, focus in a live frame or hardware sound have been independently verified for this branch. The JavaScript browser probes passed syntax checks only.

Use the temporary test tools from [Phase 3C](PHASE_3C.md) or locally resolvable jsdom and Playwright. With both launchers running, run the following from the repository root.

```sh
HARMONIA_JSDOM="$tools/node_modules/jsdom" node --test tests/*.test.mjs
node tests/ui.mjs jsdom "$tools/node_modules/jsdom"
node tests/workspace-browser.mjs "$tools/node_modules/playwright"
node tests/ui.mjs playwright "$tools/node_modules/playwright"
shasum -a 256 -c SHA256SUMS
```

[Browser measurements](../tests/navigation-browser.mjs) cover 2048, 1920, 1440, 1280, 1024, 768, 390 and 320 CSS pixels, including a short desktop viewport. Assertions cover the one-row height, overflow, overlap, clipping, SVG sizes, long names, overlays, iframe bounds, planned selections and expanded restoration. A temporary loopback server seeds a cacheable unversioned CSS fixture reproducing the old 46% height symptom. It checks that Chromium reused it, then serves the new site on the same origin and repeats measurements after reload. The fixture models the regression without requiring an earlier checkout. The [workspace probe](../tests/workspace-browser.mjs) also checks response headers, matching versions and the editable transfer in Chromium.

No synchronized editing, additional runtime integrations or publishing are included.

# Harmonia Studio

**[Phase 3C.1 workspace](docs/PHASE_3C1.md)** · On macOS run `./Start\ Workspace.command` with Node and Python 3, then open [Harmonia Studio](http://127.0.0.1:8732/?workspace). Harmony hosts Cube Dance and Tonnetz. Transfers create independent copies. Save each native document before closing. The other six tools run separately.

Harmonia Studio brings together eight browser-based tools for studying music theory, composing, arranging and designing sounds. The long-term goal is to help musicians move from exploring a musical idea to writing and arranging it within one studio.

This baseline preserves the eight independently developed applications. Each runs separately. To try one, download or clone the repository and open its HTML file from [standalone/](standalone/) in a browser.

## Applications

| Application | Version | What you can do |
| --- | --- | --- |
| [Circle of Fifths Studio](standalone/circle_of_fifths_studio_v5_1_3.html) | 5.1.3 | Explore relationships between keys and chords around the circle of fifths. |
| [Circle of Intervals Studio](standalone/circle_of_intervals_studio_v1_2_1_guitar_keyboard_explorer.html) | 1.2.1 | Compare intervals on a guitar fretboard and keyboard. |
| [Cube Dance Composer Studio](standalone/cube_dance_composer_studio_v1_2_1.html) | 1.2.1 | Build chord progressions by tracing paths between triads on the Cube Dance diagram. |
| [Euclidean Rhythm Studio](standalone/euclidean_rhythm_studio_v2_0_1.html) | 2.0.1 | Create rhythmic patterns by distributing hits across a cycle of steps. |
| [Notation Composer Studio](standalone/notation_composer_studio_v2_0_0_stable_standalone_release%20%281%29.html) | 2.0.0 | Write and edit music in staff notation. |
| [Signal Forge Modular Studio](standalone/signal_forge_modular_studio_v1_4_1.html) | 1.4.1 | Connect oscillators and other modules with virtual patch cables to design sounds. |
| [Tablature Studio](standalone/tablature_studio_v3_3_0_multi_track_guitar_bass_and_percussion_workstation.html) | 3.3.0 | Arrange guitar, bass and percussion across multiple tracks. |
| [Tonnetz Composer Studio](standalone/tonnetz_composer_studio_v3_0_1_neo_riemannian_theory_guitar_exchange_analysis_workstation.html) | 3.0.1 | Explore chord transformations on the Tonnetz and analyze progressions using neo-Riemannian theory. |

## Recover and verify the originals

The tag `standalone-baseline-v1.0.0` records the original filenames and file contents before integration. To recover a separate copy and verify all eight files on macOS, run these commands from the repository root with an unused destination path.

```sh
git worktree add --detach ../harmonia-originals standalone-baseline-v1.0.0
cd ../harmonia-originals
shasum -a 256 -c SHA256SUMS
```

Each application should report `OK`. The checksums were calculated from the original HTML files before they were moved into `standalone/`.

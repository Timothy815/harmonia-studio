# Integration roadmap

Phase 2B is documentation only. The following sequence requires separate approval. Start with the [options](ARCHITECTURE_OPTIONS.md), [recommendation](RECOMMENDED_ARCHITECTURE.md), [inventory](APPLICATION_INVENTORY.md), [audit](INTEROPERABILITY_AUDIT.md) and [matrix](COMPATIBILITY_MATRIX.md).

## Smallest useful milestone

Build a local **Cube Dance → Tonnetz transfer preview** after approval. Use two existing MSE surfaces and a single fixed profile. Accept an exported Cube Dance performance file, preserve the original bytes, validate IDs and resolution, and show Tonnetz's parsed sections, literal pitches, counts and warnings beside the source. Use a disposable adapter around a runtime copy. No destination writes, no automatic playback and no permanent migration. A file-based preview can run without a full shell.

The reference fixture must show three sections, twelve steps and 36 notes with unchanged timing and pitch, count linked notes only once and retain the Cube Dance extension. Reject dangling IDs and unsupported major versions. Show inferred geometry. Verify cancel leaves both native projects unchanged. This pair already has a tested parser path. A three-hop transfer would obscure the first point of loss.

## Order and exit criteria

1. **Freeze evidence.** Capture browser diagnostic baselines and round-trip fixtures with [testing strategy](TESTING_STRATEGY.md). Confirm current native save/load for each editor and establish the first preview above.
2. **Safe hosted handoff.** Registry, one active trusted frame, lifecycle handshake and native checkpoint. Allow one explicit import as a copy, re-export and compare. Cancel, stale version and rollback must work before append or replace.
3. **Project recovery.** Implement [portable snapshots](PROJECT_FORMAT.md), IndexedDB revisions, explicit download and restore. Reopen in an empty browser profile with missing-resource reporting and an unavailable editor. Preserve unknown native payloads.
4. **Extend musical routes.** Add Fifths and Tablature with grip resolution, then Euclidean percussion and Notation, following the [model](MUSICAL_DATA_MODEL.md). Add scoped transfers, reversible merge and return after ID and timing tests. Add optional Intervals context independently.
5. **Performance and DSP.** Introduce exclusive audio ownership before multiple editors can play. Broker MIDI input, validate expression conversions and add Signal Forge composition routing. Verify patch plus sample restoration before exposing shared instruments. Keep DSP local.
6. **Arrangement.** Place immutable revisions, align conductor maps and prove clock accuracy. Start with one renderer or rendered stems. Permit simultaneous engines only after drift, resource and panic tests.
7. **Deployment review.** Resolve [rights and dependencies](DEPENDENCIES_AND_LICENSING.md) throughout. Verify relative paths, privacy, browser fallbacks and offline behavior before separately authorizing Pages or a release.

At every stage retain standalone entry points, test against the immutable tag and allow rollback to the previous runtime. Critical data-loss risks stop the affected write path. Serious failures gate that route. Moderate limits can ship with preview and recovery. Minor display issues need not delay unrelated work.

## Proposed repository layout

Only docs exists as new work in this phase. Future directories are illustrative.

```text
README.md
.gitignore
SHA256SUMS
standalone/                  immutable reference
docs/                        assessments and decisions
site/                        future static deployment root
  index.html
  shell/                     navigation, registry, lifecycle
  editors/<app-id>/          independently runnable working copies
  adapters/<app-id>/         host and editor bridges
  shared/
    exchange/                validation and projections
    project/                 persistence, versions and recovery
    playback/                transport, audio and MIDI ownership
  assets/                    cleared resources and notices
schemas/                     versioned contracts
tests/
  fixtures/                  reference and malformed documents
  browser/                   standalone and hosted checks
```

Avoid a second hand-maintained copy of the immutable reference in each release. Derive an editor's working copy once when onboarding it, record the baseline digest and maintain that working copy going forward.

## Decisions for review

- Confirm the read-only Cube Dance → Tonnetz pilot or prioritize another route for musical value.
- Confirm independent copies and explicit returns as default, with source retention even when that increases project size.
- Choose target browsers and the required offline sample set. This determines compatibility testing and download budgets.
- Confirm intended public distribution terms and which third-party packs may be mirrored. Until resolved, keep public deployment disabled.

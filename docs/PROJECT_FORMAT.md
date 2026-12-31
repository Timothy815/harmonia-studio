# Portable projects

Proposal for review. A .harmonia download is a ZIP with a versioned UTF-8 JSON manifest. MSE describes a musical transfer. A project records the workspaces, revisions, placements and resources needed to resume editing. Neither format silently upgrades a standalone file.

## Container choice

- Single JSON is easy to diff and suitable for small diagnostic snapshots. Base64 adds roughly one third to binary size and large monolithic strings increase memory pressure.
- ZIP keeps original bytes, permits deduplication and selective reading, and supports a single download. It adds archive validation and memory costs. Start with stored entries and bounded sizes. Test streamed compression and large-file behavior before expanding limits. Evaluate existing MXL utilities for correctness before reuse.
- A directory or IndexedDB works for local autosave. Browser permissions, quotas and lack of a portable single file make these unsuitable as the only delivery format.

Illustrative layout. Optional directories exist only when referenced.

```text
manifest.json
timeline/conductor.json
timeline/tracks.json
clips/c1/r1.json
exchange/x1.mse.json
workspaces/cube/w1/r1.cubedance.json
patches/p1/r2.signalforge.json
assets/sha256/<digest>
extensions/<owner>/data.json
history/migrations.json
```

Illustrative manifest excerpt, not a complete project.

```json
{
  "format": "HarmoniaStudioProject",
  "formatVersion": "1.0.0",
  "minimumReader": "1.0.0",
  "projectId": "project-1",
  "revision": "r3",
  "parentRevision": "r2",
  "metadata": {"title": "Untitled", "contributors": []},
  "ppq": 960,
  "conductor": "timeline/conductor.json",
  "tracks": "timeline/tracks.json",
  "clips": [{"id": "c1", "revision": "r1", "path": "clips/c1/r1.json", "source": "x1"}],
  "exchanges": [{"id": "x1", "path": "exchange/x1.mse.json", "workspace": "w1"}],
  "workspaces": [{"id": "w1", "app": "cube", "appVersion": "1.2.1", "revision": "r1", "path": "workspaces/cube/w1/r1.cubedance.json"}],
  "instruments": [],
  "assets": [],
  "extensions": {},
  "migrationLog": "history/migrations.json"
}
```

The full manifest should index each payload by path, media type, byte length, schema and SHA-256. Include creation/update times, required capabilities and source application versions. Conductor and tracks follow the [model](MUSICAL_DATA_MODEL.md). Each instrument pins a preset or patch revision, DSP requirements, asset IDs and optional render. Keep each native snapshot byte-exact, including embedded samples. Deduplicate separately referenced assets by digest. Mark external dependencies, attribution, redistribution status and missing resources. Never claim portability while required assets are unresolved.

## Read, save and recover

1. Detect by content and schema. Accept original native JSON through its matching editor, retain raw bytes, and add a derived MSE only when supported. Preserve MSE, MIDI and XML originals alongside conversions. Export original or newly serialized native files separately. Never overwrite an imported file.
2. Before extraction limit archive bytes, entries, nesting, expansion ratios, decoded sizes and path lengths. Reject absolute paths, traversal, duplicate normalized names, links, unsupported compression and invalid encodings. Check hashes, references, finite numbers and graph bounds. Hashes detect accidental changes, not authenticity. Disable automatic remote retrieval and executable extensions.
3. Stage imports in a fresh namespace. Missing editor or unsupported major opens read-only with original extraction available. Preserve unknown optional data. Run ordered, copy-on-write migrations with input/output versions, digests and warnings. Validate each result and retain the prior revision.
4. Store immutable payloads in IndexedDB, then atomically commit the revision index and current pointer after verification. Keep a last-good pointer. Coordinate tabs with revision checks. On quota failure keep dirty state and offer download. Do not evict user assets as cache. Reopen the generated download in a clean profile before treating it as a verified backup.

An S patch may embed compositions as well as assets (S:10979–10983). Link these to existing clip sources instead of importing them twice. Restoring an editor does not automatically arm playback, microphone or MIDI.

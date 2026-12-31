# Recommended architecture

Adopt [option C](ARCHITECTURE_OPTIONS.md). The shell owns project revisions. Each editor owns its working state. A transfer creates a new revision only after a preview and explicit acceptance. A project must reopen with an unavailable editor.

```mermaid
flowchart TB
  UI[Shell and registry] --> PM[Project manager and history]
  PM --> Store[Local revisions and portable snapshots]
  PM --> X[Exchange validation and loss report]
  X --> Model[Canonical clips and maps]
  X <--> B[Versioned message broker]
  B <--> A[Editor adapters in trusted frames]
  A --> E[Independent editors and local engines]
  A --> S[Signal Forge graph and DSP]
  UI --> R[Transport and audio ownership]
  R --> B
  UI --> MIDI[MIDI device broker]
  MIDI --> B
  Store --> Assets[Assets and instrument catalog]
  Model --> Timeline[Future arrangement view]
```

## Service contracts

- **Shell and registry** resolve stable IDs to relative entry paths, document versions, bridge ranges, readiness checks, supported import/export profiles, lifecycle hooks, permissions and estimated load cost. Launch on demand. Keep a dirty editor alive until a verified native snapshot exists. A preview may use a second silent instance only if autosave and device initialization are disabled. Offer direct standalone entry on failure.
- **Project manager and persistence** own immutable revisions, selected clip ranges, native snapshots, asset references, autosave journal and recovery. Capture before switching. Keep user preferences separate. Only acknowledge saved after durable write and readback. See [format](PROJECT_FORMAT.md).
- **Exchange service and adapters** own normalization, validation, ID mapping, conflict preview and post-import comparison. Use existing public builders on future runtime copies with thin local adapters for missing hooks. Never scrape controls or share a live getState object. I receives optional context only. [Model and routes](MUSICAL_DATA_MODEL.md).
- **Undo** stays local for keystrokes. A project command records before/after snapshot IDs, source revision, target revision, asset changes and mapping in one transaction. Undo of a transfer restores the prior target as a new revision. If local edits followed, checkpoint and branch first. Never interleave private undo stacks.
- **Timeline** later places revision-pinned clips on tracks, with offsets, trims, loops, automation, markers and source links. It references a chosen performance and a single set of conductor maps. A new editor revision cannot silently change a placement.

## Messaging and failure handling

Future bridge sequence, independent of transport technology.

```mermaid
sequenceDiagram
  participant H as Host
  participant O as Origin
  participant D as Destination
  H->>O: Export selection at revision
  O-->>H: Native snapshot and MSE
  H->>D: Preview validated copy against target revision
  D-->>H: Projection and losses
  H->>H: User approval and revision check
  H->>D: Apply transaction once
  D-->>H: Snapshot and re-export
  H->>H: Compare, persist or recover
```

Use exact target origin, verify event.origin and event.source against registered frame, then establish a dedicated MessageChannel with per-load nonce. Negotiate protocol major/minor and capabilities in hello/ready. Envelope carries protocol, app/instance IDs, request and transaction IDs, project and base revision, allowed operation and bounded structured payload. Return typed result or errors. Validate nested data, lengths, finite numbers, references, MIME types and allowed commands. Never accept executable strings, arbitrary URLs or rendered HTML. Do not trust imported extension data.

Reject incompatible versions, stale replies, unexpected ports and duplicate mutations. Cache transaction outcomes for retries. On timeout query status before retry, discard stale previews and restore checkpoint if application succeeded but verification failed. Close ports on navigation. Use messages for commands and snapshots, not sample-rate DSP.

## Playback and devices

Start with one audible owner. Stop, release notes and pedal, cancel future callbacks, fade and acknowledge idle before granting the next lease. Hidden frames can still sound. If a legacy engine cannot stop reliably, prevent switching playback and offer explicit stop/reload after saving. Never assume a parent click unlocks a child context.

Later the transport owns musical position, maps, play/stop/seek, loop and generation number. Translate a future synchronized start into each engine's local audio clock, measure drift, invalidate old generations after seek and reschedule bounded windows. UI timers display progress. Require measured sync before enabling simultaneous engines. Prefer one renderer per arrangement or rendered stems where clocks differ.

The audio manager controls activation, ownership and budgets. Editors retain synthesis, voice allocation, articulation, FX and scheduling. Signal Forge retains graph compilation, worklets, recorder, sample buffers and patch automation. Route a composition to its suite player or supply a rendered preview. Never transfer AudioNodes between documents.

Broker MIDI input only after user selection, with one subscription, timestamps, channel filters and explicit monitoring destination. Disable duplicate local listeners in hosted mode. Release held notes on disconnect, focus change and panic. Keep recording, MIDI learn and score quantization local. Standalone paths retain native access.

A shared catalog identifies programs, drum kits, patches, sample ranges, licenses and fallbacks. Cache verified compressed bytes by digest, decode locally with eviction and reference counts. Do not assume memory is shared across frames. Reserve storage for user assets before optional banks.

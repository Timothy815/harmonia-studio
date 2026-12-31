# Workspace architecture

## Running system

```mermaid
flowchart TD
  N[Workspace toolbar] --> R[Registry and session project]
  N --> W[Workspace controller]
  W --> B[Origin checked harmonia/1 channels]
  B --> C[Cube Dance frame]
  B --> T[Retained Tonnetz frames]
  C -->|snapshot and performance| P[Exchange Preview]
  P -->|explicit approval| S[Fresh hidden Tonnetz]
  S -->|verified export and snapshot| T
  S -->|mismatch| D[Dispose candidate]
  W -->|planned selection| L[Availability notice]
```

- [registry.js](../site/shell/registry.js) lists all eight identities, versions, groups and labels. Only hosted tools have paths. The bridge checks readiness against the registered version. Phase 3A's exchange adapters remain a separate capability registry.
- [workspace.js](../site/shell/workspace.js) opens the initial Cube Dance view, remembers the last selection per group including a pending preview, and holds live channels. Tonnetz starts on demand. Acceptance always stages another instance. Only a successful re-export audit registers that candidate. File selects earlier Tonnetz documents. The selected destination survives trips to other workspaces.
- The parent serializes transitions, makes editors inert during changes, waits for deactivation, hides the former frame and activates the requested one. Planned views and preview own no transport. Visibility loss triggers panic. Global stop reaches retained editors. Live frames own their selection, history and unsaved work. Do not evict them until verified snapshot restoration exists.
- [channel.js](../site/shell/channel.js), [transfer.js](../site/shell/transfer.js) and the [Phase 3B runtime protocol](PHASE_3B.md) retain their source-window, origin, instance and transaction checks. Same-origin frames require trusted code. The session ID and document IDs are now separate from the bridge nonce.
- [Phase 3C.1](PHASE_3C1.md) uses one workspace dropdown and contextual editor tabs. At smaller widths, actions move into a disclosure and tabs become a selector. Native buttons expose pressed state, names and focus rings. Escape returns focus to the trigger. Expanded mode retains stop and restore. Later consolidate editor branding and duplicate file/transport controls only after matching their shortcut, scope, selection, import-mode and accessibility behavior. Leave theory, canvas and transformation tools local.

## Shared harmonic views

Phase 3E opens a shared Main Progression by default and binds supported editor controls to the shared head. Native independent editing remains available from File. See [Phase 3E](PHASE_3E.md).

Phase 3D adds a progression registry beside the independent native document registry. File selects a shared head. Cube Dance and Tonnetz then open cached, read-only views of that ID. The parent checks the head after staging and carries selected section and chord IDs across tabs. On a successful head change it releases the old shared frames. Native editable frames remain available from File. See [Phase 3D](PHASE_3D.md).

## Current session contract

`Harmonia.project.identity` is immutable metadata with random ID, title, format session/1, timestamps and registry revision. Rename affects the session alone. Each registered native document has its own ID, editor, observed interaction revision, title, dirty flag and optional independent origin. Channel receipts hold accepted bytes, native snapshots and verification details. External examples have no local source ID. Observation rejects stale revisions. Selection validates editor ownership without incrementing project revision. A bridge interaction counter can advance on a click and cannot determine musical equivalence. The registry stores no duplicate music.

## Future persistent aggregate

Extend the [project format](PROJECT_FORMAT.md) with a versioned ZIP manifest indexed by project and document UUIDs. Store creation/modification metadata, a composition reference, ordered lists of named progressions and patterns, instrument and effects graphs, native files, relationship edges pinned to revisions, workspace cursors, extension versions and recovery checkpoints. Use digest-addressed shared assets with attribution and missing-asset indicators. Resolve references inside the container, reject traversal, excessive decompression and dangling required IDs. Migrate a copy, validate hashes and retain the previous readable checkpoint until atomic publication.

Keep native bytes with editor/version and last projected revision for re-opening. MSE carries selected exchange material. MIDI and MusicXML are external performance and score imports with retained original bytes and conversion reports. None replaces the complete manifest. Device permissions, live audio and transient frame tokens never travel. No ZIP writer, recovery journal or synchronized model runs in 3C.

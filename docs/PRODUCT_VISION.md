# Harmonia Studio · creative workspaces

Start with the music. A project keeps its identity while the musician changes tools. Navigation selects a perspective. It must never imply permission to rewrite a score, change a voicing or discard work.

| Workspace | Editors | Intended unit of work |
| --- | --- | --- |
| Compose | Notation Composer, Tablature | One composition, shared tracks and selections |
| Harmony | Tonnetz, Cube Dance, Circle of Fifths | One selected progression among named alternatives |
| Rhythm | Euclidean Rhythm | Reusable named patterns, optionally linked to tracks |
| Sound | Signal Forge Modular | Instruments, effects and rendering through its own DSP |
| Explore | Circle of Intervals | Independent listening and study |

**Current boundary.** Only Cube Dance and Tonnetz run inside the [workspace](WORKSPACE_ARCHITECTURE.md). Switching between them carries the shared progression through each editor's native importer ([native sync](NATIVE_SYNC.md)). Send creates an [independent](MUSICAL_RELATIONSHIPS.md) destination after review. Other entries identify planned integrations.

## Design for continuity

- Keep the canvas central. Use the waveform mark, a compact accent for each group, labeled tools and a single File disclosure. Preserve direct access to stop and restore. No shell shortcuts should intercept musical keys in a frame.
- For future synchronized tools, changing views should carry musical context without a file, copy or confirmation. Reserve review for genuine ambiguities, destructive actions and changes to linked material.
- Keep unsupported objects visible as unresolved or read-only. An analysis suggestion has no effect on sounding music until the musician explicitly edits it.
- Preserve standalone workflows and native recovery. A project can contain alternate progressions and experimental native copies alongside one authoritative composition.

[Phase 3C verification](PHASE_3C.md) separates delivered behavior from these goals. [Synchronization strategy](SYNCHRONIZATION_STRATEGY.md) describes the proposed transition.

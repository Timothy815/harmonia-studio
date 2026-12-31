# Musical relationships

| Relationship | Identity and ownership | Interaction |
| --- | --- | --- |
| Synchronized · future | Many projections of one document ID and head | Change view without transfer. Accepted edits update shared facts once. |
| Linked · future | Distinct source and target IDs, optional regions, separate histories | A source revision offers a reviewable update. |
| Independent · implemented for Cube Dance → Tonnetz | New native document ID and history, frozen provenance | Review and accept a copy. Later edits never propagate. |

A current direct send pins project ID, Cube document ID and interaction revision, version, title, profile, native snapshot, transaction and MSE bytes. The verified Tonnetz receipt retains the initial destination snapshot. Returning to Cube Dance navigates without applying edits. Another send produces a different destination. The example and external-file paths retain bytes without inventing a local origin. An eventual return transfer must explicitly target a document and revision.

## Linked update protocol

Each link needs an ID, source object or region IDs, accepted source revision, destination scope, base generated material, destination revision at acceptance, transformation recipe and version, field ownership and any overrides. Record dependencies as an acyclic graph. A progression can feed separate guitar and keyboard links. Each decides independently.

```mermaid
flowchart LR
  A[Origin advances] --> B[Regenerate proposed target]
  B --> C[Compare base, local and proposed by ID]
  C --> D[Review changes and conflicts]
  D --> E[Update selected changes]
  D --> F[Defer]
  D --> G[Retain current]
  D --> H[Unlink]
```

For an accompaniment, keep a hand-edited velocity when only harmony changes. If a locked fret conflicts with a changed pitch, flag the pair. A deleted source object with customized dependent events also requires a decision. Never match solely by pitch and time. Recheck both heads before applying.

- **Update** commits reviewed compatible changes atomically with the new accepted revision, retained overrides and reversible link state.
- **Defer** keeps the pending proposal. Rebase it when either head advances.
- **Retain current** records the reviewed revision as dismissed and keeps local overrides. Preserve the accepted base for future comparisons.
- **Unlink** removes the dependency, retains editable target material and historical provenance, and allows undo.

Euclidean Rhythm 2.0.1 makeLayer (2749), exportMusicStudioExchange (4925) and serializeProject (7312) distinguish generator state from hits. Pin the layer, cycle, rotation, pitch policy and rendering recipe before linking percussion. An omitted pitched layer cannot mean delete. Signal Forge patches should be versioned instrument references with separate review for sound changes. Circle of Intervals needs no link to explore a chord.

# Synchronization strategy

Phase 3E implements the initial single-writer editing path, staged publication and cross-editor musical undo/redo. See [Phase 3E](PHASE_3E.md) for the supported commands and verification.

Phase 3D implements read-only heads, version-checked staging, stable selection and a rename transaction with rollback. The musical write protocol below is future work. See [Phase 3D](PHASE_3D.md) for the implemented workflow.

## Use MSE at the boundary

MusicStudioExchange 1.x provides useful tracks, chord references, explicit events, conductor maps and extension bags. Reuse these concepts and 960 PPQ. A valid file does not establish stable identity across exports, authoritative field ownership, transaction history, view state or lossless native restoration. Preserve unknown objects and original bytes. Convert only through versioned adapters with field-level loss reports.

The [harmonic](SHARED_HARMONIC_DOCUMENT.md) and [composition](SHARED_COMPOSITION_DOCUMENT.md) designs trace five editors to their source. Three further constraints come from the immutable originals.

- Euclidean Rhythm distinguishes editable layers from a scope/profile-dependent hit export (2749, 4925, 7312). A flattened pattern cannot reconstruct all generators.
- Signal Forge Modular 1.4.1 separates CompositionStore (2473) and native project serialization with embedded assets (10950). Its automation reader branches on type and controller fields (2835–2847). Compare Notation's parameter-based events around 8240. Preserve raw data, units and pitch-bend range. Require explicit conversion tests. Keep DSP topology, cables and samples under Signal Forge ownership.
- Circle of Intervals 1.2.1 keeps exploration state around 1990 and auditions via playActiveChord (2679). Keep root, interval choices and view settings local. It needs no synthetic composition.

See [source inventory](APPLICATION_INVENTORY.md) and [exchange audit](INTEROPERABILITY_AUDIT.md) for broader context. These are source observations, not proof of bidirectional operation.

## Proposed single-writer transaction

1. Capture a native checkpoint and map editor-local IDs to persistent IDs once. A document service owns the head. Give the active adapter a projection with capability flags, base revision and selection. Keep unknown fields outside its write set.
2. Submit a typed intent with transaction UUID, document ID, expected revision, object IDs, affected fields, old values and requested changes. A gesture such as moving a chord and its explicit voices is one unit. Deduplicate retries by transaction ID. Avoid deriving musical patches from the current interaction counter.
3. Check ownership, references, bounds, conductor consistency and dependent voices. Reject stale overlapping edits, delete-versus-edit and unsupported writes. Rebase disjoint operations only when dependency checks still hold. Offer reload, explicit resolution or a named fork. Never use last-writer-wins.
4. Prepare a candidate without replacing the live state. Compare literal pitches, exact event multiplicities, timing, expression, links and opaque extensions against intended changes. Verify a projected read-back through real engines. Abort on unexplained loss and restore the checkpoint. Keep unsupported objects in the authoritative model.
5. Atomically persist patch, inverse and resulting head before announcing the revision. Reproject stale views on activation. Suppress echo by transaction ID. Recompute dependent analysis and propose linked changes separately. Switching alone writes no music.

Shared undo/redo submits inverse or replay transactions against the current head. Preserve monotonic revisions and branch history. Undo viewport changes locally. Native independent editors keep their existing undo stacks. Prevent a shared edit from being undone twice.

## Recovery and qualification

Use a future IndexedDB checkpoint plus ordered journal with schema versions, digests, asset references and last committed head. Replay only complete validated records. Quarantine corrupt tails, offer the last good state and report quota failure before marking anything durable. Keep a portable ZIP backup independent of browser storage. Preserve original native payloads during migrations and test replay after interruption.

Start with a read-only harmonic projection and stable-ID round-trip tests. Include repeats, unsupported chords, odd timings, unisons, explicit gaps, stale transactions and unknown extensions. Then qualify one reversible edit against both real engines under separate approval. No shared write path is enabled in this branch.

# Architecture options

Decision proposed for review. [Inventory](APPLICATION_INVENTORY.md) documents eight document roots, duplicate IDs, multiple schedulers and incompatible state ownership. No performance benchmarks were run. Resource comparisons are design estimates.

- **A · Framed applications.** Load isolated HTML documents with small, versioned host bridges and keep services local indefinitely.
- **B · Modules.** Convert each editor to lazy JavaScript modules with explicit mount, unmount, scoped styles, state factories and shared runtime dependencies.
- **C · Progressive hybrid.** Start with frames, a registry and file-equivalent transactions. Extract only proven contracts and pure services. An editor may stay framed permanently.
- **D · Independent tabs with file handoff.** Retain unchanged apps and use manual exports/imports. A useful fallback and control for regression comparisons. Live tab coordination would require added bridges.

Criterion | A | B | C | D
---|---|---|---|---
Feature preservation | High DOM fidelity | Every editor touched | High, incremental | Original behavior
Complexity | Bridge per editor | Highest upfront | Moderate, phased | Lowest
Maintenance | Eight service copies | Shared APIs, migration burden | Contracts plus adapters | Independent fixes
Musical integrity | Needs central validation | Shared types alone insufficient | Immutable source and diff gate | Manual loss discovery
Isolation | Separate DOM and globals | Needs CSS, focus and teardown discipline | Frames until proven safe | Separate windows
Memory and speed | Heavy if all mounted | Lazy, potentially least duplication | One active, temporary preview | Unbounded tabs
Audio | Many possible contexts | Easier common routing, high DSP risk | Exclusive lease, local engines | Overlap likely
MIDI | Devices may be opened repeatedly | One owner feasible | Broker after local gating | Per-tab conflicts
Browser fit | Frame focus and activation tests | Main document APIs | Capability probes and standalone fallback | Popup and file friction
Security | Same-origin trust, validate messages | Shared realm and failure scope | Trusted frames, restricted protocol | Untrusted files, manual boundaries
Pages | Relative HTML URLs | Module paths need care | Static relative URLs | Static files
Offline | Repeated caches | Shared assets easier | Shared bytes, local decoding | Per-app dependencies
Extension | More bridges | Easy once migrated | Stable adapter boundary | More file steps
Regression risk | Low UI, medium coordination | Highest | Small reversible changes | Low code, high transfer friction
Standalone use | Natural | Needs separate entry points | Keep independent entries | Inherent

**Choose C.** A is sufficient for launching but leaves drift in validators and resource policies. B immediately affects graph renderers, score editing, modal keyboard handling, sample lifetimes and worklets. D cannot deliver a single revision history. C allows a validated transfer before any engine migration. Measure cold launch, switching latency, retained buffers and active contexts after repeated switches before increasing frame residency. No framework, bundler or backend is justified by this evidence.

An iframe separates CSS, not trust, CPU or audio. Same-origin code can access the parent and shared storage. Only reviewed, controlled runtime copies may participate. For future untrusted plugins require a separate origin and explicit capability review, outside this proposal.

# Auditing Harmonia Studio

Live build of the feature branch: https://timothy815.github.io/harmonia-studio/?workspace (redeploys on every push).

The goal is that the suite loses no function the standalone apps already have.

1. **Reference behavior** lives in `standalone/*.html`. These files are immutable (`sha256sum -c SHA256SUMS`). Open one directly to see how a feature should behave.
2. **Hosted editors** are generated from those files by `scripts/runtime.mjs`, which applies only small anchored patches. Review the patch list there for anything that changes musical behavior.
3. **Parity matrix**: [PARITY.md](PARITY.md), generated from `tests/parity/features.json`. Every button and select in Cube Dance and Tonnetz belongs to a feature. Check a feature in both the standalone file and the live suite, then report any mismatch with the feature `id`, the steps and the result you expected.
4. **Sync design**: [NATIVE_SYNC.md](NATIVE_SYNC.md). Switching between Cube Dance and Tonnetz must carry the progression across, and switching back must restore the editor as it was left.

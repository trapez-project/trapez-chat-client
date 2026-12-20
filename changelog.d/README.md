# Changelog fragments

During a wave, several agents work at once. If each of them edits `CHANGELOG.md`, every
branch conflicts with every other one in that file, and the conflicts have to be resolved
again each time a branch lands. The fragments in this directory exist so that does not
happen.

## Writing one

Create `changelog.d/<your-branch-or-package>.md` and put your entries in it under the
usual Keep a Changelog headings. Only the headings you actually need:

```markdown
### Added

- **Reactions.** Any message can be answered with an emoji …

### Fixed

- The thread control could not be reached with a keyboard …
```

Write for the person using Trapez, not for the person reading the diff — the same
standard as an entry in `CHANGELOG.md` itself. Nobody else writes in your fragment, and
you write in nobody else's.

The CI changelog check accepts a fragment in place of an entry in `CHANGELOG.md`, so a
pull request with a fragment is complete.

## Folding them in

When the wave is merged, on `main`:

```bash
python3 scripts/collect-changelog.py
```

It gathers every fragment into the `[Unreleased]` section of `CHANGELOG.md`, merging the
headings so there is one `### Added` rather than four, and deletes the fragments it has
folded in. It never reorders or rewrites what is already in `CHANGELOG.md`.

This file is not a fragment and is never folded in.

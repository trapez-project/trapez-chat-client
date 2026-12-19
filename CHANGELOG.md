# Changelog

All notable changes to Trapez are recorded here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the
project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html). While the major
version is 0, the minor version is raised for new features *and* for breaking changes;
`1.0.0` will not be tagged until the client does what the README says it does.

Entries are written by hand, in the same pull request as the change, and describe what
is different **for the person using Trapez** — not which files moved.

## [Unreleased]

### Fixed

- **Clicking a task-list checkbox could tick the wrong one, or edit a code block.**
  The checkbox you click is identified by its position among the rendered boxes, but
  the code that flipped it counted boxes with a regular expression over the raw
  Markdown. The two disagreed in three cases: numbered task lists (`1. [ ] …`) rendered
  a box the toggler could not see, a `- [ ]` line inside a fenced code block was
  invisible to the renderer but counted by the toggler, and a task list inside a
  blockquote was rendered but not counted. Each mismatch shifted every later index, so
  a click landed on a different line than the one you pressed — and where the phantom
  box sat inside a fenced block, the click silently edited the code. Found by the first
  run of the new test suite.

### Changed

- The README now separates what the client actually does from what is planned. Four
  things it previously listed as features do not exist: end-to-end encryption, voice and
  video calls, screen sharing, and audit trail with session recording. Each now links to
  the milestone that will deliver it.
- `agents.md` corrected: the backend is Synapse on port 8008, not Conduit on 6167.
  Real-time media is specified as MatrixRTC with a LiveKit SFU rather than a hand-rolled
  peer-to-peer stack. Unimplemented directives are marked as planned.
- `TODO.md` is now only for notes that do not belong on the roadmap. Its claim that
  presence was unimplemented was wrong — presence has worked since the DM work.

### Added

- Continuous integration. Every push and pull request is checked: types, lint, unit
  tests, coverage and a production build. Two of the checks guard the documentation
  rule — every change needs a changelog entry, every internal link has to resolve, and
  nothing may be described as present while the roadmap still lists it as planned.
- A weekly security workflow: dependency audit (high and critical fail the build),
  CodeQL, and a check that no Synapse signing key or shared secret has been committed.
- Dependabot for npm, GitHub Actions and Docker. The project fell eleven major versions
  behind on matrix-js-sdk because nothing was watching.
- ESLint. The code carried `eslint-disable` comments but had no linter configured, so
  they did nothing. One real finding, now fixed. A rule keeps `src/matrix/` free of React
  and DOM imports, so it can be extracted as a library that also runs in Node.
- `CONTRIBUTING.md`, with the Definition of Done, and templates for pull requests and
  issues.
- A unit test suite: Vitest, with 44 tests covering Markdown rendering, the HTML
  sanitiser boundary, and task-list toggling. Run it with `just test`.
  `doc/testing.md` describes the approach.
- `just test`, `just test-watch`, `just coverage` and `just typecheck`.
- `ROADMAP.md`, the single source of truth for what exists and what is planned. If any
  document describes a feature as present and the roadmap does not mark it **Done**, the
  other document is wrong.
- `CHANGELOG.md` — this file.
- Guardrails in `agents.md` covering documentation honesty, the testing obligation, and
  the security commitments: **no key escrow, no master key, no back door**, for anyone,
  including administrators.

### Known gaps

Recorded here because they are not obvious from the UI:

- Only the most recent 30 events of a room are reachable. There is no way to load older
  messages.
- There is no encryption of any kind in this client.
- The client has not been tested against WCAG and is not usable with a screen reader.

## [0.1.0] — unreleased

The prototype as it stood before the changelog existed: accounts, channels, spaces,
direct and group messages, Markdown with syntax highlighting, threads, file attachments,
server-side link previews, federated invitations with consent, presence, and profiles.

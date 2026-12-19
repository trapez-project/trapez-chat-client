# Changelog

All notable changes to Trapez are recorded here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the
project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html). While the major
version is 0, the minor version is raised for new features *and* for breaking changes;
`1.0.0` will not be tagged until the client does what the README says it does.

Entries are written by hand, in the same pull request as the change, and describe what
is different **for the person using Trapez** — not which files moved.

## [Unreleased]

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

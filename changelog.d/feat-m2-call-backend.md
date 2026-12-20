### Added

- **The backend that calls will run on.** The development stack now starts a
  LiveKit media server and the service that authorizes access to it, and the
  homeserver tells clients where calls happen. **Nothing in the interface
  starts a call yet** — this is the ground floor of
  [M2](ROADMAP.md#m2--calls), not the feature.

  Worth knowing before it is used: who may be heard in a call is decided by one
  question, asked of Matrix — *is this person joined to this room?* There is no
  second list of participants, no password on the media server, and nothing
  that can be passed around outside the room. [doc/calls.md](doc/calls.md) says
  what this protects and what it does not; the media is encrypted in transit
  and visible to the server you own, until end-to-end media encryption arrives
  with M3.

- **`just smoke-rtc` checks that chain end to end**, against the running stack:
  the homeserver names a media server, a member of a room is issued a
  credential that lets them be heard, and somebody who is not in the room is
  refused. The last of those is the one worth running.

- **`just rtc-config-check`, also run by CI on every pull request**, compares
  the values that are written down in more than one file. The media server's
  address lives in two, and the token service compares them character by
  character: with a trailing slash on one of them every call is refused while
  all three services log that they are healthy.

- **`just generate-rtc-config`** writes the secrets those services share, once,
  and leaves them alone afterwards. `just up` now stops with an instruction
  instead of letting the homeserver fail to start for a reason that reads like
  a filesystem error.

### Changed

- **No coturn.** The plan called for a separate TURN server so that people
  behind restrictive firewalls could take part. LiveKit has one built in, so
  that service was dropped before it was ever added: one less thing to run,
  configure and keep patched.

- **The development homeserver is Synapse 1.167 or newer**, which is where the
  stable MatrixRTC endpoints arrive. An older one starts, and then has nowhere
  to point a client.

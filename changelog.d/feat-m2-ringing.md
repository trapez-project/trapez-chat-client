### Added

- **A call rings.** The first person into a call rings everybody else in the
  channel, wherever they happen to be looking. A panel above the call bar says
  who is calling and from where, and offers Answer and Decline. Declining
  sends an answer back, so the caller knows and the person's other devices
  stop ringing. The ringing stops by itself after a minute, or as soon as the
  caller gives up.

### Changed

- Call memberships are now published as sticky events in the `m.rtc.member`
  format (MSC4354), which is what a ring points at. The cost is compatibility:
  a Trapez user and a user of another Matrix client in the same room may not
  see each other in a call. This is a deliberate trade — federation in Trapez
  is server to server — and it is written up in
  [doc/calls.md](../doc/calls.md#what-this-costs-and-the-one-thing-that-does-not-work-yet).
- Starting a call in a channel now also opens the call itself as a room state
  event, so the permission the client lowers once per channel covers three
  event types rather than two. A channel that an older version of the client
  already opened for calls is adjusted again the first time somebody calls.
- The development and test homeservers enable MSC4143, MSC4354 and MSC4075.
  Without them a call can be joined but never announced, and nothing says so.

### Fixed

- Leaving a call no longer makes the ring for that same call reappear, which
  turned hanging up into being called again immediately.

### Added

- **Inviting somebody into an encrypted channel now asks what they may read of what was
  said before them**: everything, or only what is said once they are in. The answer is
  carried out where it actually counts — by handing over the keys to the channel's past,
  or not — and it starts on whatever the channel already does, so inviting a colleague
  never silently rewrites the rule for everybody after them.

  The question is only asked where it means something. In a channel the homeserver can
  read, Matrix settled it long ago, one message at a time as each was sent, so the screen
  says so plainly instead of offering a choice that would change nothing. The same goes
  for a device that cannot hand keys over, and for a channel whose rule this person may
  not change: each states the fact rather than presenting a control that would fail.

  Handing the past over needs recovery set up on **both** devices. Neither half fails
  loudly on its own, so the dialogue says what the keys depend on and
  [doc/encryption.md](doc/encryption.md) sets out why.

### Fixed

- **A message that could not be decrypted left an empty bubble** — a sender, a timestamp,
  and nothing between them. The engine rewrites such an event as an ordinary message with
  a marker in its content, which the check for encrypted events did not look at, so no
  renderer drew anything. It now says that this device has no key for it. The bug was
  older than this release; the question above is what made it common.

### Added

- **The encryption engine starts on every device.** It comes up before the first
  sync rather than after, so messages are decrypted as they arrive instead of being
  patched up once they are on screen.

  **No room is encrypted yet, and that is deliberate.** Matrix hands out message keys
  per device, and signing out now deletes what this browser stored — keys included.
  Switch encryption on before those keys can survive a sign-out, and the first person
  to log out loses the contents of every encrypted conversation permanently. The order,
  and what still has to happen, is in [doc/encryption.md](doc/encryption.md).

- **A message this device cannot read now says so.** Until now such an event was
  dropped from the timeline, so being invited into an encrypted room showed an empty
  channel with no reason given — indistinguishable from a broken client.

  The text depends on the actual reason: that encryption never started on this device,
  which the person can do something about, or that the message was sent to a set of
  devices this one is not in, which is end-to-end encryption working as intended.

### Fixed

- **Signing out now also deletes this device's encryption keys.** The previous release
  deleted what had been synced but left the key store behind — the more sensitive half.

  It also left it where matrix-js-sdk puts it by default, under a name shared by every
  account on the machine. Trapez names it after the account now, as it already did for
  the synced data.

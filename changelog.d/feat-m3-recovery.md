### Added

- **Cross-signing and a recovery key.** An account can now vouch for its own
  devices, and keeps the keys that do it in a store on the server that the
  server cannot read. Setting it up asks for the account password once — the
  homeserver insists, since uploading signing keys changes which devices the
  account trusts — and gives back one recovery key. It is shown once and held
  only in memory; there is no second copy anywhere.
- **A device that does not have the keys says so** and asks for the recovery
  key. Until it is given, that device is signed in, can read unencrypted
  channels, and takes no part in anything encrypted. Entering the key brings
  back the signing keys and the message history; a wrong key is refused and
  says which it was.
- **A key backup**, so the messages a device can read stay readable from the
  next one. If it cannot be created, the recovery key is still handed over with
  a warning rather than swallowed by a general failure — an account with
  recovery set up and nobody holding the key is the worst outcome available.

See [doc/encryption.md](doc/encryption.md) for the order the pieces are being
built in, and [doc/security.md](doc/security.md) for why the key is never
written down.

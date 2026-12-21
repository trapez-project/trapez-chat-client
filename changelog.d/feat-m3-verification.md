### Added

- **Verifying one device from another.** A device can ask the account's other
  devices to vouch for it. Both screens then show the same seven pictures, and
  each side answers whether they match. That comparison is the whole point:
  two devices cannot prove to each other that nobody is relaying their
  conversation, but a person looking at both screens can.
- **"They do not match" is its own answer**, not a cancel button. It tells the
  other side why the verification stopped, which is the one signal that means
  somebody may be sitting in the middle.
- **A request from another device opens the panel by itself.** Waiting for
  somebody to go looking for it would leave the other device asking into a
  screen that says nothing.

Only one verification runs at a time. A second request arriving mid-comparison
would replace the pictures on screen, and somebody halfway through comparing
would end up confirming an exchange they never looked at.

See [doc/encryption.md](doc/encryption.md) for why the pictures, and not the
devices, are what settles it.

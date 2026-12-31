### Added

- **A call starts on the microphone and camera chosen last time.** What you
  pick behind *Microphone and camera* is remembered on this device, for your
  account, and the next call uses it when it is plugged in. When it is not,
  the call starts on the browser's default as before, without a word, and the
  choice is kept for when the device is back. The camera still starts off: the
  remembered one is simply the camera that comes on when you turn it on.
  Choosing the default forgets the device, and signing out deletes what was
  remembered. Nothing of it is stored in the account on the server.

### Fixed

- Choosing *Default microphone* or *Default camera* in a call no longer fails.
  The client asked the browser for a device without an id, which it refuses.
  A camera that was chosen and then unplugged before it was turned on now
  gives way to the default camera instead of failing to start.

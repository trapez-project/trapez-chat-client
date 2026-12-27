### Fixed

- **Encryption starts again in a browser that held an earlier device's keys.**
  Creating an encrypted channel or starting a conversation failed with "Encryption
  did not start in this browser", on every sign-in, with nothing to click that would
  change it. The browser still held the keys of an earlier device of the same account
  and signed in as a newer one. The encryption engine will not open another device's
  keys. Trapez now deletes keys like that and starts the engine again, once. The
  history they opened comes back through recovery, as on any new device. Only that one
  refusal deletes anything: when the engine fails for another reason, the keys stay.
  The way it happened is closed too: when a session the server no longer accepts makes
  the browser forget its device, that device's stored data is deleted with it. Found
  on the test instance.

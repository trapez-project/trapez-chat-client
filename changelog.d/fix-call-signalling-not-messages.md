### Fixed

- **A call no longer shows up as messages nobody can read.** In an encrypted channel,
  a device without the keys, such as a new one without recovery, drew every join, leave
  and ring of a call as "This message cannot be read on this device", and the channel
  list counted them as unread. A morning of short calls became a dozen of them. Trapez
  now leaves these out, using what stays readable on every encrypted event: a call
  membership is a sticky event, and a ring or an edit points at another event.
  Messages and replies this device cannot open are still shown, as before. Found on
  the test instance, where twelve of fifteen such messages were call signalling.

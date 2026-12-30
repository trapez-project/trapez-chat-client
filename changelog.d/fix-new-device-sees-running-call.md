### Fixed

- **A device that signs in while a call is running in an encrypted
  conversation sees the call.** It used to offer *Start call*, because it had
  no key for the memberships of the people already in the call, and starting
  one put the person into that call unannounced. Whoever is in the call now
  sends their membership again when a new device appears in the room.

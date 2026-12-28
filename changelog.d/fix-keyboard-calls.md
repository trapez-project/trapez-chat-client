### Fixed

- **The focus no longer falls off the page when a call starts, is answered or ends.**
  Starting a call with Enter, answering or declining a ringing call, leaving the call
  and dismissing the reason a call failed each sent the next Tab back to the top of the
  page. The button that had the focus was disabled while the call was joining, or taken
  away with its panel. Now *Start call* keeps the focus. *Answer* puts it on *Mute* in
  the call bar, and *Decline*, *Leave* and *Dismiss* put it in the conversation. Leave
  does not put it on *Start call*, where a second Enter would join again.
- **Mute, the camera and screen sharing are announced once, not twice.** Their words
  already change with the state (*Mute*, then *Unmute*), and on top of that they said
  "pressed", so a screen reader announced "Unmute, toggle button, pressed". They now say
  only their words.

### Added

- **The keyboard suite covers calls and the settings panels.** Each settings panel is
  opened, changed and closed, and a call is started, muted, left and answered, all with
  the keys.

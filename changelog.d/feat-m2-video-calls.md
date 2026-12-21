### Added

- **Video in calls.** A camera button in the call bar, a choice of camera when
  the machine has more than one, and a tile for everybody whose camera is on.
  The camera is off when a call starts and stays off until somebody turns it
  on — nobody's camera is opened on their behalf.

  Only cameras that are on get a tile. Somebody taking part in sound alone
  stays in the row of names, where they were before video existed, so a call
  with no cameras in it looks exactly as it did. Who is on camera is said in
  words as well as shown, because the tiles are no use to somebody who cannot
  see them.

  The media server sends several resolutions at once and the client asks only
  for the one a tile is actually showing, so a face in a small tile is not
  carried at full size. Without that a call with eight cameras saturates a
  domestic line for everybody in it. [doc/calls.md](doc/calls.md) says how
  that fails, and what to look at by hand, because it is the kind of fault
  that cannot appear in a test with two browsers on one machine.

  Screen sharing is still to come, and so is a speaker view for calls with
  more people in them than tiles can usefully hold.

### Fixed

- **The buttons for loading older messages no longer vanish while a page is on
  its way.** They stay where they are and go grey, with the status beside
  them. Scrolling fetches history on its own, so a fetch could start exactly
  as somebody was reaching for *Go to the beginning* — and a control that
  disappears from under the pointer sends the click to whatever slides into
  its place. It is also what made the browser test for this fail now and
  again, which is how it was found.

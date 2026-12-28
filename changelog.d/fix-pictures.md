### Fixed

- **Pictures in channels that are not encrypted are shown whole again.** Trapez asked the
  server for a square crop of each picture. Synapse's largest crop is 96 pixels, so a
  picture was shown as a small piece of its middle in a wide grey box. It now asks for a
  copy scaled to fit, and for a picture of up to 1 MB it fetches the file itself, as it
  always has in encrypted rooms. Animated GIFs move.

### Added

- **A picture opens larger when pressed.** It opens fitted to the window and zooms in and
  out with buttons, with + − 0 1, with Ctrl and the wheel, with a touchpad's pinch and
  with two fingers. Drag it to move it, and save it from there. If the message showed a
  smaller copy, the full picture is loaded. Otherwise nothing is fetched again.

### Changed

- **A picture's frame is the size of the picture.** A small picture no longer sits in an
  empty grey box, and the frame is drawn at its final size before the picture arrives, so
  the conversation no longer jumps. For this, Trapez now sends each picture's width and
  height with it, as most Matrix apps do. In an encrypted room they are encrypted with the
  message.

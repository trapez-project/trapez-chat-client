### Fixed

- **A call that cannot start says why, and the reason stays on screen.** When the
  media server could not be reached, the call bar came up, said "Connecting…" and
  disappeared after fifteen seconds. The reason disappeared with it, so it looked like
  being thrown out of the call. The bar now stays with the reason and a Dismiss button.
  The reason itself now says what to do when it keeps failing on one device while
  others can join: tell whoever runs the server which device and which network it was.
  That was the case on the test instance, where the cause turned out to be the server's.

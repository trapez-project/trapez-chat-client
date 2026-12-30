### Fixed

- A call started again shortly after the last one ended now connects. The
  media server closes a call's room once it has been empty for twenty
  seconds, and a call started in that second was given a pass for the room
  that had just gone, and failed. The client now asks once for a fresh pass,
  which opens the room again, and joins with that without saying anything.
- "The media server could not be reached" is now said only when it gave no
  answer. A media server that answered and turned the call away, for example
  because the room had just closed or the pass was not accepted, was reported
  as unreachable, which sent whoever read it to the network and the firewall.
  The call bar now says that the server answered and that this device reaches
  it.

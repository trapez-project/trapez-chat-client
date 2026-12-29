### Fixed

- **Joining a call that is already running is no longer reported as a call.**
  A device that signed in after an encrypted call had begun could not read who
  was in it. It rang the channel as if it were starting the call, and it showed
  only itself. The person already in the call then found *Missed call from* the
  person who had just joined them. Now everybody in the call sends their
  membership again when somebody joins late, so the latecomer sees them about
  a second later. A ring into a call somebody else was already in shows
  nothing and rings for nobody.

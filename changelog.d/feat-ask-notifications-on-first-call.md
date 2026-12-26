### Added

- The first call started or answered on a browser asks, once, whether Trapez may show notifications, so that the next call is heard in a tab nobody is looking at. Before, the only place that asked was the menu for message notifications; on the test instance a laptop raised nothing in the system when the iPhone called until its browser settings were changed by hand. Message notifications stay off until they are chosen.

### Documentation

- `doc/calls.md` records that the iPhone let the ring through with the ring switch set to silent; whether Trapez should follow the switch is open in `TODO.md`. A roadmap row for ringing a locked phone through Web Push.

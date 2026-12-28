### Fixed

- **A browser notices when the server has forgotten its device.** After a wipe, or a
  restore of a backup older than the device, a browser that had not signed out came
  back as its old device. The server made a new device under that name without keys,
  the browser never sent them again, and the rooms it kept from before stayed on
  screen. Messages to that device went unreadable until somebody cleared the site's
  data by hand. Each start now asks the server whether it still has this device's keys,
  and when it has none, the browser deletes what it kept for the account before opening
  any of it and starts the device afresh. A server that cannot be reached is not taken
  as an answer, and nothing is deleted then.

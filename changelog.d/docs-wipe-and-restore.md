### Changed

- **What a wipe or a restore leaves in the browsers.** The installation guide now
  explains it. Setting the server back leaves every browser remembering a device whose
  keys the server no longer has. Encrypted messages to that device then go unreadable,
  and it looks like a bug in Trapez. The guide gives the order: everybody signs out,
  then wipe or restore, then everybody signs in again. It says what to do after a
  restore nobody saw coming, and that a wipe takes the settings kept in the account but
  not the configuration files. Two new rows in *When it does not work* point there.

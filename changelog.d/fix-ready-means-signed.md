### Fixed

- A device that says recovery is set up is now one the account has signed,
  not only one that holds the keys. A device that holds the keys and no
  signature signs itself; until then the key backup did not trust it, and
  message keys it held were never backed up.
- After comparing pictures with another device, a device stops asking for the
  recovery key as soon as the keys have come over, instead of only after the
  page is reloaded.

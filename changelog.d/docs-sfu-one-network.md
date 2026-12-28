### Added

- **The installation guide names a fault that drops the second person from a call**, and
  `scripts/check-rtc.py --static` refuses the setup that causes it. On two Docker
  networks the SFU sends media out of one address while its socket is bound to the
  other, and the host drops what it sends to whoever joined second. They see their own
  camera, a black tile and *Connecting…*, then drop out. IPv4 hides it, IPv6 shows it.
  The stack as shipped puts the SFU on one network; our own test instance had added a
  second. Its entry under *When it does not work* says how to see it on a running
  stack.

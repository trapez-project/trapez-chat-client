### Changed

- **CI answers sooner.** The browser tests run in three parts at once, each
  with its own homeserver, instead of one after another on one machine, and
  the unit tests run once with coverage instead of twice. Every test still
  runs before every merge.

### Added

- **The channel list says which version is running.** Its foot shows the commit and
  when it was built, for example *Version 0fd8e47 · 27 Dec, 18:40*, in the browser's
  own time zone. Hovering shows the full commit. It answers "do I have the fix yet?"
  on the screen of whoever is testing, without asking whoever rolled it out. A build
  from a checkout with changes of its own says `-dirty` after the commit. An image
  built by hand learns its commit from `TRAPEZ_REVISION` (see
  `docker-compose.prod.yml`); without it, the line shows only the time.

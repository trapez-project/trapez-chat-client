### Changed

- **Lint now fails on a warning.** The five warnings that every run had shown for months
  are gone. Each was state reset in an effect when a value changed, which renders once
  more for nothing and draws the old state over the new for that frame. These spots
  changed: the member list (it still closes on a room switch and stays closed on coming
  back), the phone layout following the open room (a room already open at sign-in still
  counts), the link preview cache, an avatar without an address, and the channel dialog's
  first load. Each now derives its value or adjusts it while rendering, as React
  recommends. Warnings that are always there hide the next one, so `npm run lint`, CI and
  `just lint` now run with `--max-warnings 0`. New tests cover the member list across
  room switches, the phone layout, and a preview read from memory.

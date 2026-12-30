### Fixed

- What a browser has synced is kept between page loads again. From the second load on, Trapez failed to open its own store, quietly fell back to syncing everything from scratch, and so started as slowly as on the very first sign-in, every time.

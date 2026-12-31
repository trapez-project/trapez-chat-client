### Added

- **The proxy can write an access log while a fault is being looked for.**
  `TRAPEZ_DEBUG_ACCESS_LOG=on` in `.env` makes Caddy log one line per request
  — address, path, status, duration and size — to `docker compose logs proxy`.
  It is off by default, because each line holds a visitor's IP address. Access
  tokens are blanked, in the headers and in the address.

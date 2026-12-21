### Added

- **The client remembers what it has already synced.** Rooms, members and messages
  are kept in IndexedDB, one database per account, instead of being fetched from the
  homeserver again on every page load. Until now there was no store at all: each
  reload was a fresh initial sync, and the screen stayed empty until the server
  answered.

  This is also the groundwork for the rest of M3 rather than a convenience on its
  own — Rust crypto will not start without somewhere durable to keep this device's
  identity keys. What the browser stores, and why one database per account rather
  than one per browser, is written down in [doc/security.md](doc/security.md).

### Fixed

- **Signing out now deletes what was synced, instead of leaving it on the disk.**
  Everything an account had seen stayed in the browser after signing out, readable
  by the next person to open the developer tools. It is deleted, and a browser test
  checks that it is gone rather than merely out of sight.

  A tab still open on the same account holds the database; the deletion then happens
  when that tab lets go, and the sign-out does not wait for it.

- **A browser that will not persist can still sign in.** Firefox in a private window
  exposes an `indexedDB` that exists and throws when used, and the failure arrives
  asynchronously — too late for a guard around the constructor. The store is opened
  and tried before the client is built, so a refusal costs a slower first sync rather
  than the whole sign-in.

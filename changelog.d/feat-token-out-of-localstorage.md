### Changed

- **The access token has left the page.** It used to sit in `localStorage`, where any
  script on the page could read it — and what it read was a full credential that keeps
  working from anywhere until somebody revokes it. It now lives in a service worker,
  which puts it on every request on the way out; the client itself is built with a
  placeholder and never sees the real thing. The worker takes the token straight out of
  the sign-in response, so there is no moment when the page held it.

  By default it is written nowhere at all. Closing the browser ends the session, and so
  does the browser stopping a worker that has been idle — a tab left in the background
  long enough. Signing in again keeps the device, its encryption keys and its
  verification, so it costs a password and not a re-verification or the recovery key.

  An installation whose machines are managed can let a session survive, with
  `"session": { "keepSignedIn": true }`, and then the homeserver decides how long it
  may last. What that costs, and what it does not buy, is set out in
  [doc/security.md](doc/security.md) and
  [doc/admin-configuration.md](doc/admin-configuration.md).

  Two things to know before upgrading. **Everybody signed in now will be signed out
  once**, because the token an older version left in their browser is deleted rather
  than reused; they keep their device and their history. And **Trapez now needs https
  to sign anybody in**, because a browser will not start a service worker on a page
  served over plain http — `localhost` still counts as secure. Encryption already
  required this, so it is one more reason for TLS rather than a new one.

### Fixed

- **Signing out could fail to take.** The screen could return to the conversation a
  moment after somebody signed out, because the path that picks a session back up on
  start now waits for the worker and could finish after they had already acted. It
  checks again at every step whether somebody has overtaken it. Found by the browser
  suite.

### Documentation

- **The README no longer contradicts itself.** Its opening warning still said there was
  no encryption and that nobody was rung when a call started — both of which had
  shipped, the second of them described in its own feature list a few lines below. The
  warning now names what is actually missing, the feature list carries encryption, the
  room's mode, verification and the recovery key, and the *What does not exist yet*
  table says what encryption costs instead of claiming there is none.

  `scripts/check-docs.py` did not catch this and structurally cannot: it looks for
  documentation that claims too much, not for documentation that has gone stale.
  `CONTRIBUTING.md` now says so, and asks for that part of the README to be re-read by
  hand when a package lands.

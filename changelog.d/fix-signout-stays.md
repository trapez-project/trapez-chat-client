### Fixed

- **Signing out straight after signing in stays signed out.** The client that was
  stopped could still finish the sync it was in the middle of, and that put the
  screen back to the main view, with nobody signed in to it. The server had already
  ended the session, so nothing could be read or sent; it only looked signed in.
  Events from a session that has ended are now ignored, and a client that finishes
  starting after the sign-out is stopped instead of taken up.

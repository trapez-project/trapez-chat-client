### Added

- An open tab says when Trapez has been updated, with Reload and Later. It compares the `index.html` it was loaded from with the one on the server when you come back to the tab, every five minutes, and at once when loading part of the code fails. It never reloads by itself, and it says first when reloading will end a call or sign you out.
- The build writes a fingerprint of the session worker into `index.html` (`<meta name="trapez-session-worker">`), so a tab can tell whether an update replaces the worker that holds the sign-in.

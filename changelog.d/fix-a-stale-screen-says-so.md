### Fixed

- A screen that is no longer current now says so. When the server has not answered for a minute and a half, or the client has given up after several failures in a row, a bar says *Not connected to the server* and goes by itself once answers come back. A single dropped answer does not set it off.
- A session the server ends while the page is open now returns to the sign-in form, which says *Your sign-in in this browser has ended*. Before, the client only stopped syncing and left the old rooms and messages on screen, looking current.
- A page restored from the browser's own cache after an upgrade no longer hangs on a loading bar. When its own build files are gone, it reloads once; if that does not help, it says so in a sentence with a *Reload* button.
- A request the network drops no longer leaves an uncaught error from the session worker in the browser console.

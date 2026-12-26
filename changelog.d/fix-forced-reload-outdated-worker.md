### Fixed

- A forced reload (Ctrl+Shift+R) in a tab left open across an update no longer leaves the sign-in form refusing. The page fetches the current session worker, and if that is still not in charge after five seconds it reloads once, the ordinary way.
- The password is not sent from a page the session worker is not in charge of, even when a password manager submits the form past the disabled button. Before, the token could come back to the page, and the form then showed the same refusal twice; it now appears once, and says to reload.

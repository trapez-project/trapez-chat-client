### Fixed

- **A forced reload made signing in impossible.** After Ctrl+Shift+R the
  sign-in form said "This browser would not start the part of Trapez that
  holds your sign-in", and only a second, ordinary reload got past it. A
  forced reload is defined to bypass service workers, so the page came back
  uncontrolled while the session worker was active. The worker only took
  pages over when it was first activated, which had happened long before.
  The page now asks an active worker to take it over, and the worker does so
  at once. Found on the test instance; a browser test now does the same
  forced reload.

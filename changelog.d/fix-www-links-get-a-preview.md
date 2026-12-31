### Fixed

- **An address typed as `www.example.com` is offered a preview, and opens over https.**
  The message showed it as a link, but the message box did not recognise it, so no
  preview was offered while writing; and the link went to `http://`. A bare domain
  such as `example.com` stays text, as on GitHub.

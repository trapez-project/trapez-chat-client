### Security

- **Files in encrypted rooms are encrypted too.** Until now an image or a document sent to
  an encrypted conversation or private channel was uploaded as it was: the message was
  end-to-end encrypted, but the file itself lay readable in the server's media store, and
  on every server that fetched it, under its own name. It is now encrypted in the browser
  before the upload, uploaded under no name, and its key travels inside the encrypted
  message, as the Matrix specification describes. Files sent before this stay readable on
  the server, and say so under them.

### Fixed

- **Encrypted files from other clients open.** A picture or a file that Element or
  another client sent encrypted showed nothing at all, because Trapez looked only for an
  unencrypted address.
- A text file opened from a message is shown as plain text, whatever kind of text its
  sender called it, and an HTML file is no longer opened as a page.

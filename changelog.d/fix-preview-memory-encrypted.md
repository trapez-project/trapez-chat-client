### Fixed

- **A link already previewed elsewhere no longer previews in an encrypted room by
  itself.** A link posted in an open channel and then in an encrypted one showed its
  preview in both, because the second was read from memory. The text was, but the
  picture was fetched from the server again, and the server had made that picture for
  this very link, so drawing it told the server what the encrypted message linked to.
  The encrypted room now asks first, as it does for any other link, and the answer
  holds for that link in that room until the page is closed. Found on the test
  instance.

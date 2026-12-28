### Changed

- **The message box fetches a link preview only when asked.** Before, it fetched one by
  itself, a moment after typing stopped, for a domain on a preview list and in open rooms
  set to preview automatically. Now it always offers *Add a preview of example.org* and
  waits for the press, in every room. A link being written may still change or not be
  sent at all, and the site should not learn about it before anybody has read it. Links
  under a message that has been sent behave as before.

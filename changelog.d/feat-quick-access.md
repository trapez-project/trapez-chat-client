### Added

- **Quick access on Ctrl+K** (Cmd+K on a Mac). Typing a few letters goes to a
  conversation, or opens an action: inviting someone, the members, pinned messages, the
  call, export, a new channel or direct message, the profile, notifications, and the
  Display, Read aloud, Privacy and Recovery panels. Accents and a leading `#` don't
  matter, and with nothing typed, conversations with new messages come first. Each
  component offers its own actions while it is on screen, so nothing is listed that
  can't be done right then. A panel opened this way gets the focus, as after a click.
- **A key map**, [doc/keyboard.md](doc/keyboard.md): every key that does more than Tab
  and Enter.

### Changed

- **Ctrl+K opens quick access instead of message search.** Search is still one Enter
  away: what was typed is always offered as *Search messages for "…"*, and when nothing
  else fits it is the only entry. So Ctrl+K, a word and Enter still searches for the
  word, and the search panel runs the search as soon as it opens.

### Fixed

- **Escape dropped the focus on the page** when it closed the notification menu, the
  member list or the emoji picker. A keyboard user had to start again from the top. The
  focus now goes back to the button that opened it. The Recovery panel now closes on
  Escape like the panels beside it. The message search is now a proper dialog: the
  focus stays inside while it is open and goes back to where it came from when it closes.
- **The skip link was still in English** ("Skip to the conversation") on a German page.

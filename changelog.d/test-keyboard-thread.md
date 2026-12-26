### Fixed

- **The roadmap no longer says a thread cannot be opened from the keyboard.** That stopped
  being true when the controls on a message became a row that is always in the page and
  shows itself on focus, but nothing proved it. A new keyboard test now does: Tab reaches
  *Reply in thread*, the control is visible once it has the focus, Enter opens the thread,
  a reply goes out from its message box, and *Close thread* closes it again.

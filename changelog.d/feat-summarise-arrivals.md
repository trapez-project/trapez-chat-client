### Changed

- **A screen reader hears one sentence when messages arrive, not one per message.** The
  channel timeline and the thread replies were live regions themselves, so every message
  added to them was read out: twenty arriving at once, after the laptop woke or when
  somebody pasted line by line, were read out twenty times, and nothing else could be
  heard until it was over. The timelines are now silent. Each has a status line of its own
  that says one message as "Bob: lunch at noon?" and a burst as "3 new messages from Bob
  and Carol". Messages within a second of each other count as one burst. History, older
  messages loaded by scrolling up, and your own messages are not announced. A long message
  is cut short, a file is announced by its kind and name, and a message this device cannot
  decrypt is announced as exactly that.

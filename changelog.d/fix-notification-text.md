### Fixed

- A desktop notification for a message this device could not decrypt read
  "Anna sent a file: \*\* Unable to decrypt … \*\*". It now says only who sent
  it, and first waits a few seconds for a key that arrives late, so a message
  that becomes readable is announced with its text.
- `/me` messages and notices from bots were announced as files.
- Notifications were always in English. They now follow the interface's
  language.
- The search and notifications page, the installation guide and `agents.md`
  still said that nothing was encrypted yet. Conversations and private channels
  are; calls are not yet.

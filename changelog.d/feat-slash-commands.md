### Added

- **Slash commands in the message box.** `/me`, `/shrug`, `/topic`, `/invite` and
  `/join`. Typing `/` offers them, and the list narrows as more letters follow; Tab
  fills one in. A refused command (a topic you may not change, a channel that is not
  there) is explained under the box and the text stays. An unknown name is never sent
  as a message by mistake, and `//` sends a message that starts with a slash. `/invite`
  opens the invitation with the name filled in rather than inviting by itself, because
  in an encrypted channel the invitation is what hands over the keys to earlier
  messages, and the invitation dialog is where you choose that. `/join general` looks
  on your own server, and a full address works across servers. Described in
  [doc/formatting-messages.md](doc/formatting-messages.md#commands).

### Fixed

- **An action sent from another Matrix app (`/me` in Element) showed as an empty
  bubble.** It now reads "Alice waves", name first, and its link gets a preview like any
  message's.

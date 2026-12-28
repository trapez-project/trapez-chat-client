### Added

- **Link previews that come with the message are shown.** Beeper's clients and the
  mautrix bridges fetch a preview on the sender's side and send it inside the message,
  encrypted with it in an encrypted room. Trapez now shows such a preview as it is,
  without asking anybody's server for anything, and also where the administrator has
  switched this server's previews off, since showing one fetches nothing. A message whose
  sender removed the preview shows none. Because a sender can write any title under any
  link, the card shows only under the link it was sent for, names that link's own site,
  and says whose preview it is.

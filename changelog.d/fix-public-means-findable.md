### Changed

- **A public channel the server will not list is made invite-only, and the dialog says so.**
  "Public" in Trapez means that everybody on the server can see the channel. A public
  channel that nobody can find is only a hidden one, and nobody asks for that. So when
  the homeserver refuses to list a channel as it is created, the channel is switched to
  invitations at once. The dialog says "#name is invite-only", tells you to invite the
  people who should be in it, and says that the channel is not encrypted, like every
  channel created public. A listing that only failed leaves the channel public and offers
  **Try again**. A second try follows the same rule. Channels left unlisted before this
  keep their **List** button in Browse Channels and are not closed, because people may
  already have joined them. The installation guide and the admin guide say what this
  means for a server without `room_list_publication_rules: allow`. The roadmap gains a
  planned item for sharing a channel with named partner servers only.

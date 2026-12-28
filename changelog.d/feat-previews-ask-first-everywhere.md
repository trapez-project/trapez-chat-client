### Changed

- **A link asks before it previews, in every room.** Until now only encrypted rooms
  asked; open ones fetched every preview as the message was drawn. Synapse visiting a
  page tells the site that its link was shared here, and opens links meant for one
  person, such as a shared document or a sign-in link. So a link now shows *Show a
  preview of example.org* everywhere, as websites ask before they show an embedded
  video, with a line saying what pressing costs in that room. Domains on the
  administrator's list or the person's own still preview by themselves, now in every
  room. A preview the page already has is shown again in an open room, with *Loaded at
  10:13. The site was not asked again.*
- **The administrator's preview list is now `urlPreview.domains`**, because it applies
  to every room. The old name, `encryptedRoomDomains`, is still read.

### Added

- **`urlPreview.openRooms`** in `config.json`: `"ask"` by default, `"automatic"` to have
  rooms the server can read preview by themselves as before. Encrypted rooms ask
  either way, and the Privacy panel says when an administrator chose `"automatic"`.

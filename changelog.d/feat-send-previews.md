### Added

- **A preview can be added to a message.** When a message contains a link, the message
  box offers *Add a preview of example.org*. The sender's own server fetches it once, and
  the card goes inside the message, encrypted with it in an encrypted room, picture
  included. The readers' servers then fetch nothing. The × sends the message with the
  preview marked as removed, so no reader fetches one in its place. With previews switched
  off in `config.json` the box offers nothing, and the Privacy panel now says that previews
  inside other people's messages are still shown.

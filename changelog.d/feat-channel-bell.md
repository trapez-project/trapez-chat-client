### Changed

- **Muting is a bell beside the conversation's name.** The bell at the top of the
  channel list is gone. It opened the desktop notifications, and its last line muted
  whichever channel happened to be open — a switch nobody found in testing, and a link to
  the open channel that came as a surprise. A channel or direct message is now muted with
  the bell beside its own name, above the messages; its name says what pressing it does
  (*Mute this channel*, *Unmute this channel*), and a muted one shows the bell struck
  through. Muting is still kept in your account and holds on every device. On a phone the
  bell shares the line with the name, so the header is no taller than before.
- **Desktop notifications are in the profile dialog**, under a heading of their own, with
  the same choices as before: every message, only mentions, or off. The browser is still
  asked for permission only when one of them is pressed. *Notification settings* in quick
  access opens the dialog at them.

### Added

- **A muted channel or conversation is marked in the channel list** with the same
  struck-through bell, and a screen reader hears *muted* after its name. Before, nothing
  in the list said that a channel would stay silent.

### Fixed

- **A settings panel from the channel header is no longer cut off at the bottom with large
  text.** *Display*, *Read aloud*, *Privacy*, *Recovery* and *Device verification* assumed
  the header was never taller than a few lines; at 200% text on a laptop, a channel with a
  topic (or one more button, such as the new bell) made it taller, and the lower part of
  the panel ran off the window. The panel now takes the room that is actually left below
  the header and scrolls inside itself when that is not enough.

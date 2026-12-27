### Added

- **Display settings for low vision.** A *Display* panel in the channel header sets
  high contrast, large controls and the text size (100 to 200%), each off until somebody
  chooses it. Three presets set them together: *Standard*, *Large text* and *High
  contrast, large text*. High contrast turns the dark sidebars and the white conversation
  to black and white, draws firm lines instead of faint grey ones, drops shadows and
  widens the focus outline. Padding grows at half the rate of the text, so that 200% text
  still leaves the message box room on a phone.
- **The settings follow the account.** They are kept as account data, so every device
  signed in to the account looks the same, and a change on one shows on the other
  without a reload. What is stored is the three values (`contrast`, `controls`,
  `text_scale`), never the preset, because account data is readable by whoever runs the
  server.

### Fixed

- **The channel header fits on a phone.** It ran off the right-hand side, taking the
  call, invite and member buttons and every settings panel with it. It now wraps onto a
  second line, and the settings buttons show their icon alone on a narrow screen.
- **The panels opened from the channel header are not cut off.** They hang from the right
  edge of the header and scroll inside themselves when they are taller than the window;
  on a phone they open as a sheet over the screen.
- **The send button is an arrow on a phone**, so the message box keeps its width.

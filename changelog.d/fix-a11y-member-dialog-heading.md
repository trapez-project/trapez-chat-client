### Fixed

- A channel's long member list is a proper dialog, through the same shell as every other: a role and a name, Escape, and the focus kept inside and handed back on closing. Its corner cross has a name.
- The channel on screen is a heading, so a screen reader's list of headings finds the conversation. The private-channel lock is announced; the `#` is not read out.
- The message box has its own name rather than relying on the placeholder, which changes to "Uploading…".
- The last six elements below WCAG contrast — the date divider, the message timestamp, the placeholder name in the conversation header and the empty state — are fixed, so the axe gate's contrast budget is gone and a contrast failure now fails the build like any other.
- Placeholder text meets 4.5:1. On the dark fields it was about 2.1:1, which axe does not measure; it is now `placeholder-gray-300`, as the search field already was. The message box's placeholder is `gray-500` on white.

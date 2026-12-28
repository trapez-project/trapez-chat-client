### Added

- *Copy a link to this message* on every message. The link is this Trapez installation's own address, with the room and the message after the `#` — not a matrix.to link, so following it asks no third party, and the part after the `#` never reaches a server.
- Opening such a link selects the conversation and scrolls to the message. If the message is not loaded, older history is fetched until it is, up to 50 pages of 100 events; further back than that, the notice says so and scrolling up loads more. A reply in a thread opens its thread.
- Somebody who follows a link to a conversation they are not in is told so, and that somebody in it can invite them. A message the server will not show them — deleted, or from before they could read the conversation — is said to be not there.
- A link to this Trapez in a message opens in the same tab, also in a message another Matrix app sent without formatting. Once followed, the room and message are taken out of the address bar, so a reload does not jump again.

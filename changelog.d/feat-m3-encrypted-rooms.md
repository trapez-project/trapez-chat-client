### Added

- **Conversations and private channels are end-to-end encrypted.** A
  conversation always, with no switch to find — this is the case where somebody
  would be most surprised to learn the server could read along. A private
  channel unless it is turned off in the dialogue that creates it, where what
  turning it off buys is written beside the switch: the homeserver cannot
  search what it cannot read.
- **Every room says which mode it is in**, beside its name. Two words, and a
  sentence behind them saying what they mean and what follows. Not a padlock on
  its own: clients disagree about what one means, and some use it for
  "invitation only", which here is deliberately not the same thing.

### Changed

- **Link previews are not fetched in an encrypted room.** Synapse fetches
  previews so that nobody's address reaches the far site — which would mean
  handing it a link out of a conversation it cannot read. A domain allowlist
  and a tap-to-load are planned; until then such a message shows the link and
  nothing else.
- **An open channel is not offered encryption.** It would protect nothing from
  the people it lets in, and cost search and previews for all of them.
- **A search that could not look inside a room says so.** The field was always
  there and was always empty, because nothing was encrypted.

Decided when the room is made, and never afterwards. Matrix allows a room to be
switched on later, and it is worse than it sounds: everything said before the
switch stays in plaintext on the server for good, with nothing in the room to
show where the line falls. Rooms that already existed are left as they are.

A browser that could not start the encryption engine refuses to start a
conversation rather than quietly making a readable one — the condition passes,
the room would not.

See [doc/encryption.md](doc/encryption.md) for which room gets what, and what
an encrypted one costs.

### Fixed

Four things that could only go wrong once a room was encrypted, all found by
the browser suite the same afternoon:

- **An undecryptable message said "message deleted".** It is empty in exactly
  the way a redacted one is, and the check for the latter came first. Reporting
  an act nobody performed is not a cosmetic slip in a product whose case for
  itself is that the record can be trusted.
- **And the other way round**: a deleted message in an encrypted room said this
  device had no key for it. Redaction leaves an `m.room.encrypted` event with
  its content stripped, which by type alone is indistinguishable from one that
  was never opened here.
- **A notification said "New message from Anna" with no text**, for a message
  this device could read in full a moment later: the announcement was made as
  the message arrived, which in an encrypted room is before it can be read. It
  now waits for the decryption — and for a failed one, which the engine reports
  just the same, it still says what little it can.
- **The mode panel stayed open across a room switch**, describing the room you
  had just left under the name of the one you had just opened.

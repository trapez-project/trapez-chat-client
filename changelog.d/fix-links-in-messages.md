### Fixed

- A web address typed into a message becomes a link. None did: the `:smile:` shortcodes told the Markdown parser that something might start at every colon, and it cut `https` off from `://`. Only addresses written as a Markdown link, or in angle brackets, were links. Messages already sent keep the text they were sent with, unlinked.
- A message another Matrix app sent without formatting, which most do when nothing in it is Markdown, shows its web addresses as links too. They are drawn from the text, never written into HTML, and only `http` and `https` addresses become links.
- A full stop, comma or question mark after an address stays outside the link, and so does a closing bracket the address did not open — the rule GitHub's Markdown follows, so a message reads the same with or without formatting.

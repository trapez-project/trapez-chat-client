const LINK = /https?:\/\/[^\s<>"']+/

/**
 * The first web link in a piece of text — the one a preview is shown for.
 *
 * One place, because two read it: the message box, which offers a preview
 * for it before the message goes, and the message, which shows that preview
 * afterwards. If they disagreed about which link is first, a preview sent
 * along would find no link to sit under.
 */
export function firstLinkIn(text: string): string | undefined {
  return text.match(LINK)?.[0]
}

/** A piece of a message's text: words as they stand, or a web address. */
export type TextPart = { text: string } | { url: string }

/** Ends a sentence more often than an address: `.`, `,`, `?` and the like. */
const TRAILING = /[.,;:!?*_~]/

function count(text: string, char: string): number {
  return text.split(char).length - 1
}

/**
 * An address as far as it goes, without what the sentence around it put after it.
 *
 * "Read https://example.com/a." means the page, not a page called "a.". A
 * closing bracket is the address's own only if it closes one the address
 * opened, as in Wikipedia's `Foo_(bar)`; otherwise it closes the writer's.
 * The same rule GitHub's Markdown applies, so a message reads the same
 * whether it came with formatting or without.
 */
function withoutTrailing(url: string): string {
  let end = url.length
  for (;;) {
    const kept = url.slice(0, end)
    const last = kept[kept.length - 1]
    if (TRAILING.test(last)) end--
    else if (last === ')' && count(kept, ')') > count(kept, '(')) end--
    else return kept
  }
}

/**
 * A message's text, cut where the web addresses in it begin and end.
 *
 * For a message that came without formatting, which other Matrix apps send
 * when nothing in it is Markdown: its addresses are links too, drawn by React
 * from these parts rather than by writing them into HTML.
 */
export function linksIn(text: string): TextPart[] {
  const parts: TextPart[] = []
  let at = 0
  for (const match of text.matchAll(new RegExp(LINK.source, 'g'))) {
    const url = withoutTrailing(match[0])
    if (match.index > at) parts.push({ text: text.slice(at, match.index) })
    parts.push({ url })
    at = match.index + url.length
  }
  if (at < text.length) parts.push({ text: text.slice(at) })
  return parts
}

/**
 * The address a card may point at: the link itself if it is a web address,
 * otherwise nothing.
 *
 * A card's link comes from text somebody typed — in the message box, or in a
 * message from anywhere — and an `href` runs whatever a `javascript:` address
 * says. `firstLinkIn` only ever finds `http(s)://`, but the card should not
 * depend on every caller having asked it.
 */
export function webAddress(url: string): string | undefined {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return undefined
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined
  return parsed.href
}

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

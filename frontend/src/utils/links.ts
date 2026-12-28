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

/**
 * Domains whose link previews load in an encrypted room without anybody
 * pressing for them.
 *
 * In an encrypted room a preview is not fetched by itself: the homeserver
 * fetches it, and to do that it has to be told the link — a link out of a
 * conversation it cannot otherwise read. So the card starts as a button, and
 * see `UrlPreview`. Two lists lift that question for the domains on them:
 *
 * - **the administrator's**, in `config.json` (`urlPreview.encryptedRoomDomains`),
 *   for what a company considers its own — the intranet, the ticket tracker,
 *   the code forge. Shown to everybody in the Privacy panel, so nobody has to
 *   guess why some links preview by themselves;
 * - **each person's own**, kept in the account as `chat.trapez.preview_domains`
 *   account data, so that it applies on every device they sign in on. Account
 *   data is not encrypted, so whoever runs the homeserver can read the list —
 *   a list of domains, the same server that fetches every preview on it.
 *
 * An entry covers the domain and everything under it: `example.com` lets
 * `wiki.example.com` through, `wiki.example.com` does not let `example.com`.
 */

/** The account data event the personal list travels in. */
export const PREVIEW_DOMAINS_EVENT = 'chat.trapez.preview_domains'

/** The shape on the wire. */
export interface PreviewDomainsContent {
  domains?: string[]
}

const HOST = /^(?:[a-z0-9-]+\.)*[a-z0-9-]+$/
const IPV6 = /^\[[0-9a-f:.]+\]$/

/**
 * A domain as somebody typed or pasted it, in the one form the lists hold —
 * or `null` when it is not a domain at all.
 *
 * Forgiving about what people paste: a whole link keeps only its host,
 * `*.example.com` and `.example.com` mean `example.com` (which covers the
 * subdomains anyway), a trailing dot and a port are dropped, and `www.` goes
 * too, because nobody who adds `www.example.com` means to leave
 * `example.com` out. Names in other scripts come back in the form the
 * browser uses for the link itself (`xn--…`), so the two compare.
 */
export function normaliseDomain(input: string): string | null {
  let text = input.trim().toLowerCase()
  // An address with a name in front — a mail address, or a link carrying a
  // login — is not a domain to add, whatever it parses as.
  if (!text || text.includes('@')) return null
  if (!/^[a-z][a-z0-9+.-]*:\/\//.test(text)) text = `https://${text}`
  let host: string
  try {
    host = new URL(text).hostname
  } catch {
    return null
  }
  host = host.replace(/^(?:\*?\.)+/, '').replace(/\.+$/, '').replace(/^www\./, '')
  if (!host) return null
  return HOST.test(host) || IPV6.test(host) ? host : null
}

/** The host of a link, in the form `normaliseDomain` gives — `null` for no link. */
export function hostOfLink(url: string): string | null {
  try {
    const { hostname, protocol } = new URL(url)
    if (protocol !== 'https:' && protocol !== 'http:') return null
    return normaliseDomain(hostname)
  } catch {
    return null
  }
}

/** Whether an entry lets a host through: the domain itself, or under it. */
export function domainCovers(entry: string, host: string): boolean {
  return host === entry || host.endsWith(`.${entry}`)
}

/** Whether a link's preview may load without asking, given the lists. */
export function previewListed(url: string, ...lists: readonly string[][]): boolean {
  const host = hostOfLink(url)
  if (!host) return false
  return lists.some((list) => list.some((entry) => domainCovers(entry, host)))
}

/**
 * A list read from anywhere — account data written by another client, a
 * hand-edited `config.json`, nothing at all. What is not a domain is left
 * out, each entry is normalised, and the result is sorted and has no
 * repeats, so that two devices show the same list in the same order.
 */
export function parseDomainList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const domains = raw
    .filter((entry): entry is string => typeof entry === 'string')
    .map(normaliseDomain)
    .filter((entry): entry is string => entry !== null)
  return [...new Set(domains)].sort()
}

/** The personal list out of its account data content. */
export function parsePreviewDomains(content: unknown): string[] {
  if (typeof content !== 'object' || content === null) return []
  return parseDomainList((content as PreviewDomainsContent).domains)
}

export function withDomain(list: readonly string[], domain: string): string[] {
  return parseDomainList([...list, domain])
}

export function withoutDomain(list: readonly string[], domain: string): string[] {
  return list.filter((entry) => entry !== domain)
}

export function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((entry, i) => entry === b[i])
}

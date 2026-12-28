/**
 * Links to a message, on this Trapez.
 *
 * The address is this client's own page with the room and the event after
 * the `#`: `https://chat.example.org/#/room/!abc:example.org/$def`. Not
 * matrix.to, which every other Matrix client links through: that is a page
 * on somebody else's server, run for everybody, and a link pasted into a
 * ticket would send whoever opens it there first. The fragment never leaves
 * the browser, so not even this server learns which message was opened —
 * and a room ID and an event ID say nothing of what was written.
 *
 * Somebody who is not in the room can open the link and learns only that:
 * the IDs are no key to anything.
 *
 * A room and its messages have the same IDs on every server that takes part
 * in it. So a link copied on another company's Trapez, in a room shared with
 * it, names a conversation this reader may be in too, and is opened here
 * rather than on the other company's page, where they have no account.
 */

export interface MessageLink {
  roomId: string
  eventId?: string
  /** The address it was clicked as, when that is another page than this one. */
  elsewhere?: string
}

const PREFIX = '#/room/'

/** The part after the `#`, `#` included: what to put in `location.hash` to open a message here. */
export function messageFragment(roomId: string, eventId: string): string {
  return `${PREFIX}${encodeURIComponent(roomId)}/${encodeURIComponent(eventId)}`
}

/** The link to a message, on the page this client is running on. */
export function messageLink(roomId: string, eventId: string, page: Pick<Location, 'origin' | 'pathname'> = location): string {
  return `${page.origin}${page.pathname}${messageFragment(roomId, eventId)}`
}

/**
 * The room and message a fragment points at, or `null` for any other
 * fragment — `#main-content`, which the skip link uses, among them.
 */
export function parseMessageLink(hash: string): MessageLink | null {
  if (!hash.startsWith(PREFIX)) return null
  const [room, event, ...rest] = hash.slice(PREFIX.length).split('/')
  if (rest.length > 0 || !room) return null
  let roomId: string
  let eventId: string | undefined
  try {
    roomId = decodeURIComponent(room)
    eventId = event ? decodeURIComponent(event) : undefined
  } catch {
    return null
  }
  if (!roomId.startsWith('!') || (eventId !== undefined && !eventId.startsWith('$'))) return null
  return eventId ? { roomId, eventId } : { roomId }
}

/**
 * A link to a message on another page than this one — another company's
 * Trapez, in a room shared with it — or `null`.
 *
 * Nothing about the other page is checked, because nothing could be: any
 * address whose `#` part reads like a link to a message is taken for one.
 * That is safe because all it does here is open a conversation the reader is
 * in already; for any other, the reader is told so and offered the page
 * itself.
 */
export function messageLinkElsewhere(href: string, page: Pick<Location, 'origin' | 'pathname'> = location): MessageLink | null {
  let url: URL
  try {
    url = new URL(href)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (url.origin === page.origin && url.pathname === page.pathname) return null
  const link = parseMessageLink(url.hash)
  return link ? { ...link, elsewhere: url.href } : null
}

/** The event that hands a link from another page to the one place that opens links. */
export const OPEN_MESSAGE_LINK = 'trapez:open-message-link'

/**
 * Opens a link from another page here. It does not go through the address
 * bar, as a link to this page does: the address bar could not say where it
 * came from, and that is what the reader is offered when it cannot be opened.
 */
export function openMessageLinkHere(link: MessageLink, target: EventTarget = window): void {
  target.dispatchEvent(new CustomEvent<MessageLink>(OPEN_MESSAGE_LINK, { detail: link }))
}

/**
 * The fragment of a link to a message on this very page, or `null` for a
 * link anywhere else. Such a link, clicked inside a message, is opened here
 * rather than in a second tab of the same client.
 */
export function ownLinkFragment(href: string, page: Pick<Location, 'origin' | 'pathname'> = location): string | null {
  let url: URL
  try {
    url = new URL(href)
  } catch {
    return null
  }
  if (url.origin !== page.origin || url.pathname !== page.pathname) return null
  return parseMessageLink(url.hash) ? url.hash : null
}

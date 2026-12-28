import { useEffect, useRef, useState } from 'react'
import { Trans } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import { OPEN_MESSAGE_LINK, parseMessageLink, type MessageLink } from '../utils/permalink'
import { jumpWhenShown } from '../utils/jumpToMessage'

/** The page's address without the link after the `#`. */
function forgetFragment() {
  window.history.replaceState(null, '', window.location.pathname + window.location.search)
}

/**
 * Opens a link to a message: the address this page was loaded with, one
 * clicked while it is open, or one to another company's Trapez clicked in a
 * message (see `messageLinkElsewhere`).
 *
 * It waits for the first sync, because until then the list of rooms is not
 * complete and "you are not in this conversation" could be wrong. Then it
 * opens the room, has the message fetched if it is further back than what is
 * loaded, and scrolls to it. The link is taken out of the address once it
 * has been followed, so that a reload is not a second click.
 *
 * What it says when it cannot: that the conversation is not one of yours,
 * or that the message is not there to see — deleted, or from before you
 * could read the room. The server does not tell the two apart, and neither
 * does this.
 */
export default function PermalinkOpener() {
  const { synced, rooms, dmRooms, currentRoomId, selectRoom, revealMessage } = useMatrix()
  const [link, setLink] = useState<MessageLink | null>(() => parseMessageLink(window.location.hash))
  const [unreached, setUnreached] = useState<{ link: MessageLink; why: 'missing' | 'far' } | null>(null)
  const [dismissed, setDismissed] = useState<MessageLink | null>(null)
  const opened = useRef<MessageLink | null>(null)
  const revealed = useRef<MessageLink | null>(null)

  useEffect(() => {
    function follow() {
      const next = parseMessageLink(window.location.hash)
      if (next) setLink(next)
    }
    function followElsewhere(event: Event) {
      setLink((event as CustomEvent<MessageLink>).detail)
    }
    window.addEventListener('hashchange', follow)
    window.addEventListener(OPEN_MESSAGE_LINK, followElsewhere)
    return () => {
      window.removeEventListener('hashchange', follow)
      window.removeEventListener(OPEN_MESSAGE_LINK, followElsewhere)
    }
  }, [])

  const known = link !== null && [...rooms, ...dmRooms].some((room) => room.roomId === link.roomId)
  const notMine = link !== null && synced && !known

  useEffect(() => {
    if (!link || !synced || !known || opened.current === link) return
    opened.current = link
    forgetFragment()
    selectRoom(link.roomId)
  }, [link, synced, known, selectRoom])

  useEffect(() => {
    if (!link?.eventId || opened.current !== link || revealed.current === link) return
    revealed.current = link
    const eventId = link.eventId
    revealMessage(link.roomId, eventId).then((where) => {
      if (where === 'missing' || where === 'far') setUnreached({ link, why: where })
      // The channel scrolls to it itself (see ChatArea); a thread reply is in
      // the thread's pane, which has just opened.
      else if (where === 'thread') jumpWhenShown(eventId)
    })
  }, [link, currentRoomId, revealMessage])

  const notice = link !== dismissed && (notMine ? 'not-mine' : unreached?.link === link ? unreached.why : null)
  // Where a link from another company's Trapez came from, for when it cannot
  // be opened here: the reader may have an account there after all.
  const elsewhere = notice && notice !== 'far' ? link?.elsewhere : undefined
  const host = elsewhere ? new URL(elsewhere).host : undefined

  return (
    <div role="status" aria-live="polite">
      {notice && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-amber-800 bg-amber-950 px-4 py-2 text-sm text-amber-100">
          <p className="min-w-0 flex-1">
            {notice === 'not-mine' && host ? (
              <Trans>
                This link, from {host}, is to a conversation you are not in. Somebody in it can invite you.
              </Trans>
            ) : notice === 'not-mine' ? (
              <Trans>This link is to a conversation you are not in. Somebody in it can invite you.</Trans>
            ) : notice === 'far' ? (
              <Trans>
                The message this link points to is further back than this app loads in one go. Scroll up to load
                older messages.
              </Trans>
            ) : (
              <Trans>
                The message this link points to is not there to see: it was deleted, or it is from before you
                could read this conversation.
              </Trans>
            )}
          </p>
          {elsewhere && (
            <a
              href={elsewhere}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-md px-3 py-1 text-sm text-amber-100 underline ring-1 ring-amber-700 hover:bg-amber-900"
            >
              <Trans>Open it on {host}</Trans>
            </a>
          )}
          <button
            type="button"
            onClick={() => {
              forgetFragment()
              setDismissed(link)
            }}
            className="rounded-md px-3 py-1 text-sm text-amber-100 ring-1 ring-amber-700 hover:bg-amber-900"
          >
            <Trans>Close</Trans>
          </button>
        </div>
      )}
    </div>
  )
}

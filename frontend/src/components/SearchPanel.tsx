import { FormEvent, useEffect, useEffectEvent, useRef, useState } from 'react'
import { i18n } from '@lingui/core'
import { Plural, Trans, useLingui } from '@lingui/react/macro'
import { normalizeUserId, serverOf } from '@trapez-project/matrix-core'
import { useMatrix } from '../hooks/useMatrix'
import type { SearchHit } from '../types/matrix'
import { plainError } from '../utils/plainError'
import { messageFragment } from '../utils/permalink'
import Dialog from '../a11y/Dialog'
import { CloseButton } from './ui/PanelHeader'

/**
 * Finding something that was said.
 *
 * The search runs on the homeserver, not here: the client holds only the last
 * events of each room, so anything worth looking for is usually not in
 * memory. What that means for encrypted rooms is written down in
 * `doc/search-and-notifications.md` — in short, a homeserver cannot index
 * ciphertext, so from M3 a server-side search will be blind to those rooms.
 * The library already reports which rooms a search could not look inside, and
 * this panel says so rather than showing an empty list as if it were an
 * answer.
 *
 * A hit opens at the message itself, the way a link to it does.
 */

/** In the page's language, like the day dividers: "27 Dec" or "27. Dez.". */
function formatWhen(timestamp: number): string {
  const date = new Date(timestamp)
  const today = new Date()
  if (date.toDateString() === today.toDateString()) {
    return i18n.date(date, { hour: '2-digit', minute: '2-digit' })
  }
  return i18n.date(date, { month: 'short', day: 'numeric' })
}

type Status = 'idle' | 'searching' | 'done' | 'error'

export default function SearchPanel({ onClose, initialTerm = '' }: {
  onClose: () => void
  /** Search for this as soon as the panel opens: what quick access was given. */
  initialTerm?: string
}) {
  const { rooms, dmRooms, currentUserId, searchMessages } = useMatrix()
  const { t } = useLingui()

  const [term, setTerm] = useState(initialTerm.trim())
  const [roomId, setRoomId] = useState('')
  const [sender, setSender] = useState('')
  // Already searching when quick access handed over something to search for.
  const [status, setStatus] = useState<Status>(initialTerm.trim() ? 'searching' : 'idle')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [blindRooms, setBlindRooms] = useState<string[]>([])
  const [error, setError] = useState('')

  const termRef = useRef<HTMLInputElement>(null)
  const allRooms = [...rooms, ...dmRooms]
  const blind = blindRooms.length

  useEffect(() => {
    termRef.current?.focus()
  }, [])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const wanted = term.trim()
    if (!wanted || status === 'searching') return

    setStatus('searching')
    setError('')
    await search(wanted)
  }

  async function search(wanted: string) {
    try {
      const outcome = await searchMessages({
        term: wanted,
        roomIds: roomId ? [roomId] : undefined,
        // Somebody typing a name should not have to know it is really
        // `@name:their.server`; the library normalises it the same way the
        // invitation form does.
        senders: sender.trim()
          ? [normalizeUserId(sender.trim(), serverOf(currentUserId ?? ''))]
          : undefined,
      })
      setHits(outcome.hits)
      setBlindRooms(outcome.unsearchableRoomIds)
      setStatus('done')
    } catch (err: unknown) {
      // A homeserver may have search switched off entirely, and saying so is
      // more use than an empty list.
      setError(
        plainError(err, t`The server could not run this search.`, {
          words: {
            M_UNRECOGNIZED: t`This server does not offer search.`,
            M_FORBIDDEN: t`This server does not let you search here.`,
          },
        }),
      )
      setStatus('error')
    }
  }

  // What quick access handed over is searched for at once: it was typed and
  // Enter was pressed, which is what a search asks for.
  const searchHandedOver = useEffectEvent(() => {
    const wanted = initialTerm.trim()
    if (wanted) void search(wanted)
  })
  useEffect(() => searchHandedOver(), [])

  function roomName(id: string): string {
    return allRooms.find((room) => room.roomId === id)?.name ?? id
  }

  return (
    // The shared shell, for the focus: kept inside while it is open and
    // handed back to whatever opened it, which a panel of its own did not do.
    <Dialog
      label={t`Message search`}
      onClose={onClose}
      panelClassName="mt-12 flex max-h-[80vh] w-full max-w-xl flex-col self-start rounded-xl bg-gray-800 shadow-2xl ring-1 ring-gray-700"
    >
        <form onSubmit={handleSubmit} className="space-y-3 border-b border-gray-700 p-4">
          <div>
            {/* The field's label is the panel's title, beside the cross that
                closes it, as in every other panel opened from the top. */}
            <div className="mb-1 flex items-start justify-between gap-2">
              <label htmlFor="search-term" className="pt-0.5 text-sm font-semibold text-white">
                <Trans>Search messages</Trans>
              </label>
              <CloseButton onClose={onClose} />
            </div>
            <input
              id="search-term"
              ref={termRef}
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder={t`what was said`}
              className="w-full rounded-md bg-gray-700 px-3 py-2 text-sm text-white placeholder-gray-300 outline-hidden ring-1 ring-gray-600 focus:ring-purple-400"
            />
          </div>

          <div className="flex gap-3">
            <div className="flex-1">
              <label htmlFor="search-room" className="mb-1 block text-xs font-semibold text-gray-200">
                <Trans comment="Search filter: the channel or conversation to search in">In</Trans>
              </label>
              <select
                id="search-room"
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                className="w-full rounded-md bg-gray-700 px-3 py-2 text-sm text-white outline-hidden ring-1 ring-gray-600 focus:ring-purple-400"
              >
                <option value="">{t`Every channel and conversation`}</option>
                {allRooms.map((room) => (
                  <option key={room.roomId} value={room.roomId}>
                    {room.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1">
              <label htmlFor="search-sender" className="mb-1 block text-xs font-semibold text-gray-200">
                <Trans comment="Search filter: who wrote the message">From</Trans>
              </label>
              <input
                id="search-sender"
                value={sender}
                onChange={(e) => setSender(e.target.value)}
                placeholder={t`anyone`}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="w-full rounded-md bg-gray-700 px-3 py-2 text-sm text-white placeholder-gray-300 outline-hidden ring-1 ring-gray-600 focus:ring-purple-400"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!term.trim() || status === 'searching'}
              className="rounded-md bg-purple-600 px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-purple-500 disabled:opacity-40"
            >
              {status === 'searching' ? t`Searching…` : t`Search`}
            </button>
          </div>
        </form>

        <div className="min-h-0 flex-1 overflow-y-auto p-2" aria-live="polite">
          {status === 'error' && <p className="p-3 text-sm text-red-300">{error}</p>}

          {status === 'done' && hits.length === 0 && (
            <p className="p-3 text-sm text-gray-300">
              <Trans>Nothing matched.</Trans>
            </p>
          )}

          {status === 'done' && blindRooms.length > 0 && (
            <p className="m-2 rounded-md bg-gray-700 p-3 text-xs text-gray-200">
              <Plural
                value={blind}
                one="# encrypted conversation was not searched: the server cannot read it."
                other="# encrypted conversations were not searched: the server cannot read them."
              />{' '}
              <Trans>See the notes on search in the documentation.</Trans>
            </p>
          )}

          {hits.length > 0 && (
            <ul className="space-y-1">
              {hits.map((hit) => {
                const hitRoom = roomName(hit.roomId)
                return (
                <li key={hit.eventId}>
                  <button
                    type="button"
                    onClick={() => {
                      onClose()
                      // Opened as a link to the message, not just its room: a hit is
                      // usually further back than the room has loaded, and the link
                      // has the whole way there already (PermalinkOpener). It opens
                      // the room, fetches the message, scrolls to it or opens its
                      // thread, and says so when it cannot.
                      window.location.hash = messageFragment(hit.roomId, hit.eventId)
                    }}
                    className="w-full rounded-md px-3 py-2 text-left transition-colors hover:bg-gray-700"
                  >
                    <span className="flex items-baseline gap-2 text-xs text-gray-300">
                      <span className="font-semibold text-gray-100">
                        {hit.senderDisplayName}
                      </span>
                      <span>{t({ message: `in ${hitRoom}`, comment: 'Where a search hit was said: in a channel or conversation' })}</span>
                      <span className="ml-auto">{formatWhen(hit.timestamp)}</span>
                    </span>
                    <span className="mt-0.5 block text-sm text-gray-100">{hit.body}</span>
                  </button>
                </li>
                )
              })}
            </ul>
          )}
        </div>
    </Dialog>
  )
}

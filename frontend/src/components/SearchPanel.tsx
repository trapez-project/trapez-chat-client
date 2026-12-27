import { FormEvent, useEffect, useRef, useState } from 'react'
import { normalizeUserId, serverOf } from '@trapez-project/matrix-core'
import { useMatrix } from '../hooks/useMatrix'
import type { SearchHit } from '../types/matrix'
import { plainError } from '../utils/plainError'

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
 */

function formatWhen(timestamp: number): string {
  const date = new Date(timestamp)
  const today = new Date()
  if (date.toDateString() === today.toDateString()) {
    return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  }
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

type Status = 'idle' | 'searching' | 'done' | 'error'

export default function SearchPanel({ onClose }: { onClose: () => void }) {
  const { rooms, dmRooms, currentUserId, searchMessages, selectRoom } = useMatrix()

  const [term, setTerm] = useState('')
  const [roomId, setRoomId] = useState('')
  const [sender, setSender] = useState('')
  const [status, setStatus] = useState<Status>('idle')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [blindRooms, setBlindRooms] = useState<string[]>([])
  const [error, setError] = useState('')

  const termRef = useRef<HTMLInputElement>(null)
  const allRooms = [...rooms, ...dmRooms]

  useEffect(() => {
    termRef.current?.focus()
  }, [])

  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const wanted = term.trim()
    if (!wanted || status === 'searching') return

    setStatus('searching')
    setError('')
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
        plainError(err, 'The server could not run this search.', {
          words: {
            M_UNRECOGNIZED: 'This server does not offer search.',
            M_FORBIDDEN: 'This server does not let you search here.',
          },
        }),
      )
      setStatus('error')
    }
  }

  function roomName(id: string): string {
    return allRooms.find((room) => room.roomId === id)?.name ?? id
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-16"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Message search"
        className="flex max-h-[80vh] w-full max-w-xl flex-col rounded-xl bg-gray-800 shadow-2xl ring-1 ring-gray-700"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <form onSubmit={handleSubmit} className="space-y-3 border-b border-gray-700 p-4">
          <div>
            <label htmlFor="search-term" className="mb-1 block text-xs font-semibold text-gray-200">
              Search messages
            </label>
            <input
              id="search-term"
              ref={termRef}
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="what was said"
              className="w-full rounded-md bg-gray-700 px-3 py-2 text-sm text-white placeholder-gray-300 outline-hidden ring-1 ring-gray-600 focus:ring-purple-400"
            />
          </div>

          <div className="flex gap-3">
            <div className="flex-1">
              <label htmlFor="search-room" className="mb-1 block text-xs font-semibold text-gray-200">
                In
              </label>
              <select
                id="search-room"
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                className="w-full rounded-md bg-gray-700 px-3 py-2 text-sm text-white outline-hidden ring-1 ring-gray-600 focus:ring-purple-400"
              >
                <option value="">Every channel and conversation</option>
                {allRooms.map((room) => (
                  <option key={room.roomId} value={room.roomId}>
                    {room.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1">
              <label htmlFor="search-sender" className="mb-1 block text-xs font-semibold text-gray-200">
                From
              </label>
              <input
                id="search-sender"
                value={sender}
                onChange={(e) => setSender(e.target.value)}
                placeholder="anyone"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="w-full rounded-md bg-gray-700 px-3 py-2 text-sm text-white placeholder-gray-300 outline-hidden ring-1 ring-gray-600 focus:ring-purple-400"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md px-3 py-1.5 text-sm text-gray-200 transition-colors hover:bg-gray-700 hover:text-white"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={!term.trim() || status === 'searching'}
              className="rounded-md bg-purple-600 px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-purple-500 disabled:opacity-40"
            >
              {status === 'searching' ? 'Searching…' : 'Search'}
            </button>
          </div>
        </form>

        <div className="min-h-0 flex-1 overflow-y-auto p-2" aria-live="polite">
          {status === 'error' && <p className="p-3 text-sm text-red-300">{error}</p>}

          {status === 'done' && hits.length === 0 && (
            <p className="p-3 text-sm text-gray-300">Nothing matched.</p>
          )}

          {status === 'done' && blindRooms.length > 0 && (
            <p className="m-2 rounded-md bg-gray-700 p-3 text-xs text-gray-200">
              {blindRooms.length} encrypted{' '}
              {blindRooms.length === 1 ? 'conversation was' : 'conversations were'} not
              searched: the server cannot read them. See the notes on search in the
              documentation.
            </p>
          )}

          {hits.length > 0 && (
            <ul className="space-y-1">
              {hits.map((hit) => (
                <li key={hit.eventId}>
                  <button
                    type="button"
                    onClick={() => {
                      selectRoom(hit.roomId)
                      onClose()
                    }}
                    className="w-full rounded-md px-3 py-2 text-left transition-colors hover:bg-gray-700"
                  >
                    <span className="flex items-baseline gap-2 text-xs text-gray-300">
                      <span className="font-semibold text-gray-100">
                        {hit.senderDisplayName}
                      </span>
                      <span>in {roomName(hit.roomId)}</span>
                      <span className="ml-auto">{formatWhen(hit.timestamp)}</span>
                    </span>
                    <span className="mt-0.5 block text-sm text-gray-100">{hit.body}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

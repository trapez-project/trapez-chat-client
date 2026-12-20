import { useEffect, useState } from 'react'
import { useMatrix } from '../hooks/useMatrix'
import { jumpToMessage } from './MessageBubble'

/**
 * What a channel has pinned.
 *
 * `m.room.pinned_events` is one state event holding the whole list, so this
 * is the room's own answer rather than anything kept per person: everybody in
 * the channel sees the same pins, and whoever may change room state may
 * change them.
 *
 * **What it cannot show.** A pinned message that is no longer in the part of
 * the timeline the client has loaded cannot be rendered — only the last
 * events of a room are reachable today (ROADMAP.md, M1). The entry is listed
 * and says so rather than being dropped, because a pin that silently
 * disappears looks like somebody unpinned it.
 */
export default function PinnedMessages() {
  const { pinnedEventIds, messages, togglePinned, canPinMessages } = useMatrix()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  // Nothing pinned, nothing to say. Unmounting also closes the panel, which
  // is what should happen when the last pin goes.
  if (pinnedEventIds.length === 0) return null

  const count = pinnedEventIds.length
  const summary = `${count} pinned ${count === 1 ? 'message' : 'messages'}`

  return (
    <>
      <div className="flex shrink-0 items-center border-b border-amber-200 bg-amber-50 px-4 py-1">
        <button
          type="button"
          onClick={() => setOpen((shown) => !shown)}
          aria-expanded={open}
          className="flex items-center gap-1.5 rounded-sm text-xs font-medium text-amber-900 hover:underline"
        >
          <span aria-hidden="true">📌</span>
          {summary}
        </button>
      </div>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
          onMouseDown={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-label="Pinned messages"
            className="flex max-h-[32rem] w-96 flex-col rounded-xl bg-white shadow-2xl ring-1 ring-gray-300"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
              <h2 className="text-sm font-semibold text-gray-900">Pinned messages</h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close pinned messages"
                className="rounded-sm px-2 text-lg leading-none text-gray-600 hover:text-gray-900"
              >
                <span aria-hidden="true">✕</span>
              </button>
            </div>

            <ul className="overflow-y-auto py-1">
              {pinnedEventIds.map((eventId) => {
                const message = messages.find((m) => m.eventId === eventId)
                return (
                  <li key={eventId} className="border-b border-gray-100 px-4 py-2 last:border-b-0">
                    {message ? (
                      <>
                        <p className="text-xs font-semibold text-gray-900">
                          {message.senderDisplayName}
                        </p>
                        <p className="mt-0.5 line-clamp-3 text-sm text-gray-800">
                          {message.body || message.fileName || 'An attachment'}
                        </p>
                      </>
                    ) : (
                      <p className="text-sm italic text-gray-600">
                        This message is not in the part of the conversation that is loaded.
                      </p>
                    )}

                    <div className="mt-1 flex items-center gap-3">
                      {message && (
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false)
                            jumpToMessage(eventId)
                          }}
                          aria-label={`Go to the pinned message from ${message.senderDisplayName}`}
                          className="rounded-sm text-xs font-medium text-purple-700 hover:underline"
                        >
                          Go to message
                        </button>
                      )}
                      {canPinMessages && (
                        <button
                          type="button"
                          onClick={() => togglePinned(eventId).catch(console.error)}
                          aria-label={
                            message
                              ? `Unpin the message from ${message.senderDisplayName}`
                              : 'Unpin this message'
                          }
                          className="rounded-sm text-xs font-medium text-gray-700 hover:underline"
                        >
                          Unpin
                        </button>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        </div>
      )}
    </>
  )
}

import { useState } from 'react'
import { Plural, Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import Dialog from '../a11y/Dialog'
import { jumpToMessage } from '../utils/jumpToMessage'
import { usePaletteAction } from '../palette/paletteContext'

/**
 * What a channel has pinned.
 *
 * `m.room.pinned_events` is one state event holding the whole list, so this
 * is the room's own answer rather than anything kept per person: everybody in
 * the channel sees the same pins, and whoever may change room state may
 * change them.
 *
 * It sits in the channel header beside the member count, because that is where
 * the facts about a channel belong, and it is absent entirely when the channel
 * has no pins.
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
  const { t } = useLingui()

  usePaletteAction(pinnedEventIds.length > 0 ? {
    id: 'pinned',
    label: t`Pinned messages`,
    scope: 'conversation',
    run: () => setOpen(true),
  } : null)

  // Nothing pinned, nothing to say. Unmounting also closes the panel, which
  // is what should happen when the last pin goes.
  if (pinnedEventIds.length === 0) return null

  const count = pinnedEventIds.length

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((shown) => !shown)}
        aria-expanded={open}
        className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-50 hover:text-amber-900"
      >
        <span aria-hidden="true">📌</span>
        <Plural value={count} one="# pinned message" other="# pinned messages" />
      </button>

      {open && (
        <Dialog
          labelledBy="pinned-messages-title"
          onClose={() => setOpen(false)}
          panelClassName="flex max-h-[32rem] w-96 flex-col rounded-xl bg-white shadow-2xl ring-1 ring-gray-300"
        >
          <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
            <h2 id="pinned-messages-title" className="text-sm font-semibold text-gray-900">
              <Trans>Pinned messages</Trans>
            </h2>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t`Close pinned messages`}
              className="rounded-sm px-2 text-lg leading-none text-gray-600 hover:text-gray-900"
            >
              <span aria-hidden="true">✕</span>
            </button>
          </div>

          <ul className="overflow-y-auto py-1">
            {pinnedEventIds.map((eventId) => {
              const message = messages.find((m) => m.eventId === eventId)
              const sender = message?.senderDisplayName
              return (
                <li key={eventId} className="border-b border-gray-100 px-4 py-2 last:border-b-0">
                  {message ? (
                    <>
                      <p className="text-xs font-semibold text-gray-900">
                        {message.senderDisplayName}
                      </p>
                      <p className="mt-0.5 line-clamp-3 text-sm text-gray-800">
                        {message.body || message.fileName || t`An attachment`}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm italic text-gray-600">
                      <Trans>This message is not in the part of the conversation that is loaded.</Trans>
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
                        aria-label={t`Go to the pinned message from ${sender}`}
                        className="rounded-sm text-xs font-medium text-purple-700 hover:underline"
                      >
                        <Trans>Go to message</Trans>
                      </button>
                    )}
                    {canPinMessages && (
                      <button
                        type="button"
                        onClick={() => togglePinned(eventId).catch(console.error)}
                        aria-label={
                          message
                            ? t`Unpin the message from ${sender}`
                            : t`Unpin this message`
                        }
                        className="rounded-sm text-xs font-medium text-gray-700 hover:underline"
                      >
                        <Trans>Unpin</Trans>
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </Dialog>
      )}
    </>
  )
}

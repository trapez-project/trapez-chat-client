import { useEffect, useRef, useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { plural } from '@lingui/core/macro'
import { usePaletteAction } from '../palette/paletteContext'
import { jumpToMessage } from '../utils/jumpToMessage'
import { useCurrentRoom } from '../hooks/useCurrentRoom'
import { useMatrix } from '../hooks/useMatrix'
import LiveAnnouncement from '../a11y/LiveAnnouncement'
import { useArrivalAnnouncer } from '../a11y/useArrivalAnnouncer'
import { useSlashCommands } from '../hooks/useSlashCommands'
import MessageBubble from './MessageBubble'
import MessageInput from './MessageInput'
import PollModal from './modals/PollModal'

export default function ThreadSidebar() {
  const {
    threadEventId,
    threadMessages,
    messages,
    currentRoomId,
    currentUserId,
    rooms,
    sendMessage,
    sendFile,
    startPoll,
    closeThread,
  } = useMatrix()
  const { t } = useLingui()
  const arrivals = useArrivalAnnouncer(threadEventId, threadMessages, currentUserId)
  const burst = arrivals.burst
  // Named, so that a translator sees `{newCount}` rather than `{0}`.
  const newCount = burst?.count ?? 0
  usePaletteAction(burst ? {
    id: 'thread-arrivals',
    label: plural(newCount, {
      one: 'Go to the new reply in the thread',
      other: 'Go to the first of the # new replies in the thread',
    }),
    keywords: t`unread latest arrived`,
    scope: 'conversation',
    prominent: true,
    run: () => { jumpToMessage(burst.firstEventId, 'smooth', { focus: true }) },
  } : null)

  const bottomRef = useRef<HTMLDivElement>(null)
  const [alsoInChannel, setAlsoInChannel] = useState(true)
  // The question typed after /poll, or null while the dialog is shut.
  const [pollQuestion, setPollQuestion] = useState<string | null>(null)
  // `/me`, `/shrug` and `/poll` go into the thread; the rest act on the channel.
  const runCommand = useSlashCommands({
    threadRootId: threadEventId ?? undefined,
    alsoInChannel,
    openPoll: setPollQuestion,
  })

  const onlyMe = useCurrentRoom()?.isSelf === true
  const room = rooms.find((r) => r.roomId === currentRoomId)
  const roomName = room?.name
  const parentMessage = messages.find((m) => m.eventId === threadEventId)

  useEffect(() => {
    // Someone who has asked their system not to animate things should not be
    // made to watch the panel glide — WCAG 2.3.3. The jump is instant for
    // them and smooth for everybody else.
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    bottomRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' })
  }, [threadMessages])

  return (
    <aside aria-label={t`Thread`}
           className="absolute inset-0 z-10 flex flex-col border-l border-gray-200 bg-gray-50 sm:relative sm:inset-auto sm:w-80 sm:shrink-0">
      {/* Header */}
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-gray-200 px-4">
        <div className="flex items-center gap-2">
          <svg aria-hidden="true" className="h-4 w-4 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M7 8h10M7 12h6m-6 4h10M5 20l-2 2V6a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H7l-2 2z" />
          </svg>
          <h2 className="font-semibold text-gray-900 text-sm"><Trans>Thread</Trans></h2>
          {roomName !== undefined && (
            <span className="text-xs text-gray-500">
              <Trans comment="Beside the heading of a thread: the channel it belongs to">in #{roomName}</Trans>
            </span>
          )}
        </div>
        <button
          onClick={closeThread}
          className="flex h-6 w-6 items-center justify-center rounded-sm text-gray-500 hover:bg-gray-200 hover:text-gray-700"
          aria-label={t`Close thread`}
        >
          <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Parent message */}
      {parentMessage && (
        <div className="border-b border-gray-200 bg-white py-1">
          <MessageBubble message={parentMessage} isThread />
        </div>
      )}

      {/* Thread replies */}
      {/*
        The same treatment the channel timeline gets: `log` says entries are
        added at the end and the older ones stay put, but the list itself stays
        quiet. A reply arriving in the open thread is announced as one
        sentence, and a burst of them as one summary, instead of each reply
        being read out in full.
      */}
      <LiveAnnouncement text={arrivals.text} />
      <div className="flex-1 overflow-y-auto chat-scroll py-2"
           role="log" aria-live="off" aria-label={t`Thread replies`}>
        {threadMessages.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center text-gray-500">
            <p className="text-sm"><Trans>No replies yet</Trans></p>
            <p className="mt-1 text-xs"><Trans>Start the discussion below</Trans></p>
          </div>
        ) : (
          <>
            <div className="mb-1 px-4">
              <span className="text-xs font-medium text-gray-500">
                {threadMessages.length} {threadMessages.length === 1 ? 'reply' : 'replies'}
              </span>
            </div>
            {threadMessages.map((msg) => (
              <MessageBubble key={msg.eventId} message={msg} isThread />
            ))}
            <div ref={bottomRef} />
          </>
        )}
      </div>

      {/* Reply input + "also post to channel" toggle */}
      <div className="shrink-0 border-t border-gray-200">
        <MessageInput
          placeholder={t`Reply in thread…`}
          onSend={(body, preview) => preview
            ? sendMessage(body, threadEventId ?? undefined, alsoInChannel, preview)
            : sendMessage(body, threadEventId ?? undefined, alsoInChannel)}
          previews
          onFile={(file) => sendFile(file, threadEventId ?? undefined, alsoInChannel)}
          onCommand={runCommand}
          onPoll={onlyMe ? undefined : () => setPollQuestion('')}
          onlyMe={onlyMe}
        />
        <label className="flex min-h-6 cursor-pointer items-center gap-2 px-3 pb-2.5 pt-0">
          <input
            type="checkbox"
            checked={alsoInChannel}
            onChange={(e) => setAlsoInChannel(e.target.checked)}
            className="h-4 w-4 accent-purple-600"
          />
          <span className="text-xs text-gray-600 select-none">
            {roomName !== undefined ? t`Also post to #${roomName}` : t`Also post to the channel`}
          </span>
        </label>
      </div>
      {pollQuestion !== null && threadEventId && (
        <PollModal
          onClose={() => setPollQuestion(null)}
          onStart={(question, answers, disclosed) => startPoll(question, answers, disclosed, threadEventId, alsoInChannel)}
          initialQuestion={pollQuestion}
        />
      )}
    </aside>
  )
}

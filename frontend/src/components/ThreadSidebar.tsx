import { useEffect, useRef, useState } from 'react'
import { useMatrix } from '../hooks/useMatrix'
import MessageBubble from './MessageBubble'
import MessageInput from './MessageInput'

export default function ThreadSidebar() {
  const { threadEventId, threadMessages, messages, currentRoomId, rooms, sendMessage, sendFile, closeThread } =
    useMatrix()

  const bottomRef = useRef<HTMLDivElement>(null)
  const [alsoInChannel, setAlsoInChannel] = useState(true)

  const room = rooms.find((r) => r.roomId === currentRoomId)
  const parentMessage = messages.find((m) => m.eventId === threadEventId)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [threadMessages])

  return (
    <aside className="absolute inset-0 z-10 flex flex-col border-l border-gray-200 bg-gray-50 sm:relative sm:inset-auto sm:w-80 sm:flex-shrink-0">
      {/* Header */}
      <div className="flex h-12 flex-shrink-0 items-center justify-between border-b border-gray-200 px-4">
        <div className="flex items-center gap-2">
          <svg className="h-4 w-4 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M7 8h10M7 12h6m-6 4h10M5 20l-2 2V6a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H7l-2 2z" />
          </svg>
          <span className="font-semibold text-gray-900 text-sm">Thread</span>
          {room && <span className="text-xs text-gray-400">in #{room.name}</span>}
        </div>
        <button
          onClick={closeThread}
          className="rounded p-1 text-gray-400 hover:bg-gray-200 hover:text-gray-700"
          aria-label="Close thread"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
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
      <div className="flex-1 overflow-y-auto chat-scroll py-2">
        {threadMessages.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center text-gray-400">
            <p className="text-sm">No replies yet</p>
            <p className="mt-1 text-xs">Start the discussion below</p>
          </div>
        ) : (
          <>
            <div className="mb-1 px-4">
              <span className="text-xs font-medium text-gray-400">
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
      <div className="flex-shrink-0 border-t border-gray-200">
        <MessageInput
          placeholder="Reply in thread…"
          onSend={(body) => sendMessage(body, threadEventId ?? undefined, alsoInChannel)}
          onFile={(file) => sendFile(file, threadEventId ?? undefined, alsoInChannel)}
        />
        <label className="flex cursor-pointer items-center gap-2 px-3 pb-2.5 pt-0">
          <input
            type="checkbox"
            checked={alsoInChannel}
            onChange={(e) => setAlsoInChannel(e.target.checked)}
            className="h-3.5 w-3.5 accent-purple-600"
          />
          <span className="text-xs text-gray-500 select-none">
            Also post to{room ? ` #${room.name}` : ' channel'}
          </span>
        </label>
      </div>
    </aside>
  )
}

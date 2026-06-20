import { useEffect, useRef, useState } from 'react'
import { useMatrix } from '../hooks/useMatrix'
import MessageBubble from './MessageBubble'
import MessageInput from './MessageInput'
import type { PresenceStatus, RoomMember } from '../types/matrix'

function EmptyState({ roomSelected }: { roomSelected: boolean }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center text-gray-400">
      {roomSelected ? (
        <>
          <span className="mb-2 text-4xl">💬</span>
          <p className="text-sm font-medium">No messages yet</p>
          <p className="mt-1 text-xs">Be the first to say something!</p>
        </>
      ) : (
        <>
          <span className="mb-2 text-4xl">☁️</span>
          <p className="text-sm font-medium text-gray-500">Select a channel to start chatting</p>
        </>
      )}
    </div>
  )
}

function DateDivider({ date }: { date: string }) {
  return (
    <div className="my-2 flex items-center gap-3 px-4">
      <div className="flex-1 border-t border-gray-200" />
      <span className="text-xs font-medium text-gray-400">{date}</span>
      <div className="flex-1 border-t border-gray-200" />
    </div>
  )
}

function formatDate(ts: number) {
  const d = new Date(ts)
  const today = new Date()
  if (d.toDateString() === today.toDateString()) return 'Today'
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
}

function presenceDotClass(status: PresenceStatus | undefined): string {
  if (status === 'online') return 'bg-green-500'
  if (status === 'unavailable') return 'bg-red-400'
  return 'bg-gray-500'
}

function presenceTitle(status: PresenceStatus | undefined): string {
  if (status === 'online') return 'Online'
  if (status === 'unavailable') return 'Away'
  return 'Offline'
}

function sortMembers(
  members: RoomMember[],
  presence: Record<string, PresenceStatus>,
): RoomMember[] {
  return [...members].sort((a, b) => {
    const aO = presence[a.userId] === 'online' ? 0 : presence[a.userId] === 'unavailable' ? 1 : 2
    const bO = presence[b.userId] === 'online' ? 0 : presence[b.userId] === 'unavailable' ? 1 : 2
    if (aO !== bO) return aO - bO
    return a.displayName.localeCompare(b.displayName)
  })
}

function MemberRow({
  member,
  status,
  isYou,
}: {
  member: RoomMember
  status: PresenceStatus | undefined
  isYou: boolean
}) {
  const effectiveStatus: PresenceStatus = isYou ? 'online' : (status ?? 'offline')
  return (
    <div className="flex items-center gap-2.5 px-3 py-1.5">
      <span
        className={`h-2 w-2 flex-shrink-0 rounded-full ${presenceDotClass(effectiveStatus)}`}
        title={isYou ? 'Online (you)' : presenceTitle(status)}
      />
      <span className="truncate text-sm text-gray-200">{member.displayName}</span>
      {isYou && <span className="ml-auto flex-shrink-0 text-xs text-gray-600">you</span>}
    </div>
  )
}

function MemberModal({
  members,
  presence,
  currentUserId,
  onClose,
}: {
  members: RoomMember[]
  presence: Record<string, PresenceStatus>
  currentUserId: string | null
  onClose: () => void
}) {
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onClose])

  const sorted = sortMembers(members, presence)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
      onMouseDown={onClose}
    >
      <div
        className="flex w-80 flex-col rounded-xl bg-gray-800 shadow-2xl ring-1 ring-gray-700"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-700 px-4 py-3">
          <h2 className="text-sm font-semibold text-white">Members — {members.length}</h2>
          <button
            onClick={onClose}
            className="text-lg leading-none text-gray-500 transition-colors hover:text-gray-300"
          >
            ✕
          </button>
        </div>
        <ul className="max-h-96 overflow-y-auto py-1">
          {sorted.map((m) => (
            <li key={m.userId}>
              <MemberRow
                member={m}
                status={presence[m.userId]}
                isYou={m.userId === currentUserId}
              />
            </li>
          ))}
        </ul>
        <div className="flex justify-end border-t border-gray-700 px-4 py-3">
          <button
            onClick={onClose}
            className="rounded-md px-4 py-2 text-sm text-gray-400 transition-colors hover:bg-gray-700 hover:text-gray-200"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

export default function ChatArea() {
  const {
    messages,
    currentRoomId,
    rooms,
    sendMessage,
    sendFile,
    presence,
    getRoomMembers,
    currentUserId,
  } = useMatrix()

  const bottomRef = useRef<HTMLDivElement>(null)
  const memberPanelRef = useRef<HTMLDivElement>(null)
  const [showMembers, setShowMembers] = useState(false)

  const room = rooms.find((r) => r.roomId === currentRoomId)
  const members = room && currentRoomId ? getRoomMembers(currentRoomId) : []
  const isShortList = members.length <= 8

  // Close popover when clicking outside the button+panel wrapper
  useEffect(() => {
    if (!showMembers || !isShortList) return
    function handleMousedown(e: MouseEvent) {
      if (!memberPanelRef.current?.contains(e.target as Node)) setShowMembers(false)
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setShowMembers(false)
    }
    document.addEventListener('mousedown', handleMousedown)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleMousedown)
      document.removeEventListener('keydown', handleKey)
    }
  }, [showMembers, isShortList])

  // Close member list when switching rooms
  useEffect(() => {
    setShowMembers(false)
  }, [currentRoomId])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const renderedMessages: JSX.Element[] = []
  let lastDateStr = ''
  for (const msg of messages) {
    const dateStr = formatDate(msg.timestamp)
    if (dateStr !== lastDateStr) {
      lastDateStr = dateStr
      renderedMessages.push(<DateDivider key={`date-${msg.timestamp}`} date={dateStr} />)
    }
    renderedMessages.push(<MessageBubble key={msg.eventId} message={msg} />)
  }

  const sortedMembers = sortMembers(members, presence)

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      {/* Header */}
      <div className="flex h-12 flex-shrink-0 items-center gap-2 border-b border-gray-200 px-4">
        {room ? (
          <>
            <span className="font-medium text-gray-400">#</span>
            <span className="font-semibold text-gray-900">{room.name}</span>
            {room.topic && (
              <>
                <span className="text-gray-300">|</span>
                <span className="truncate text-sm text-gray-500">{room.topic}</span>
              </>
            )}

            {/* Member count button + popover (wrapped together so click-outside works) */}
            <div ref={memberPanelRef} className="relative ml-auto">
              <button
                onClick={() => setShowMembers((v) => !v)}
                title="Show members"
                className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs transition-colors ${
                  showMembers
                    ? 'bg-gray-100 text-gray-700'
                    : 'text-gray-400 hover:bg-gray-100 hover:text-gray-600'
                }`}
              >
                <span>👥</span>
                <span>{room.memberCount}</span>
              </button>

              {/* Popover for short lists (≤ 8 members) */}
              {showMembers && isShortList && (
                <div className="absolute right-0 top-full z-30 mt-1 w-52 rounded-xl bg-gray-800 shadow-2xl ring-1 ring-gray-700">
                  <p className="border-b border-gray-700 px-3 pb-1.5 pt-2 text-xs font-semibold uppercase tracking-wider text-gray-500">
                    Members — {members.length}
                  </p>
                  <div className="py-1">
                    {sortedMembers.map((m) => (
                      <MemberRow
                        key={m.userId}
                        member={m}
                        status={presence[m.userId]}
                        isYou={m.userId === currentUserId}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <span className="text-sm text-gray-400">SovChat</span>
        )}
      </div>

      {/* Messages */}
      <div className="chat-scroll flex-1 overflow-y-auto py-2">
        {messages.length === 0 ? (
          <EmptyState roomSelected={!!currentRoomId} />
        ) : (
          <>
            {renderedMessages}
            <div ref={bottomRef} />
          </>
        )}
      </div>

      {/* Input */}
      {currentRoomId && (
        <div className="flex-shrink-0 border-t border-gray-200">
          <MessageInput
            placeholder={room ? `Message #${room.name}` : 'Send a message…'}
            onSend={(body) => sendMessage(body)}
            onFile={(file) => sendFile(file)}
          />
        </div>
      )}

      {/* Modal for longer lists (> 8 members) */}
      {showMembers && !isShortList && (
        <MemberModal
          members={members}
          presence={presence}
          currentUserId={currentUserId}
          onClose={() => setShowMembers(false)}
        />
      )}
    </div>
  )
}

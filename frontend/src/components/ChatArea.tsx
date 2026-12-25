import {
  type ReactElement,
  FormEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { useMatrix } from '../hooks/useMatrix'
import MessageBubble from './MessageBubble'
import MessageInput from './MessageInput'
import PinnedMessages from './PinnedMessages'
import CallButton from './call/CallButton'
import PrivacySettings from './PrivacySettings'
import RecoverySettings from './RecoverySettings'
import DeviceVerification from './DeviceVerification'
import RoomModeBadge from './RoomModeBadge'
import { useCurrentRoom } from '../hooks/useCurrentRoom'
import UnreadDivider from './UnreadDivider'
import { firstUnreadIndex, unreadCount } from '../matrix/timeline'
import { anchoredScrollTop, isAtBottom, isNearTop } from '../utils/scroll'
import type { PresenceStatus, RoomMember } from '../types/matrix'

/** How far from the bottom still counts as being at it — about a line. */
const BOTTOM_SLACK = 80

/**
 * How far from the top the next page is fetched.
 *
 * Early enough that the request is usually finished before the reader gets
 * there, which is the difference between history that is simply present and
 * history you wait for.
 */
const LOAD_OLDER_AT = 200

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

/**
 * The top of the conversation: more history, or the news that there is none.
 *
 * Scrolling fetches the next page on its own, so these buttons are not the
 * only way. They are the way that works without a mouse wheel and the way a
 * browser test can press, and "Go to the beginning" is a thing scrolling
 * cannot offer at all — a year of a channel is a lot of wheel.
 */
function HistoryControls({
  canLoadOlder,
  loading,
  onLoadOlder,
  onLoadToStart,
}: {
  canLoadOlder: boolean
  loading: boolean
  onLoadOlder: () => void
  onLoadToStart: () => void
}) {
  if (!canLoadOlder) {
    return (
      <p className="py-2 text-center text-xs text-gray-600">
        This is the beginning of the conversation.
      </p>
    )
  }

  /*
    The buttons stay put while a page is on its way, disabled rather than
    replaced by the status line. Scrolling fetches on its own, so a fetch can
    begin at the moment somebody is reaching for "Go to the beginning" — and
    a control that disappears from under the pointer is how a click lands on
    whatever slid into its place. It is also what made the browser test for
    this flake.
  */
  return (
    <div className="flex items-center justify-center gap-3 py-2">
      <button
        type="button"
        onClick={onLoadOlder}
        disabled={loading}
        className="rounded-md px-2 py-1 text-xs font-medium text-purple-700 transition-colors hover:bg-purple-50 disabled:opacity-50"
      >
        Load earlier messages
      </button>
      <button
        type="button"
        onClick={onLoadToStart}
        disabled={loading}
        className="rounded-md px-2 py-1 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 disabled:opacity-50"
      >
        Go to the beginning
      </button>
      <span role="status" className="text-xs text-gray-600">
        {loading ? 'Loading earlier messages…' : ''}
      </span>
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
        className={`h-2 w-2 shrink-0 rounded-full ${presenceDotClass(effectiveStatus)}`}
        title={isYou ? 'Online (you)' : presenceTitle(status)}
      />
      <span className="truncate text-sm text-gray-200">{member.displayName}</span>
      {isYou && <span className="ml-auto shrink-0 text-xs text-gray-600">you</span>}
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

function InviteModal({ onClose, onInvite }: {
  onClose: () => void
  onInvite: (userInput: string) => Promise<void>
}) {
  const [value, setValue] = useState('')
  const [status, setStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle')
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const input = value.trim()
    if (!input || status === 'loading') return
    setStatus('loading')
    setErrorMsg('')
    try {
      await onInvite(input)
      setStatus('ok')
      setValue('')
    } catch (err: unknown) {
      setErrorMsg((err as { message?: string })?.message ?? 'Failed to invite user')
      setStatus('error')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div className="w-80 rounded-xl bg-gray-800 p-5 shadow-2xl ring-1 ring-gray-700" onClick={(e) => e.stopPropagation()}>
        <h3 className="mb-1 text-sm font-semibold text-white">Invite someone to this channel</h3>
        <p className="mb-3 text-xs text-gray-400">
          Same-server users join automatically. Users from other Matrix servers will be asked to accept.
        </p>
        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            autoFocus
            value={value}
            onChange={(e) => { setValue(e.target.value); setStatus('idle') }}
            placeholder="username or @user:server"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            disabled={status === 'loading'}
            className="w-full rounded-md bg-gray-700 px-3 py-2 text-sm text-white placeholder-gray-500 outline-hidden ring-1 ring-gray-600 focus:ring-purple-500 disabled:opacity-50"
          />
          {status === 'ok' && <p className="text-xs text-green-400">Invitation sent!</p>}
          {status === 'error' && <p className="text-xs text-red-400">{errorMsg}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-md px-3 py-1.5 text-sm text-gray-400 hover:bg-gray-700 hover:text-gray-200 transition-colors">
              Close
            </button>
            <button
              type="submit"
              disabled={!value.trim() || status === 'loading'}
              className="rounded-md bg-purple-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-purple-500 disabled:opacity-40 transition-colors"
            >
              {status === 'loading' ? 'Sending…' : 'Send invite'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default function ChatArea({ onMobileBack }: { onMobileBack?: () => void }) {
  const {
    messages,
    currentRoomId,
    sendMessage,
    sendFile,
    presence,
    getRoomMembers,
    currentUserId,
    inviteToRoom,
    canLoadOlder,
    loadingOlder,
    loadOlder,
    loadToStart,
    visitMarker,
    markRoomRead,
    setTyping,
    typingUserIds,
  } = useMatrix()

  const scrollRef = useRef<HTMLDivElement>(null)
  const dividerRef = useRef<HTMLDivElement>(null)
  const memberPanelRef = useRef<HTMLDivElement>(null)
  const [showMembers, setShowMembers] = useState(false)
  const [showInvite, setShowInvite] = useState(false)

  /**
   * Whether the newest message is on screen.
   *
   * A ref rather than state: it changes on every scroll event, and a render
   * per wheel click is a render nobody asked for. Nothing is drawn from it —
   * it only decides what the next layout effect does.
   */
  const stickToBottom = useRef(true)

  /**
   * Where the view was before a page of history was asked for.
   *
   * Prepending older messages makes the list taller, and a browser keeps
   * `scrollTop` — so without this the reader is thrown forward by exactly the
   * height of the history they just asked for, into text they have already
   * read. Measured before the request, applied in the layout effect below,
   * before the browser paints.
   */
  const anchor = useRef<{ scrollTop: number; scrollHeight: number } | null>(null)

  // Both lists, because the context keeps direct messages out of `rooms`.
  // Searching only `rooms` left every open conversation with a person without
  // a header — no name, no member count, no invite button — and with a message
  // box that said "Send a message…" instead of naming them.
  const room = useCurrentRoom()
  const members = room && currentRoomId ? getRoomMembers(currentRoomId) : []

  /**
   * Who else is typing, under the name the room knows them by.
   *
   * Built here rather than in the message box because the member list is
   * already here: the box is handed finished names and needs no Matrix
   * client of its own.
   */
  const displayNames = new Map(members.map((m) => [m.userId, m.displayName]))
  const typingNames = typingUserIds.map((userId) => displayNames.get(userId) ?? userId)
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

  // A different room starts at its newest message, whatever the reader was
  // doing in the last one.
  useEffect(() => {
    stickToBottom.current = true
    anchor.current = null
  }, [currentRoomId])

  /**
   * Keep the reader where they were.
   *
   * Two cases, and they are opposites. After a page of history, hold the
   * content still: the view moves down by however much the list grew. At the
   * bottom of a live conversation, follow the newest message. In between —
   * somebody reading back through yesterday — do nothing at all, which is the
   * case the old code got wrong: it scrolled to the bottom on every change of
   * the message list, so every message anybody sent tore the page away.
   *
   * A layout effect rather than an effect, because this has to happen before
   * the browser paints. Afterwards is a visible jump.
   */
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return

    const held = anchor.current
    if (held) {
      anchor.current = null
      el.scrollTop = anchoredScrollTop(held, el.scrollHeight)
      return
    }

    if (stickToBottom.current) el.scrollTop = el.scrollHeight
  }, [messages])

  const fetchOlder = useCallback(
    async (toTheStart: boolean) => {
      const el = scrollRef.current
      if (!el || loadingOlder) return
      anchor.current = { scrollTop: el.scrollTop, scrollHeight: el.scrollHeight }
      const fetched = toTheStart ? await loadToStart() : await loadOlder()
      // Nothing arrived — drop the measurement rather than letting it apply
      // to some later, unrelated change of the list.
      if (!fetched) anchor.current = null
    },
    [loadingOlder, loadOlder, loadToStart],
  )

  const handleScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    stickToBottom.current = isAtBottom(el, BOTTOM_SLACK)
    if (canLoadOlder && !loadingOlder && isNearTop(el, LOAD_OLDER_AT)) void fetchOlder(false)
  }, [canLoadOlder, loadingOlder, fetchOlder])

  const unreadIndex = firstUnreadIndex(messages, visitMarker, currentUserId)
  const unread = unreadCount(messages, visitMarker, currentUserId)

  // Reading the newest message is reading the room. Anything above the fold
  // is not read yet, so scrolling back through history does not mark it.
  useEffect(() => {
    if (!currentRoomId || messages.length === 0) return
    if (!stickToBottom.current) return
    markRoomRead(currentRoomId, messages)
  }, [currentRoomId, messages, markRoomRead])

  const renderedMessages: ReactElement[] = []
  let lastDateStr = ''
  messages.forEach((msg, index) => {
    const dateStr = formatDate(msg.timestamp)
    if (dateStr !== lastDateStr) {
      lastDateStr = dateStr
      renderedMessages.push(<DateDivider key={`date-${msg.timestamp}`} date={dateStr} />)
    }
    if (index === unreadIndex) {
      renderedMessages.push(
        <div key="unread-divider" ref={dividerRef}>
          <UnreadDivider count={unread} />
        </div>,
      )
    }
    renderedMessages.push(<MessageBubble key={msg.eventId} message={msg} />)
  })

  const sortedMembers = sortMembers(members, presence)

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      {/* Header */}
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-gray-200 px-3 sm:px-4">
        {/* Back button — mobile only */}
        {onMobileBack && (
          <button
            onClick={onMobileBack}
            className="sm:hidden shrink-0 rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors"
            aria-label="Back to channels"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </button>
        )}
        {room ? (
          <>
            {room.isPrivate ? (
              <svg className="h-4 w-4 shrink-0 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
            ) : (
              <span className="font-medium text-gray-400">#</span>
            )}
            <span className="font-semibold text-gray-900">{room.name}</span>
            {/* Beside the name, before anything else about the room: whether
                the server can read it outranks what it is called.

                Keyed by the room, so that switching rooms gives a new badge
                with its panel shut. Without the key the panel stayed open
                across the switch and quietly started describing a different
                room — the open one's answer under the other one's heading. */}
            <RoomModeBadge key={room.roomId} room={room} />
            {room.topic && (
              <>
                <span className="text-gray-300">|</span>
                <span className="truncate text-sm text-gray-500">{room.topic}</span>
              </>
            )}

            {/* What this channel has pinned, next to the other facts about it.
                It renders nothing at all when there are no pins. */}
            <div className="ml-auto">
              <PinnedMessages />
            </div>

            {/* Starting, joining or leaving the call in this channel. */}
            {currentRoomId && <CallButton roomId={currentRoomId} />}

            {/* Invite user button */}
            <button
              onClick={() => setShowInvite(true)}
              title="Invite user to channel"
              className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
              </svg>
            </button>

            {/* Member count button + popover (wrapped together so click-outside works) */}
            <div ref={memberPanelRef} className="relative">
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
          <span className="text-sm text-gray-400">Trapez</span>
        )}

        {/* What this client tells the server about you. It sits here rather
            than in the profile dialog because it is about the session you
            are in, and because it has to be reachable from the first screen
            somebody sees — a setting nobody can find is not a choice. */}
        <div className="ml-auto flex items-center gap-1">
          <RecoverySettings />
          <DeviceVerification />
          <PrivacySettings />
        </div>
      </div>

      {/* Unread, and a way straight to it */}
      {unreadIndex >= 0 && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-red-200 bg-red-50 px-4 py-1.5">
          <span className="text-xs font-medium text-red-800">
            {unread === 1 ? '1 new message' : `${unread} new messages`}
          </span>
          <button
            type="button"
            onClick={() => {
              stickToBottom.current = false
              dividerRef.current?.scrollIntoView({ block: 'center' })
            }}
            className="rounded-md px-2 py-1 text-xs font-medium text-red-800 underline transition-colors hover:bg-red-100"
          >
            Jump to the first unread message
          </button>
        </div>
      )}

      {/* Messages */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="chat-scroll flex-1 overflow-y-auto py-2"
        // WCAG 4.1.3: a screen reader has to learn that a message arrived
        // without the user going to look. `log` is the right role for a
        // running conversation — it tells assistive technology that entries
        // are added at the end and that older ones stay put. `polite` waits
        // for a pause rather than cutting the user off mid-sentence.
        //
        // This is the starting point, not the finished job: a burst of
        // messages will still be read one by one, and M4 has to summarise
        // instead. Better that than silence.
        role="log"
        aria-live="polite"
        aria-label="Messages"
      >
        {messages.length === 0 ? (
          <EmptyState roomSelected={!!currentRoomId} />
        ) : (
          <>
            <HistoryControls
              canLoadOlder={canLoadOlder}
              loading={loadingOlder}
              onLoadOlder={() => void fetchOlder(false)}
              onLoadToStart={() => void fetchOlder(true)}
            />
            {renderedMessages}
          </>
        )}
      </div>

      {/* Input */}
      {currentRoomId && (
        <div className="shrink-0 border-t border-gray-200">
          <MessageInput
            placeholder={room ? `Message #${room.name}` : 'Send a message…'}
            onSend={(body) => sendMessage(body)}
            onFile={(file) => sendFile(file)}
            members={members}
            myUserId={currentUserId}
            onTyping={setTyping}
            typingNames={typingNames}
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

      {showInvite && currentRoomId && (
        <InviteModal
          onClose={() => setShowInvite(false)}
          onInvite={(input) => inviteToRoom(currentRoomId, input)}
        />
      )}
    </div>
  )
}

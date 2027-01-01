import { i18n } from '@lingui/core'
import { plural, t as tNow } from '@lingui/core/macro'
import { Plural, Trans, useLingui } from '@lingui/react/macro'
import Dialog from '../a11y/Dialog'
import {
  type ReactElement,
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
import ChannelFiles from './ChannelFiles'
import CallButton from './call/CallButton'
import NoteIcon from './NoteIcon'
import ChannelBell from './ChannelBell'
import PrivacySettings from './PrivacySettings'
import RecoverySettings from './RecoverySettings'
import { CloseButton } from './ui/PanelHeader'
import Welcome from './Welcome'
import DeviceVerification from './DeviceVerification'
import RoomModeBadge from './RoomModeBadge'
import { useCurrentRoom } from '../hooks/useCurrentRoom'
import { useSlashCommands } from '../hooks/useSlashCommands'
import { usePaletteAction } from '../palette/paletteContext'
import UnreadDivider from './UnreadDivider'
import InviteModal from './modals/InviteModal'
import PollModal from './modals/PollModal'
import LiveAnnouncement from '../a11y/LiveAnnouncement'
import { useArrivalAnnouncer } from '../a11y/useArrivalAnnouncer'
import { useArrivals } from '../a11y/useArrivals'
import { useReadAloud } from '../a11y/readAloud'
import { spokenMessage } from '../a11y/speech'
import ReadAloudSettings from './ReadAloudSettings'
import DisplaySettings from './DisplaySettings'
import ExportHistory from './ExportHistory'
import { CALL_ENTRY, firstUnreadIndex, unreadCount } from '../matrix/timeline'
import CallEntry from './CallEntry'
import { useHeaderBottom } from './ui/headerPanel'
import { anchoredScrollTop, isAtBottom, isNearTop } from '../utils/scroll'
import { handleOf } from '../utils/names'
import { jumpToMessage } from '../utils/jumpToMessage'
import ScheduledMessages from './ScheduledMessages'
import { describeRoomMode } from '../matrix/roomMode'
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

function EmptyState({ onlyMe }: { onlyMe: boolean }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center text-gray-500">
      <span className="mb-2 text-4xl">{onlyMe ? '📝' : '💬'}</span>
      <p className="text-sm font-medium">{onlyMe ? <Trans>No notes yet</Trans> : <Trans>No messages yet</Trans>}</p>
      <p className="mt-1 text-xs">
        {onlyMe ? <Trans>Only you can see what you write here.</Trans> : <Trans>Be the first to say something!</Trans>}
      </p>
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
  goingToStart,
  onLoadOlder,
  onLoadToStart,
}: {
  canLoadOlder: boolean
  loading: boolean
  goingToStart: boolean
  onLoadOlder: () => void
  onLoadToStart: () => void
}) {
  if (!canLoadOlder) {
    return (
      <p className="py-2 text-center text-xs text-gray-600">
        <Trans>This is the beginning of the conversation.</Trans>
      </p>
    )
  }

  /*
    The buttons stay put while a page is on its way, disabled rather than
    replaced by the status line. Scrolling fetches on its own, so a fetch can
    begin at the moment somebody is reaching for "Go to the beginning" — and
    a control that disappears from under the pointer is how a click lands on
    whatever slid into its place.

    "Go to the beginning" is not even disabled by that page. Reaching for it
    is what scrolls to the top and sends for the page, so the press fell into
    those few milliseconds and was lost, now and then, without a word. It is
    taken, and waits for the page; only a second press has nothing to add.

    The status line has a row of its own, with its height kept when it is
    empty. In the same centred row as the buttons, its text appearing pushed
    both buttons sideways at exactly the moment somebody reached for one,
    and the German sentence is longer than the English.
  */
  return (
    <div className="flex flex-col items-center gap-1 py-2">
      <div className="flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={onLoadOlder}
          disabled={loading}
          className="rounded-md px-2 py-1 text-xs font-medium text-purple-700 transition-colors hover:bg-purple-50 disabled:opacity-50"
        >
          <Trans>Load earlier messages</Trans>
        </button>
        <button
          type="button"
          onClick={onLoadToStart}
          disabled={goingToStart}
          className="rounded-md px-2 py-1 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 disabled:opacity-50"
        >
          <Trans>Go to the beginning</Trans>
        </button>
      </div>
      <span role="status" className="min-h-4 text-xs text-gray-600">
        {loading || goingToStart ? <Trans>Loading earlier messages…</Trans> : ''}
      </span>
    </div>
  )
}

function DateDivider({ date }: { date: string }) {
  return (
    <div className="my-2 flex items-center gap-3 px-4">
      <div className="flex-1 border-t border-gray-200" />
      <span className="text-xs font-medium text-gray-500">{date}</span>
      <div className="flex-1 border-t border-gray-200" />
    </div>
  )
}

function formatDate(ts: number) {
  const d = new Date(ts)
  const today = new Date()
  if (d.toDateString() === today.toDateString()) return tNow`Today`
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (d.toDateString() === yesterday.toDateString()) return tNow`Yesterday`
  // In the language Trapez speaks, not the browser's: a German screen with an
  // English weekday over every day's messages is half translated.
  return i18n.date(d, { weekday: 'long', month: 'long', day: 'numeric' })
}

function presenceDotClass(status: PresenceStatus | undefined): string {
  if (status === 'online') return 'bg-green-500'
  if (status === 'unavailable') return 'bg-red-400'
  return 'bg-gray-500'
}

function presenceTitle(status: PresenceStatus | undefined): string {
  if (status === 'online') return tNow`Online`
  if (status === 'unavailable') return tNow`Away`
  return tNow`Offline`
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
  const { t } = useLingui()
  const effectiveStatus: PresenceStatus = isYou ? 'online' : (status ?? 'offline')
  return (
    <div className="flex items-center gap-2.5 px-3 py-1.5">
      <span
        className={`h-2 w-2 shrink-0 rounded-full ${presenceDotClass(effectiveStatus)}`}
        title={isYou ? t`Online (you)` : presenceTitle(status)}
      />
      <span className="truncate text-sm text-gray-200">{member.displayName}</span>
      {isYou && <span className="ml-auto shrink-0 text-xs text-gray-600"><Trans>you</Trans></span>}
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
  const { t } = useLingui()
  const sorted = sortMembers(members, presence)
  const memberCount = members.length

  // The shared shell gives it what the other dialogs already had: a role and
  // a name, Escape, and the focus kept inside and handed back on closing.
  return (
    <Dialog
      labelledBy="member-list-title"
      onClose={onClose}
      panelClassName="flex w-80 flex-col rounded-xl bg-gray-800 shadow-2xl ring-1 ring-gray-700"
    >
        <div className="flex items-center justify-between border-b border-gray-700 px-4 py-3">
          <h2 id="member-list-title" className="text-sm font-semibold text-white"><Trans>Members — {memberCount}</Trans></h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t`Close`}
            className="text-lg leading-none text-gray-400 transition-colors hover:text-gray-200"
          >
            <span aria-hidden="true">✕</span>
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
            <Trans>Close</Trans>
          </button>
        </div>
    </Dialog>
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
    startPoll,
    roomHistoryOptions,
    canLoadOlder,
    loadingOlder,
    loadOlder,
    loadToStart,
    visitMarker,
    markRoomRead,
    setTyping,
    typingUserIds,
    jumpRequest,
    canSchedule,
    scheduleMessage,
  } = useMatrix()
  const { t } = useLingui()

  const arrivals = useArrivalAnnouncer(currentRoomId, messages, currentUserId)

  // Reading new messages aloud, when the person asked for it: each one in
  // full, in the order it came. The screen-reader line says nothing
  // meanwhile, so the two are never heard over each other.
  const readAloud = useReadAloud()
  const readingNew = readAloud.available && readAloud.settings.continuous
  useArrivals(currentRoomId, messages, currentUserId, (arrived) => {
    if (!readingNew) return
    for (const message of arrived) readAloud.queue(message.eventId, spokenMessage(message))
  })
  // Leaving the room, or turning the switch off, stops what was queued for it.
  const stopReading = readAloud.stop
  useEffect(() => stopReading, [currentRoomId, readingNew, stopReading])
  const scrollRef = useRef<HTMLDivElement>(null)
  const dividerRef = useRef<HTMLDivElement>(null)
  const memberPanelRef = useRef<HTMLDivElement>(null)
  // The panels opened from the header take the room left below it.
  const headerRef = useRef<HTMLDivElement>(null)
  useHeaderBottom(headerRef)
  const [showMembers, setShowMembers] = useState(false)
  // `/invite anna` opens the same dialog as the button, with the name filled
  // in, so the question of how much of the past to hand over is still asked.
  const [inviteName, setInviteName] = useState('')
  // `/poll Lunch?` opens the poll dialog with the question filled in.
  const [pollQuestion, setPollQuestion] = useState('')
  const runCommand = useSlashCommands({
    openInvite: (name) => { setInviteName(name); setShowInvite(true) },
    openPoll: (question) => { setPollQuestion(question); setShowPoll(true) },
  })
  // Switching rooms closes the member list, and coming back finds it closed.
  // Followed while rendering rather than in an effect, which would draw the
  // old list over the new room once first.
  const [membersRoom, setMembersRoom] = useState(currentRoomId)
  if (membersRoom !== currentRoomId) {
    setMembersRoom(currentRoomId)
    setShowMembers(false)
  }
  const [showInvite, setShowInvite] = useState(false)
  const [showPoll, setShowPoll] = useState(false)
  // A scheduled message taken back to be changed, on its way into the box.
  const [draft, setDraft] = useState<{ text: string; id: number } | undefined>(undefined)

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
  // Named for the translator, who sees `{roomName}` rather than `{0}`.
  const roomName = room ? room.name : null
  const memberCount = members.length
  // The note to oneself: nobody to call, invite, ask or list, and nothing to
  // mute: nobody is notified of what they wrote themselves, and a reminder is
  // there because they asked for it.
  const onlyMe = room?.isSelf === true

  // "3 new messages from Bob" says that they came, not where they start:
  // Ctrl+K and Enter goes to the first of them, with the focus on it.
  const burst = arrivals.burst
  // Named, so that a translator sees `{newCount}` rather than `{0}`.
  const newCount = burst?.count ?? 0
  usePaletteAction(burst ? {
    id: 'arrivals',
    label: plural(newCount, {
      one: 'Go to the new message',
      other: 'Go to the first of the # new messages',
    }),
    keywords: t`unread latest arrived`,
    scope: 'conversation',
    prominent: true,
    run: () => { jumpToMessage(burst.firstEventId, 'smooth', { focus: true }) },
  } : null)

  usePaletteAction(room && !onlyMe ? {
    id: 'invite',
    label: t`Invite someone to this channel`,
    scope: 'conversation',
    run: () => { setInviteName(''); setShowInvite(true) },
  } : null)
  usePaletteAction(room && !onlyMe ? {
    id: 'poll',
    label: t`Start a poll`,
    keywords: t`vote survey question`,
    scope: 'conversation',
    run: () => { setPollQuestion(''); setShowPoll(true) },
  } : null)
  usePaletteAction(room && !onlyMe ? {
    id: 'members',
    label: t`Show members`,
    keywords: t`people who`,
    scope: 'conversation',
    run: () => {
      // The list is a panel by its button, which does not take the focus
      // itself; from the keyboard, the focus has to be where the panel is.
      memberPanelRef.current?.querySelector('button')?.focus()
      setShowMembers(true)
    },
  } : null)

  /**
   * Who else is typing, under the name the room knows them by.
   *
   * Built here rather than in the message box because the member list is
   * already here: the box is handed finished names and needs no Matrix
   * client of its own.
   */
  const displayNames = new Map(members.map((m) => [m.userId, m.displayName]))
  const typingNames = typingUserIds.map((userId) => displayNames.get(userId) || handleOf(userId, currentUserId))
  const isShortList = members.length <= 8

  // Close popover when clicking outside the button+panel wrapper
  useEffect(() => {
    if (!showMembers || !isShortList) return
    function handleMousedown(e: MouseEvent) {
      if (!memberPanelRef.current?.contains(e.target as Node)) setShowMembers(false)
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      setShowMembers(false)
      // Back to the button, rather than to the page as the list goes.
      memberPanelRef.current?.querySelector('button')?.focus()
    }
    document.addEventListener('mousedown', handleMousedown)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleMousedown)
      document.removeEventListener('keydown', handleKey)
    }
  }, [showMembers, isShortList])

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

  /**
   * A message a link pointed at, once it is drawn.
   *
   * Here, after the effect above, rather than wherever the link was opened:
   * the conversation follows its newest message until somebody scrolls, and
   * a jump from outside was undone by the next change to the list — the
   * history the link itself had fetched among them. Letting go of the bottom
   * first is what the button for the first unread message does too.
   */
  const jumped = useRef<{ eventId: string } | null>(null)
  useLayoutEffect(() => {
    if (!jumpRequest || jumped.current === jumpRequest) return
    if (!document.getElementById(`message-${jumpRequest.eventId}`)) return
    jumped.current = jumpRequest
    stickToBottom.current = false
    anchor.current = null
    jumpToMessage(jumpRequest.eventId, 'instant')
  }, [jumpRequest, messages])

  const fetchOlder = useCallback(
    async () => {
      const el = scrollRef.current
      if (!el || loadingOlder) return
      anchor.current = { scrollTop: el.scrollTop, scrollHeight: el.scrollHeight }
      const fetched = await loadOlder()
      // Nothing arrived — drop the measurement rather than letting it apply
      // to some later, unrelated change of the list.
      if (!fetched) anchor.current = null
    },
    [loadingOlder, loadOlder],
  )

  /** The room whose beginning was asked for and is being fetched. */
  const [goingToStart, setGoingToStart] = useState<string | null>(null)
  /** A new object each time the beginning has arrived and is to be shown. */
  const [startArrived, setStartArrived] = useState<object | null>(null)

  const goToStart = useCallback(async () => {
    setGoingToStart(currentRoomId)
    const fetched = await loadToStart()
    setGoingToStart((roomId) => (roomId === currentRoomId ? null : roomId))
    if (fetched) setStartArrived({})
  }, [currentRoomId, loadToStart])

  // Going there is the one fetch that does not hold the reader's place: they
  // asked to be somewhere else. After the effect above, which would.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!startArrived || !el) return
    stickToBottom.current = false
    anchor.current = null
    el.scrollTop = 0
  }, [startArrived])

  const handleScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    stickToBottom.current = isAtBottom(el, BOTTOM_SLACK)
    if (canLoadOlder && !loadingOlder && isNearTop(el, LOAD_OLDER_AT)) void fetchOlder()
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
    renderedMessages.push(
      msg.msgtype === CALL_ENTRY
        ? <CallEntry key={msg.eventId} message={msg} />
        : <MessageBubble key={msg.eventId} message={msg} />,
    )
  })

  const sortedMembers = sortMembers(members, presence)

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      {/* Header. It wraps rather than running off the side: on a phone, or
          with large text, there is more in it than fits on one line, and a
          button pushed past the edge of the screen is a button that is gone.
          `min-h-12` keeps the single-line header the height it always was. */}
      <div ref={headerRef} className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-gray-200 px-3 py-1.5 sm:px-4">
        {/* Back button — mobile only */}
        {onMobileBack && (
          <button
            onClick={onMobileBack}
            className="sm:hidden shrink-0 rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors"
            aria-label={t`Back to channels`}
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </button>
        )}
        {room ? (
          <>
            {/* The icon and the name stay together and keep the first line.
                On a phone the group takes what is left beside the back button
                and the name is shortened, instead of the name dropping to a
                line of its own and leaving the "#" behind. */}
            <div className="relative flex min-w-0 grow basis-0 items-center gap-2 sm:grow-0 sm:basis-auto">
              {onlyMe ? (
                <NoteIcon className="h-4 w-4 shrink-0 text-gray-500" />
              ) : room.isPrivate ? (
                <svg role="img" aria-label={t`Private channel`} className="h-4 w-4 shrink-0 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
              ) : (
                <span aria-hidden="true" className="font-medium text-gray-400">#</span>
              )}
              {/* The conversation's heading, at the level of the sidebars'
                  sections: a screen reader's list of headings is how many
                  people find their way around a page, and the channel on
                  screen was not in it. */}
              <h2 className="min-w-0 truncate font-semibold text-gray-900">{room.name}</h2>
              {/* Muting this conversation, beside the name it is about. In
                  this group rather than among the buttons further along,
                  which on a phone start a line of their own and are crowded
                  there already: here it takes its room from the name, which
                  is shortened anyway, so the header gains no line. */}
              {!onlyMe && <ChannelBell key={room.roomId} roomId={room.roomId} />}
            </div>
            {/* On a phone, everything else starts on the next line: an item a
                whole line wide is how a wrapping row is told to break. */}
            <div aria-hidden="true" className="h-0 basis-full sm:hidden" />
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
                <span className="min-w-0 max-w-full truncate text-sm text-gray-500">{room.topic}</span>
              </>
            )}

            {/* What this channel has pinned, next to the other facts about it.
                It renders nothing at all when there are no pins. */}
            <div className="ml-auto">
              <PinnedMessages />
            </div>

            {/* Starting, joining or leaving the call in this channel. */}
            {currentRoomId && !onlyMe && <CallButton roomId={currentRoomId} />}

            {/* Every file shared here, in one list. */}
            <ChannelFiles room={room} />

            {/* Saving the conversation as a file. */}
            <ExportHistory room={room} />

            {!onlyMe && (
            <>
            {/* Invite user button */}
            <button
              onClick={() => { setInviteName(''); setShowInvite(true) }}
              aria-label={t`Invite user to channel`}
              title={t`Invite user to channel`}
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
                title={t`Show members`}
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
                <div
                  role="region"
                  aria-labelledby="member-popover-title"
                  className="absolute right-0 top-full z-30 mt-1 w-52 rounded-xl bg-gray-800 shadow-2xl ring-1 ring-gray-700"
                >
                  {/* The cross every panel from the top bars has (see
                      `ui/PanelHeader`); this one had none, and closed only
                      with Escape or a click beside it. */}
                  <div className="flex items-center justify-between gap-2 border-b border-gray-700 px-3 pb-1.5 pt-2">
                    <h2 id="member-popover-title" className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                      <Trans>Members — {memberCount}</Trans>
                    </h2>
                    <CloseButton
                      onClose={() => {
                        setShowMembers(false)
                        memberPanelRef.current?.querySelector('button')?.focus()
                      }}
                    />
                  </div>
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
            )}
          </>
        ) : (
          <span className="text-sm text-gray-500">Trapez</span>
        )}

        {/* What this client tells the server about you. It sits here rather
            than in the profile dialog because it is about the session you
            are in, and because it has to be reachable from the first screen
            somebody sees — a setting nobody can find is not a choice. */}
        {/* `relative`: the panels these buttons open hang from the right edge
            of this group, not from their own button. Once the header wraps, a
            button can sit anywhere along the line, and a panel hung from it
            would stick out past the side of the conversation and be cut off. */}
        <div className="relative ml-auto flex flex-wrap items-center justify-end gap-1">
          <DisplaySettings />
          <ReadAloudSettings />
          <RecoverySettings />
          <DeviceVerification />
          <PrivacySettings />
        </div>
      </div>

      {/* Unread, and a way straight to it */}
      {unreadIndex >= 0 && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-red-200 bg-red-50 px-4 py-1.5">
          <span className="text-xs font-medium text-red-800">
            <Plural value={unread} one="# new message" other="# new messages" />
          </span>
          <button
            type="button"
            onClick={() => {
              stickToBottom.current = false
              dividerRef.current?.scrollIntoView({ block: 'center' })
            }}
            className="rounded-md px-2 py-1 text-xs font-medium text-red-800 underline transition-colors hover:bg-red-100"
          >
            <Trans>Jump to the first unread message</Trans>
          </button>
        </div>
      )}

      {/* Messages */}
      <LiveAnnouncement text={readingNew ? '' : arrivals.text} />
      {/* With no conversation open there is no log to show, and a list of
          messages labelled as one would be read out around a welcome. */}
      {!currentRoomId ? (
        <div className="flex flex-1 overflow-y-auto">
          <Welcome />
        </div>
      ) : (
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="chat-scroll flex-1 overflow-y-auto py-2"
        // `log` says what this is: a running conversation, entries added at
        // the end, older ones staying put. It would also make the list a
        // live region, reading out every message added to it — twenty at
        // once after the laptop wakes, one after another. So it is silenced
        // here, and the announcement below says what arrived in one sentence
        // (WCAG 4.1.3).
        role="log"
        aria-live="off"
        aria-label={t`Messages`}
      >
        {messages.length === 0 ? (
          <EmptyState onlyMe={onlyMe} />
        ) : (
          <>
            <HistoryControls
              canLoadOlder={canLoadOlder}
              loading={loadingOlder}
              goingToStart={goingToStart !== null && goingToStart === currentRoomId}
              onLoadOlder={() => void fetchOlder()}
              onLoadToStart={() => void goToStart()}
            />
            {renderedMessages}
          </>
        )}
      </div>
      )}

      {/* Waiting to be sent, above the box they were written in. */}
      {currentRoomId && (
        <ScheduledMessages onEdit={(text) => setDraft((before) => ({ text, id: (before?.id ?? 0) + 1 }))} />
      )}

      {/* Input */}
      {currentRoomId && (
        <div className="shrink-0 border-t border-gray-200">
          <MessageInput
            placeholder={onlyMe ? t`Write yourself a note…` : roomName !== null ? t`Message #${roomName}` : t`Send a message…`}
            onSend={(body, preview) => preview ? sendMessage(body, undefined, undefined, preview) : sendMessage(body)}
            previews
            onFile={(file) => sendFile(file)}
            members={members}
            myUserId={currentUserId}
            onTyping={setTyping}
            typingNames={typingNames}
            onCommand={runCommand}
            onPoll={onlyMe ? undefined : () => { setPollQuestion(''); setShowPoll(true) }}
            onlyMe={onlyMe}
            onSchedule={canSchedule ? (body, sendAt, preview) => scheduleMessage(currentRoomId, body, sendAt, preview) : undefined}
            encrypted={room ? describeRoomMode(room).mode === 'confidential' : false}
            draft={draft}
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

      {showPoll && currentRoomId && (
        <PollModal onClose={() => setShowPoll(false)} onStart={startPoll} initialQuestion={pollQuestion} />
      )}

      {showInvite && currentRoomId && (
        <InviteModal
          onClose={() => setShowInvite(false)}
          onInvite={(input, history) => inviteToRoom(currentRoomId, input, history)}
          loadHistoryOptions={() => roomHistoryOptions(currentRoomId)}
          initial={inviteName}
        />
      )}
    </div>
  )
}

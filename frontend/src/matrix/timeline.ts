import { EventType } from 'matrix-js-sdk'
import type { MatrixClient, MatrixEvent, Room } from 'matrix-js-sdk'
import { getCallNotificationExpiry } from 'matrix-js-sdk/lib/matrixrtc'
import { bundledPreviewsOf, encryptedFileOf } from '@trapez-project/matrix-core'
import type { CallRecord, MatrixMessage, PollRecord } from '../types/matrix'
import { CALL_MEMBERSHIP_EVENT_TYPES, JOINED_AT_KEY, RING_LIFETIME_MS } from './rtc'
import { sanitizeHtml } from '../utils/markdown'
import { arrivedEncrypted, notAMessageOfItsOwn, unreadableReason } from './crypto'
import {
  POLL_END_TYPES,
  POLL_ENTRY,
  POLL_RESPONSE_TYPES,
  POLL_START_TYPES,
  readPollStart,
  readVote,
  tallyPoll,
  textOf,
} from './polls'
import { reminderOf } from './reminders'

/**
 * Turning a room's timeline into messages.
 *
 * The subtlest code in the client, and the reason is that three things are
 * folded together here and nowhere else: an edit is a separate event that has
 * to be applied to the message it replaces, a thread reply belongs in the
 * thread and only reaches the channel if its sender said so, and HTML from a
 * federated server nobody here controls has to be sanitised before it is
 * anywhere near the DOM.
 *
 * **Why this is still in the client.** Sanitising goes through DOMPurify,
 * which needs a DOM, so this module cannot run in Node yet — and until it
 * can, it cannot move to `@trapez-project/matrix-core` where the archivar
 * needs it. See the library's doc/architecture.md.
 */

type EventContent = ReturnType<MatrixEvent['getContent']>

/**
 * The latest edit for each message, taken from the timeline itself.
 *
 * matrix-js-sdk never rewrites an original event. An edit arrives as its own
 * `m.replace` event carrying `m.new_content`, so reading `getContent()` alone
 * shows what was first written, for ever. That is what used to happen here:
 * the filter below dropped `m.replace` events on the grounds that they were
 * "folded into original", and nothing folded them in. Every edit was sent and
 * none was displayed — including the one that ticking a task-list checkbox
 * sends, so the box sprang back on the next render and the person who ticked
 * it saw nothing happen at all.
 *
 * The SDK also offers `replacingEvent()`, which is the same information after
 * the SDK has aggregated the relation. It is not used here because whether it
 * has aggregated yet depends on timing, and the edits are already in the
 * array we are walking. Reading them directly gives the same answer every
 * time.
 *
 * Several edits to one message are allowed, so the most recent wins.
 */
export function latestEdits(events: MatrixEvent[]): Map<string, EventContent> {
  const latest = new Map<string, { ts: number; content: EventContent }>()

  for (const event of events) {
    if (event.getType() !== 'm.room.message') continue
    const rel = event.getContent()?.['m.relates_to']
    if (rel?.rel_type !== 'm.replace') continue

    const target = rel.event_id as string | undefined
    const newContent = event.getContent()?.['m.new_content'] as EventContent | undefined
    if (!target || !newContent) continue

    const held = latest.get(target)
    if (!held || event.getTs() > held.ts) {
      latest.set(target, { ts: event.getTs(), content: newContent })
    }
  }

  return new Map([...latest].map(([id, held]) => [id, held.content]))
}

/** The original content with its latest edit applied, if there is one. */
export function withEdit(
  original: EventContent,
  edit: EventContent | undefined,
): EventContent {
  // Spread over the original so a partial edit — one carrying only a new body —
  // keeps the fields it does not mention.
  return edit ? { ...original, ...edit } : original
}

/**
 * One event as a message.
 *
 * Shared by the channel timeline and the thread pane. They used to carry a
 * copy each, which is how the two came to disagree: the channel showed edits
 * and the thread did not.
 */
function toMessage(
  room: Room,
  event: MatrixEvent,
  content: EventContent,
  replyCount: number,
  threadRootEventId?: string,
): MatrixMessage {
  const member = room.getMember(event.getSender() ?? '')
  const rawFormatted = content.formatted_body as string | undefined
  const info = content.info as
    | { mimetype?: string; size?: number; w?: number; h?: number }
    | undefined
  const encrypted = encryptedFileOf(content)
  const linkPreviews = bundledPreviewsOf(content)
  const reminder = reminderOf(content)

  return {
    eventId: event.getId() ?? '',
    roomId: room.roomId,
    sender: event.getSender() ?? '',
    senderDisplayName: member?.name ?? event.getSender() ?? '',
    senderAvatarUrl:
      (member?.events?.member?.getContent()?.avatar_url as string | undefined) ??
      undefined,
    body: content.body ?? '',
    // Any Matrix client may have sent this, on any server. The allowlist in
    // `sanitizeHtml` is the boundary between that and this client's DOM.
    formattedBody:
      rawFormatted && content.format === 'org.matrix.custom.html'
        ? sanitizeHtml(rawFormatted)
        : undefined,
    msgtype: content.msgtype ?? 'm.text',
    timestamp: event.getTs(),
    threadRootEventId,
    replyCount,
    // An encrypted file has its address inside `file`, next to its key; the
    // address alone is ciphertext.
    fileUrl: (content.url as string | undefined) ?? encrypted?.url,
    ...(encrypted ? { fileEncryption: encrypted } : {}),
    ...(linkPreviews ? { linkPreviews } : {}),
    ...(reminder ? { reminder } : {}),
    fileName:
      (content.filename as string | undefined) ??
      (content.body as string | undefined),
    mimeType: info?.mimetype,
    fileSize: info?.size,
    imageWidth: info?.w,
    imageHeight: info?.h,
  }
}

function isOneOf(types: readonly string[], event: MatrixEvent): boolean {
  return types.includes(event.getType())
}

/**
 * How the voting on a poll stands, from the events around it.
 *
 * Votes and the end are references to the start, read from the timeline
 * the start is in, as the ring's answers are: they come after it, so a
 * timeline that holds the start holds them. A vote this device cannot
 * decrypt still shows that it refers to the poll, and is counted as one
 * that could not be read rather than left out without a word.
 *
 * An end counts only from whoever started the poll or somebody allowed to
 * remove other people's messages, as the MSC says; anybody else's is ignored.
 */
export function pollRecord(room: Room, start: MatrixEvent, events: MatrixEvent[]): PollRecord | null {
  const poll = readPollStart(start.getContent())
  if (!poll) return null
  const pollId = start.getId()
  const related = events.filter((event) => {
    const relation = event.getRelation()
    return relation?.rel_type === 'm.reference' && relation.event_id === pollId
  })
  const me = room.myUserId
  const mayEnd = (userId: string | undefined): boolean =>
    userId !== undefined &&
    (userId === start.getSender() || room.currentState.maySendRedactionForEvent(start, userId))
  const end =
    related
      .filter((event) => isOneOf(POLL_END_TYPES, event) && mayEnd(event.getSender()))
      .map((event) => ({ timestamp: event.getTs() }))
      .sort((a, b) => a.timestamp - b.timestamp)[0] ?? null
  const votes = related
    .filter((event) => isOneOf(POLL_RESPONSE_TYPES, event))
    .map((event) => ({ sender: event.getSender() ?? '', timestamp: event.getTs(), answers: readVote(event.getContent()) }))
  const tally = tallyPoll(poll, votes, end, me)
  return {
    question: poll.question,
    answers: poll.answers.map((answer) => ({ ...answer, votes: tally.counts[answer.id] ?? 0 })),
    disclosed: poll.disclosed,
    maxSelections: poll.maxSelections,
    voters: tally.voters,
    unreadableVotes: related.filter((event) => arrivedEncrypted(event) && !event.isRedacted()).length,
    mine: tally.mine,
    ended: end !== null,
    canEnd: end === null && mayEnd(me),
  }
}

/**
 * A poll's start as a message: the card, with the votes and the end the
 * room holds. One this client cannot read as a poll still says what it says.
 */
function pollEntry(room: Room, start: MatrixEvent, events: MatrixEvent[], replyCount: number): MatrixMessage {
  const rel = start.getContent()?.['m.relates_to']
  const threadRoot = rel?.rel_type === 'm.thread' && typeof rel.event_id === 'string' ? rel.event_id : undefined
  const base = toMessage(room, start, {}, replyCount, threadRoot)
  const poll = pollRecord(room, start, events)
  if (!poll) return { ...base, body: textOf(start.getContent()), msgtype: 'm.text' }
  return { ...base, body: pollText(start, poll), msgtype: POLL_ENTRY, poll }
}

/** The poll as text, for whatever reads the body: the question, then the answers. */
function pollText(start: MatrixEvent, poll: PollRecord): string {
  const fallback = textOf(start.getContent()).trim()
  if (fallback !== '') return fallback
  return [poll.question, ...poll.answers.map((answer, i) => `${i + 1}. ${answer.text}`)].join('\n')
}

/** How many replies each message has gathered. */
function threadReplyCounts(events: MatrixEvent[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const e of events) {
    const rel = e.getContent()?.['m.relates_to']
    if ((e.getType() === 'm.room.message' || isOneOf(POLL_START_TYPES, e)) && rel?.rel_type === 'm.thread' && rel.event_id) {
      counts[rel.event_id] = (counts[rel.event_id] ?? 0) + 1
    }
  }
  return counts
}

/**
 * Whether a thread reply is shown in the channel as well as in its thread.
 *
 * Only if it was sent with "also post to channel", which this client records
 * as a real `m.in_reply_to`. Element puts an `m.in_reply_to` on every thread
 * reply, as a fallback for clients that know nothing of threads, and marks it
 * as one with `is_falling_back: true`. Read as a real reply, every answer
 * written in Element showed up twice: in its thread and in the channel.
 */
function threadReplyInChannel(rel: { 'm.in_reply_to'?: unknown; is_falling_back?: unknown }): boolean {
  return !!rel['m.in_reply_to'] && rel.is_falling_back !== true
}

/**
 * The message type a call's ring is drawn under in the timeline.
 *
 * Not a Matrix type, and never sent: the ring itself is the event, and this
 * only tells the interface to draw it as a line about a call rather than as
 * somebody's message.
 */
export const CALL_ENTRY = 'trapez.call'

/**
 * A membership in a call, under any of its names: the stable `m.rtc.member`
 * the SDK sends today, the unstable name its constant still carries, and the
 * older state event.
 */
const MEMBERSHIP_TYPES = new Set<string>([...CALL_MEMBERSHIP_EVENT_TYPES, EventType.RTCMembership])

/**
 * Whether a membership event says somebody left. A state membership leaves
 * by emptying itself; a sticky one (MSC4354) cannot be emptied — it says
 * `membership: "leave"` instead.
 */
function leaves(event: MatrixEvent): boolean {
  const content = (event.getContent() ?? {}) as { member?: { membership?: unknown } }
  return Object.keys(content).length === 0 || content.member?.membership === 'leave'
}

/**
 * How long a sticky membership counts after it was sent. The SDK keeps one
 * alive by sending it again before this runs out.
 */
const MEMBERSHIP_LIFETIME_MS = 3_600_000

/**
 * Which member a membership event is about: one person on one device.
 *
 * A state membership says it in its state key, a sticky one in its member id;
 * a sticky leave carries the member id too, so a join and its leave match.
 */
function memberOf(event: MatrixEvent): string {
  const content = (event.getContent() ?? {}) as {
    member?: { id?: unknown }
    device_id?: unknown
    msc4354_sticky_key?: unknown
  }
  const id = event.getStateKey?.() ?? content.member?.id ?? content.device_id ?? content.msc4354_sticky_key
  return `${event.getSender() ?? ''}|${typeof id === 'string' ? id : ''}`
}

/** When the member of a membership joined: what it says, or else when it was sent. */
function joinedAt(event: MatrixEvent): number {
  const application = (event.getContent() as { application?: Record<string, unknown> }).application
  const written = application?.[JOINED_AT_KEY]
  return typeof written === 'number' && Number.isFinite(written) ? written : event.getTs()
}

/** The events a ring's fate is read from: the timeline and the room's sticky section. */
export function aroundRings(room: Room, events: MatrixEvent[]): MatrixEvent[] {
  const sticky = typeof room._unstable_getStickyEvents === 'function' ? [...room._unstable_getStickyEvents()] : []
  return [...events, ...sticky]
}

/**
 * Whether a ring went into a call somebody else was already in.
 *
 * Then nobody started a call: somebody joined one. The ring is not a call
 * for anybody, so it is drawn as nothing and rings for nobody. Without this,
 * the person already in the call found "Missed call from Klaus" in their own
 * history for the moment Klaus joined them, and Klaus found "You started a
 * call".
 *
 * Such a ring is sent by a device that could not see who was in the call when
 * it joined — in an encrypted room, one that signed in after the call began
 * (see `announcementFor` in `rtc.ts`). Ringing is the SDK's decision and it
 * is the right one for what that device knew. Everybody who can read the
 * earlier membership knows better, and that includes the ringing device itself
 * once the membership has been sent again for it, which is why the join time
 * is read from the membership and not from when it was sent.
 *
 * Somebody else means another member: the ringer's own device is left out,
 * and so, when the membership the ring belongs to is not at hand, is
 * everything the ringer sent. A member counts if they had joined before the
 * ring, had not left again by then, and their membership had not run out.
 */
export function ringIntoRunningCall(ring: MatrixEvent, around: MatrixEvent[]): boolean {
  const rangAt = ring.getTs()
  const content = ring.getContent() as { slot_id?: unknown; 'm.relates_to'?: { event_id?: unknown } }
  const slot = typeof content.slot_id === 'string' ? content.slot_id : undefined
  const parentId = content['m.relates_to']?.event_id
  const parent = around.find((event) => event.getId() === parentId && MEMBERSHIP_TYPES.has(event.getType()))
  const ringer = parent === undefined ? undefined : memberOf(parent)
  const isRinger = (event: MatrixEvent): boolean =>
    ringer === undefined ? event.getSender() === ring.getSender() : memberOf(event) === ringer
  const inSlot = (event: MatrixEvent): boolean => {
    const theirs = (event.getContent() as { slot_id?: unknown }).slot_id
    return slot === undefined || typeof theirs !== 'string' || theirs === slot
  }
  const others = around.filter((event) => MEMBERSHIP_TYPES.has(event.getType()) && inSlot(event) && !isRinger(event))

  return others.some((join) => {
    if (leaves(join)) return false
    const since = joinedAt(join)
    if (since >= rangAt) return false
    if (join.getTs() + MEMBERSHIP_LIFETIME_MS <= rangAt) return false
    const member = memberOf(join)
    return !others.some((left) =>
      leaves(left) && memberOf(left) === member && left.getTs() > since && left.getTs() <= rangAt,
    )
  })
}

/** When a ring stops: what it says, but never past the two minutes MSC4075 allows. */
function ringExpiry(ring: MatrixEvent): number {
  const content = ring.getContent() as { sender_ts?: unknown; lifetime?: unknown }
  if (typeof content.sender_ts !== 'number' || typeof content.lifetime !== 'number') {
    return ring.getTs() + RING_LIFETIME_MS
  }
  // "Now" is when it was sent, so the cap is two minutes after that, and the
  // answer is the same whenever the timeline is drawn.
  return getCallNotificationExpiry(
    { sender_ts: content.sender_ts, lifetime: content.lifetime },
    ring.getTs(),
    ring.getTs(),
  )
}

/**
 * What became of a ring, for the person reading.
 *
 * Joins and declines are sticky events (MSC4354). They normally arrive in the
 * timeline, but after a gap in the sync only in the room's sticky section, so
 * both are searched: an answered call should not be drawn as a missed one
 * because the laptop was asleep.
 */
function callRecord(room: Room, ring: MatrixEvent, events: MatrixEvent[]): CallRecord {
  const me = room.myUserId
  const rangAt = ring.getTs()
  const around = aroundRings(room, events)
  // A caller who gives up ends the ring there and then, as the ring on
  // screen does: nobody is calling any more, and "is calling" for the rest
  // of the minute would be a call nobody can answer.
  const callerLeftAt = around
    .filter((event) =>
      MEMBERSHIP_TYPES.has(event.getType()) &&
      event.getSender() === ring.getSender() &&
      event.getTs() >= rangAt &&
      leaves(event),
    )
    .map((event) => event.getTs())
    .sort((a, b) => a - b)[0]
  const expiresAt = Math.min(ringExpiry(ring), callerLeftAt ?? Infinity)
  const answered = around.some((event) =>
    MEMBERSHIP_TYPES.has(event.getType()) &&
    event.getSender() === me &&
    event.getTs() >= rangAt &&
    event.getTs() <= expiresAt &&
    !leaves(event),
  )
  const declined = around.some((event) =>
    event.getType() === EventType.RTCDecline &&
    event.getSender() === me &&
    (event.getContent() as { 'm.relates_to'?: { event_id?: unknown } })['m.relates_to']?.event_id === ring.getId(),
  )
  return {
    video: ring.getContent()['m.call.intent'] === 'm.video',
    expiresAt,
    mine: ring.getSender() === me,
    answered,
    declined,
  }
}

/** The channel timeline: everything a reader of the room should see. */
export function buildMessages(room: Room): MatrixMessage[] {
  const events = room.getLiveTimeline().getEvents()
  const counts = threadReplyCounts(events)
  const edits = latestEdits(events)
  // Only looked at when there is a ring, which most rooms have none of.
  let around: MatrixEvent[] | undefined

  return events
    .filter((e) => {
      // An event that arrived encrypted and did not become a message: either
      // one this device has no key for, or one a redaction emptied. Both are
      // kept rather than dropped — the first because an invitation into an
      // encrypted room would otherwise show an empty channel and no reason,
      // the second because a deleted message leaves a mark in every other
      // room and must leave one here too. What it is stays hidden, but where
      // it belongs does not: a call's signalling, a ring or an edit is no
      // more a message unread than read, and a thread reply follows the same
      // rule as a readable one.
      if (arrivedEncrypted(e)) {
        if (notAMessageOfItsOwn(e)) return false
        const relation = e.getRelation()
        return relation?.rel_type === 'm.thread' ? threadReplyInChannel(relation) : true
      }
      // A call's ring: somebody rang the channel, and a reader who was not
      // there is owed that much afterwards — unless it rang into a call that
      // was already running, which is somebody joining, not a call.
      if (e.getType() === EventType.RTCNotification) {
        around ??= aroundRings(room, events)
        return !ringIntoRunningCall(e, around)
      }
      // A poll's start; its votes and its end are drawn as part of it. One
      // that is neither a poll this client can read nor text is left out,
      // unless a redaction emptied it: then it is drawn as deleted.
      if (isOneOf(POLL_START_TYPES, e)) {
        // One started in a thread belongs there, as a reply does.
        const rel = e.getContent()?.['m.relates_to']
        if (rel?.rel_type === 'm.thread' && !threadReplyInChannel(rel)) return false
        return e.isRedacted() || readPollStart(e.getContent()) !== null || textOf(e.getContent()).trim() !== ''
      }
      if (e.getType() !== 'm.room.message') return false
      const rel = e.getContent()?.['m.relates_to']
      if (rel?.rel_type === 'm.replace') return false // an edit, applied below
      if (!rel || rel.rel_type !== 'm.thread') return true // an ordinary message
      return threadReplyInChannel(rel)
    })
    .map((e) => {
      if (arrivedEncrypted(e)) {
        const unreadable = unreadableReason(e)
        return {
          ...toMessage(room, e, {}, 0, undefined),
          body: '',
          msgtype: 'm.room.encrypted',
          // Absent when a redaction emptied it: then it is not a message this
          // device cannot read, it is one nobody can, and it draws as the
          // deletion it is.
          ...(unreadable ? { unreadable } : {}),
        }
      }
      if (e.getType() === EventType.RTCNotification) {
        return {
          ...toMessage(room, e, {}, 0, undefined),
          body: '',
          msgtype: CALL_ENTRY,
          call: callRecord(room, e, events),
        }
      }
      if (isOneOf(POLL_START_TYPES, e)) return pollEntry(room, e, events, counts[e.getId() ?? ''] ?? 0)
      const original = e.getContent() ?? {}
      const rel = original['m.relates_to']
      return toMessage(
        room,
        e,
        withEdit(original, edits.get(e.getId() ?? '')),
        counts[e.getId() ?? ''] ?? 0,
        rel?.rel_type === 'm.thread' && rel?.event_id
          ? (rel.event_id as string)
          : undefined,
      )
    })
}

// ---------------------------------------------------------------------------
// Older messages
//
// `startClient({ initialSyncLimit: 30 })` is where a room's timeline starts,
// and until now it was also where it ended: nothing before those thirty
// events could be reached at all. A channel that had been running a week was
// a channel whose history did not exist.
//
// matrix-js-sdk already knows how to fetch more — `scrollback` asks the
// server for the batch before the one we hold and puts it at the front of the
// same live timeline. What was missing is anybody calling it, and a way to
// know when there is nothing left to ask for.
// ---------------------------------------------------------------------------

/**
 * Is there history before what is loaded?
 *
 * The SDK answers this with a token: `oldState.paginationToken` is what it
 * would send to ask for the previous batch, and it becomes `null` once the
 * server has said that was the beginning of the room. A room the SDK has not
 * filled in yet has no `oldState` at all, which reads as "nothing to fetch"
 * rather than as an exception — the caller is drawing a button, not making a
 * decision that matters.
 */
export function hasOlderMessages(room: Room): boolean {
  const oldState = (room as unknown as { oldState?: { paginationToken?: string | null } })
    .oldState
  return oldState?.paginationToken != null
}

/** One page of history, and whether that was the last one. */
export interface OlderMessages {
  messages: MatrixMessage[]
  /** True when the room's first message is now loaded. */
  reachedStart: boolean
}

/**
 * Fetch the page before what is loaded and rebuild the conversation.
 *
 * The whole list is rebuilt rather than the new messages prepended, because
 * an edit or a thread reply in the fetched page changes messages that were
 * already on screen. Walking the timeline again is cheap and always right;
 * merging two lists is neither.
 */
export async function loadOlderMessages(
  client: MatrixClient,
  room: Room,
  limit = 50,
): Promise<OlderMessages> {
  await client.scrollback(room, limit)
  return { messages: buildMessages(room), reachedStart: !hasOlderMessages(room) }
}

/**
 * Fetch pages until the start of the conversation.
 *
 * What this is really about is the two ways it must not run for ever. A
 * homeserver can answer with a pagination token and no events — a gap in the
 * room, a batch entirely of state — and a loop that only watches for the
 * token would then spin until the tab is closed. So it also stops when a page
 * brought nothing, and in any case after `maxPages`. `reachedStart` is false
 * in both of those cases, which is honest: the caller can offer the button
 * again rather than claim the room begins here.
 *
 * It fetches without rebuilding, and builds the conversation once at the end.
 * Rebuilding per page walks a timeline that grows with every page, so the work
 * is quadratic in the length of the history — and every list but the last one
 * is thrown away unseen. On a room with five thousand messages that is fifty
 * walks of an average of twenty-five hundred events, to show one result.
 */
export async function loadHistoryToStart(
  client: MatrixClient,
  room: Room,
  { limit = 100, maxPages = 50 }: { limit?: number; maxPages?: number } = {},
): Promise<OlderMessages> {
  for (let page = 0; page < maxPages; page++) {
    const before = room.getLiveTimeline().getEvents().length
    await client.scrollback(room, limit)
    if (!hasOlderMessages(room)) break
    // A page that brought nothing: see above.
    if (room.getLiveTimeline().getEvents().length === before) break
  }
  return { messages: buildMessages(room), reachedStart: !hasOlderMessages(room) }
}

/** Whether an event is in the part of the room's timeline that is loaded. */
export function isLoaded(room: Room, eventId: string): boolean {
  return room.getLiveTimeline().getEvents().some((event) => event.getId() === eventId)
}

/**
 * Fetch pages until one event is among them — the message a link points at.
 *
 * The same two guards as `loadHistoryToStart`, for the same reasons: it stops
 * at the start of the room, on a page that brought nothing, and after
 * `maxPages` in any case. `found` is false in all three, and the caller says
 * so rather than leaving the person at the top of a long scroll wondering.
 */
export async function loadHistoryUntil(
  client: MatrixClient,
  room: Room,
  eventId: string,
  { limit = 100, maxPages = 50 }: { limit?: number; maxPages?: number } = {},
): Promise<OlderMessages & { found: boolean }> {
  for (let page = 0; page < maxPages && !isLoaded(room, eventId); page++) {
    if (!hasOlderMessages(room)) break
    const before = room.getLiveTimeline().getEvents().length
    await client.scrollback(room, limit)
    if (room.getLiveTimeline().getEvents().length === before) break
  }
  return {
    messages: buildMessages(room),
    reachedStart: !hasOlderMessages(room),
    found: isLoaded(room, eventId),
  }
}

// ---------------------------------------------------------------------------
// What has not been read
// ---------------------------------------------------------------------------

/**
 * How far somebody has read, as the client remembers it.
 *
 * The timestamp is not redundant. A marker outlives the event it names —
 * redacted, or simply older than the window that is loaded — and without a
 * second way to place it, a room that has been read for weeks would show up
 * as entirely unread.
 */
export interface ReadMarker {
  eventId: string
  timestamp: number
}

/**
 * The last message the person has read, as an index into `messages`.
 *
 * `-1` means they have read none of it.
 *
 * Two things can say a message has been read, and the later of them wins.
 * The marker is one. The other is the person's own message: nobody writes
 * into a conversation without having seen what is above it, and a client that
 * ignores this shows "12 new messages" to somebody who has just answered all
 * twelve. A reminder is no such sign: it is sent in the person's name by the
 * server, at a time they may not be looking.
 */
export function lastReadIndex(
  messages: MatrixMessage[],
  marker: ReadMarker | null,
  currentUserId: string | null,
): number {
  let fromMarker = -1
  if (marker) {
    fromMarker = messages.findIndex((m) => m.eventId === marker.eventId)
    if (fromMarker === -1) {
      // Not in the list any more: place it by time instead.
      for (let i = 0; i < messages.length; i++) {
        if (messages[i].timestamp <= marker.timestamp) fromMarker = i
      }
    }
  }

  let fromOurselves = -1
  if (currentUserId) {
    for (let i = 0; i < messages.length; i++) {
      if (messages[i].sender === currentUserId && !messages[i].reminder) fromOurselves = i
    }
  }

  return Math.max(fromMarker, fromOurselves)
}

/**
 * Where the "new messages" line goes, as an index into `messages`.
 *
 * `-1` when there is nothing new, which is also what the caller draws
 * nothing for.
 */
export function firstUnreadIndex(
  messages: MatrixMessage[],
  marker: ReadMarker | null,
  currentUserId: string | null,
): number {
  const next = lastReadIndex(messages, marker, currentUserId) + 1
  return next < messages.length ? next : -1
}

/**
 * How many messages are below that line.
 *
 * Derived from the same walk as `firstUnreadIndex`, deliberately: a count and
 * a divider computed independently are a count and a divider that will one
 * day disagree, and the disagreement is invisible until somebody counts the
 * messages by hand.
 */
export function unreadCount(
  messages: MatrixMessage[],
  marker: ReadMarker | null,
  currentUserId: string | null,
): number {
  return messages.length - 1 - lastReadIndex(messages, marker, currentUserId)
}

/** One thread: the replies to a single message, in order. */
export function buildThreadMessages(room: Room, rootEventId: string): MatrixMessage[] {
  const events = room.getLiveTimeline().getEvents()
  const edits = latestEdits(events)

  return events
    .filter((e) => {
      const rel = e.getContent()?.['m.relates_to']
      return (
        (e.getType() === 'm.room.message' || isOneOf(POLL_START_TYPES, e)) &&
        rel?.rel_type === 'm.thread' &&
        rel?.event_id === rootEventId
      )
    })
    .map((e) =>
      isOneOf(POLL_START_TYPES, e)
        ? pollEntry(room, e, events, 0)
        : toMessage(room, e, withEdit(e.getContent() ?? {}, edits.get(e.getId() ?? '')), 0),
    )
}

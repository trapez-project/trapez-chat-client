import type { MatrixEvent, Room } from 'matrix-js-sdk'
import type { MatrixMessage } from '../types/matrix'
import { sanitizeHtml } from '../utils/markdown'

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
    fileUrl: content.url as string | undefined,
    fileName:
      (content.filename as string | undefined) ??
      (content.body as string | undefined),
    mimeType: info?.mimetype,
    fileSize: info?.size,
    imageWidth: info?.w,
    imageHeight: info?.h,
  }
}

/** How many replies each message has gathered. */
function threadReplyCounts(events: MatrixEvent[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const e of events) {
    const rel = e.getContent()?.['m.relates_to']
    if (e.getType() === 'm.room.message' && rel?.rel_type === 'm.thread' && rel.event_id) {
      counts[rel.event_id] = (counts[rel.event_id] ?? 0) + 1
    }
  }
  return counts
}

/** The channel timeline: everything a reader of the room should see. */
export function buildMessages(room: Room): MatrixMessage[] {
  const events = room.getLiveTimeline().getEvents()
  const counts = threadReplyCounts(events)
  const edits = latestEdits(events)

  return events
    .filter((e) => {
      if (e.getType() !== 'm.room.message') return false
      const rel = e.getContent()?.['m.relates_to']
      if (rel?.rel_type === 'm.replace') return false // an edit, applied below
      if (!rel || rel.rel_type !== 'm.thread') return true // an ordinary message
      // A thread reply reaches the channel only if it was sent with "also post
      // to channel", which is what the `m.in_reply_to` fallback records.
      return !!rel['m.in_reply_to']
    })
    .map((e) => {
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

/** One thread: the replies to a single message, in order. */
export function buildThreadMessages(room: Room, rootEventId: string): MatrixMessage[] {
  const events = room.getLiveTimeline().getEvents()
  const edits = latestEdits(events)

  return events
    .filter((e) => {
      const rel = e.getContent()?.['m.relates_to']
      return (
        e.getType() === 'm.room.message' &&
        rel?.rel_type === 'm.thread' &&
        rel?.event_id === rootEventId
      )
    })
    .map((e) =>
      toMessage(room, e, withEdit(e.getContent() ?? {}, edits.get(e.getId() ?? '')), 0),
    )
}

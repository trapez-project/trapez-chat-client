import type { MatrixClient } from 'matrix-js-sdk'
import { reminderOf } from './reminders'

/**
 * Messages sent later, by the homeserver (MSC4140, "delayed events").
 *
 * The server holds the message and sends it at the time asked for, whether
 * or not any browser is open then — the whole point of writing on a Sunday
 * for Monday at eight. A plan kept in the browser would send only if that
 * browser were open on Monday morning.
 *
 * Encrypted rooms: the message is encrypted when it is scheduled, for the
 * devices in the room at that moment, and the server holds only ciphertext.
 * It cannot show it back, so the text this device scheduled is kept here
 * (see `scheduledCopies.ts`), and an encrypted one this device has no copy of
 * is not listed at all: it may as well be a call's "I have left" that the
 * call keeps scheduled, which is none of the person's business.
 */

/** The unstable feature flag in `/versions`. */
export const DELAYED_EVENTS = 'org.matrix.msc4140'

/** A message waiting on the server, as the list shows it. */
export interface ScheduledMessage {
  delayId: string
  roomId: string
  /** When the server will send it, in milliseconds since the epoch. */
  sendAt: number
  /** Null for an encrypted one this device holds no copy of. */
  body: string | null
  encrypted: boolean
  /** A reminder, whose text Trapez wrote: see `reminders.ts`. */
  reminder?: boolean
}

/** One waiting message as the server describes it, in either of its formats. */
interface DelayedItem {
  delay_id: string
  room_id: string
  type: string
  state_key?: string
  content?: Record<string, unknown>
  // The current proposal…
  delay?: number
  running_since?: number
  // …and the older one Synapse 1.167 still answers with.
  delay_ms?: number
  delayed_since_ts?: number
}

interface DelayedList {
  scheduled?: DelayedItem[]
  delayed_events?: DelayedItem[]
  next_batch?: string
}

/** Whether the homeserver can hold a message and send it later. */
export async function canSchedule(client: MatrixClient): Promise<boolean> {
  try {
    return await client.doesServerSupportUnstableFeature(DELAYED_EVENTS)
  } catch {
    return false
  }
}

/**
 * Hands a message to the server to send at `sendAt`.
 *
 * The content is made exactly as for a message sent now (`textContent`), so
 * what arrives on Monday is what would have arrived on Sunday. Returns the id
 * the server knows it by, to cancel it or send it at once.
 */
export async function scheduleContent(
  client: MatrixClient,
  roomId: string,
  content: Record<string, unknown>,
  sendAt: number,
  now: number = Date.now(),
): Promise<string> {
  const delay = Math.max(0, Math.round(sendAt - now))
  // No thread id: the content carries its own relation, as `sendText` does.
  const { delay_id } = await client._unstable_sendDelayedEvent(
    roomId,
    delay,
    null,
    'm.room.message' as never,
    content as never,
  )
  return delay_id
}

/** When a waiting item will go out. */
function dueAt(item: DelayedItem): number {
  const since = item.running_since ?? item.delayed_since_ts ?? 0
  const delay = item.delay ?? item.delay_ms ?? 0
  return since + delay
}

/**
 * What the account has waiting on the server that could be a message.
 *
 * State events are left out (a call's membership withdrawal is one), and so
 * is anything that is neither a message nor encrypted. `body` is what the
 * server holds for an unencrypted one; an encrypted one has none.
 */
export async function listScheduled(client: MatrixClient): Promise<ScheduledMessage[]> {
  const items: DelayedItem[] = []
  let from: string | undefined
  // A page at a time; the older format has no pages and ends after one.
  for (let page = 0; page < 20; page++) {
    const answer = (await client._unstable_getDelayedEvents(undefined, undefined, from)) as DelayedList
    items.push(...(answer.scheduled ?? answer.delayed_events ?? []))
    from = answer.next_batch
    if (!from) break
  }
  return items
    .filter((item) => item.state_key === undefined)
    .filter((item) => item.type === 'm.room.message' || item.type === 'm.room.encrypted')
    .map((item) => {
      const encrypted = item.type === 'm.room.encrypted'
      const body = item.content?.body
      return {
        delayId: item.delay_id,
        roomId: item.room_id,
        sendAt: dueAt(item),
        body: !encrypted && typeof body === 'string' ? body : null,
        encrypted,
        ...(reminderOf(item.content) ? { reminder: true } : {}),
      }
    })
}

/** Takes a waiting message back. It is never sent. */
export async function cancelScheduled(client: MatrixClient, delayId: string): Promise<void> {
  await client._unstable_cancelScheduledDelayedEvent(delayId)
}

/** Sends a waiting message now instead of at its time. */
export async function sendScheduledNow(client: MatrixClient, delayId: string): Promise<void> {
  await client._unstable_sendScheduledDelayedEvent(delayId)
}

/**
 * How long to wait before asking again, when the server said "too many".
 *
 * Synapse limits how often an account manages its delayed events, listing
 * them included: `rc_delayed_event_mgmt`, by default one a second with a
 * burst of five. Scheduling, sending one at once and a reload in quick
 * succession reach that, and so does a call, whose membership is kept alive
 * the same way. Null when the error is about something else.
 */
export function rateLimitWait(error: unknown): number | null {
  const failure = error as { httpStatus?: number; data?: { retry_after_ms?: unknown } } | null
  if (failure?.httpStatus !== 429) return null
  const told = failure.data?.retry_after_ms
  return typeof told === 'number' && told > 0 ? Math.min(told, 10_000) : 1_000
}

/**
 * The longest the server will wait, when it refused a time as too far off.
 *
 * Null when the error is about something else. Zero when the server said
 * "too far" without saying how far is allowed. Synapse 1.167 answers with
 * `ORG.MATRIX.MSC4140_DELAY_TOO_LARGE` and the limit in its sentence; the
 * current proposal with `M_MAX_DELAY_EXCEEDED` and `max_delay`.
 */
export function delayLimit(error: unknown): number | null {
  const e = error as { errcode?: string; data?: { errcode?: string; error?: string; max_delay?: number }; message?: string } | null
  const code = e?.errcode ?? e?.data?.errcode
  if (code !== 'ORG.MATRIX.MSC4140_DELAY_TOO_LARGE' && code !== 'M_MAX_DELAY_EXCEEDED') return null
  if (typeof e?.data?.max_delay === 'number') return e.data.max_delay
  const sentence = e?.data?.error ?? e?.message ?? ''
  const match = /maximum \((\d+)\s*ms\)/.exec(sentence)
  return match ? Number(match[1]) : 0
}

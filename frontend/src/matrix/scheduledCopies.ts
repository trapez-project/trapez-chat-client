import type { ScheduledMessage } from './scheduled'

/**
 * This browser's own copy of the messages it scheduled, in plain text.
 *
 * Needed for an encrypted room, where the server holds only ciphertext and
 * so cannot show the waiting message back, nor hand its text over to be
 * edited. Kept for an open room too, so that both read the same way.
 *
 * It lives in `localStorage`, under the account, beside the session it
 * belongs to, and is deleted when that account signs out here. A copy whose
 * message the server no longer lists (sent, cancelled, or taken back from
 * another device) is dropped the next time the list is read.
 * `doc/security.md` lists it among the things kept in the browser.
 */

export interface ScheduledCopy {
  roomId: string
  body: string
  sendAt: number
  /** A reminder rather than a message the person wrote. */
  reminder?: boolean
  /** When it was written, so that a list read just before is no reason to drop it. */
  savedAt?: number
}

/**
 * How long a new copy is kept even though the server does not list its
 * message. A list fetched a moment before the message was scheduled — by
 * this tab or another — would otherwise delete the copy of a message that
 * is waiting.
 */
export const GRACE_MS = 2 * 60 * 1000

export type ScheduledCopies = Record<string, ScheduledCopy>

const PREFIX = 'trapez.scheduled.v1:'

function keyFor(userId: string): string {
  return PREFIX + userId
}

function isCopy(value: unknown): value is ScheduledCopy {
  const v = value as ScheduledCopy | null
  return (
    typeof v === 'object' && v !== null &&
    typeof v.roomId === 'string' && typeof v.body === 'string' && typeof v.sendAt === 'number'
  )
}

/** The copies kept for `userId`; none when nothing is stored or it cannot be read. */
export function readCopies(userId: string, storage: Storage): ScheduledCopies {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(keyFor(userId)) ?? '{}')
    if (typeof parsed !== 'object' || parsed === null) return {}
    return Object.fromEntries(Object.entries(parsed).filter(([, copy]) => isCopy(copy))) as ScheduledCopies
  } catch {
    return {}
  }
}

export function writeCopies(userId: string, copies: ScheduledCopies, storage: Storage): void {
  try {
    if (Object.keys(copies).length === 0) storage.removeItem(keyFor(userId))
    else storage.setItem(keyFor(userId), JSON.stringify(copies))
  } catch {
    // A full or refused storage loses only the text of an encrypted message
    // that is still waiting; the server sends it all the same.
  }
}

/** Deletes every copy kept for `userId`, on signing out. */
export function forgetCopies(userId: string, storage: Storage): void {
  try {
    storage.removeItem(keyFor(userId))
  } catch {
    // Nothing to delete where nothing could be written.
  }
}

/**
 * The server's list, with the text this browser kept, and the copies still
 * worth keeping.
 *
 * An encrypted message without a copy is left out (see `scheduled.ts`). A
 * copy is kept only while the server still lists its message, or for a
 * moment after it was written (`GRACE_MS`) if its time has not come.
 */
export function withCopies(
  waiting: ScheduledMessage[],
  copies: ScheduledCopies,
  now: number = Date.now(),
): { list: ScheduledMessage[]; keep: ScheduledCopies } {
  const keep: ScheduledCopies = {}
  for (const [delayId, copy] of Object.entries(copies)) {
    // Past its time and not listed, it was sent, however new the copy is.
    if (copy.savedAt !== undefined && now - copy.savedAt < GRACE_MS && copy.sendAt > now) keep[delayId] = copy
  }
  const list: ScheduledMessage[] = []
  for (const message of waiting) {
    const copy = copies[message.delayId]
    if (copy) keep[message.delayId] = copy
    const body = copy?.body ?? message.body
    if (body === null) continue
    list.push({ ...message, body, ...(copy?.reminder ? { reminder: true } : {}) })
  }
  // Written a moment ago and not listed yet: shown, as it is waiting.
  const listed = new Set(waiting.map((message) => message.delayId))
  for (const [delayId, copy] of Object.entries(keep)) {
    if (listed.has(delayId)) continue
    list.push({
      delayId,
      roomId: copy.roomId,
      sendAt: copy.sendAt,
      body: copy.body,
      encrypted: false,
      ...(copy.reminder ? { reminder: true } : {}),
    })
  }
  list.sort((a, b) => a.sendAt - b.sendAt)
  return { list, keep }
}

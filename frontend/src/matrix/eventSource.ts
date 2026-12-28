import type { MatrixClient } from 'matrix-js-sdk'

/** What stands in for a file key in the source shown to a person. */
export const KEY_LEFT_OUT = '(left out)'

/**
 * An event as raw JSON, for somebody looking for a fault.
 *
 * `shown` is the event as this device reads it. In an encrypted room that is
 * the decrypted event, and `stored` is the same event as the server holds
 * it: the encrypted envelope, which is all the server and anybody reading
 * its database ever see.
 */
export interface EventSource {
  shown: Record<string, unknown>
  stored?: Record<string, unknown>
}

/**
 * The event with every file key in it replaced by `KEY_LEFT_OUT`.
 *
 * A raw event is something people copy into a ticket or a chat with support.
 * Decrypted, it carries the key to each file it points at (`file.key`, and
 * the picture of a preview sent with it), and whoever has that key and the
 * file can open it. So the keys stay on this device, and the rest of the
 * event, which is what a fault is found in, is shown as it is.
 *
 * A key is recognised by its shape, a JSON Web Key of type `oct`, wherever
 * it sits, so that a field this function has never heard of is covered too.
 */
export function withoutFileKeys<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => withoutFileKeys(item)) as T
  if (value === null || typeof value !== 'object') return value
  const entries = Object.entries(value as Record<string, unknown>)
  const isKey = (value as Record<string, unknown>).kty === 'oct' && 'k' in value
  return Object.fromEntries(
    entries.map(([name, inner]) => [name, isKey && name === 'k' ? KEY_LEFT_OUT : withoutFileKeys(inner)]),
  ) as T
}

/**
 * The source of one event in a room this client has, or `null` when the
 * event is not here — scrolled out of what is loaded, or never seen.
 */
export function eventSource(client: MatrixClient, roomId: string, eventId: string): EventSource | null {
  const event = client.getRoom(roomId)?.findEventById(eventId)
  if (!event) return null
  const wire = event.event as unknown as Record<string, unknown>
  if (!event.isEncrypted()) return { shown: withoutFileKeys(wire) }
  return {
    shown: withoutFileKeys(event.getEffectiveEvent() as unknown as Record<string, unknown>),
    stored: withoutFileKeys(wire),
  }
}

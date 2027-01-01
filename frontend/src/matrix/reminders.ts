import { t } from '@lingui/core/macro'
import { BUNDLED_PREVIEWS, isSelfRoom } from '@trapez-project/matrix-core'
import type { MatrixClient } from 'matrix-js-sdk'
import { escapeHtml } from '../utils/escapeHtml'
import { messageLink } from '../utils/permalink'
import { POLL_ENTRY } from './polls'
import type { MatrixMessage, ReminderTarget } from '../types/matrix'

/**
 * "Remind me": a message to one's own note to self, sent later by the
 * homeserver, with an excerpt of the message it is about and a link to it.
 *
 * It is an ordinary text message, so every Matrix app shows it and its link
 * opens the message. The one addition is a field naming the message, which
 * tells a reminder from a note the person wrote: nobody is notified of what
 * they wrote themselves, and a reminder is the exception that has to be.
 * The field is part of the content, and so encrypted with it.
 */
export const REMINDER = 'chat.trapez.reminder'

/** Longer than this, the excerpt is cut; the link leads to the rest. */
const EXCERPT_LENGTH = 300

/** The message a reminder is about, or null for anything that is not one. */
export function reminderOf(content: Record<string, unknown> | undefined): ReminderTarget | null {
  const field = content?.[REMINDER] as { room_id?: unknown; event_id?: unknown } | null | undefined
  if (typeof field?.room_id !== 'string' || typeof field.event_id !== 'string') return null
  return { roomId: field.room_id, eventId: field.event_id }
}

/** A reminder's text without the address at its end, for a list or a notification. */
export function reminderText(body: string): string {
  const lines = body.split('\n')
  if (/^https?:\/\/\S+$/.test(lines[lines.length - 1])) lines.pop()
  return lines.join('\n')
}

function excerptOf(message: MatrixMessage): string {
  if (message.unreadable) return ''
  // A poll's body is the question and then the answers; the question is enough.
  const text = message.msgtype === POLL_ENTRY ? message.body.split('\n')[0] : message.body
  const characters = [...text.replace(/\s+/g, ' ').trim()]
  return characters.length > EXCERPT_LENGTH
    ? `${characters.slice(0, EXCERPT_LENGTH).join('').trimEnd()}…`
    : characters.join('')
}

/**
 * What the reminder says.
 *
 * `noteRoomId` is where it goes. That is encrypted when Trapez made it, but
 * another Matrix app may have made one that is not. Then the words of an
 * encrypted message are left out: the server would read there what it was
 * never given here. The link stays, and says nothing of what was written.
 */
export function reminderContent(
  client: MatrixClient,
  message: MatrixMessage,
  noteRoomId: string,
  page?: Pick<Location, 'origin' | 'pathname'>,
): Record<string, unknown> & { body: string } {
  const room = client.getRoom(message.roomId)
  const roomName = room?.name ?? ''
  const sender = message.senderDisplayName
  const mine = message.sender === client.getUserId()

  let heading: string
  if (room && isSelfRoom(room)) heading = t`Reminder: your note`
  else if (mine) heading = t`Reminder: your message in ${roomName}`
  // A conversation with one person is named after them.
  else if (roomName === sender) heading = t`Reminder: message from ${sender}`
  else heading = t`Reminder: message from ${sender} in ${roomName}`

  const wouldLeak =
    room?.hasEncryptionStateEvent() === true &&
    client.getRoom(noteRoomId)?.hasEncryptionStateEvent() !== true
  const excerpt = wouldLeak ? '' : excerptOf(message)
  const link = messageLink(message.roomId, message.eventId, page)
  const linkText = t`Go to the message`

  return {
    msgtype: 'm.text',
    body: [heading, excerpt, link].filter(Boolean).join('\n'),
    format: 'org.matrix.custom.html',
    // Escaped rather than run through Markdown: these are other people's
    // words and names, quoted as they stand.
    formatted_body:
      `<p><strong>${escapeHtml(heading)}</strong></p>` +
      (excerpt ? `<blockquote>${escapeHtml(excerpt)}</blockquote>` : '') +
      `<p><a href="${escapeHtml(link)}">${escapeHtml(linkText)}</a></p>`,
    // No preview card for a link to this very page.
    [BUNDLED_PREVIEWS]: [],
    [REMINDER]: { room_id: message.roomId, event_id: message.eventId },
  }
}

/**
 * Waits until the client knows a room, which for one just made is when the
 * sync hands it back. Before that the client does not know it is encrypted,
 * and would hand the server the text as it is.
 */
export async function roomKnown(client: MatrixClient, roomId: string, patienceMs = 20_000): Promise<void> {
  const until = Date.now() + patienceMs
  while (!client.getRoom(roomId)) {
    if (Date.now() >= until) throw new Error(t`Your note to self is not ready yet. Try again in a moment.`)
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
}

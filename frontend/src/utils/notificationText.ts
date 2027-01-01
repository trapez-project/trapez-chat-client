import { t } from '@lingui/core/macro'
import type { MatrixEvent } from 'matrix-js-sdk'
import { arrivedEncrypted } from '../matrix/crypto'
import { reminderOf, reminderText } from '../matrix/reminders'

/** A notification's body is cut here; the full message is one click away. */
const MAX_BODY = 160

/**
 * What a message notification says, in the reader's language.
 *
 * The library has an English version of this, and this one replaces it for
 * two reasons. A desktop notification is part of the interface and is read in
 * the language the interface is in. And a message this device could not
 * decrypt reaches here as an ordinary message whose text is the SDK's own
 * `** Unable to decrypt: … **`, which the library's version would have
 * announced as a file Anna sent. Such a message says only who sent it.
 */
export function notificationText({
  event,
  roomName,
  senderName,
  isDirect = false,
}: {
  event: MatrixEvent
  roomName?: string
  senderName: string
  isDirect?: boolean
}): { title: string; body: string } {
  const content = readableContent(event)
  const text = typeof content.body === 'string' ? content.body.trim() : ''
  // The server has no name for a room with one person in it.
  if (reminderOf(content)) return { title: t`Note to self`, body: cut(reminderText(text)) }
  const title = roomName || senderName
  const line = text ? withText(senderName, text, content.msgtype, isDirect) : t`New message from ${senderName}`
  return { title, body: cut(line) }
}

function cut(line: string): string {
  return line.length > MAX_BODY ? `${line.slice(0, MAX_BODY - 1)}…` : line
}

/**
 * The content a notification may look at: nothing, for a message this device
 * could not open. Deciding whether it names you is no different — the text
 * that stands in for it is an error message, not anything the sender wrote.
 */
export function readableContent(event: MatrixEvent): Record<string, unknown> {
  if (arrivedEncrypted(event)) return {}
  return (event.getContent() ?? {}) as Record<string, unknown>
}

function withText(senderName: string, text: string, msgtype: unknown, isDirect: boolean): string {
  // An attachment's body is its file name.
  const fileName = text
  switch (msgtype) {
    case 'm.image':
      return t`${senderName} sent a picture: ${fileName}`
    case 'm.video':
      return t`${senderName} sent a video: ${fileName}`
    case 'm.audio':
      return t`${senderName} sent an audio message: ${fileName}`
    case 'm.file':
      return t`${senderName} sent a file: ${fileName}`
    case 'm.emote':
      // `/me waves` is written to be read as "Anna waves".
      return `* ${senderName} ${text}`
    default:
      // Text, and a bot's notice, read as what they are. In a conversation
      // with one person the title already says who.
      return isDirect ? text : `${senderName}: ${text}`
  }
}

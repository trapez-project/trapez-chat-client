import { plural, t } from '@lingui/core/macro'
import { POLL_ENTRY } from '../matrix/polls'
/**
 * What the read-aloud function says for a message.
 *
 * A message is written to be looked at. Read out as it stands, markdown is a
 * stream of "asterisk asterisk", a link is every character of its address,
 * and a code block is a minute of punctuation. This turns a message into
 * something worth listening to: who sent it, then what it says, with the
 * parts that only make sense on screen named rather than spelt out.
 *
 * Pure, so that what is said can be tested without a speech engine; the
 * engine itself is in `ReadAloudContext.tsx`.
 */

/** The parts of a message that reading it aloud needs. */
export interface Readable {
  sender: string
  senderDisplayName: string
  body: string
  msgtype: string
  fileName?: string
  unreadable?: 'no-key'
  call?: { video: boolean }
}

/**
 * "Anna sent a picture", as a whole sentence for each kind, without the full
 * stop: German wraps the verb around the object ("Anna hat ein Bild
 * gesendet"), so the sentence cannot be built from "sent" and "a picture".
 * Shared with the screen reader's line about new messages (`arrivals.ts`).
 * `null` for a message that is not an attachment.
 */
export function attachmentSentence(name: string, msgtype: string, fileName?: string): string | null {
  switch (msgtype) {
    case 'm.image':
      return fileName ? t`${name} sent a picture, ${fileName}` : t`${name} sent a picture`
    case 'm.video':
      return fileName ? t`${name} sent a video, ${fileName}` : t`${name} sent a video`
    case 'm.audio':
      return fileName ? t`${name} sent a recording, ${fileName}` : t`${name} sent a recording`
    case 'm.file':
      return fileName ? t`${name} sent a file, ${fileName}` : t`${name} sent a file`
    default:
      return null
  }
}

/** Said for a message this device has no key for, without the full stop. */
export function unreadableSentence(name: string): string {
  return t`${name} sent a message this device cannot read`
}

function codeBlock(code: string): string {
  const lines = code.replace(/\n$/, '').split('\n').length
  return plural(lines, { one: 'Code block, one line', other: 'Code block, # lines' })
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).host.replace(/^www\./, '')
  } catch {
    return null
  }
}

/**
 * The text of a message, made fit to be heard.
 *
 * - A code block is announced with its length, never read.
 * - A link is "a link to github.com", not its address.
 * - Markdown's markers go: emphasis, headings, quotes, list bullets.
 * - A ticked or unticked task says so.
 */
export function speakableBody(body: string): string {
  let text = body

  // Fenced code first, before anything else can look inside it.
  text = text.replace(/```[^\n]*\n?([\s\S]*?)```/g, (_, code: string) => ` ${codeBlock(code)}. `)

  // A link written as [text](url) keeps its text; a bare address is named
  // by the site it points to.
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1')
  text = text.replace(/https?:\/\/[^\s<>()]+/g, (url) => {
    const host = hostOf(url)
    return host ? t`a link to ${host}` : t`a link`
  })

  text = text
    .replace(/^\s*[-*+] \[[xX]\]\s+/gm, () => `${t({ message: 'Done:', comment: 'Read aloud before a ticked item of a task list' })} `)
    .replace(/^\s*[-*+] \[ \]\s+/gm, () => `${t({ message: 'To do:', comment: 'Read aloud before an unticked item of a task list' })} `)
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/(\*\*|__|~~)(.+?)\1/g, '$2')
    .replace(/(^|[\s(])[*_](\S(?:.*?\S)?)[*_](?=[\s).,!?:;]|$)/gm, '$1$2')
    .replace(/`([^`]+)`/g, '$1')

  // A line break is a pause, said as a full stop, unless the line already
  // ended in punctuation of its own.
  return text
    .replace(/[ \t]+/g, ' ')
    .replace(/([.!?:;,])?\s*\n\s*/g, (_, mark?: string) => (mark ? `${mark} ` : '. '))
    .replace(/\.\s*\./g, '.')
    .trim()
}

/** One message, as the read-aloud function says it. */
export function spokenMessage(message: Readable): string {
  const name = message.senderDisplayName || message.sender
  if (message.unreadable) return `${unreadableSentence(name)}.`
  if (message.call) return message.call.video ? t`${name} started a video call.` : t`${name} started a call.`
  const attachment = attachmentSentence(name, message.msgtype, message.fileName)
  if (attachment) return `${attachment}.`
  const body = speakableBody(message.body)
  if (message.msgtype === 'm.emote') return `${name} ${body}`
  if (message.msgtype === POLL_ENTRY) {
    // The question, then the answers, each as a sentence of its own.
    const question = body
    return t`${name} started a poll: ${question}`
  }
  return `${name}: ${body}`
}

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

const ATTACHMENT: Record<string, string> = {
  'm.image': 'a picture',
  'm.video': 'a video',
  'm.audio': 'a recording',
  'm.file': 'a file',
}

function lineCount(code: string): string {
  const lines = code.replace(/\n$/, '').split('\n').length
  return lines === 1 ? 'one line' : `${lines} lines`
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
  text = text.replace(/```[^\n]*\n?([\s\S]*?)```/g, (_, code: string) => ` Code block, ${lineCount(code)}. `)

  // A link written as [text](url) keeps its text; a bare address is named
  // by the site it points to.
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1')
  text = text.replace(/https?:\/\/[^\s<>()]+/g, (url) => {
    const host = hostOf(url)
    return host ? `a link to ${host}` : 'a link'
  })

  text = text
    .replace(/^\s*[-*+] \[[xX]\]\s+/gm, 'Done: ')
    .replace(/^\s*[-*+] \[ \]\s+/gm, 'To do: ')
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
  if (message.unreadable) return `${name} sent a message this device cannot read.`
  if (message.call) return `${name} started a ${message.call.video ? 'video call' : 'call'}.`
  const attachment = ATTACHMENT[message.msgtype]
  if (attachment) return `${name} sent ${attachment}${message.fileName ? `, ${message.fileName}` : ''}.`
  const body = speakableBody(message.body)
  if (message.msgtype === 'm.emote') return `${name} ${body}`
  return `${name}: ${body}`
}
